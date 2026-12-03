import { DateTime } from "luxon";
import { z } from "zod";
import { safeUrl, type Show } from "./domain";

async function getProvider<T>(provider: string, url: URL, schema: z.ZodType<T>, headers?: HeadersInit, ttl?: number): Promise<T | undefined> {
  const start = Date.now();
  let status: number | string = "network";
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(4200), ...(ttl ? { next: { revalidate: ttl } } : { cache: "no-store" }) });
    status = response.status;
    return response.ok ? schema.parse(await response.json()) : undefined;
  } catch { return undefined; }
  finally { console.info("encore.provider", { provider, status, ms: Date.now() - start }); }
}

const yelpResult = z.object({ businesses: z.array(z.object({
  name: z.string(), url: z.string().optional(), price: z.string().optional(), location: z.object({ display_address: z.array(z.string()).optional() }),
})) });
const categories = { dinner: "restaurants", drinks: "bars", coffee: "coffee", parking: "parking" } as const;
export async function yelpPlaces(show: Show, stop: keyof typeof categories) {
  const key = process.env.YELP_API_KEY;
  if (!key || !show.location || show.source === "Demo") return [];
  const url = new URL("https://api.yelp.com/v3/businesses/search");
  url.search = new URLSearchParams({ latitude: String(show.location.lat), longitude: String(show.location.lng), radius: "1100", categories: categories[stop], sort_by: "distance", limit: "3" }).toString();
  const response = await getProvider("yelp", url, yelpResult, { Authorization: "Bearer " + key });
  return response?.businesses.flatMap(item => {
    const address = item.location.display_address?.join(", ");
    return address ? [{ name: item.name, address, url: safeUrl(item.url), price: item.price }] : [];
  }) || [];
}

const weatherSchema = z.object({ list: z.array(z.object({
  dt: z.number(), pop: z.number().optional(), main: z.object({ temp: z.number() }), weather: z.array(z.object({ description: z.string() })),
})) });
const nwsPoints = z.object({ properties: z.object({ forecastHourly: z.string() }) });
const nwsHourly = z.object({ properties: z.object({ periods: z.array(z.object({
  startTime: z.string(), endTime: z.string(), temperature: z.number(), temperatureUnit: z.enum(["F", "C"]),
  shortForecast: z.string(), probabilityOfPrecipitation: z.object({ value: z.number().nullable() }).optional(),
})) }) });

async function nationalWeather(show: Show, when: DateTime) {
  const { lat, lng } = show.location!;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
  const headers = { "User-Agent": "Encore Concerts (https://encore-concerts-five.vercel.app)", Accept: "application/geo+json" };
  const point = await getProvider("nws-point", new URL(`https://api.weather.gov/points/${lat.toFixed(4)},${lng.toFixed(4)}`), nwsPoints, headers, 86400);
  const hourly = point?.properties.forecastHourly;
  if (!hourly || !/^https:\/\/api\.weather\.gov\/gridpoints\/[A-Z0-9]+\/\d+,\d+\/forecast\/hourly$/.test(hourly)) return;
  const forecast = await getProvider("nws-hourly", new URL(hourly), nwsHourly, headers, 900);
  const hour = forecast?.properties.periods.find(period => DateTime.fromISO(period.startTime) <= when && DateTime.fromISO(period.endTime) > when);
  if (!hour) return;
  const probability = hour.probabilityOfPrecipitation?.value;
  return `National Weather Service forecast near the venue at ${when.setZone(show.zone).toFormat("ccc h:mm a")}: ${hour.temperature}°${hour.temperatureUnit}, ${hour.shortForecast}${probability == null ? "" : ", " + probability + "% chance of precipitation"}.`;
}

export async function eventWeather(show: Show, when: DateTime) {
  const key = process.env.OPENWEATHER_API_KEY;
  const lead = when.diffNow("hours").hours;
  if (!show.location || lead < 0 || lead > 144 || show.source === "Demo") return;
  if (key && lead <= 117) {
    const url = new URL("https://api.openweathermap.org/data/2.5/forecast");
    const imperial = show.country === "US";
    url.search = new URLSearchParams({ appid: key, lat: String(show.location.lat), lon: String(show.location.lng), units: imperial ? "imperial" : "metric" }).toString();
    const forecast = await getProvider("openweather", url, weatherSchema, undefined, 900);
    const seconds = when.toSeconds();
    const nearest = forecast?.list.reduce<z.infer<typeof weatherSchema>["list"][number] | undefined>((best, entry) => !best || Math.abs(best.dt - seconds) > Math.abs(entry.dt - seconds) ? entry : best, undefined);
    if (nearest && Math.abs(nearest.dt - seconds) <= 2 * 3600) {
      const forecastTime = DateTime.fromSeconds(nearest.dt, { zone: show.zone }).toFormat("ccc h:mm a");
      return `OpenWeather forecast near the venue at ${forecastTime}: ${Math.round(nearest.main.temp)}°${imperial ? "F" : "C"}${nearest.weather[0] ? ", " + nearest.weather[0].description : ""}${nearest.pop == null ? "" : ", " + Math.round(nearest.pop * 100) + "% chance of precipitation"}.`;
    }
  }
  if (show.country === "US") return nationalWeather(show, when);
}
