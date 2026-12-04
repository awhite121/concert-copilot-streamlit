import { DateTime } from "luxon";
import { z } from "zod";

export const markets = [
  { id: "austin", city: "Austin", region: "TX", country: "US", zone: "America/Chicago", lat: 30.2672, lng: -97.7431 },
  { id: "dallas", city: "Dallas", region: "TX", country: "US", zone: "America/Chicago", lat: 32.7767, lng: -96.797 },
  { id: "houston", city: "Houston", region: "TX", country: "US", zone: "America/Chicago", lat: 29.7604, lng: -95.3698 },
  { id: "san-antonio", city: "San Antonio", region: "TX", country: "US", zone: "America/Chicago", lat: 29.4241, lng: -98.4936 },
  { id: "chicago", city: "Chicago", region: "IL", country: "US", zone: "America/Chicago", lat: 41.8781, lng: -87.6298 },
  { id: "nashville", city: "Nashville", region: "TN", country: "US", zone: "America/Chicago", lat: 36.1627, lng: -86.7816 },
  { id: "new-york", city: "New York", region: "NY", country: "US", zone: "America/New_York", lat: 40.7128, lng: -74.006 },
  { id: "los-angeles", city: "Los Angeles", region: "CA", country: "US", zone: "America/Los_Angeles", lat: 34.0522, lng: -118.2437 },
  { id: "portland-or", city: "Portland", region: "OR", country: "US", zone: "America/Los_Angeles", lat: 45.5152, lng: -122.6784 },
  { id: "portland-me", city: "Portland", region: "ME", country: "US", zone: "America/New_York", lat: 43.6591, lng: -70.2568 },
  { id: "phoenix", city: "Phoenix", region: "AZ", country: "US", zone: "America/Phoenix", lat: 33.4484, lng: -112.074 },
  { id: "denver", city: "Denver", region: "CO", country: "US", zone: "America/Denver", lat: 39.7392, lng: -104.9903 },
  { id: "miami", city: "Miami", region: "FL", country: "US", zone: "America/New_York", lat: 25.7617, lng: -80.1918 },
  { id: "atlanta", city: "Atlanta", region: "GA", country: "US", zone: "America/New_York", lat: 33.749, lng: -84.388 },
  { id: "boston", city: "Boston", region: "MA", country: "US", zone: "America/New_York", lat: 42.3601, lng: -71.0589 },
  { id: "kansas-city", city: "Kansas City", region: "MO", country: "US", zone: "America/Chicago", lat: 39.0997, lng: -94.5786 },
  { id: "charlotte", city: "Charlotte", region: "NC", country: "US", zone: "America/New_York", lat: 35.2271, lng: -80.8431 },
  { id: "raleigh", city: "Raleigh", region: "NC", country: "US", zone: "America/New_York", lat: 35.7796, lng: -78.6382 },
  { id: "las-vegas", city: "Las Vegas", region: "NV", country: "US", zone: "America/Los_Angeles", lat: 36.1716, lng: -115.1391 },
  { id: "philadelphia", city: "Philadelphia", region: "PA", country: "US", zone: "America/New_York", lat: 39.9526, lng: -75.1652 },
  { id: "charleston", city: "Charleston", region: "SC", country: "US", zone: "America/New_York", lat: 32.7765, lng: -79.9311 },
  { id: "seattle", city: "Seattle", region: "WA", country: "US", zone: "America/Los_Angeles", lat: 47.6062, lng: -122.3321 },
  { id: "toronto", city: "Toronto", region: "ON", country: "CA", zone: "America/Toronto", lat: 43.6532, lng: -79.3832 },
  { id: "london", city: "London", region: "England", country: "GB", zone: "Europe/London", lat: 51.5072, lng: -0.1276 },
] as const;
export const genres = ["Indie", "Alternative", "Rock", "Pop", "Country", "Folk", "Hip-Hop", "Electronic", "R&B", "Jazz", "Latin", "Metal", "Classical", "Blues", "Other"] as const;
export type Genre = (typeof genres)[number];
export const marketSchema = z.enum(markets.map(m => m.id) as [(typeof markets)[number]["id"], ...(typeof markets)[number]["id"][]]);
export type MarketId = z.infer<typeof marketSchema>;
export const marketFor = (id: MarketId) => markets.find(m => m.id === id)!;
export const dateSchema = z.iso.date();
export const genreSchema = z.enum(genres);
export const savedSearchSchema = z.object({
  market: marketSchema, start: dateSchema, end: dateSchema,
  genres: z.array(genreSchema).max(genres.length).default([]),
  radius: z.number().int().min(5).max(75).default(25),
  budget: z.number().min(1).max(10000).optional(),
  demo: z.boolean().default(false),
});
export const searchSchema = savedSearchSchema.refine(s => s.end >= s.start && DateTime.fromISO(s.end).diff(DateTime.fromISO(s.start), "days").days <= 180, "Choose an end date within 180 days of the start date.");
export type Search = z.infer<typeof searchSchema>;
export type Artist = { name: string; id?: string };
export type Show = {
  id: string; title: string; artists: Artist[]; venue: string; city: string; region: string; country: string;
  address?: string; location?: { lat: number; lng: number }; date: string; time?: string; doors?: string;
  zone: string; status: string; genres: Genre[]; source: "Ticketmaster" | "SeatGeek" | "Songkick" | "Demo" | "Legacy" | "Venue calendar";
  age?: string; providerTicket?: string;
  listings?: { id: string; source: "Ticketmaster" | "SeatGeek" | "Songkick" | "Venue calendar"; url?: string }[];
  image?: string; images?: string[]; artistImages?: string[]; description?: string; tickets?: string; spotify?: string;
  price?: { min?: number; max?: number; currency: string; source?: "Ticketmaster" | "SeatGeek" | "Venue calendar" };
  presale?: { name: string; start?: string; end?: string; url?: string }[];
};
export type Ranked = Show & { score: number; reasons: string[] };
export type Action = "save" | "maybe" | "hide";
export type Mark = { event: Show; action?: Action; reason?: string; updatedAt: string; attendedAt?: string; context?: Search; ranker?: string };
export type Taste = { market: MarketId; genres: Genre[]; artists: Artist[]; venues: string[] };
export type Personal = { taste: Taste; marks: Record<string, Mark>; lastSearch?: Search; searches?: Search[] };
export type Bootstrap = { savedArtists?: import("./discover-picks").ListeningArtist[]; personal: Personal; demo: Personal; durable: boolean; live: boolean; spotify: boolean; copilot: boolean; connected: boolean };
export const passReasons = { "wrong-date": "Wrong date", "too-far": "Too far", "too-expensive": "Too expensive", artist: "Not my artist" } as const;
export const rankerVersion = "encore-personal-v2.1";

export function markForShow(marks: Personal["marks"], show: Show) {
  const candidates = [show.id, ...(show.listings || []).map(item => item.id)];
  return candidates.map(id => marks[id]).filter(Boolean).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] as Mark | undefined;
}
export const defaultTaste: Taste = { market: "austin", genres: [], artists: [], venues: [] };
export const demoTaste: Taste = { ...defaultTaste, genres: ["Indie", "Alternative"], artists: [{ name: "Juniper Static", id: "demo:juniper" }] };
export const emptyPersonal = (demo = false): Personal => ({ taste: demo ? demoTaste : defaultTaste, marks: {} });

export function dateRange(market: MarketId, shortcut: "weekend" | "nextWeekend" | "month" = "month") {
  const now = DateTime.now().setZone(marketFor(market).zone).startOf("day");
  if (shortcut === "month") return { start: now.toISODate()!, end: now.plus({ days: 29 }).toISODate()! };
  const friday = now.minus({ days: now.weekday - 5 }).plus({ weeks: shortcut === "nextWeekend" ? 1 : 0 });
  return { start: (shortcut === "weekend" && now > friday ? now : friday).toISODate()!, end: friday.plus({ days: 2 }).toISODate()! };
}

export function defaultSearch(market: MarketId = "austin", demo = false): Search {
  return { market, ...dateRange(market), genres: [], radius: 25, demo };
}

export function safeUrl(input: unknown): string | undefined {
  if (typeof input !== "string") return;
  try {
    const url = new URL(input);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch { /* The provider omitted a usable link. */ }
}

export const normalize = (value: string) => value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
export const dateLabel = (date: string) => DateTime.fromISO(date).toFormat("ccc, MMM d");
export const localClock = (time: string) => DateTime.fromISO(time).toFormat("h:mm a");

export function showTime(show: Show) {
  return show.time ? DateTime.fromISO(`${show.date}T${show.time}`, { zone: show.zone }) : null;
}

export function priceLabel(show: Show) {
  const price = show.price;
  if (!price || (price.min == null && price.max == null)) return "Price unavailable";
  if (price.min === 0 && price.max === 0) return "Free admission";
  const money = new Intl.NumberFormat("en", { style: "currency", currency: price.currency, maximumFractionDigits: 2 });
  if (price.min == null) return `Up to ${money.format(price.max!)} ${price.currency}`;
  if (price.max == null) return `From ${money.format(price.min)} ${price.currency}`;
  return `${money.format(price.min)}${price.max !== price.min ? "–" + money.format(price.max) : ""} ${price.currency}`;
}

export function eligible(events: Show[], search: Search) {
  const currency = { US: "USD", CA: "CAD", GB: "GBP" }[marketFor(search.market).country];
  return events.filter(event => event.date >= search.start && event.date <= search.end
    && (!search.genres.length || event.genres.some(g => search.genres.includes(g)))
    && (!search.budget || (event.price?.currency === currency && event.price.min != null && event.price.min <= search.budget)));
}

function sameArtist(a: Artist, b: Artist) {
  return a.id && b.id && a.id.split(":")[0] === b.id.split(":")[0] ? a.id === b.id : normalize(a.name) === normalize(b.name);
}

type Evidence = { positive: number; negative: number; saves: number; maybes: number; attended: number };

function addEvidence(evidence: Map<string, Evidence>, key: string, mark: Mark, decay: number) {
  const tally = evidence.get(key) ?? { positive: 0, negative: 0, saves: 0, maybes: 0, attended: 0 };
  tally.positive += decay * ((mark.attendedAt ? 1.5 : 0) + (mark.action === "save" ? 1 : mark.action === "maybe" ? 0.25 : 0));
  tally.negative += mark.action === "hide" ? decay : 0;
  tally.saves += Number(mark.action === "save");
  tally.maybes += Number(mark.action === "maybe");
  tally.attended += Number(Boolean(mark.attendedAt));
  evidence.set(key, tally);
}

function evidenceText(evidence: Evidence, kind: string) {
  const counts = [
    evidence.saves && `${evidence.saves} saved`,
    evidence.attended && `${evidence.attended} attended`,
    !evidence.saves && !evidence.attended && evidence.maybes && `${evidence.maybes} on your Maybe list`,
  ].filter(Boolean);
  return counts.length ? kind + " · " + counts.join(", ") : kind;
}

export function rank(events: Show[], personal: Personal, search: Search): Ranked[] {
  const { taste, marks } = personal;
  const anchor = Date.parse(search.start || events[0]?.date || "");
  const feedback = Object.values(marks);
  return events.map(event => {
    const signals: { score: number; reason: string }[] = [];
    const added = event.artists.find(artist => taste.artists.some(pref => sameArtist(pref, artist)));
    if (added) signals.push({ score: 26, reason: `You added ${added.name} to your favorite artists.` });
    const explicit = event.genres.filter(g => search.genres.includes(g));
    const preferred = event.genres.filter(g => taste.genres.includes(g));
    if (explicit.length) signals.push({ score: 6 + Math.min(2, explicit.length - 1), reason: `Matches your search for ${explicit.join(" and ")}.` });
    if (preferred.length) signals.push({ score: 10 + Math.min(3, preferred.length - 1), reason: `You picked ${preferred.join(" and ")} as a favorite genre.` });
    if (taste.venues.some(v => normalize(v) === normalize(event.venue))) signals.push({ score: 8, reason: `${event.venue} is one of your favorite venues.` });

    const artists = new Map<string, Evidence>();
    const genre = new Map<string, Evidence>();
    const venues = new Map<string, Evidence>();
    for (const mark of feedback) {
      if (mark.event.id === event.id || event.listings?.some(item => item.id === mark.event.id) || (!mark.action && !mark.attendedAt)) continue;
      const age = Math.max(0, (anchor - Date.parse(mark.updatedAt)) / 86400000);
      const decay = Number.isFinite(age) ? 0.35 + 0.65 * Math.exp(-age / 150) : 1;
      if (mark.action === "hide" && ["wrong-date", "too-expensive", "too-far"].includes(mark.reason || "")) continue;
      const shared = event.artists.find(a => mark.event.artists.some(b => sameArtist(a, b)));
      if (shared) addEvidence(artists, shared.name, mark, decay);
      if (mark.action === "hide" && mark.reason === "artist") continue;
      for (const label of event.genres) {
        if (label !== "Other" && mark.event.genres.includes(label)) addEvidence(genre, label, mark, decay);
      }
      if (event.venue && normalize(event.venue) === normalize(mark.event.venue) && normalize(event.city) === normalize(mark.event.city)) {
        addEvidence(venues, event.venue, mark, decay);
      }
    }
    const bestArtist = [...artists].map(([name, tally]) => ({ name, tally, value: 16 * Math.tanh((tally.positive - 1.25 * tally.negative) / 1.3) }))
      .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0];
    if (bestArtist && Math.abs(bestArtist.value) >= 0.25) {
      const { name, tally, value } = bestArtist;
      signals.push({ score: value, reason: value > 0 ? evidenceText(tally, `You've shown interest in ${name}`) : `You passed on past shows with ${name}.` });
    }
    const genreSignals = [...genre].map(([name, tally]) => ({
      name, tally, value: 10 * (tally.positive - 1.10 * tally.negative) / (tally.positive + tally.negative + 3),
    }));
    const strongestGenre = genreSignals.sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0];
    if (strongestGenre && Math.abs(strongestGenre.value) >= 0.25) {
      const { name, tally, value } = strongestGenre;
      signals.push({ score: value, reason: value > 0 ? evidenceText(tally, `Your Encore feedback favors ${name}`) : `Your feedback has been less positive for ${name} shows.` });
    }
    const venueTally = venues.get(event.venue);
    if (venueTally && venueTally.positive > 0 && venueTally.positive > venueTally.negative) {
      const score = 4 * (venueTally.positive - venueTally.negative) / (venueTally.positive + venueTally.negative + 2);
      signals.push({ score, reason: evidenceText(venueTally, `You’ve shown interest in concerts at ${event.venue}`) });
    }
    signals.sort((a, b) => b.score - a.score);
    const reasons = signals.filter(s => s.score > 0).slice(0, 3).map(s => s.reason);
    if (!reasons.length) reasons.push(signals.find(s => s.score < 0)?.reason || "Listed near your selected city on these dates.");
    const score = signals.reduce((sum, s) => sum + s.score, 0) - (["canceled", "postponed"].includes(event.status) ? 100 : 0);
    return { ...event, score, reasons };
  }).sort((a, b) => b.score - a.score || a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

export function featured(events: Ranked[], varied = true) {
  const artists = new Set<string>();
  const available = events.filter(event => {
    if (["canceled", "postponed"].includes(event.status)) return false;
    const key = normalize(event.artists[0]?.name || event.title);
    if (artists.has(key)) return false;
    artists.add(key);
    return true;
  });
  if (!varied || available.length <= 1) return available.slice(0, 3);
  const picks = [available[0]];
  const used = new Set(picks.flatMap(e => e.genres.slice(0, 1)));
  for (const event of available.slice(1)) {
    const genre = event.genres[0];
    if (!genre || genre === "Other" || used.has(genre) || event.score < (available[0]?.score ?? 0) - 6) continue;
    used.add(genre);
    picks.push(event);
    if (picks.length === 3) return picks;
  }
  return [...picks, ...available.filter(e => !picks.includes(e))].slice(0, 3);
}

export function providerGenres(values: string[]): Genre[] {
  const patterns: [Genre, RegExp][] = [
    ["Indie", /\bindie\b/], ["Alternative", /alternative/], ["Rock", /\brock\b|punk/], ["Pop", /\bpop\b/],
    ["Country", /country|bluegrass|americana/], ["Folk", /folk|singer.songwriter/], ["Hip-Hop", /hip.hop|\brap\b/],
    ["Electronic", /electronic|dance|house|techno/], ["R&B", /r&b|soul|funk/], ["Jazz", /jazz/], ["Latin", /latin|reggaeton/],
    ["Metal", /metal/], ["Classical", /classical|opera/], ["Blues", /blues/],
  ];
  const matched = patterns.filter(([, pattern]) => values.some(value => pattern.test(normalize(value)))).map(([genre]) => genre);
  return matched.length ? matched : ["Other"];
}

