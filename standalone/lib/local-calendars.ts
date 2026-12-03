import { load, type Cheerio, type CheerioAPI } from "cheerio";
import { DateTime } from "luxon";
import { z } from "zod";
import { safeUrl, type Search, type Show } from "./domain";

const zone = "America/Chicago";
const ant = "https://antonesnightclub.com";
const moh = "https://mohawkaustin.rockhousepartners.com";
const sax = "https://thesaxonpub.com/wp-json/tribe/events/v1/events";
const slug = /^[a-z0-9-]{1,130}$/;
const locations = {
  antones: { venue: "Antone's Nightclub", address: "305 E 5th St", location: { lat: 30.2656, lng: -97.7402 } },
  mohawk: { venue: "Mohawk", address: "912 Red River St", location: { lat: 30.2706, lng: -97.7365 } },
  saxon: { venue: "The Saxon Pub", address: "1320 S Lamar Blvd", location: { lat: 30.2537, lng: -97.7625 } },
};
type Venue = keyof typeof locations;
function localShow(venue: Venue, key: string, title: string, date: string, tickets: string): Show {
  return { id: `atx:${venue}:${key}`, source: "Venue calendar", title, date, tickets, artists: [], genres: ["Other"],
    ...locations[venue], zone, city: "Austin", region: "TX", country: "US", status: "listed" };
}
async function get(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(4000), next: { revalidate: 1800 } });
  if (!response.ok) throw new Error("Venue calendar unavailable");
  return response;
}
function clock(value: string) {
  const text = value.trim().toUpperCase().replace(/\s/g, "");
  const dt = DateTime.fromFormat(text, text.includes(":") ? "h:mma" : "ha", { zone, locale: "en-US" });
  return dt.isValid ? dt.toFormat("HH:mm:ss") : undefined;
}
function antoneSets($: CheerioAPI, key: string, element: Cheerio<import("domhandler").AnyNode> = $.root()): Show[] {
  const date = DateTime.fromFormat(element.find(".tw-event-date").first().text().trim(), "MMMM d, yyyy", { zone, locale: "en-US" }).toISODate();
  const title = element.find(".tw-name").first().text().trim();
  if (!date || !title || !slug.test(key)) return [];
  const event = localShow("antones", key, title, date, ant + "/tm-event/" + key + "/");
  event.time = clock(element.find(".tw-event-time").first().text());
  event.doors = clock(element.find(".tw-event-door-time").first().text());
  event.age = element.find(".tw-age-restriction").first().text().trim() || undefined;
  event.providerTicket = safeUrl(element.find(".tw-buy-tix-btn").first().attr("href"));
  const text = element.find(".event-description, .tw-description").text();
  const sets = text.match(/two showtimes:\s*(\d{1,2}:\d{2}\s*[ap]m)\s+and\s+(\d{1,2}:\d{2}\s*[ap]m)/i);
  const second = sets && clock(sets[2]);
  if (!second || !sets || clock(sets[1]) !== event.time || second === event.time) return [event];
  return [event, { ...event, id: event.id + ":" + second.slice(0, 5).replace(":", ""), time: second, doors: undefined }];
}
async function antones() {
  const $ = load(await (await get(ant + "/")).text());
  const rows = $(".tw-event-item").toArray();
  if (!rows.length) throw new Error("Antone’s calendar format unavailable");
  return rows.flatMap(row => {
    const key = $(row).find(".tw-name a").attr("href")?.match(/^https:\/\/antonesnightclub\.com\/tm-event\/([a-z0-9-]+)\/$/)?.[1];
    return key ? antoneSets($, key, $(row)) : [];
  });
}
async function mohawkEvent(key: string) {
  if (!slug.test(key)) return;
  const url = moh + "/event/" + key + "/mohawk/";
  const $ = load(await (await get(url)).text());
  if ($(".singleEventDetails .eventsVenueSpan").first().text().trim().toLowerCase() !== "mohawk") return;
  const calendar = safeUrl($("a[title='Add to Google Calendar']").attr("href"));
  const stamp = calendar && new URL(calendar).searchParams.get("dates")?.slice(0, 8);
  const date = stamp && DateTime.fromFormat(stamp, "yyyyMMdd", { zone }).toISODate();
  const title = $(".singleEventDetails h1").first().text().trim();
  if (!date || !title) return;
  const event = localShow("mohawk", key, title, date, url);
  event.time = clock($(".singleEventDetails .rhp-event__time-text--list").first().text());
  event.age = $(".singleEventDetails .rhp-event__age-restriction--list").first().text().replace(/^\s*\/\s*/, "").trim() || undefined;
  event.providerTicket = safeUrl($(".singleEventDetails .rhp-event-cta a").first().attr("href"));
  return event;
}
async function mohawk() {
  const $ = load(await (await get(moh + "/events-at-mohawkaustin/")).text());
  if (!$(".rhpSingleEvent").length) throw new Error("Mohawk calendar format unavailable");
  const keys = $(".rhpSingleEvent #eventTitle").toArray().flatMap(el => $(el).attr("href")?.match(/\/event\/([a-z0-9-]+)\/mohawk\/$/)?.[1] || []);
  const rows = await Promise.allSettled([...new Set(keys)].slice(0, 8).map(mohawkEvent));
  return { events: rows.flatMap(row => row.status === "fulfilled" && row.value ? row.value : []), partial: rows.some(row => row.status === "rejected") };
}
const saxonRow = z.object({ id: z.number().int(), title: z.string(), start_date: z.string(), url: z.url(), cost: z.string().optional(), description: z.string().optional(),
  all_day: z.boolean().optional(), venue: z.object({ address: z.string(), city: z.string() }) });
function saxonEvent(raw: unknown) {
  const row = saxonRow.safeParse(raw);
  if (!row.success) return;
  const e = row.data;
  if (e.venue.city.toLowerCase() !== "austin" || !/1320 s(?:outh)?\.? lamar/i.test(e.venue.address) || !e.url.startsWith("https://thesaxonpub.com/event/")) return;
  const dt = DateTime.fromSQL(e.start_date, { zone });
  if (!dt.isValid) return;
  const event = localShow("saxon", String(e.id), load(e.title).text().trim(), dt.toISODate()!, e.url);
  if (!e.all_day) event.time = dt.toFormat("HH:mm:ss");
  const price = load(e.cost || "").text().trim().match(/^\$(\d+(?:\.\d{1,2})?)$/);
  if (price) event.price = { min: Number(price[1]), currency: "USD", source: "Venue calendar" };
  else if (/^free show[;.!\s]/i.test(load(e.description || "").text().trim())) event.price = { min: 0, max: 0, currency: "USD", source: "Venue calendar" };
  return event;
}
async function saxon(search: Search) {
  const params = new URLSearchParams({ start_date: search.start, end_date: search.end + " 23:59:59", per_page: "50" });
  const pageSchema = z.object({ events: z.array(z.unknown()), total_pages: z.number() });
  const page = async (n: number) => pageSchema.parse(await (await get(sax + "?" + params + "&page=" + n)).json());
  const first = await page(1);
  const more = await Promise.allSettled(Array.from({ length: Math.min(2, Math.max(0, first.total_pages - 1)) }, (_, i) => page(i + 2)));
  const rows = [...first.events, ...more.flatMap(r => r.status === "fulfilled" ? r.value.events : [])];
  return { events: rows.flatMap(e => saxonEvent(e) || []), partial: first.total_pages > 3 || more.some(r => r.status === "rejected") };
}
export async function localEvent(id: string) {
  const [, venue, key, set] = id.match(/^atx:(antones|mohawk|saxon):([a-z0-9-]{1,130})(?::(\d{4}))?$/) || [];
  if (set && venue !== "antones") return;
  if (venue === "saxon" && /^\d+$/.test(key)) return saxonEvent(await (await get(sax + "/" + key)).json());
  if (venue === "mohawk") return mohawkEvent(key);
  if (venue === "antones") return antoneSets(load(await (await get(ant + "/tm-event/" + key + "/")).text()), key).find(show => show.id === id);
}
export async function localCalendar(search: Search) {
  // All three venues are within the minimum supported Austin radius of five miles.
  const sources = ["Antone’s", "Mohawk", "The Saxon Pub"];
  const rows = await Promise.allSettled([antones().then(events => ({ events, partial: false })), mohawk(), saxon(search)]);
  return { events: rows.flatMap(r => r.status === "fulfilled" ? r.value.events : []),
    unavailable: rows.flatMap((r, i) => r.status === "rejected" ? sources[i] : []),
    partial: rows.some(r => r.status === "rejected" || r.value.partial) };
}
