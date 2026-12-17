import type { Show } from "../lib/domain";

// Both feeds list the May 15 Austin show under different stadium names.
// Keep the original ID on saved shows so existing bookmarks still work.
const dead = "tm:Z7r9jZ1AA7wob";
const stadium = "tm:G5dIZ_4gWPNHj";
export function distinctShows(events: Show[]) {
  return events.some(event => event.id === stadium)
    ? events.filter(event => event.id !== dead)
    : events;
}

export function ticketLink(url?: string) {
  return url && /^https:\/\/(?:www\.)?ticketmaster\.com\/event\/Z7r9jZ1AA7wob(?:[/?#]|$)/.test(url)
    ? "https://texaslonghornsevents.evenue.net/events/NK"
    : url;
}
