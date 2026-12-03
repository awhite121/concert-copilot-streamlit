import { DateTime } from "luxon";
import { marketFor, type Show, type MarketId, type Genre } from "./domain";

const acts: Array<[string, string, Genre[], number | null, string?]> = [
  ["Juniper Static", "After the Glow Tour", ["Indie", "Alternative"], 38],
  ["Velvet Receiver", "Somewhere Out Loud", ["Alternative", "Rock"], 52],
  ["Marigold Hours", "The Late Bloom Sessions", ["Indie", "Folk"], 29],
  ["Ellis & the Echo", "Westbound", ["Country", "Folk"], 46],
  ["Night Transit", "Signal Room", ["Electronic"], 82],
  ["Soft Current", "An Evening with Soft Current", ["R&B", "Jazz"], null],
  ["Juniper Static", "After the Glow Tour · Second Night", ["Indie", "Alternative"], 38, "rescheduled"],
  ["Lake Meridian", "Long Way Home", ["Rock"], 65, "postponed"],
  ["Cedar Theory", "Rooms We Remember", ["Indie"], 22],
];
export function demoCatalog(id: MarketId): Show[] {
  const market = marketFor(id);
  const start = DateTime.now().setZone(market.zone).startOf("day");
  return acts.map(([artist, title, genres, price, status], index) => ({
    id: `demo:${id}:${index}`, title, artists: [{ name: artist, id: artist === "Juniper Static" ? "demo:juniper" : `demo:artist:${index}` }],
    venue: ["The Lantern Room", "Copperline Hall", "Side Stage"][index % 3], city: market.city, region: market.region, country: market.country,
    date: start.plus({ days: [2, 4, 6, 8, 9, 11, 13, 16, -3][index] }).toISODate()!,
    time: index === 5 ? undefined : "20:00", doors: index === 0 ? "19:00" : undefined, zone: market.zone,
    status: status || "onsale", genres, source: "Demo",
    price: price == null ? undefined : { min: price, max: price + 15, currency: market.country === "GB" ? "GBP" : market.country === "CA" ? "CAD" : "USD" },
    description: "Fictional event for exploring Encore’s discovery and planning flow.",
  }));
}
