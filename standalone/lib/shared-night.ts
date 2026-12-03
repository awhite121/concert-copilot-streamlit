import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { type Show } from "./domain";
import type { buildNightPlan } from "./planner";

export type SharedNight = {
  title: string; date: string; zone: string; venue: string; city: string; demo: boolean;
  tickets?: string; maps?: string; steps: { time?: string; title: string; note?: string }[];
};
const localKey = randomBytes(32);
function sign(body: string) {
  const key = process.env.ENCORE_SECRET || (!process.env.VERCEL && localKey);
  return key ? createHmac("sha256", key).update("encore/shared-night/v1/" + body).digest("base64url") : undefined;
}
export function prepareNight(show: Show, plan: Awaited<ReturnType<typeof buildNightPlan>>) {
  if (!plan.steps.length) return;
  const night: SharedNight = {
    title: show.title, date: show.date, zone: show.zone, venue: show.venue, city: show.city, demo: show.source === "Demo",
    tickets: show.tickets, steps: plan.steps.filter(step => step.title !== "Leave your starting point"),
  };
  if (!night.demo) {
    const address = [show.venue, show.address, show.city, show.region].filter(Boolean).join(", ");
    night.maps = "https://www.google.com/maps/search/?" + new URLSearchParams({ api: "1", query: address });
  }
  const body = Buffer.from(JSON.stringify(night)).toString("base64url");
  const signature = sign(body);
  if (signature) return body + "." + signature;
}
export function unpackNight(token: string) {
  const [body, signature] = token.split(".");
  const expected = sign(body);
  if (!expected || signature?.length !== expected.length || !/^[\w-]+$/.test(signature) ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return;
  return { id: expected.slice(0, 24), night: JSON.parse(Buffer.from(body, "base64url").toString()) as SharedNight };
}
