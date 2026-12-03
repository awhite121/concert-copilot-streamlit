import { createHash, timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { compareCities, comparisonSchema, eventInput, findEvent, searchConcerts, searchOptions } from "../../../lib/application";
import { ServiceError } from "../../../lib/catalog";
import { marketSchema, searchSchema, type Show } from "../../../lib/domain";
import { sameOrigin } from "../../../lib/request";
import { limitRequests } from "../../../lib/store";

export const maxDuration = 35;
const hash = (value: string) => createHash("sha256").update(value).digest();
const available = (value: string | undefined) => Boolean(value && value.length >= 32);
const publicEvent = ({ id, title, artists, venue, city, region, country, date, time, doors, zone, status, genres, source, tickets, presale, price }: Show) =>
  ({ id, title, artists: artists.map(a => a.name), venue, city, region, country, date, time, doors, zone, status, genres, source, tickets, presale, price });

function response<T extends Record<string, unknown>>(data: T) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data };
}
function errorResponse(error: unknown) {
  return { content: [{ type: "text" as const, text: error instanceof ServiceError ? error.message : "Encore could not complete this tool call." }], isError: true };
}

function createServer() {
  const server = new McpServer({ name: "Encore Concert Discovery", version: "1.0.0" });
  server.registerTool("get_search_options", {
    description: "Lists Encore’s supported markets, normalized genres and dates for quick searches.",
    inputSchema: { market: marketSchema.optional() }, annotations: { readOnlyHint: true },
  }, ({ market }) => response(searchOptions(market)));

  server.registerTool("search_concerts", {
    description: "Searches public concert listings. Dates must be no more than 180 days apart. Budget applies to known starting prices.",
    inputSchema: searchSchema, annotations: { readOnlyHint: true, openWorldHint: true },
  }, async input => {
    try {
      const result = await searchConcerts(input);
      return response({ source: result.source, partial: result.partial, unavailable: result.unavailable, count: result.events.length, events: result.events.slice(0, 20).map(publicEvent) });
    } catch (error) { return errorResponse(error); }
  });

  server.registerTool("get_event_details", {
    description: "Looks up a public listing by canonical event ID and market.",
    inputSchema: eventInput, annotations: { readOnlyHint: true, openWorldHint: true },
  }, async input => {
    try { return response({ event: publicEvent(await findEvent(input)) }); }
    catch (error) { return errorResponse(error); }
  });

  server.registerTool("compare_cities", {
    description: "Compares public listings for two or three Encore markets under the same filters.",
    inputSchema: comparisonSchema.extend({ demo: z.boolean().default(false) }), annotations: { readOnlyHint: true, openWorldHint: true },
  }, async input => {
    try {
      const results = await compareCities(input, undefined, input.demo);
      return response({ markets: results.map(m => "top" in m ? { ...m, top: m.top?.map(publicEvent) } : m) });
    } catch (error) { return errorResponse(error); }
  });
  return server;
}

export async function POST(request: Request) {
  const token = process.env.ENCORE_MCP_TOKEN;
  if (!available(token)) return new Response("Encore MCP is disabled.", { status: 404 });
  if (!sameOrigin(request)) return new Response("Origin is not allowed.", { status: 403 });
  const received = request.headers.get("authorization");
  if (!received?.startsWith("Bearer ") || !timingSafeEqual(hash(received.slice(7)), hash(token!))) {
    return new Response("Encore MCP requires authentication.", { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="Encore MCP"' } });
  }
  if (!await limitRequests("mcp:catalog", 80, 15 * 60_000)) return new Response("Encore MCP request limit reached.", { status: 429 });
  const raw = await request.text();
  if (raw.length > 16_000) return new Response("Request is too large.", { status: 413 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return new Response("Invalid JSON.", { status: 400 }); }
  const server = createServer();
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request, { parsedBody: body });
  } finally {
    await server.close();
  }
}
