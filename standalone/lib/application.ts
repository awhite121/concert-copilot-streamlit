import { z } from "zod";
import { artistSearch, catalog, eventDetails, ServiceError } from "./catalog";
import { dateRange, marketFor, markets, genres, marketSchema, markForShow, rank, rankerVersion, searchSchema, type Search, type Show } from "./domain";
import { buildNightPlan, estimateTravel, findNearbyPlaces, plannerInput } from "./planner";
import { readAccount } from "./store";
import { demoCatalog } from "./demo";

export const eventInput = z.object({ id: z.string().min(1).max(200), market: marketSchema, demo: z.boolean().default(false) });
export const planRequest = plannerInput.extend(eventInput.shape);
type EventInput = z.infer<typeof eventInput>;

export async function findEvent(input: EventInput, owner?: string, refresh = false): Promise<Show> {
  const stored = !input.demo && owner ? (await readAccount(owner)).personal.marks[input.id]?.event : undefined;
  if (stored && !refresh) return stored;
  let event: Show | undefined;
  try { event = await eventDetails(input.id, input.market, input.demo); }
  catch (error) { if (!stored) throw error; }
  if (!event && !stored) throw new ServiceError("That show isn’t available in this catalog.", 404);
  return event || stored!;
}

export async function searchConcerts(search: Search, owner?: string, includeHidden = false) {
  const data = await catalog(search);
  const privateTaste = search.demo ? demoContext() : owner ? (await readAccount(owner)).personal : emptyPersonal();
  const events = includeHidden ? data.events : data.events.filter(show => markForShow(privateTaste.marks, show)?.action !== "hide");
  return { ...data, events: rank(events, privateTaste, search), version: rankerVersion };
}

import { emptyPersonal } from "./domain";
const demoContext = () => emptyPersonal(true);

export async function findArtists(keyword: string, demo: boolean) {
  if (!demo) return artistSearch(keyword);
  return [...new Map(demoCatalog("austin").flatMap(s => s.artists).map(a => [a.name, a])).values()]
    .filter(a => a.name.toLowerCase().includes(keyword.toLowerCase()));
}

export function searchOptions(market: Search["market"] = "austin") {
  return { markets: markets.map(({ id, city, region, country, zone }) => ({ id, city, region, country, zone })), genres,
    shortcuts: { thisWeekend: dateRange(market, "weekend"), nextWeekend: dateRange(market, "nextWeekend"), next30Days: dateRange(market) } };
}

export const comparisonSchema = z.object({
  cities: z.array(marketSchema).min(2).max(3),
  search: z.object({ start: z.iso.date(), end: z.iso.date(), genres: z.array(z.enum(genres)).default([]), budget: z.number().optional(), radius: z.number().default(25) }),
});
export async function compareCities(input: z.infer<typeof comparisonSchema>, owner: string | undefined, demo: boolean) {
  const cities = [...new Set(input.cities)];
  if (cities.length < 2) throw new ServiceError("Choose at least two different cities.", 400);
  if (input.search.budget && new Set(cities.map(id => marketFor(id).country)).size > 1) {
    throw new ServiceError("Use cities in the same country for a ticket-budget comparison, or remove the budget.", 400);
  }
  return Promise.all(cities.map(async market => {
    const area = marketFor(market);
    const parsed = searchSchema.parse({ ...input.search, demo, market });
    try {
      const result = await searchConcerts(parsed, owner);
      return { market, city: area.city, count: result.events.length, partial: result.partial, top: result.events.filter(s => !["canceled", "postponed"].includes(s.status)).slice(0, 3) };
    } catch (error) { return { market, city: area.city, error: error instanceof ServiceError ? error.message : "Search is unavailable." }; }
  }));
}

export async function savedShows(owner: string, demo: boolean) {
  if (demo) return [];
  return Object.values((await readAccount(owner)).personal.marks).filter(m => m.action === "save" || m.action === "maybe");
}

export async function explain(input: EventInput, owner: string, search: Search) {
  const show = await findEvent(input, owner);
  const personal = input.demo ? demoContext() : (await readAccount(owner)).personal;
  const [result] = rank([show], personal, search);
  return { event: result, version: rankerVersion };
}

export { buildNightPlan, estimateTravel, findNearbyPlaces };
