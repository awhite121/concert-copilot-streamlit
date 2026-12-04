import { DateTime } from "luxon";
import { NextResponse } from "next/server";
import { z } from "zod";
import { buildNightPlan, eventInput, findArtists, findEvent, planRequest, searchConcerts } from "../../../lib/application";
import { askSchema, guidedCopilot, modelCopilot } from "../../../lib/copilot";
import { sameOrigin } from "../../../lib/request";
import { activeCatalogProviders, ServiceError } from "../../../lib/catalog";
import { emptyPersonal, genreSchema, marketSchema, normalize, passReasons, rankerVersion, savedSearchSchema, searchSchema, type Mark } from "../../../lib/domain";
import { bindSession, calendarAccess, publishNight, databaseReady, limitRequests, readAccount, session, updateAccount } from "../../../lib/store";
import { spotifyProfile, spotifyReady } from "../../../lib/spotify";

import { setFollow } from "../../../lib/following";
import { prepareNight, unpackNight } from "../../../lib/shared-night";

export const maxDuration = 60;
const tasteInput = z.object({
  market: marketSchema, genres: z.array(genreSchema).max(15),
  artists: z.array(z.object({ name: z.string().trim().min(1).max(100), id: z.string().regex(/^tm:[\w-]{1,100}$/).optional() })).max(40),
  venues: z.array(z.string().trim().min(1).max(100)).max(30),
});
const feedbackInput = eventInput.extend({
  action: z.enum(["save", "maybe", "hide"]).nullable(), reason: z.enum(Object.keys(passReasons) as [keyof typeof passReasons, ...(keyof typeof passReasons)[]]).optional(),
  context: searchSchema.optional(), attendance: z.boolean().optional(),
});
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request, { params }: { params: Promise<{ operation: string }> }) {
  const { operation } = await params;
  if (!sameOrigin(request) || !request.headers.get("content-type")?.startsWith("application/json")) return json({ error: "This request must originate from Encore." }, 403);
  try {
    const raw = await request.text();
    if (raw.length > 16_000) return json({ error: "Request is too large." }, 413);
    const input: unknown = JSON.parse(raw);
    const current = (await session())!;
    const { owner } = current;
    if (operation === "session") {
      const account = await readAccount(owner);
      return json({
        personal: account.personal, demo: emptyPersonal(true), durable: databaseReady,
        live: activeCatalogProviders().length > 0, copilot: Boolean(process.env.OPENAI_API_KEY),
        spotify: spotifyReady(), connected: current.connected && Boolean(account.spotifyToken),
      });
    }
    if (operation === "search") {
      const search = searchSchema.parse(input);
      return json(await searchConcerts(search, owner, true));
    }
    if (operation === "calendar-access") {
      const { action } = z.object({ action: z.enum(["status", "enable", "disable"]) }).parse(input);
      const token = await calendarAccess(owner, action);
      return json({ path: token ? "/api/subscriptions/" + token + ".ics" : null });
    }
    if (operation === "remember") {
      const search = savedSearchSchema.refine(s => s.start <= s.end).parse(input);
      if (!databaseReady || search.demo) return json({ ok: true });
      const account = await updateAccount(owner, prev => {
        const prior = prev.personal.searches || (prev.personal.lastSearch ? [prev.personal.lastSearch] : []);
        const searches = [search, ...prior.filter(s => JSON.stringify(s) !== JSON.stringify(search))];
        return { ...prev, personal: { ...prev.personal, lastSearch: search, searches } };
      });
      return json({ searches: account.personal.searches });
    }
    if (operation === "feedback") {
      const { attendance, reason, context, ...requestEvent } = feedbackInput.parse(input);
      if (requestEvent.demo) throw new ServiceError("Demo history stays in this browser.", 400);
      if (!databaseReady) throw new ServiceError("Encore history needs a durable database.");
      const event = await findEvent(requestEvent, owner);
      if (attendance && event.date >= DateTime.now().setZone(event.zone).toISODate()!) throw new ServiceError("Attendance is available after the show date.", 400);
      const now = new Date().toISOString();
      const account = await updateAccount(owner, prev => {
        const old = prev.personal.marks[event.id];
        const action = requestEvent.action || undefined;
        const reasonValue = action === "hide" ? reason : undefined;
        const attendedAt = attendance === undefined ? old?.attendedAt : attendance ? old?.attendedAt || now : undefined;
        if (old?.action === action && old?.reason === reasonValue && old?.attendedAt === attendedAt) return prev;
        const marks = { ...prev.personal.marks };
        if (action || attendedAt) {
          const snapshot: Mark = { event, action, reason: reasonValue, updatedAt: now, attendedAt, context, ranker: rankerVersion };
          marks[event.id] = snapshot;
        } else delete marks[event.id];
        return { ...prev, personal: { ...prev.personal, marks },
          journal: [...prev.journal, { eventId: event.id, at: now, action, reason: reasonValue, attendance, context, version: rankerVersion }] };
      });
      return json({ mark: account.personal.marks[event.id] });
    }
    if (operation === "follow") {
      const { active, ...target } = z.object({ kind: z.enum(["artist", "venue"]), name: z.string().trim().min(1).max(100), active: z.boolean() }).parse(input);
      const account = await updateAccount(owner, previous => {
        const taste = setFollow(previous.personal.taste, target, active);
        if (taste === previous.personal.taste) return previous;
        if (taste.artists.length > 40 || taste.venues.length > 30) throw new ServiceError("Your following list is full. Remove a favorite in Profile first.", 400);
        return { ...previous, personal: { ...previous.personal, taste } };
      });
      return json(account.personal.taste);
    }
    if (operation === "taste") {
      const taste = tasteInput.parse(input);
      taste.genres = [...new Set(taste.genres)];
      taste.venues = [...new Map(taste.venues.map(v => [normalize(v), v])).values()];
      taste.artists = [...new Map(taste.artists.map(a => [a.id || normalize(a.name), a])).values()];
      const account = await updateAccount(owner, prev => ({ ...prev, personal: { ...prev.personal, taste } }));
      return json(account.personal);
    }
    if (operation === "artists") {
      const { keyword, demo } = z.object({ keyword: z.string().trim().min(1).max(100), demo: z.boolean().default(false) }).parse(input);
      return json(await findArtists(keyword, demo));
    }
    if (operation === "copilot") {
      const ask = askSchema.parse(input);
      const ip = request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim();
      const client = ip || current.key;
      const allowModel = Boolean(process.env.OPENAI_API_KEY) && await limitRequests("copilot:" + client, 15, 15 * 60_000);
      return json(await (allowModel ? modelCopilot(ask, owner) : guidedCopilot(ask, owner)));
    }
    if (operation === "plan") {
      const plan = planRequest.parse(input);
      const show = await findEvent(plan, owner, true);
      const itinerary = await buildNightPlan(show, plan);
      return json({ ...itinerary, shareToken: prepareNight(show, itinerary) });
    }
    if (operation === "share-night") {
      const { token } = z.object({ token: z.string().max(14000).regex(/^[\w-]+\.[\w-]{43}$/) }).parse(input);
      const share = unpackNight(token);
      if (!share) throw new ServiceError("Build a new itinerary to share it.", 400);
      await publishNight(share.id, share.night);
      return json({ path: "/night/" + share.id });
    }
    if (operation === "event") {
      return json(await findEvent(eventInput.parse(input), owner, true));
    }
    if (operation === "import-listening") {
      if (!current.connected) return json({ error: "Connect Spotify to import listening history." }, 401);
      const { names } = z.object({ names: z.array(z.string().trim().min(1).max(500)).min(1).max(50) }).parse(input);
      await updateAccount(owner, prev => {
        if (!prev.spotifyToken) throw new ServiceError("Reconnect Spotify.", 401);
        return { ...prev, listeningHistory: [...new Set([...(prev.listeningHistory || []), ...names])] };
      });
      return json({ ok: true });
    }
    if (operation === "spotify-profile") {
      if (!current.connected) return json({ error: "Connect Spotify to view listening taste." }, 401);
      return json(await spotifyProfile(owner));
    }
    if (operation === "disconnect") {
      if (current.connected) {
        await updateAccount(owner, previous => ({ ...previous, spotifyToken: undefined, listeningHistory: undefined }));
        await bindSession(current.key);
      }
      return json({ ok: true });
    }
    return json({ error: "Unknown operation." }, 404);
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      const issue = error instanceof z.ZodError ? error.issues[0]?.message : undefined;
      return json({ error: issue || "Check the fields and try again." }, 400);
    }
    if (error instanceof ServiceError) return json({ error: error.message }, error.status);
    console.warn("encore.request", { operation, message: "request failed" });
    return json({ error: "Encore couldn’t complete this request. Please try again." }, 502);
  }
}
