import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { emptyPersonal, rank, rankerVersion, normalize, providerGenres } from "../lib/domain.ts";

const { values } = parseArgs({ options: { source: { type: "string" } } });
if (!values.source) throw new Error("Pass --source with the archived SQLite file.");
const db = new DatabaseSync(values.source, { readOnly: true });
const labels = { want_to_go: ["save", 3], maybe: ["maybe", 2], not_for_me: ["hide", 0] };
const rows = db.prepare(`SELECT user_id, session_id, event_id, event_name, event_date, event_time, venue, city,
    state, genre, subgenre, artists_json, action, created_at
  FROM interactions WHERE user_id IS NOT NULL AND session_id IS NOT NULL
    AND action IN ('want_to_go', 'maybe', 'not_for_me')
    AND event_id IS NOT NULL AND event_date IS NOT NULL AND created_at IS NOT NULL
  ORDER BY created_at`).all();
db.close();
const cutoff = rows[Math.floor(rows.length * .75)]?.created_at;
if (!cutoff) throw new Error("No usable feedback in this snapshot.");

function event(row) {
  let names = [];
  try { names = JSON.parse(row.artists_json).filter(name => typeof name === "string"); } catch { /* Treat missing artists as unknown. */ }
  if (/\btribut(e|es)\b/i.test(row.event_name || "")) names = [];
  return {
    id: row.event_id, title: row.event_name || "", date: row.event_date.slice(0, 10), time: row.event_time || undefined,
    artists: names.map(name => ({ name })), venue: row.venue || "", city: row.city || "", state: row.state,
    genres: providerGenres([row.genre || "", row.subgenre || ""]), status: "unknown",
  };
}

function related(a, b) {
  if (a.id === b.id) return true;
  if (!a.artists[0] || !b.artists[0] || !a.venue || !b.venue) return false;
  const days = Math.abs(Date.parse(a.date) - Date.parse(b.date)) / 86400000;
  return days <= 2 && normalize(a.artists[0].name) === normalize(b.artists[0].name)
    && normalize(a.venue) === normalize(b.venue) && normalize(a.city) === normalize(b.city);
}

const heldOut = new Map();
const prior = new Map();
for (const row of rows) {
  if (row.created_at < cutoff) {
    const records = prior.get(row.user_id) || new Map();
    prior.set(row.user_id, records);
    const candidate = event(row);
    records.set(candidate.id, { event: candidate, action: labels[row.action][0], updatedAt: row.created_at });
  } else {
    const key = row.user_id + "\u0000" + row.session_id;
    const group = heldOut.get(key) || { user: row.user_id, events: new Map() };
    heldOut.set(key, group);
    const candidate = event(row);
    group.events.set(candidate.id, { candidate, label: labels[row.action][1] });
  }
}

const precision = labels => labels.slice(0, 3).filter(n => n >= 2).length / 3;
const dcg = labels => labels.slice(0, 10).reduce((value, label, index) => value + (2 ** label - 1) / Math.log2(index + 2), 0);
const seen = new Map();
let groups = 0;
let candidates = 0;
const metrics = { chronology: { precisionAt3: 0, ndcgAt10: 0 }, personal: { precisionAt3: 0, ndcgAt10: 0 } };
for (const { user, events } of heldOut.values()) {
  const history = [...(prior.get(user)?.values() || [])];
  const evaluated = seen.get(user) || [];
  seen.set(user, evaluated);
  const remaining = [];
  for (const value of events.values()) {
    if (history.some(mark => related(mark.event, value.candidate)) || evaluated.some(candidate => related(candidate, value.candidate)) || remaining.some(item => related(item.candidate, value.candidate))) continue;
    remaining.push(value);
  }
  if (remaining.length < 3 || !remaining.some(r => r.label >= 2) || !remaining.some(r => r.label === 0)) continue;
  evaluated.push(...remaining.map(r => r.candidate));
  const relevance = new Map(remaining.map(r => [r.candidate.id, r.label]));
  const ideal = dcg(remaining.map(r => r.label).sort((a, b) => b - a));
  const items = remaining.map(r => r.candidate);
  const search = { genres: [], market: "austin" };
  const baseline = emptyPersonal();
  const personal = { ...baseline, marks: Object.fromEntries(history.map(mark => [mark.event.id, mark])) };
  groups++;
  candidates += items.length;
  for (const [name, prefs] of [["chronology", baseline], ["personal", personal]]) {
    const predicted = rank(items, prefs, search).map(candidate => relevance.get(candidate.id));
    metrics[name].precisionAt3 += precision(predicted);
    metrics[name].ndcgAt10 += dcg(predicted) / ideal;
  }
}

console.log(JSON.stringify({
  ranker: rankerVersion, featureSchema: ["catalog performer", "catalog genre", "direct preferences", "catalog chronology"],
  source: "legacy direct feedback and permitted catalog fields", cutoff, firstAt: rows[0]?.created_at, lastAt: rows.at(-1)?.created_at,
  labelRows: rows.length, eligibleSessions: groups, eligibleCandidates: candidates, ownerCount: prior.size,
  metrics: groups ? Object.fromEntries(Object.entries(metrics).map(([name, scores]) => [name, Object.fromEntries(Object.entries(scores).map(([score, total]) => [score, Number((total / groups).toFixed(4))]))])) : null,
  limitation: "Retrospective, labeled items only. The data cannot estimate cross-user ranking quality.",
}, null, 2));
