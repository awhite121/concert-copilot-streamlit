import { DateTime } from "luxon";
import { z } from "zod";
import { eligible, marketFor, safeUrl, normalize, providerGenres, type Search, type Show, type Artist } from "./domain";
import { localCalendar, localEvent } from "./local-calendars";
import { demoCatalog } from "./demo";

export class ServiceError extends Error {
  constructor(message: string, readonly status = 503) { super(message); }
}
const named = z.object({ name: z.string().optional() }).optional();
const classification = z.object({ genre: named, subGenre: named });
const providerImage = z.object({ url: z.string(), ratio: z.string().optional(), width: z.number().optional(), fallback: z.boolean().optional() });
const rankImages = (images: z.infer<typeof providerImage>[]) => images
  .filter(i => !i.fallback)
  .sort((a, b) => {
    const distance = (image: typeof a) => Math.abs((image.width || 600) - 900) + (image.ratio === "16_9" ? 0 : 150);
    return distance(a) - distance(b);
  }).flatMap(i => safeUrl(i.url) || []);
export function photos(...sets: (string | undefined)[][]) {
  const distinct = new Map<string, string>();
  for (const image of sets.flat()) {
    if (!image) continue;
    const sized = image.match(/^https:\/\/(?:[a-z0-9-]+\.)*ticketm\.net\/dam\/[^/]+\/[^/]+\/([a-f0-9-]{36})_[^/]+$/i);
    const identity = sized ? "tm-image:" + sized[1].toLowerCase() : image;
    if (!distinct.has(identity)) distinct.set(identity, image);
    if (distinct.size === 5) break;
  }
  return [...distinct.values()];
}
const artistSchema = z.object({ name: z.string(), id: z.string().optional(), images: z.array(providerImage).nullish(), externalLinks: z.record(z.string(), z.array(z.object({ url: z.string().optional() }))).optional() });
const providerEvent = z.object({
  id: z.string(), name: z.string(), url: z.string().optional(), info: z.string().optional(), pleaseNote: z.string().optional(),
  dates: z.object({
    start: z.object({ localDate: z.iso.date(), localTime: z.string().optional(), dateTBA: z.boolean().optional(), dateTBD: z.boolean().optional(), timeTBA: z.boolean().optional(), noSpecificTime: z.boolean().optional() }),
    timezone: z.string().optional(), status: z.object({ code: z.string().optional() }).optional(),
    access: z.object({ startDateTime: z.string().optional(), startApproximate: z.boolean().optional() }).optional(),
  }),
  _embedded: z.object({
    attractions: z.array(artistSchema).optional(),
    venues: z.array(z.object({
      name: z.string().optional(), city: named, country: z.object({ countryCode: z.string().optional() }).optional(),
      state: z.object({ stateCode: z.string().optional() }).optional(), timezone: z.string().optional(),
      address: z.object({ line1: z.string().optional() }).optional(),
      location: z.object({ latitude: z.coerce.number(), longitude: z.coerce.number() }).optional(),
    })).optional(),
  }).optional(),
  classifications: z.array(classification).optional(),
  images: z.array(providerImage).optional(),
  priceRanges: z.array(z.object({ type: z.string().optional(), currency: z.string().regex(/^[A-Z]{3}$/), min: z.number().nonnegative().optional(), max: z.number().nonnegative().optional() })).optional(),
  sales: z.object({ presales: z.array(z.object({ name: z.string(), startDateTime: z.string().optional(), endDateTime: z.string().optional(), url: z.string().optional() })).optional() }).optional(),
});
const listing = z.object({ _embedded: z.object({ events: z.array(z.unknown()).optional() }).optional(), page: z.object({ totalPages: z.number() }).optional() });
const key = () => process.env.TICKETMASTER_API_KEY;

export function normalizeEvent(raw: unknown, market: Search["market"]): Show | undefined {
  const parsed = providerEvent.safeParse(raw);
  if (!parsed.success) return;
  const event = parsed.data;
  if (event.dates.start.dateTBA || event.dates.start.dateTBD) return;
  const area = marketFor(market);
  const venue = event._embedded?.venues?.[0];
  const zone = [venue?.timezone, event.dates.timezone, area.zone].find(z => z && DateTime.now().setZone(z).isValid)!;
  const attractions = event._embedded?.attractions || [];
  const tribute = /\btribut(e|es)\b|\btribute to\b|salute to/i.test(event.name);
  const artists = tribute ? [] : attractions.map(a => ({ name: a.name, id: a.id ? "tm:" + a.id : undefined }));
  const spotify = !tribute && attractions.length > 0
    ? attractions[0].externalLinks?.spotify?.map(item => safeUrl(item.url)).find(url => url && /^https:\/\/open\.spotify\.com\/artist\/[\w]+(?:\?|$)/.test(url))
    : undefined;
  const doors = event.dates.access?.startDateTime && !event.dates.access.startApproximate
    ? DateTime.fromISO(event.dates.access.startDateTime, { zone }).setZone(zone) : undefined;
  const artistImages = !tribute ? rankImages(attractions[0]?.images || []) : [];
  const images = photos(rankImages(event.images || []), artistImages);
  const price = event.priceRanges?.find(p => p.type === "standard") ?? event.priceRanges?.[0];
  return {
    id: "tm:" + event.id, title: event.name, artists, venue: venue?.name || "Venue to be announced",
    city: venue?.city?.name || area.city, region: venue?.state?.stateCode || area.region, country: venue?.country?.countryCode || area.country,
    date: event.dates.start.localDate,
    time: event.dates.start.noSpecificTime || event.dates.start.timeTBA ? undefined : event.dates.start.localTime,
    doors: doors?.isValid ? doors.toISO()! : undefined, zone, status: event.dates.status?.code || "unknown",
    genres: providerGenres(event.classifications?.flatMap(c => [c.genre?.name || "", c.subGenre?.name || ""]) || []),
    source: "Ticketmaster", address: venue?.address?.line1,
    location: venue?.location ? { lat: venue.location.latitude, lng: venue.location.longitude } : undefined,
    image: images[0], images, artistImages: photos(artistImages), description: (event.info || event.pleaseNote)?.slice(0, 1000), tickets: safeUrl(event.url), spotify,
    price: price ? { min: price.min, max: price.max, currency: price.currency, source: "Ticketmaster" } : undefined,
    presale: event.sales?.presales?.filter(p => p.startDateTime || p.endDateTime || safeUrl(p.url)).slice(0, 4)
      .map(p => ({ name: p.name, start: p.startDateTime, end: p.endDateTime, url: safeUrl(p.url) })),
  };
}

const alphabet = "0123456789bcdefghjkmnpqrstuvwxyz";
function geohash(lat: number, lng: number) {
  const bounds = [[-180, 180], [-90, 90]];
  let hash = "", value = 0;
  for (let i = 0; i < 35; i++) {
    const range = bounds[i % 2];
    const mid = (range[0] + range[1]) / 2;
    const high = (i % 2 ? lat : lng) >= mid;
    range[high ? 0 : 1] = mid;
    value = (value << 1) | Number(high);
    if (i % 5 === 4) { hash += alphabet[value]; value = 0; }
  }
  return hash;
}

async function ticketmaster(endpoint: string, params: Record<string, string>, ttl = 120) {
  const apiKey = key();
  if (!apiKey) throw new ServiceError("Live Ticketmaster search is unavailable until the server is configured. You can try the demo.");
  const url = new URL(`https://app.ticketmaster.com/discovery/v2/${endpoint}.json`);
  url.search = new URLSearchParams({ ...params, apikey: apiKey }).toString();
  const start = Date.now();
  let status: number | string = "network";
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5500), next: { revalidate: ttl } });
    status = response.status;
    if (!response.ok) throw new Error("provider error");
    return await response.json() as unknown;
  } catch {
    throw new ServiceError(status === 404 ? "Ticketmaster could not find that listing." : "Ticketmaster did not respond successfully. Please try again.", status === 404 ? 404 : 502);
  } finally {
    console.info("encore.provider", { provider: "ticketmaster", status, ms: Date.now() - start });
  }
}

async function remainingPages<T>(start: number, end: number, load: (page: number) => Promise<T>) {
  const pages: T[] = [];
  let partial = false;
  for (let page = start; page <= end; page += 2) {
    const batch = Array.from({ length: Math.min(2, end - page + 1) }, (_, offset) => load(page + offset));
    for (const result of await Promise.allSettled(batch)) {
      if (result.status === "fulfilled") pages.push(result.value);
      else partial = true;
    }
  }
  return { pages, partial };
}

async function ticketmasterCatalog(search: Search): Promise<ProviderCatalog> {
  const m = marketFor(search.market);
  const params = {
    geoPoint: geohash(m.lat, m.lng), radius: String(search.radius), unit: "miles", countryCode: m.country,
    segmentName: "Music", localStartDateTime: `${search.start}T00:00:00,${search.end}T23:59:59`,
    includeTBA: "no", includeTBD: "no", size: "100", sort: "date,asc",
  };
  const load = async (page: number) => listing.parse(await ticketmaster("events", { ...params, page: String(page) }));
  const first = await load(0);
  const total = first.page?.totalPages ?? 1;
  if (total > 10 && search.start < search.end) {
    const start = DateTime.fromISO(search.start, { zone: "utc" });
    const days = DateTime.fromISO(search.end, { zone: "utc" }).diff(start, "days").days;
    const mid = start.plus({ days: Math.floor(days / 2) });
    const ranges = [{ ...search, end: mid.toISODate()! }, { ...search, start: mid.plus({ days: 1 }).toISODate()! }];
    const results = await remainingPages(0, 1, i => ticketmasterCatalog(ranges[i]));
    return { events: results.pages.flatMap(p => p.events), partial: results.partial || results.pages.some(p => p.partial) };
  }
  const extra = await remainingPages(1, Math.min(10, total) - 1, load);
  const partial = extra.partial || total > 10;
  const sources = [first, ...extra.pages];
  const events = new Map<string, Show>();
  const known = new Set<string>();
  for (const page of sources) {
    for (const raw of page._embedded?.events || []) {
      const show = normalizeEvent(raw, search.market);
      if (!show) continue;
      const identity = show.time && show.artists[0]?.id
        ? [show.artists[0].id, normalize(show.title), normalize(show.venue), normalize(show.city), show.date, show.time].join("|")
        : show.id;
      if (known.has(identity)) continue;
      known.add(identity);
      events.set(show.id, show);
    }
  }
  return { events: [...events.values()], partial };
}

export async function eventDetails(id: string, market: Search["market"], demo: boolean): Promise<Show | undefined> {
  if (demo) return demoCatalog(market).find(e => e.id === id);
  if (id.startsWith("atx:")) return localEvent(id);
  if (/^legacy:sg_\d+$/.test(id)) return seatGeekEvent(await catalogJson("SeatGeek", "events/" + id.slice(10)), market);
  if (/^sk:\d+$/.test(id)) {
    const raw = songkickEnvelope.parse(await catalogJson("Songkick", "events/" + id.slice(3) + ".json"));
    return songkickEvent(raw.resultsPage.results?.event, market);
  }
  if (!id.startsWith("tm:") || !/^tm:[\w-]{1,100}$/.test(id)) return;
  return normalizeEvent(await ticketmaster("events/" + id.slice(3), {}), market);
}

export async function artistSearch(keyword: string): Promise<Artist[]> {
  const raw = await ticketmaster("attractions", { keyword, segmentName: "Music", size: "8" });
  const result = z.object({ _embedded: z.object({ attractions: z.array(artistSchema) }).optional() }).parse(raw);
  return result._embedded?.attractions.map(a => ({ name: a.name, id: a.id ? "tm:" + a.id : undefined })) || [];
}

const seatGeekSchema = z.object({
  id: z.number().int(), title: z.string(), datetime_local: z.string(), datetime_tbd: z.boolean().optional(),
  date_tbd: z.boolean().optional(), time_tbd: z.boolean().optional(), status: z.string().nullable().optional(),
  url: z.string().optional(), currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  venue: z.object({
    name: z.string(), city: z.string(), state: z.string().nullable().optional(), country: z.string().optional(),
    timezone: z.string().nullable().optional(), address: z.string().nullable().optional(),
    location: z.object({ lat: z.number(), lon: z.number() }).nullable().optional(),
  }),
  performers: z.array(z.object({ id: z.number().optional(), name: z.string(), image: z.string().nullable().optional(), images: z.record(z.string(), z.unknown()).nullish(), primary: z.boolean().optional(), genres: z.array(named).optional() })).optional(),
  taxonomies: z.array(named).optional(),
  stats: z.object({ lowest_price: z.number().nonnegative().nullable().optional(), highest_price: z.number().nonnegative().nullable().optional() }).nullable().optional(),
});
const songkickEnvelope = z.object({ resultsPage: z.object({
  totalEntries: z.number().optional(), perPage: z.number().optional(),
  results: z.object({ event: z.unknown().optional(), location: z.array(z.object({
    city: z.object({ displayName: z.string(), state: z.object({ displayName: z.string() }).optional(), country: z.object({ displayName: z.string().optional(), name: z.string().optional() }).optional() }).optional(),
    metroArea: z.object({ id: z.number(), displayName: z.string(), state: z.object({ displayName: z.string() }).optional(), country: z.object({ displayName: z.string().optional(), name: z.string().optional() }).optional() }),
  })).optional() }).optional(),
}) });
const songkickSchema = z.object({
  id: z.number().int(), displayName: z.string(), uri: z.string().optional(), status: z.string().optional(),
  start: z.object({ date: z.iso.date(), time: z.string().nullable().optional(), datetime: z.string().nullable().optional() }),
  venue: z.object({ displayName: z.string(), lat: z.number().nullable().optional(), lng: z.number().nullable().optional() }).optional(),
  location: z.object({ city: z.string().optional() }).optional(),
  performance: z.array(z.object({ billing: z.string().optional(), artist: z.object({ id: z.number().optional(), displayName: z.string() }) })).optional(),
});
type CatalogProvider = "Ticketmaster" | "SeatGeek" | "Songkick";
type ProviderCatalog = { events: Show[]; partial: boolean };
const feedKey = { SeatGeek: () => process.env.SEATGEEK_CLIENT_ID, Songkick: () => process.env.SONGKICK_API_KEY };
export const activeCatalogProviders = () => [
  ...(key() ? ["Ticketmaster"] : []),
  ...(feedKey.SeatGeek() ? ["SeatGeek"] : []),
  ...(feedKey.Songkick() ? ["Songkick"] : []),
] as CatalogProvider[];

async function catalogJson(provider: Exclude<CatalogProvider, "Ticketmaster">, path: string, params: Record<string, string> = {}) {
  const apiKey = feedKey[provider]();
  if (!apiKey) throw new ServiceError(provider + " is not configured.");
  const seatGeek = provider === "SeatGeek";
  const url = new URL(path, seatGeek ? "https://api.seatgeek.com/2/" : "https://api.songkick.com/api/3.0/");
  const secret = seatGeek ? process.env.SEATGEEK_CLIENT_SECRET : undefined;
  url.search = new URLSearchParams({ ...params, ...(seatGeek ? { client_id: apiKey } : { apikey: apiKey }) }).toString();
  const started = Date.now();
  let status: number | string = "network";
  try {
    const response = await fetch(url, { next: { revalidate: 120 }, signal: AbortSignal.timeout(5000),
      headers: secret ? { Authorization: "Basic " + Buffer.from(apiKey + ":" + secret).toString("base64") } : undefined });
    status = response.status;
    if (!response.ok) throw new Error("provider error");
    return await response.json() as unknown;
  } catch {
    throw new ServiceError(provider + " did not return a usable response.", status === 404 ? 404 : 502);
  } finally { console.info("encore.provider", { provider, status, ms: Date.now() - started }); }
}
function marketBounds(search: Search) {
  const zone = marketFor(search.market).zone;
  return { start: DateTime.fromISO(search.start, { zone }), end: DateTime.fromISO(search.end, { zone }).plus({ days: 1 }) };
}
function withinRadius(location: Show["location"], search: Search) {
  if (!location) return false;
  const market = marketFor(search.market);
  const rad = Math.PI / 180;
  const lat = (location.lat - market.lat) * rad;
  const lng = (location.lng - market.lng) * rad;
  const a = Math.sin(lat / 2) ** 2 + Math.cos(market.lat * rad) * Math.cos(location.lat * rad) * Math.sin(lng / 2) ** 2;
  return 2 * 3959 * Math.asin(Math.sqrt(Math.min(1, a))) <= search.radius;
}
function normalizeStatus(status?: string | null) {
  const value = status?.toLowerCase();
  return value === "cancelled" ? "canceled" : value || "unknown";
}
function seatGeekEvent(raw: unknown, market: Search["market"]): Show | undefined {
  const parsed = seatGeekSchema.safeParse(raw);
  if (!parsed.success) return;
  const event = parsed.data;
  const m = marketFor(market);
  const v = event.venue;
  const date = event.datetime_local.slice(0, 10);
  if (event.date_tbd || !z.iso.date().safeParse(date).success) return;
  const zone = v.timezone && DateTime.now().setZone(v.timezone).isValid ? v.timezone : m.zone;
  const performers = [...(event.performers || [])].sort((a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)));
  const artists = /\btribut(e|es)\b|salute to/i.test(event.title) ? [] : performers.map(p => ({ name: p.name, id: p.id ? "sg:" + p.id : undefined }));
  const tags = [...(event.taxonomies || []), ...performers.slice(0, 1).flatMap(p => p.genres || [])];
  const country = v.country || m.country;
  const currency = event.currency || (country === "US" ? "USD" : undefined);
  const min = event.stats?.lowest_price ?? undefined;
  const max = event.stats?.highest_price ?? undefined;
  const leadImages = performers[0]?.images;
  const image = safeUrl(performers[0]?.image) || ["huge", "ipad_event_modal", "medium"].flatMap(size => safeUrl(leadImages?.[size]) || [])[0];
  // Keep the identifier already used for imported SeatGeek history.
  return {
    id: "legacy:sg_" + event.id, source: "SeatGeek", title: event.title, artists, venue: v.name, city: v.city, region: v.state || m.region, country, zone,
    date, time: event.datetime_tbd || event.time_tbd ? undefined : event.datetime_local.slice(11, 19) || undefined,
    status: normalizeStatus(event.status), address: v.address || undefined,
    location: v.location ? { lat: v.location.lat, lng: v.location.lon } : undefined,
    genres: providerGenres(tags.map(t => (t?.name || "").replace(/_/g, " "))),
    tickets: safeUrl(event.url), image, images: photos([image]),
    price: currency && (min != null || max != null) ? { currency, min, max, source: "SeatGeek" } : undefined,
  };
}
async function seatGeekCatalog(search: Search): Promise<ProviderCatalog> {
  const market = marketFor(search.market);
  const limits = marketBounds(search);
  const params = {
    type: "concert", lat: String(market.lat), lon: String(market.lng), range: search.radius + "mi", sort: "datetime_local.asc", per_page: "100",
    "datetime_utc.gte": limits.start.toUTC().toFormat("yyyy-MM-dd'T'HH:mm:ss"),
    "datetime_utc.lt": limits.end.toUTC().toFormat("yyyy-MM-dd'T'HH:mm:ss"),
  };
  const schema = z.object({ events: z.array(z.unknown()), meta: z.object({ total: z.number() }).optional() });
  const load = async (page: number) => schema.parse(await catalogJson("SeatGeek", "events", { ...params, page: String(page) }));
  const first = await load(1);
  const total = first.meta?.total || first.events.length;
  const extra = await remainingPages(2, Math.ceil(total / 100), load);
  return { events: [first, ...extra.pages].flatMap(page => page.events).map(raw => seatGeekEvent(raw, search.market)).filter(e => e !== undefined),
    partial: extra.partial };
}
const songkickStates: Partial<Record<Search["market"], string>> = {
  austin: "Texas", dallas: "Texas", houston: "Texas", "san-antonio": "Texas", chicago: "Illinois", nashville: "Tennessee",
  "new-york": "New York", "los-angeles": "California", "portland-or": "Oregon", "portland-me": "Maine", toronto: "Ontario",
  phoenix: "Arizona", denver: "Colorado", miami: "Florida", atlanta: "Georgia", boston: "Massachusetts",
  "kansas-city": "Missouri", charlotte: "North Carolina", raleigh: "North Carolina", "las-vegas": "Nevada",
  philadelphia: "Pennsylvania", charleston: "South Carolina", seattle: "Washington",
};
function songkickEvent(raw: unknown, market: Search["market"]): Show | undefined {
  const parsed = songkickSchema.safeParse(raw);
  if (!parsed.success) return;
  const e = parsed.data;
  const m = marketFor(market);
  const venue = e.venue;
  const appearances = [...(e.performance || [])].sort((a, b) => Number(b.billing === "headline") - Number(a.billing === "headline"));
  const artists = /\btribut(e|es)\b|salute to/i.test(e.displayName) ? [] : appearances.map(({ artist }) => ({ name: artist.displayName, id: artist.id ? "sk:" + artist.id : undefined }));
  return {
    id: "sk:" + e.id, source: "Songkick", title: e.displayName, artists, date: e.start.date, time: e.start.time || undefined,
    venue: venue?.displayName || "Venue to be announced", city: e.location?.city?.split(",")[0] || m.city, region: m.region,
    country: m.country, zone: m.zone, genres: ["Other"], status: normalizeStatus(e.status),
    location: venue?.lat != null && venue.lng != null ? { lat: venue.lat, lng: venue.lng } : undefined, tickets: safeUrl(e.uri),
  };
}
async function songkickCatalog(search: Search): Promise<ProviderCatalog> {
  const m = marketFor(search.market);
  const locations = songkickEnvelope.parse(await catalogJson("Songkick", "search/locations.json", { query: m.city + ", " + m.region }));
  const location = locations.resultsPage.results?.location?.find(item => {
    const country = item.city?.country?.displayName || item.metroArea.country?.displayName || item.city?.country?.name || item.metroArea.country?.name;
    const state = item.city?.state?.displayName || item.metroArea.state?.displayName;
    const expectedCountry = { US: "US", CA: "Canada", GB: "UK" }[m.country];
    return normalize(item.city?.displayName || item.metroArea.displayName) === normalize(m.city)
      && country === expectedCountry && (!songkickStates[search.market] || state === songkickStates[search.market] || state === m.region);
  });
  if (!location) throw new ServiceError("Songkick did not identify this market.", 502);
  const load = async (page: number) => songkickEnvelope.parse(await catalogJson("Songkick", `metro_areas/${location.metroArea.id}/calendar.json`, { min_date: search.start, max_date: search.end, per_page: "50", page: String(page) }));
  const raw = await load(1);
  const extra = await remainingPages(2, Math.ceil((raw.resultsPage.totalEntries || 0) / 50), load);
  const rows = [raw, ...extra.pages].flatMap(p => p.resultsPage.results?.event || []);
  const events = rows.map(item => songkickEvent(item, search.market)).filter((e): e is Show => e !== undefined && (withinRadius(e.location, search) || !e.location && normalize(e.city) === normalize(m.city)));
  return { events, partial: extra.partial || (raw.resultsPage.totalEntries || 0) > rows.length };
}
const words = (value: string) => normalize(value).replace(/[’']/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function venueSlot(event: Show) {
  if (!event.time || event.venue === "Venue to be announced") return event.id;
  let venue = words(event.venue);
  if (normalize(event.city) === "austin") {
    if (["the mohawk austin", "mohawk austin", "the mohawk"].includes(venue)) venue = "mohawk";
    if (["antones", "antones nightclub"].includes(venue)) venue = "antones nightclub";
    if (["saxon pub", "the saxon pub"].includes(venue)) venue = "the saxon pub";
  }
  return [venue, words(event.city), event.region, event.country, event.date, event.time.slice(0, 5)].join("|");
}
function samePerformance(a: Show, b: Show) {
  if (a.id === b.id) return true;
  if (a.source === b.source) return false;
  if (a.providerTicket && a.providerTicket === b.tickets || b.providerTicket && b.providerTicket === a.tickets) return true;
  const title = (s: Show) => words(s.title).replace(/^the /, "");
  if (title(a) === title(b)) return true;
  const special = /\b(tribute|parking|vip|package|pass|upgrade|afterparty|after party|matinee|early show|late show|acoustic|soundcheck|indoor|outdoor)\b/i;
  if ([a,b].some(s => special.test(s.title))) return false;
  const lead = (s: Show) => words(s.artists[0]?.name || "").replace(/^the /, "");
  return Boolean(lead(a) && lead(a) === lead(b) && [a,b].every(s => (" " + title(s) + " ").includes(" " + lead(s) + " ")));
}

export function combinePerformances(items: Show[]) {
  const slots = new Map<string, Show[]>();
  for (const show of items) {
    if (show.source === "Legacy" || show.source === "Demo") continue;
    const slot = venueSlot(show);
    const group = slots.get(slot) || [];
    const matches = group.filter(prev => !prev.listings?.some(l => l.source === show.source) && samePerformance(prev, show));
    const listing = { id: show.id, source: show.source, url: show.tickets };
    if (matches.length === 1) {
      const prev = matches[0];
      prev.listings!.push(listing);
      prev.images = photos(prev.images || [prev.image], show.images || [show.image]);
      prev.image = prev.images[0];
      const billed = new Set(prev.artists.map(a => normalize(a.name)));
      prev.artists = [...prev.artists, ...show.artists.filter(a => !billed.has(normalize(a.name)))];
      prev.spotify ||= show.spotify;
      prev.age ||= show.age;
      prev.doors ||= show.doors;
      if (prev.genres[0] === "Other") prev.genres = show.genres;
      if (prev.price?.min == null && show.price?.min != null) prev.price = show.price;
    } else if (!group.some(s => s.id === show.id)) group.push({ ...show, listings: [listing] });
    slots.set(slot, group);
  }
  return [...slots.values()].flat();
}
const loadCatalog = { Ticketmaster: ticketmasterCatalog, SeatGeek: seatGeekCatalog, Songkick: songkickCatalog };
export async function catalog(search: Search) {
  if (search.demo) return { events: eligible(demoCatalog(search.market), search), partial: false, source: "Demo", unavailable: [] };
  const providers = activeCatalogProviders();
  const local = search.market === "austin";
  if (!providers.length && !local) throw new ServiceError("Live concert sources need to be connected. Try the demo while setup is in progress.");
  const [loaded, venues] = await Promise.all([
    Promise.allSettled(providers.map(provider => loadCatalog[provider](search))),
    local ? localCalendar(search) : undefined,
  ]);
  const rows: Show[] = [];
  const sources: string[] = [];
  const unavailable: string[] = [];
  let partial = false;
  for (const [index, outcome] of loaded.entries()) {
    const source = providers[index];
    if (outcome.status === "rejected") { unavailable.push(source); partial = true; continue; }
    sources.push(source);
    partial ||= outcome.value.partial;
    rows.push(...outcome.value.events);
  }
  if (venues) {
    if (venues.unavailable.length < 3) sources.push("Austin venue calendars");
    unavailable.push(...venues.unavailable);
    partial ||= venues.partial;
    rows.push(...venues.events);
  }
  if (!sources.length) throw new ServiceError("The live concert sources are temporarily unavailable. Try again shortly.", 502);
  const events = combinePerformances(rows);
  const artists = new Map<string, Show[]>();
  for (const item of events.values()) {
    const lead = item.artists[0];
    if (!lead?.id?.startsWith("tm:")) continue;
    const label = normalize(lead.name);
    const matched = artists.get(label) || [];
    matched.push(item);
    artists.set(label, matched);
  }
  const withMedia = events.map(item => {
    const lead = item.artists[0];
    const matched = lead && artists.get(normalize(lead.name));
    if (item.source !== "SeatGeek" || !matched || new Set(matched.map(m => m.artists[0]?.id)).size !== 1) return item;
    const related = matched.filter(m => m.artists.length === 1);
    const images = photos(item.images || [item.image], ...related.map(m => m.artistImages || []));
    return { ...item, image: images[0], images, spotify: item.spotify || related.find(m => m.spotify)?.spotify };
  });
  return { events: eligible(withMedia, search), partial, source: sources.join(" · "), unavailable };
}
