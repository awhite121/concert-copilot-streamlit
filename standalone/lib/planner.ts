import { DateTime } from "luxon";
import { z } from "zod";
import { eventWeather, yelpPlaces } from "./venue-context";
import { priceLabel, safeUrl, showTime, type Show } from "./domain";

export const plannerInput = z.object({
  start: z.string().trim().max(100).default(""),
  mode: z.enum(["walk", "drive", "transit", "rideshare"]).default("walk"),
  stop: z.enum(["dinner", "drinks", "coffee", "parking", "none"]).default("dinner"),
  budget: z.number().min(1).max(10000).optional(), ticketIncluded: z.boolean().default(false),
  buffer: z.number().int().min(0).max(120).default(20),
});
type Input = z.infer<typeof plannerInput>;
type Step = { time?: string; title: string; note?: string };
type Route = { minutes: number; meters?: number };
type Plan = { title: string; steps: Step[]; notes: string[]; directions?: string; alternative?: { title: string; steps: Step[]; directions?: string } };
const moment = z.object({ day: z.number().optional(), hour: z.number().optional(), minute: z.number().optional() });
const place = z.object({
  displayName: z.object({ text: z.string() }), formattedAddress: z.string(), googleMapsUri: z.string().optional(),
  regularOpeningHours: z.object({ periods: z.array(z.object({ open: moment, close: moment.optional() })).optional() }).optional(),
  priceLevel: z.string().optional(), source: z.enum(["Google Maps", "Yelp"]).default("Google Maps"), listing: z.string().optional(),
});
type Place = z.infer<typeof place>;
const venueAddress = (show: Show) => [show.venue, show.address, show.city, show.region, show.country].filter(Boolean).join(", ");
const travel = { walk: ["WALK", "walking"], drive: ["DRIVE", "driving"], rideshare: ["DRIVE", "driving"], transit: ["TRANSIT", "transit"] } as const;
const stopType = { dinner: "restaurant", drinks: "bar", coffee: "cafe", parking: "parking" } as const;
const dwell = { dinner: 65, drinks: 35, coffee: 25, parking: 10, none: 0 } as const;

function directions(destination: string, mode: Input["mode"], origin?: string, waypoint?: string) {
  const url = new URL("https://www.google.com/maps/dir/");
  url.search = new URLSearchParams({ api: "1", destination, travelmode: travel[mode][1], ...(origin ? { origin } : {}), ...(waypoint ? { waypoints: waypoint } : {}) }).toString();
  return url.href;
}

async function maps<T>(endpoint: string, fields: string, data: object, schema: z.ZodType<T>, name: string): Promise<T> {
  const start = Date.now();
  let status: number | string = "network";
  try {
    const response = await fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY!, "X-Goog-FieldMask": fields },
      body: JSON.stringify(data), cache: "no-store", signal: AbortSignal.timeout(4700),
    });
    status = response.status;
    if (!response.ok) throw new Error("maps unavailable");
    return schema.parse(await response.json());
  } finally {
    console.info("encore.provider", { provider: name, status, ms: Date.now() - start });
  }
}

export async function findNearbyPlaces(show: Show, stop: Exclude<Input["stop"], "none">): Promise<Place[]> {
  if (!show.location || show.source === "Demo") return [];
  const fallback = async () => (await yelpPlaces(show, stop)).map(p => ({
    source: "Yelp" as const, displayName: { text: p.name }, formattedAddress: p.address, priceLevel: p.price, listing: p.url,
  }));
  if (!process.env.GOOGLE_MAPS_API_KEY) return fallback();
  const response = await maps("https://places.googleapis.com/v1/places:searchNearby",
    "places.displayName,places.formattedAddress,places.googleMapsUri,places.regularOpeningHours,places.priceLevel",
    { includedTypes: [stopType[stop]], maxResultCount: 3, rankPreference: "DISTANCE",
      locationRestriction: { circle: { center: { latitude: show.location.lat, longitude: show.location.lng }, radius: 1100 } } },
    z.object({ places: z.array(place).optional() }), "google-places").catch(() => undefined);
  return response?.places?.length ? response.places : fallback();
}

export async function estimateTravel(origin: string, destination: string, mode: Input["mode"], arrival?: DateTime): Promise<Route | undefined> {
  if (!process.env.GOOGLE_MAPS_API_KEY) return;
  const result = await maps("https://routes.googleapis.com/directions/v2:computeRoutes", "routes.duration,routes.distanceMeters", {
    origin: { address: origin }, destination: { address: destination }, travelMode: travel[mode][0],
    ...(mode === "transit" && arrival && arrival > DateTime.now() ? { arrivalTime: arrival.toUTC().toISO() } : {}),
  }, z.object({ routes: z.array(z.object({ duration: z.string().optional(), distanceMeters: z.number().optional() })).optional() }), "google-routes");
  const route = result.routes?.[0];
  const seconds = route?.duration && /^\d+(?:\.\d+)?s$/.test(route.duration) ? Number(route.duration.slice(0, -1)) : undefined;
  return seconds == null ? undefined : { minutes: Math.ceil(seconds / 60), meters: route?.distanceMeters };
}

const weekLength = 7 * 24 * 60;
export function hoursAt(place: Place, start: DateTime, end: DateTime) {
  const periods = place.regularOpeningHours?.periods;
  if (!periods?.length) return "unknown";
  const weekMinute = (value: DateTime) => (value.weekday % 7) * 1440 + value.hour * 60 + value.minute;
  const startMinute = weekMinute(start);
  const endMinute = startMinute + end.diff(start, "minutes").minutes;
  const clockMinute = ({ day = 0, hour = 0, minute = 0 }: z.infer<typeof moment>) => day * 1440 + hour * 60 + minute;
  for (const period of periods) {
    const open = clockMinute(period.open);
    if (!period.close) {
      if (open === 0 && periods.length === 1) return "open";
      continue;
    }
    const close = clockMinute(period.close);
    const adjusted = close <= open ? close + weekLength : close;
    for (const shift of [-weekLength, 0, weekLength]) {
      if (open + shift <= startMinute && adjusted + shift >= endMinute) return "open";
    }
  }
  return periods.some(p => !p.close) ? "unknown" : "closed";
}

export async function buildNightPlan(show: Show, inputs: Input): Promise<Plan> {
  const time = showTime(show);
  const doors = show.doors ? DateTime.fromISO(show.doors.includes("T") ? show.doors : show.date + "T" + show.doors, { zone: show.zone }) : null;
  const anchor = doors?.isValid ? doors : time?.isValid ? time : null;
  const arrival = anchor?.minus({ minutes: inputs.buffer });
  const local = (date?: DateTime | null) => date?.toFormat("ccc h:mm a");
  const destination = venueAddress(show);
  const origin = inputs.start ? `${inputs.start}, ${show.city}, ${show.region}, ${show.country}` : undefined;
  const routeLink = show.source === "Demo" ? undefined : directions(destination, inputs.mode, origin);
  const notes: string[] = [`Times shown in ${show.zone}.`];
  const title = "Your night at " + show.venue;
  if (["canceled", "postponed"].includes(show.status)) return { title, steps: [], notes: [`The event is ${show.status}. Confirm a new schedule on the ticket listing before planning travel.`] };
  if (show.status === "rescheduled") notes.push("The event was rescheduled. Confirm the updated time on the official listing.");
  if (show.source === "Demo") notes.push("Demo event and venue. Live directions and place estimates are unavailable.");
  if (inputs.mode === "rideshare") notes.push("Driving estimates exclude rideshare pickup and fares.");
  if (inputs.budget) {
    const min = show.price?.min;
    notes.push(inputs.ticketIncluded && min == null ? "Ticket price is unknown, so the remaining budget can’t be confirmed."
      : inputs.ticketIncluded && min! > inputs.budget ? "The listed starting ticket price exceeds your budget."
      : inputs.ticketIncluded ? `Ticket price: ${priceLabel(show)}. Confirm your remaining budget after fees.` : "Your stop and transportation costs need separate confirmation.");
  }
  const core: Step[] = [{ title: `Arrive at ${show.venue}`, time: local(arrival), note: arrival ? `${inputs.buffer} min before ${doors?.isValid ? "doors" : "showtime"}` : "Arrival time depends on the venue’s schedule." }];
  if (doors?.isValid) core.push({ title: "Doors open", time: local(doors) });
  core.push({ title: show.title, time: local(time), note: !time ? "Showtime unavailable." : undefined });
  const forecast = arrival ? eventWeather(show, arrival) : Promise.resolve(undefined);
  const finish = async (plan: Plan) => {
    const forecastText = await forecast;
    return forecastText ? { ...plan, notes: [...plan.notes, forecastText] } : plan;
  };
  if (show.source === "Demo" || !process.env.GOOGLE_MAPS_API_KEY || !arrival?.isValid) {
    if (show.source !== "Demo") notes.push("Venue arrival is shown where possible. Place hours, prices, and travel estimates are unavailable.");
    if (show.source !== "Demo" && inputs.stop !== "none" && process.env.YELP_API_KEY) {
      const suggestions = await yelpPlaces(show, inputs.stop);
      if (suggestions.length) notes.push("Yelp suggestions near the venue: " + suggestions.map(p => p.name).join(", ") + ". Confirm hours and travel before planning a stop.");
    }
    return finish({ title, steps: core, notes, directions: routeLink });
  }
  const route = async (from: string, to: string, mode: Input["mode"], deadline?: DateTime) => estimateTravel(from, to, mode, deadline).catch(() => undefined);
  const nearby = inputs.stop === "none" ? Promise.resolve([]) : findNearbyPlaces(show, inputs.stop).catch(() => []);
  const [places, direct] = await Promise.all([nearby, origin ? route(origin, destination, inputs.mode, arrival) : undefined]);
  const routeNote = (r: Route) => `${r.minutes} min${r.meters != null ? ` · ${Math.round(r.meters / 16.09) / 100} mi` : ""} · Google Maps estimate`;
  const directSteps = direct ? [{ title: "Leave your starting point", time: local(arrival.minus({ minutes: direct.minutes })), note: routeNote(direct) }, ...core] : core;
  const candidates = await Promise.all(places.slice(0, 2).map(async p => {
    const leg = await route(p.formattedAddress, destination, "walk", arrival);
    if (!leg) return;
    const depart = arrival.minus({ minutes: leg.minutes });
    const arrive = depart.minus({ minutes: dwell[inputs.stop] });
    const hours = hoursAt(p, arrive, depart);
    if (hours === "closed") return;
    return { p, leg, depart, arrive, hours };
  }));
  const available = candidates.filter(p => p !== undefined).sort((a, b) => Number(b.hours === "open") - Number(a.hours === "open") || a.leg.minutes - b.leg.minutes);
  const choice = available[0];
  if (!choice) {
    if (inputs.stop !== "none") notes.push("No nearby stop could be scheduled with a route estimate. Check places and opening hours directly.");
    if (!direct) notes.push("No starting-point travel estimate available.");
    return finish({ title, steps: directSteps, notes, directions: routeLink });
  }
  const inbound = origin ? await route(origin, choice.p.formattedAddress, inputs.mode, choice.arrive) : undefined;
  const listing = safeUrl(choice.p.googleMapsUri);
  const price = choice.p.priceLevel?.replace(/^PRICE_LEVEL_/, "").replace(/_/g, " ").toLowerCase();
  const steps: Step[] = [
    ...(inbound ? [{ title: "Leave your starting point", time: local(choice.arrive.minus({ minutes: inbound.minutes })), note: routeNote(inbound) }] : []),
    { title: choice.p.displayName.text, time: local(choice.arrive), note: `${choice.p.formattedAddress} · ${choice.hours === "open" ? "Open during this stop per regular hours. Confirm holiday hours." : "Hours unavailable."} · ${price ? choice.p.source + " price level: " + price + ". " : ""}Exact cost unavailable.` },
    { title: "Walk to the venue", time: local(choice.depart), note: routeNote(choice.leg) }, ...core,
  ];
  if (!inbound) notes.push("Travel time to the first stop is unavailable.");
  const walkingLink = inputs.mode === "walk" ? directions(destination, "walk", origin, choice.p.formattedAddress) : directions(destination, "walk", choice.p.formattedAddress);
  return finish({ title, steps, notes, directions: walkingLink || listing, alternative: { title: "Skip the stop · less walking between venues", steps: directSteps, directions: routeLink } });
}
