import { NextResponse } from "next/server";
import { eventInput, findEvent } from "../../../lib/application";
import { calendarFile } from "../../../lib/calendar";
import { ServiceError } from "../../../lib/catalog";
import { session } from "../../../lib/store";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const input = eventInput.safeParse({ id: params.get("id"), market: params.get("market"), demo: params.get("demo") === "true" });
  if (!input.success) return NextResponse.json({ error: "Invalid show reference." }, { status: 400 });
  try {
    const current = await session(false);
    const event = await findEvent(input.data, current?.owner, true);
    return new Response(calendarFile(event), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="encore-show.ics"', "Cache-Control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof ServiceError ? error.message : "Calendar export is temporarily unavailable." }, { status: error instanceof ServiceError ? error.status : 502 });
  }
}
