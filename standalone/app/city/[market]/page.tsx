import { notFound } from "next/navigation";
import { marketFor, marketSchema, markets } from "../../../lib/domain";
import CityGuide from "../../city-guide";

export const revalidate = 300;
type Props = { params: Promise<{ market: string }> };
export async function generateMetadata({ params }: Props) {
  const market = marketSchema.safeParse((await params).market);
  if (!market.success) return {};
  const city = marketFor(market.data).city;
  return { title: city + " concerts this week · Encore", description: "Upcoming live shows, venues and ticket listings in " + city + "." };
}
export default async function City({ params }: Props) {
  const market = marketSchema.safeParse((await params).market);
  if (!market.success) notFound();
  return <main className="shell publicConcert"><a className="brand" aria-label="Encore home" href="/?home=1">encore<span className="brandDot">.</span></a>
    <h1>This week in <em>{marketFor(market.data).city}.</em></h1>
    <div className="guideHeading"><p>Upcoming concerts over the next seven days, in local time.</p><a href={"/?city=" + market.data}>Search more dates ↗</a></div>
    <CityGuide market={market.data}/>
    <details className="otherCities"><summary>Browse another city</summary><div>{markets.filter(m=>m.id!==market.data).map(m=><a key={m.id} href={"/city/"+m.id}>{m.city}, {m.region}</a>)}</div></details>
  </main>;
}
