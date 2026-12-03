import { savedCalendar } from "../../../../lib/calendar";
import { subscriptionMarks } from "../../../../lib/store";

export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const token = file.match(/^([A-Za-z0-9_-]{43})\.ics$/)?.[1];
  const marks = token ? await subscriptionMarks(token) : undefined;
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
  if (!marks) return new Response(null, { status: 404, headers });
  return new Response(savedCalendar(marks), { headers: { ...headers, "Content-Type": "text/calendar; charset=utf-8" } });
}
