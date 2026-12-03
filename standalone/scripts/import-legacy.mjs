import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { DateTime } from "luxon";
import pg from "pg";

const { values } = parseArgs({ options: { source: { type: "string" }, mapping: { type: "string" }, apply: { type: "boolean" }, "match-connected": { type: "boolean" } } });
if (!values.source) throw new Error("Pass --source with an absolute path to the archived SQLite snapshot.");
const source = new DatabaseSync(resolve(values.source), { readOnly: true });
const owners = values.mapping ? JSON.parse(readFileSync(values.mapping, "utf8")) : {};
if (!owners || Array.isArray(owners) || typeof owners !== "object") throw new Error("Mapping must be a JSON object.");
const secret = process.env.ENCORE_SECRET;
if ((values.apply || values["match-connected"]) && ((!values.mapping && !values["match-connected"]) || !process.env.DATABASE_URL || !secret || secret.length < 32)) {
  throw new Error("Apply requires a verified ownership mapping, DATABASE_URL and the matching ENCORE_SECRET.");
}
if (Object.values(owners).some(value => typeof value !== "string" || !value.trim()) || new Set(Object.values(owners)).size !== Object.values(owners).length) {
  throw new Error("Each verified owner must have a distinct Spotify ID.");
}
const ownerKey = spotifyId => "spotify:" + createHmac("sha256", createHash("sha256").update(secret).digest()).update(spotifyId).digest("hex");
async function matchConnectedOwners() {
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000, statement_timeout: 10000 });
  try {
    for (const { user_id: id } of source.prepare("SELECT DISTINCT user_id FROM interactions WHERE user_id IS NOT NULL").all()) {
      if (!id || /^(demo|unknown_user|spotify_user)$/i.test(id) || Object.hasOwn(owners, id)) continue;
      const result = await db.query("SELECT 1 FROM encore_documents WHERE id=$1 AND value->>'spotifyToken' IS NOT NULL", [ownerKey(id)]);
      if (result.rowCount === 1) owners[id] = id;
    }
  } finally { await db.end(); }
}
if (values["match-connected"]) await matchConnectedOwners();
const labels = { want_to_go: "save", maybe: "maybe", not_for_me: "hide" };
const zones = {
  TX: "America/Chicago", IL: "America/Chicago", TN: "America/Chicago", NY: "America/New_York", CA: "America/Los_Angeles",
  AZ: "America/Phoenix", MO: "America/Chicago", NC: "America/New_York", PA: "America/New_York", SC: "America/New_York",
  ME: "America/New_York", WA: "America/Los_Angeles", CO: "America/Denver", MA: "America/New_York", GA: "America/New_York",
};
const report = new Map();
const batches = new Map();
const archivedActions = {};
const catalogGenres = [
  ["Indie", /indie/], ["Alternative", /alternative/], ["Rock", /rock|punk/], ["Pop", /pop/], ["Country", /country|bluegrass|americana/], ["Folk", /folk|singer.songwriter/],
  ["Hip-Hop", /hip.hop|\brap\b/], ["Electronic", /electronic|dance|house|techno/], ["R&B", /r&b|soul|funk/], ["Jazz", /jazz/],
  ["Latin", /latin|reggaeton/], ["Metal", /metal/], ["Classical", /classical|opera/], ["Blues", /blues/],
];
const safeHttps = url => {
  try { const result = new URL(url); return result.protocol === "https:" && !result.username && !result.password ? result.href : undefined; }
  catch { return undefined; }
};
function date(value) {
  const d = DateTime.fromISO(String(value || ""), { zone: "UTC" });
  return d.isValid ? d : null;
}
function venueZone(state, city) {
  const key = (city || "").trim().toLowerCase();
  if (state === "FL") return /^(pensacola|destin|panama city( beach)?|fort walton beach|niceville|miramar beach)$/.test(key) ? "America/Chicago" : "America/New_York";
  if (state === "NV") return key === "west wendover" ? "America/Denver" : "America/Los_Angeles";
  if (state === "TN" && /^(knoxville|chattanooga|johnson city|bristol|gatlinburg|sevierville|pigeon forge)$/.test(key)) return "America/New_York";
  if (state === "TX" && /^(el paso|socorro|horizon city|anthony)$/.test(key)) return "America/Denver";
  return zones[state];
}
function event(row) {
  const zone = venueZone(row.state, row.city);
  if (!row.event_id || !row.event_name || !row.venue || !row.city || !date(row.event_date) || !zone) return;
  let artists = [];
  try {
    artists = JSON.parse(row.artists_json || "[]").filter(name => typeof name === "string").map(name => ({ name })).slice(0, 20);
  } catch { /* The legacy listing can be displayed using its title. */ }
  if (/\btribute\b/i.test(row.event_name)) artists = [];
  const id = /^tm_[\w-]+$/.test(row.event_id) ? "tm:" + row.event_id.slice(3) : "legacy:" + row.event_id;
  const time = typeof row.event_time === "string" && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(row.event_time) ? row.event_time : undefined;
  const genres = catalogGenres.filter(([, pattern]) => [row.genre, row.subgenre].some(value => pattern.test(String(value || "").toLowerCase()))).map(([genre]) => genre);
  return { id, source: "Legacy", title: row.event_name, artists, date: date(row.event_date).toISODate(), time,
    venue: row.venue, city: row.city, region: row.state, country: "US", zone, status: "unknown",
    genres, tickets: safeHttps(row.url), image: safeHttps(row.image_url) };
}
const rows = source.prepare("SELECT id, user_id, event_id, event_name, venue, city, state, event_date, event_time, artists_json, url, image_url, genre, subgenre, action, created_at FROM interactions ORDER BY created_at, id").iterate();
for (const row of rows) {
  const user = row.user_id || "(missing)";
  const userRef = createHash("sha256").update(user).digest("hex").slice(0, 12);
  const owner = Object.hasOwn(owners, user) ? owners[user] : undefined;
  const rowReport = report.get(userRef) || { archived: 0, preferenceRows: 0, displayable: 0, unmapped: 0, unsupportedEvent: 0, mapped: 0 };
  report.set(userRef, rowReport);
  rowReport.archived++;
  archivedActions[row.action] = (archivedActions[row.action] || 0) + 1;
  if (!Object.hasOwn(labels, row.action)) continue;
  rowReport.preferenceRows++;
  const show = event(row);
  const created = date(row.created_at);
  if (!owner) rowReport.unmapped++;
  if (!show || !created) { rowReport.unsupportedEvent++; continue; }
  rowReport.displayable++;
  if (!owner) continue;
  rowReport.mapped++;
  const batch = batches.get(owner) || { marks: {}, journal: [] };
  batches.set(owner, batch);
  const action = labels[row.action];
  const updatedAt = created.toUTC().toISO();
  batch.marks[show.id] = { event: show, action, updatedAt, ranker: "legacy-import-v1" };
  batch.journal.push({ eventId: show.id, action, at: updatedAt, version: "legacy-import-v1",
    legacyRef: createHash("sha256").update(JSON.stringify([user, row.id, row.event_id, action, updatedAt])).digest("hex") });
}
console.log(JSON.stringify({ mode: values.apply ? "apply" : "dry-run", archivedActions, owners: Object.fromEntries(report) }, null, 2));
source.close();
if (!values.apply) process.exit(0);
if (!batches.size) throw new Error("No eligible history mapped to an account. Nothing was written.");

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000, statement_timeout: 10000 });
const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query("CREATE TABLE IF NOT EXISTS encore_documents (id text primary key, value jsonb not null, revision integer not null)");
  for (const [spotifyId, batch] of [...batches].sort(([a], [b]) => a.localeCompare(b))) {
    const id = ownerKey(spotifyId);
    const empty = { personal: { taste: { market: "austin", genres: [], artists: [], venues: [] }, marks: {} }, journal: [] };
    await client.query("INSERT INTO encore_documents VALUES($1,$2,1) ON CONFLICT DO NOTHING", [id, JSON.stringify(empty)]);
    const { value } = (await client.query("SELECT value FROM encore_documents WHERE id=$1 FOR UPDATE", [id])).rows[0];
    const seen = new Set((value.journal || []).map(item => item.legacyRef));
    const incoming = batch.journal.filter(entry => !seen.has(entry.legacyRef));
    if (!incoming.length) continue;
    const marks = { ...value.personal.marks };
    const changed = new Set(incoming.map(entry => entry.eventId));
    for (const eventId of changed) {
      const row = batch.marks[eventId];
      const previous = marks[eventId];
      const journalChanged = value.journal.some(entry => entry.eventId === eventId && entry.version !== "legacy-import-v1");
      if (!journalChanged && (!previous || previous.ranker === "legacy-import-v1" && previous.updatedAt <= row.updatedAt)) marks[eventId] = row;
    }
    const next = { ...value, personal: { ...value.personal, marks }, journal: [...value.journal, ...incoming] };
    await client.query("UPDATE encore_documents SET revision=revision+1, value=$2 WHERE id=$1", [id, JSON.stringify(next)]);
  }
  await client.query("COMMIT");
  console.log("Mapped preference history committed.");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
