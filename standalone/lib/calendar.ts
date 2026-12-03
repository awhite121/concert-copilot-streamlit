import { DateTime } from "luxon";
import { showTime, type Show } from "./domain";

const escapeIcs = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([;,])/g, "\\$1");
function fold(line: string) {
  let result = "";
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 75) { result += "\r\n "; bytes = 1; }
    result += char; bytes += size;
  }
  return result;
}

function eventLines(show: Show, updated: DateTime = DateTime.utc()) {
  const eventTime = showTime(show);
  const clock = (time: DateTime) => time.toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'");
  const listing = [show.venue, show.address, show.city, show.region, show.country].filter(Boolean).join(", ");
  return [
    "BEGIN:VEVENT", "UID:" + escapeIcs(show.id) + "@encore", "DTSTAMP:" + clock(updated.isValid ? updated : DateTime.utc()),
    eventTime?.isValid ? "DTSTART:" + clock(eventTime) : "DTSTART;VALUE=DATE:" + show.date.replace(/-/g, ""),
    !eventTime?.isValid ? "DTEND;VALUE=DATE:" + DateTime.fromISO(show.date).plus({ days: 1 }).toFormat("yyyyMMdd") : "",
    "SUMMARY:" + escapeIcs((show.source === "Demo" ? "[Demo] " : "") + show.title), "LOCATION:" + escapeIcs(listing),
    "DESCRIPTION:" + escapeIcs(`Venue time zone: ${show.zone}. Event status: ${show.status}.`),
    show.status === "canceled" ? "STATUS:CANCELLED" : show.status === "postponed" ? "STATUS:TENTATIVE" : "",
    show.tickets ? "URL:" + show.tickets : "", "END:VEVENT",
  ].filter(Boolean);
}

function wrap(events: string[], name?: string) {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Encore AI//Concerts//EN", "CALSCALE:GREGORIAN",
    ...(name ? ["X-WR-CALNAME:" + name, "NAME:" + name] : []), ...events, "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}
export function calendarFile(show: Show) { return wrap(eventLines(show)); }

export function savedCalendar(marks: import("./domain").Personal["marks"]) {
  const shows = Object.values(marks).filter(m => m.action === "save");
  return wrap(shows.flatMap(m => eventLines(m.event, DateTime.fromISO(m.updatedAt))), "Encore saved shows");
}
