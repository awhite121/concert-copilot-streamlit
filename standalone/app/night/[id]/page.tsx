import { notFound } from "next/navigation";
import { readNight } from "../../../lib/store";
import { dateLabel } from "../../../lib/domain";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shared night plan · Encore", robots: { index: false, follow: false } };
export default async function Night({ params }: { params: Promise<{ id: string }> }) {
  const night = await readNight((await params).id);
  if (!night) notFound();
  return <main className="sharedNight shell">
    <a className="brand" aria-label="Encore home" href="/?home=1">encore<span className="brandDot">.</span></a>
    <p className="kicker">{night.demo ? "Demo night plan" : "Shared night plan"}</p>
    <h1>{night.title}</h1>
    <p>{dateLabel(night.date)} · {night.venue} · {night.city}</p>
    <section className="itinerary"><h2>The plan</h2>
      <p>Times in {night.zone}.</p>
      <ol className="timeline">{night.steps.map((step, i) => <li key={i}><span>{step.time || "Time TBD"}</span><div><strong>{step.title}</strong>{step.note && <p>{step.note}</p>}</div></li>)}</ol>
    </section>
    <div className="inlineActions">{night.tickets && <a className="primary button" href={night.tickets} rel="noreferrer" target="_blank">Open listing</a>}
    {night.maps && <a className="secondary button" href={night.maps} rel="noreferrer" target="_blank">Venue map</a>}</div>
  </main>;
}
