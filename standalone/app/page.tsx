import { Suspense } from "react";
import Encore from "./encore";
import CityGuide from "./city-guide";

export const revalidate = 300;
export default function Page() {
  return <Encore lineup={<Suspense fallback={<p role="status">Loading this week’s concerts…</p>}><CityGuide market="austin" preview/></Suspense>}/>;
}
