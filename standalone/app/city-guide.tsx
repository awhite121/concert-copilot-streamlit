import { DateTime } from "luxon";
import { ArrowUpRight } from "lucide-react";
import { catalog } from "../lib/catalog";
import { dateLabel, defaultSearch, localClock, marketFor, priceLabel, type MarketId, type Show } from "../lib/domain";
import { publicShowPath } from "../lib/following";

export default async function CityGuide({ market, preview = false }: { market: MarketId; preview?: boolean }) {
  const area = marketFor(market);
  const now = DateTime.now().setZone(area.zone);
  const start = now.toISODate()!;
  const end = now.plus({ days: 6 }).toISODate()!;
  let rows: Show[] = [], partial = false, unavailable = false;
  try {
    const data = await catalog({ ...defaultSearch(market), start, end });
    partial = data.partial;
    rows = data.events.filter(s => !["postponed", "canceled"].includes(s.status) && (!s.time || DateTime.fromISO(s.date + "T" + s.time, {zone:s.zone}).toMillis() > now.toMillis()))
      .sort((a,b) => a.date.localeCompare(b.date) || (a.time || "99").localeCompare(b.time || "99") || a.title.localeCompare(b.title));
  } catch { unavailable = true; }
  const seen = new Set<string>();
  const picks = preview ? rows.filter(s => {
    if (!s.image || seen.has(s.venue)) return false;
    seen.add(s.venue); return true;
  }).slice(0,3) : [];
  for (const s of rows) {
    if (!preview || picks.length === 3) break;
    if (!picks.some(p=>p.id===s.id)) picks.push(s);
  }
  const groups = Map.groupBy(preview ? picks : rows, s => preview ? start : s.date);
  return <section className="cityGuide" aria-label={area.city + " concerts this week"}>
    {preview && <div className="guideHeading"><div><p className="guideDate">{dateLabel(start)} – {dateLabel(end)}</p><h2>This week in {area.city}</h2></div><a href={"/city/" + market}>Full lineup <ArrowUpRight size={16}/></a></div>}
    {partial && !preview && <p className="callout">Some concert sources returned a partial lineup.</p>}
    {!rows.length && <p>{unavailable ? "The live lineup is temporarily unavailable." : "No upcoming listings for these dates."} <a href={"/?city=" + market}>Search other dates</a></p>}
    {Array.from(groups, ([day, shows]) => <div key={day}>{!preview && <h2 className="guideDay">{dateLabel(day)}</h2>}
      <div className={preview ? "guidePreview" : "guideRows"}>{shows.map(show => <a className="guideShow" key={show.id} href={publicShowPath(show, market)}>
        {preview && <div className="guideImage">{show.image && <img src={show.image} alt="" loading="lazy"/>}</div>}
        <div><small>{preview ? dateLabel(show.date) + " · " : ""}{show.time ? localClock(show.time) : "Time TBA"}</small>
          <strong>{show.artists[0]?.name || show.title}</strong><span>{show.venue}{show.price?.min != null && " · " + priceLabel(show)}</span></div>
        {!preview && <ArrowUpRight size={18}/>}
      </a>)}</div>
    </div>)}
  </section>;
}
