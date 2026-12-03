import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eventDetails, ServiceError } from "../../../../lib/catalog";
import { dateLabel, localClock, marketFor, marketSchema, priceLabel } from "../../../../lib/domain";

type Props = { params: Promise<{ market: string; id: string }> };
export const revalidate = 300;
const getShow = cache(async (market: string, id: string) => {
  const area = marketSchema.safeParse(market);
  if (!area.success || id.length > 200) return;
  try { return await eventDetails(id.replace(/%3A/gi, ":"), area.data, false); }
  catch (e) { if (e instanceof ServiceError && e.status === 404) return; throw e; }
});
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id, market } = await params;
  const s = await getShow(market, id);
  if (!s) return { title: "Show unavailable · Encore" };
  const title = s.title + " at " + s.venue;
  const description = [dateLabel(s.date), s.time && localClock(s.time), s.city, priceLabel(s)].filter(Boolean).join(" · ");
  return { title: title + " · Encore", description, openGraph: { title, description, images: s.image ? [s.image] : [] } };
}
export default async function ShowPage({ params }: Props) {
  const { id, market } = await params;
  const s = await getShow(market, id);
  if (!s) notFound();
  const open = "/?" + new URLSearchParams({ city: market, show: s.id });
  return <main className="shell publicConcert"><a className="brand" aria-label="Encore home" href="/?home=1">encore<span className="brandDot">.</span></a>
    <div className="showFeature">{s.image && <img className="featurePhoto" src={s.image} alt=""/>}<div>
      <a className="guideDate" href={"/city/" + market}>{marketFor(marketSchema.parse(market)).city} concerts</a>
      <h1>{s.title}</h1><p className="featureVenue">{s.venue} · {s.city}, {s.region}</p>
      <p>{dateLabel(s.date)} {s.date.slice(0,4)} · {s.time ? localClock(s.time) : "Time TBA"} · {s.zone}</p>
      {s.age && <p>{s.age}</p>}
      {["canceled", "postponed", "rescheduled"].includes(s.status) && <p className="callout">This show was {s.status}. Check the listing for updates.</p>}
      <p>{priceLabel(s)}</p>
      <div className="inlineActions">{s.tickets && <a className="primary button" href={s.tickets} target="_blank" rel="noreferrer">{s.source} listing ↗</a>}
      <a className="secondary button" href={open}>Save or follow</a><a className="secondary button" href={open + "&plan=1"}>Plan my night</a></div>
    </div></div>
  </main>;
}
