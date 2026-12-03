import { DateTime } from "luxon";
import { defaultSearch, marketFor, normalize, type Personal, type Show, type Taste } from "./domain";

export type FollowTarget = { kind: "artist" | "venue"; name: string };
export function follows(taste: Taste, target: FollowTarget) {
  const key = normalize(target.name);
  return target.kind === "venue" ? taste.venues.some(v => normalize(v) === key) : taste.artists.some(a => normalize(a.name) === key);
}

export function setFollow(taste: Taste, target: FollowTarget, active: boolean): Taste {
  if (follows(taste, target) === active) return taste;
  const name = target.name.trim();
  const other = (value: string) => normalize(value) !== normalize(name);
  if (target.kind === "venue") return { ...taste, venues: active ? [...taste.venues, name] : taste.venues.filter(other) };
  return { ...taste, artists: active ? [...taste.artists, { name }] : taste.artists.filter(a => other(a.name)) };
}

export function followingReason(show: Show, taste: Taste) {
  const artist = show.artists.find(a => follows(taste, { kind: "artist", name: a.name }));
  if (artist) return "You follow " + artist.name + ".";
  if (follows(taste, { kind: "venue", name: show.venue })) return "You follow " + show.venue + ".";
}

export function returningSearch(personal: Personal) {
  const previous = personal.lastSearch;
  if (!previous) return defaultSearch(personal.taste.market);
  const today = DateTime.now().setZone(marketFor(previous.market).zone).toISODate()!;
  if (previous.end < today) return { ...previous, ...defaultDates(previous.market) };
  return { ...previous, start: previous.start < today ? today : previous.start };
}
function defaultDates(market: Taste["market"]) {
  const { start, end } = defaultSearch(market);
  return { start, end };
}

export function publicShowPath(show: Show, market: Taste["market"]) {
  if (show.source === "Demo" || show.source === "Legacy") return;
  return "/shows/" + market + "/" + encodeURIComponent(show.id).replace(/%3A/g, ":");
}
