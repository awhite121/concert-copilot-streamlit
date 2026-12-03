import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { defaultSearch } from "../lib/domain.ts";

const address = process.argv[2];
const token = process.env.ENCORE_MCP_TOKEN;
if (!address || !token) throw new Error("Pass the Encore MCP URL and set ENCORE_MCP_TOKEN.");
const url = new URL(address);
const demo = process.argv.includes("--demo");
const denied = await fetch(url, { method: "POST", body: "{}" });
assert.equal(denied.status, 401);
const client = new Client({ name: "Encore external smoke check", version: "1.0.0" });
const transport = new StreamableHTTPClientTransport(url, {
  requestInit: { headers: { Authorization: "Bearer " + token }, redirect: "error" },
});
try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(t => t.name).sort(), ["compare_cities", "get_event_details", "get_search_options", "search_concerts"]);
  const search = defaultSearch("austin", demo);
  const found = await client.callTool({ name: "search_concerts", arguments: search });
  assert.ok(!found.isError);
  assert.ok(found.structuredContent?.events?.length);
  const first = found.structuredContent.events[0];
  const detail = await client.callTool({ name: "get_event_details", arguments: { id: first.id, market: "austin", demo } });
  assert.equal(detail.structuredContent?.event?.id, first.id);
  const cities = await client.callTool({ name: "compare_cities", arguments: { cities: ["austin", "dallas"], search, demo } });
  assert.equal(cities.structuredContent?.markets?.length, 2);
  console.log(JSON.stringify({ server: client.getServerVersion()?.name, tools: tools.length, source: found.structuredContent.source, events: found.structuredContent.count, marketsCompared: cities.structuredContent.markets.length }));
} finally { await client.close(); }
