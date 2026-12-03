"use client";

import { useEffect, useState, type ReactNode } from "react";
import { DateTime } from "luxon";
import { defaultSearch, marketFor, markets, markForShow, type MarketId, type Personal, type Ranked } from "../lib/domain";
import { followingReason } from "../lib/following";

export default function FollowingShows({ personal, demo, card, manage }: {
  personal: Personal; demo: boolean; card: (show: Ranked, market: MarketId) => ReactNode; manage: () => void;
}) {
  const [market, setMarket] = useState(personal.taste.market);
  const [data, setData] = useState<{ events: Ranked[]; partial: boolean }>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const hasFollows = Boolean(personal.taste.artists.length || personal.taste.venues.length);
  useEffect(() => {
    setData(undefined); setError("");
    if (!hasFollows) return;
    const controller = new AbortController();
    async function load() {
      const response = await fetch("/api/search", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(defaultSearch(market, demo)), signal: controller.signal });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Couldn’t load these shows.");
      if (!controller.signal.aborted) setData(body);
    }
    void load().catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [market, hasFollows, demo, attempt]);
  const matches = (data?.events || []).filter(show => followingReason(show, personal.taste) &&
    markForShow(personal.marks, show)?.action !== "hide" && !["canceled", "postponed"].includes(show.status) &&
    (!show.time || DateTime.fromISO(show.date + "T" + show.time, { zone: show.zone }).toMillis() >= Date.now()))
    .sort((a,b) => a.date.localeCompare(b.date) || (a.time || "99").localeCompare(b.time || "99"));
  return <section aria-label="Following feed" className="followFeed">
    <div className="followHeading"><div><h2>Coming up near you</h2><p>Shows from the artists and venues you follow in the next 30 days.</p></div>
      <label>City<select value={market} onChange={e => setMarket(e.target.value as MarketId)}>{markets.map(m => <option key={m.id} value={m.id}>{m.city}, {m.region}</option>)}</select></label></div>
    <div className="followSummary"><span>{personal.taste.artists.length} artists · {personal.taste.venues.length} venues</span><button className="textLink" onClick={manage}>Manage following</button></div>
    {!hasFollows ? <div className="state"><h3>Who do you want to see?</h3><p>Follow an artist or venue from show details, or add a favorite in Profile.</p><button className="secondary" onClick={manage}>Choose favorites</button></div>
    : error ? <div className="state" role="alert"><p>{error}</p><button className="secondary" onClick={() => setAttempt(i => i+1)}>Try again</button></div>
    : !data ? <p role="status">Checking upcoming shows…</p> : <>
      {data.partial && <p className="callout">Some concert listings are unavailable for this search.</p>}
      {matches.length ? <div className="cardGrid">{matches.map(show => card({ ...show, reasons: [followingReason(show, personal.taste)!, ...show.reasons] }, market))}</div>
        : <div className="state"><h3>No upcoming matches in {marketFor(market).city}</h3><p>Choose another city or check back as venues announce more dates.</p></div>}
    </>}
  </section>;
}
