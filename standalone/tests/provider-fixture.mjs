import { DateTime } from "luxon";

const base = DateTime.now().setZone("America/Chicago").startOf("day");
const events = [
  { id: "fixture-juniper", artist: "Test Act", genre: "Indie", start: 5, min: 35 },
  { id: "fixture-rock", artist: "Paper Machine", genre: "Rock", start: 2, min: 58 },
  { id: "fixture-second", artist: "Related Indie", genre: "Indie", start: 7, min: 64 },
  { id: "fixture-rescheduled", artist: "Night Ride", genre: "Alternative", start: 8, status: "rescheduled" },
  { id: "fixture-attended", artist: "Past Nights", genre: "Indie", start: -3, min: 10 },
].map(event => {
  const day = base.plus({ days: event.start });
  return {
    id: event.id, name: event.artist + " Tour", url: "https://www.ticketmaster.com/fixture/" + event.id,
    dates: { start: { localDate: day.toISODate(), localTime: event.status ? undefined : "20:00:00", timeTBA: Boolean(event.status) },
      status: { code: event.status || "onsale" }, timezone: "America/Chicago" },
    images: event.id === "fixture-juniper" ? [
      { url: "https://s1.ticketm.net/dam/a/35a/11509853-2e6d-4b23-b483-27e9a63bc35a_TABLET_LANDSCAPE_16_9.jpg", ratio: "16_9", width: 900 },
      { url: "https://s1.ticketm.net/dam/a/35a/11509853-2e6d-4b23-b483-27e9a63bc35a_RETINA_PORTRAIT_16_9.jpg", ratio: "16_9", width: 1000 },
      { url: "https://images.encore.test/test-act-portrait.jpg", ratio: "3_4", width: 800 },
    ] : undefined,
    classifications: [{ genre: { name: event.genre } }],
    priceRanges: event.min ? [{ currency: "USD", min: event.min, max: event.min + 10 }] : undefined,
    _embedded: { attractions: [{ name: event.artist, id: "artist-" + event.id, externalLinks: event.id === "fixture-juniper" ? { spotify: [{ url: "https://open.spotify.com/artist/testact" }] } : undefined }], venues: [
      { name: "Fixture Hall", address: { line1: "100 Fixture St" }, location: { latitude: "30.2672", longitude: "-97.7431" },
        state: { stateCode: "TX" }, city: { name: "Austin" }, country: { countryCode: "US" } },
    ] },
  };
});
const nativeFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  let url;
  try { url = new URL(input instanceof Request ? input.url : input); } catch { return nativeFetch(input, options); }
  if (url.hostname === "antonesnightclub.com") return new Response(`<div class="tw-event-item">
    <div class="tw-name"><a href="https://antonesnightclub.com/tm-event/two-sets/">Two sets</a></div>
    <span class="tw-event-date">December 05, 2099</span><span class="tw-event-time">6:00pm</span>
    <span class="tw-event-door-time">5:00pm</span><span class="event-description">Two showtimes: 6:00pm and 8:00pm.</span></div>`);
  if (url.hostname === "mohawkaustin.rockhousepartners.com") return new Response('<div class="rhpSingleEvent"></div>');
  if (url.hostname === "thesaxonpub.com") return Response.json({ events: [], total_pages: 0 });
  if (url.hostname === "app.ticketmaster.com") {
    if (url.pathname === "/discovery/v2/events.json") {
      if (["66", "67"].includes(url.searchParams.get("radius"))) return new Response("", { status: 503 });
      if (url.searchParams.get("page") === "1") return new Response("", { status: 503 });
      const rows = url.searchParams.get("radius") === "5" ? [] : events;
      return Response.json({ _embedded: { events: rows }, page: { totalPages: url.searchParams.get("radius") === "55" ? 2 : 1 } });
    }
    const id = url.pathname.match(/\/events\/([^/]+)\.json$/)?.[1];
    if (id) {
      const event = events.find(event => event.id === id);
      return event ? Response.json(event) : new Response("", { status: 404 });
    }
  }
  if (url.hostname === "api.seatgeek.com") {
    const radius = url.searchParams.get("range");
    if (radius === "66mi") return new Response("", { status: 503 });
    const archived = { id: 1234, title: events[0].name, datetime_local: events[0].dates.start.localDate + "T20:00:00", url: "https://seatgeek.com/fixture/1234",
      venue: { name: "Fixture Hall", city: "Austin", state: "TX", country: "US", timezone: "America/Chicago" },
      performers: [{ name: "Test Act" }], stats: { lowest_price: 40 } };
    return Response.json({ events: ["67mi", "68mi"].includes(radius) ? [archived] : [], meta: { total: ["67mi", "68mi"].includes(radius) ? 1 : 0 } });
  }
  if (url.hostname === "api.weather.gov") {
    if (url.pathname.startsWith("/points/")) return Response.json({ properties: { forecastHourly: "https://api.weather.gov/gridpoints/EWX/150,88/forecast/hourly" } });
    const hour = base.plus({ days: 5 }).set({ hour: 18 });
    return Response.json({ properties: { periods: [{ startTime: hour.toISO(), endTime: hour.plus({ hours: 4 }).toISO(),
      temperature: 64, temperatureUnit: "F", shortForecast: "Partly cloudy", probabilityOfPrecipitation: { value: 15 } }] } });
  }
  if (url.hostname === "places.googleapis.com") return Response.json({ places: [
    { displayName: { text: "Fixture Cafe" }, formattedAddress: "120 Fixture St, Austin, TX", regularOpeningHours: { periods: [{ open: { day: 0, hour: 0, minute: 0 } }] }, priceLevel: "PRICE_LEVEL_INEXPENSIVE" },
  ] });
  if (url.hostname === "routes.googleapis.com") return Response.json({ routes: [{ duration: "360s", distanceMeters: 430 }] });
  if (url.hostname === "accounts.spotify.com" && url.pathname === "/api/token") {
    const form = new URLSearchParams(options?.body);
    if (form.get("client_id") !== "fixture-spotify") return new Response("", { status: 400 });
    if (form.get("grant_type") === "authorization_code" && form.get("code_verifier") && form.get("code") === "fixture-code") {
      return Response.json({ access_token: "fixture-original", refresh_token: "fixture-refresh", expires_in: 1 });
    }
    if (form.get("grant_type") === "refresh_token" && form.get("refresh_token") === "fixture-refresh") {
      return Response.json({ access_token: "fixture-renewed", expires_in: 3600 });
    }
    return new Response("", { status: 400 });
  }
  if (url.hostname === "api.spotify.com") {
    if (url.pathname === "/v1/me") return Response.json({ id: "fixture-owner", display_name: "Fixture listener" });
    if (url.pathname === "/v1/me/top/artists" && new Headers(options?.headers).get("Authorization") === "Bearer fixture-renewed") {
      return Response.json({ items: [{ name: "Fixture top artist" }] });
    }
    return new Response("", { status: 401 });
  }
  if (url.hostname === "api.openai.com") {
    const body = JSON.parse(options?.body || "{}");
    const tool = body.input.find(item => item.type === "function_call_output");
    if (!tool) return Response.json({ output: [{ type: "function_call", name: "search_concerts", call_id: "fixture-call", arguments: '{"market":"austin","genres":["Indie"]}' }] });
    const results = JSON.parse(tool.output);
    return Response.json({ output: [{ type: "message", content: [{ type: "output_text", text: `The search tool returned ${results.count} indie shows.` }] }] });
  }
  return nativeFetch(input, options);
};
