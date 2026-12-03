import { expect, test } from "@playwright/test";
import { defaultSearch, type Ranked } from "../lib/domain";

test("mobile demo discovery, navigation, save, calendar, undo and plan", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Find your next unforgettable show." })).toBeVisible();
  expect(await page.locator(".introArt").evaluate(el => getComputedStyle(el).animationName)).toBe("none");
  await page.getByRole("button", { name: "Try the demo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your top picks" })).toBeVisible();
  await page.locator("#market").fill("dallas");
  await page.locator("#market").press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Find shows" }).click();
  await expect(page.getByText(/near Dallas/)).toBeVisible();
  await page.locator(".genres summary").click();
  await page.getByRole("checkbox", { name: "Indie", exact: true }).check();
  await page.getByRole("checkbox", { name: "Alternative", exact: true }).check();
  await page.locator(".genres summary").click();
  await page.getByRole("button", { name: "Find shows" }).click();
  await expect(page.getByText(/near Dallas/)).toBeVisible();
  const first = page.locator("article").first();
  await first.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Added to Saved.");
  await page.reload();
  await page.getByRole("navigation").getByRole("button", { name: "Calendar" }).click();
  await expect(page.locator(".monthGrid").getByRole("button", { name: "Juniper Static", exact: true })).toBeVisible();
  const agenda = page.locator(".agenda");
  await expect(agenda.getByRole("button", { name: /Juniper Static/ })).toBeVisible();
  const downloadPending = page.waitForEvent("download");
  await agenda.getByRole("button", { name: "Export .ics" }).click();
  const download = await downloadPending;
  expect(download.suggestedFilename()).toBe("encore-show.ics");
  await agenda.getByRole("button", { name: "Plan night", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Build itinerary" }).click();
  await expect(dialog.getByText("Arrive at The Lantern Room")).toBeVisible();
  await expect(dialog.getByText(/Live directions and place estimates are unavailable/)).toBeVisible();
  await dialog.getByRole("button", { name: "Share night plan" }).click();
  const sharedLink = await dialog.getByRole("textbox", { name: "Shared night link" }).inputValue();
  const publicPage = await page.context().browser()!.newPage();
  await publicPage.goto(sharedLink);
  await expect(publicPage.getByText("Arrive at The Lantern Room")).toBeVisible();
  await publicPage.close();
  await dialog.getByRole("button", { name: "Saved", exact: true }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(agenda.getByRole("button", { name: /Juniper Static/ })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Saved" }).click();
  await expect(page.getByRole("heading", { name: "Juniper Static" })).toBeVisible();
});

test("desktop manual discovery, API history isolation and immediate rank learning", async ({ page, browser }) => {
  await page.route(/^https:\/\/(images\.encore\.test|s1\.ticketm\.net)\//, route => route.fulfill({ path: "public/encore-artwork.jpg" }));
  await page.goto("/");
  await page.getByRole("button", { name: "Browse live shows" }).click();
  await page.getByRole("button", { name: "Find shows" }).click();
  await expect(page.getByText(/near Austin · Ticketmaster/)).toBeVisible();
  const special = page.locator('article[data-event="tm:fixture-rescheduled"]');
  await expect(special.getByText("Price unavailable")).toBeVisible();
  await expect(special.getByText("rescheduled", { exact: true })).toBeVisible();
  const artistCard = page.locator('article[data-event="tm:fixture-juniper"]');
  await expect(artistCard.getByRole("link", { name: "Listen on Spotify", exact: true })).toHaveAttribute("href", "https://open.spotify.com/artist/testact");
  await expect(artistCard.getByRole("link", { name: "Get tickets", exact: true })).toBeVisible();
  await expect(artistCard.getByRole("button", { name: "Plan night", exact: true })).toBeVisible();
  await artistCard.getByRole("button", { name: "Next photo" }).click();
  await expect(artistCard.locator("img")).toHaveAttribute("src", /test-act-portrait/);
  await expect(special.getByRole("link", { name: "Find on Spotify", exact: true })).toHaveAttribute("href", "https://open.spotify.com/search/Night%20Ride");
  await page.getByRole("navigation").getByRole("button", { name: "AI Assistant", exact: true }).click();
  const assistant = page.getByRole("dialog", { name: "Encore AI Assistant" });
  await expect(assistant).toBeVisible();
  await assistant.getByRole("button", { name: /indie and alternative/ }).click();
  await expect(assistant.getByText("The search tool returned 2 indie shows.")).toBeVisible();
  await page.keyboard.press("Escape");
  const client = page.context().request;
  const independent = await browser.newContext();
  const other = independent.request;
  await other.post("/api/session", { data: {} });
  const options = defaultSearch();
  const search = async () => ((await (await client.post("/api/search", { data: options })).json()).events as Ranked[]);
  const score = async () => (await search()).find(s => s.id === "tm:fixture-second")!.score;
  const before = await score();
  const vote = { id: "tm:fixture-juniper", market: "austin", action: "save", context: options };
  await page.locator('article[data-event="tm:fixture-juniper"]').getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Added to Saved.");
  expect(await score()).toBeGreaterThan(before);
  expect((await client.post("/api/feedback", { data: vote })).ok()).toBeTruthy();
  expect(Object.keys((await (await client.post("/api/session", { data: {} })).json()).personal.marks)).toEqual([vote.id]);
  expect(Object.keys((await (await other.post("/api/session", { data: {} })).json()).personal.marks)).toHaveLength(0);
  expect((await other.post("/api/taste", { data: { market: "dallas", genres: [], artists: [], venues: [] }, headers: { Origin: "https://example.com" } })).status()).toBe(403);
  await page.reload();
  await page.getByRole("navigation").getByRole("button", { name: "Saved" }).click();
  await expect(page.getByRole("heading", { name: "Test Act" })).toBeVisible();
  expect((await client.post("/api/feedback", { data: { ...vote, action: "hide", reason: "wrong-date" } })).ok()).toBeTruthy();
  expect(await score()).toBe(before);
  for (const reason of ["too-far", "too-expensive"]) {
    expect((await client.post("/api/feedback", { data: { ...vote, action: "hide", reason } })).ok()).toBeTruthy();
    expect(await score()).toBe(before);
  }
  expect((await client.post("/api/feedback", { data: { ...vote, action: "hide" } })).ok()).toBeTruthy();
  expect(await score()).toBeLessThan(before);
  expect((await client.post("/api/feedback", { data: { ...vote, action: null } })).ok()).toBeTruthy();
  expect(await score()).toBe(before);
  expect((await client.post("/api/feedback", { data: { id: "tm:fixture-attended", market: "austin", action: null, attendance: true } })).ok()).toBeTruthy();
  const marks = (await (await client.post("/api/session", { data: {} })).json()).personal.marks;
  expect(marks["tm:fixture-attended"].attendedAt).toBeTruthy();
  expect(marks["tm:fixture-attended"].action).toBeUndefined();
  await independent.close();
});

test("provider states, calendar time zones, Copilot tool results and Maps itinerary", async ({ request }) => {
  await request.post("/api/session", { data: {} });
  const data = defaultSearch();
  const search = (radius: number) => request.post("/api/search", { data: { ...data, radius } });
  expect((await (await search(5)).json()).events).toHaveLength(0);
  expect((await (await search(55)).json()).partial).toBe(true);
  const localOnly = await (await search(66)).json();
  expect(localOnly.partial).toBe(true);
  expect(localOnly.unavailable).toEqual(["Ticketmaster", "SeatGeek"]);
  expect(localOnly.source).toBe("Austin venue calendars");
  const surviving = await (await search(67)).json();
  expect(surviving.partial).toBe(true);
  expect(surviving.unavailable).toEqual(["Ticketmaster"]);
  expect(surviving.events.map((event: Ranked) => event.source)).toEqual(["SeatGeek"]);
  const merged = await (await search(68)).json();
  const duplicate = merged.events.filter((event: Ranked) => event.title === "Test Act Tour");
  expect(duplicate).toHaveLength(1);
  expect(duplicate[0].listings.map((listing: { source: string }) => listing.source)).toEqual(["Ticketmaster", "SeatGeek"]);
  const timed = await (await request.get("/api/calendar?id=tm:fixture-juniper&market=austin")).text();
  expect(timed).toMatch(/DTSTART:\d{8}T0[12]0000Z/);
  expect(timed).toContain("America/Chicago");
  const allDay = await (await request.get("/api/calendar?id=tm:fixture-rescheduled&market=austin")).text();
  expect(allDay).toMatch(/DTSTART;VALUE=DATE:\d{8}/);
  const copilot = await (await request.post("/api/copilot", { data: { question: "What indie shows are in Austin?", search: data } })).json();
  expect(copilot.engine).toBe("openai");
  expect(copilot.events.every((event: Ranked) => event.genres.includes("Indie"))).toBe(true);
  expect(copilot.text).toMatch(/search tool returned 2 indie shows/);
  const plan = await (await request.post("/api/plan", { data: { id: "tm:fixture-juniper", market: "austin", start: "Downtown", stop: "dinner", mode: "walk" } })).json();
  expect(plan.steps.map((step: { title: string }) => step.title)).toContain("Fixture Cafe");
  expect(plan.steps.some((step: { note: string }) => step.note?.startsWith("6 min"))).toBe(true);
  expect(plan.alternative.title).toContain("less walking");
  expect(plan.notes.some((note: string) => note.includes("National Weather Service") && note.includes("15%"))).toBe(true);
});

test("Spotify PKCE callback, token refresh and disconnect preserve account boundaries", async ({ request }) => {
  const begin = async () => {
    const response = await request.get("/api/spotify/start", { maxRedirects: 0 });
    const url = new URL(response.headers().location);
    expect(url.hostname).toBe("accounts.spotify.com");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    return url.searchParams.get("state");
  };
  await begin();
  const rejected = await request.get("/api/spotify/callback?code=fixture-code&state=incorrect", { maxRedirects: 0 });
  expect(rejected.headers().location).toContain("spotify=failed");
  const state = await begin();
  const authorized = await request.get("/api/spotify/callback?code=fixture-code&state=" + state, { maxRedirects: 0 });
  expect(authorized.headers().location).toContain("spotify=connected");
  const profile = await (await request.post("/api/spotify-profile", { data: {} })).json();
  expect(profile.artists).toEqual([{ name: "Fixture top artist" }]);
  expect((await request.post("/api/disconnect", { data: {} })).ok()).toBe(true);
  const bootstrap = await (await request.post("/api/session", { data: {} })).json();
  expect(bootstrap.connected).toBe(false);
  expect((await request.post("/api/spotify-profile", { data: {} })).status()).toBe(401);
});

test("matching venue aliases preserves other showtimes, packages and stages", async () => {
  const { combinePerformances } = await import("../lib/catalog");
  const { markForShow } = await import("../lib/domain");
  const original: Ranked = {
    id: "tm:one", title: "Danny Brown - Mohawk 20th Anniversary", artists: [{ name: "Danny Brown" }],
    venue: "The Mohawk-Austin", city: "Austin", region: "TX", country: "US", date: "2026-12-03", time: "20:00:00",
    zone: "America/Chicago", status: "onsale", genres: ["Hip-Hop"], source: "Ticketmaster", score: 0, reasons: [],
  };
  const other = { ...original, id: "legacy:sg_1", source: "SeatGeek" as const, title: "Danny Brown", venue: "Mohawk" };
  const merged = combinePerformances([original, other, { ...other, id: "sg:late", time: "22:00:00" },
    { ...other, id: "sg:package", title: "Danny Brown VIP package" }, { ...other, id: "sg:inside", venue: "Mohawk Indoor" }]);
  expect(merged).toHaveLength(4);
  expect(merged[0].listings?.map(l => l.id)).toEqual(["tm:one", "legacy:sg_1"]);
  expect(markForShow({ [other.id]: { event: other, action: "save", updatedAt: "2026-12-01" } }, merged[0])?.action).toBe("save");
});

test("two venue-listed performances have separate detail pages and calendar times", async ({ request }) => {
  const data = await (await request.post("/api/search", { data: { ...defaultSearch(), start: "2099-12-05", end: "2099-12-05" } })).json();
  const shows = data.events.filter((show: Ranked) => show.title === "Two sets");
  expect(shows.map((s: Ranked) => s.time).sort()).toEqual(["18:00:00", "20:00:00"]);
  const late = shows.find((s: Ranked) => s.time === "20:00:00");
  const detail = await (await request.post("/api/event", { data: { market: "austin", id: late.id } })).json();
  expect(detail.time).toBe("20:00:00");
  expect(detail.doors).toBeUndefined();
  expect(await (await request.get("/api/calendar?market=austin&id=" + encodeURIComponent(late.id))).text()).toContain("DTSTART:20991206T020000Z");
});

test("public concert pages lead to persistent follows and a live following feed", async ({ page }) => {
  await page.goto("/city/austin");
  await expect(page.getByRole("heading", { name: "This week in Austin." })).toBeVisible();
  await page.getByRole("link", { name: /Test Act/ }).click();
  await expect(page.getByRole("heading", { name: "Test Act Tour" })).toBeVisible();
  await page.getByRole("link", { name: "Save or follow" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Follow Test Act", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Following Test Act" })).toBeVisible();
  await page.getByRole("button", { name: "Close show details" }).click();
  await page.goto("/");
  await page.getByRole("button", { name: "Following", exact: true }).click();
  const feed = page.getByRole("region", { name: "Following feed" });
  await expect(feed.getByRole("heading", { name: "Test Act" })).toBeVisible();
  await expect(feed.locator("article")).toHaveCount(1);
  await feed.getByRole("heading", { name: "Test Act" }).getByRole("button").click();
  await dialog.getByRole("button", { name: "Following Test Act" }).click();
  await expect(dialog.getByRole("button", { name: "Follow Test Act", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close show details" }).click();
  await expect(feed.getByRole("heading", { name: "Who do you want to see?" })).toBeVisible();
});

test("private subscription reflects saved shows and supports revocation", async ({ request, browser }) => {
  const api = async (operation: string, data: object) => request.post("/api/" + operation, { data });
  await api("session", {});
  const vote = { id: "tm:fixture-juniper", market: "austin", action: "save" };
  await api("feedback", vote);
  await api("feedback", { ...vote, id: "tm:fixture-second", action: "maybe" });
  const { path } = await (await api("calendar-access", { action: "enable" })).json();
  const independent = await browser.newContext();
  expect((await (await independent.request.post("/api/calendar-access", { data: { action: "status" } })).json()).path).toBeNull();
  const body = await (await independent.request.get(path)).text();
  expect(body).toContain("Test Act Tour"); expect(body).not.toContain("Related Indie");
  await api("feedback", { ...vote, action: null });
  expect(await (await independent.request.get(path)).text()).not.toContain("BEGIN:VEVENT");
  await api("calendar-access", { action: "disable" });
  expect((await independent.request.get(path)).status()).toBe(404);
  await independent.close();
});

test("personal discovery puts a later Spotify lineup match ahead of earlier unrelated concerts", async () => {
  const { discoverPicks } = await import("../lib/discover-picks");
  const show: Ranked = { id:"tm:early", title:"Early show", artists:[{name:"Unrelated"}], venue:"Hall", city:"Austin", region:"TX", country:"US", date:"2026-12-04", zone:"America/Chicago", status:"onsale", genres:["Rock"], source:"Ticketmaster", reasons:[], score:0 };
  const later = { ...show, id:"tm:later", date:"2026-12-29", artists:[{name:"Headliner"},{name:"Favorite"}] };
  const result = discoverPicks([show,later], [{name:"Favorite"}]);
  expect(result.map(e=>e.id)).toEqual([later.id]);
  expect(result[0].reasons[0]).toContain("Favorite");
  expect(discoverPicks([show], [])).toHaveLength(0);
});
