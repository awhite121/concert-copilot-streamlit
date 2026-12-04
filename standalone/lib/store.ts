import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Pool } from "pg";
import { cookies } from "next/headers";
import { emptyPersonal, type Mark, type Personal } from "./domain";
import { ServiceError } from "./catalog";

type Document<T> = { value: T; revision: number };
type Credentials = { owner?: string };
export type Journal = { eventId: string; at: string; action?: Mark["action"]; attendance?: boolean; reason?: string; context?: Mark["context"]; version: string };
export type Account = { personal: Personal; listeningHistory?: string[]; spotifySnapshot?: { artists: import("./discover-picks").ListeningArtist[]; updated: number; partial: boolean }; calendarToken?: string; spotifyToken?: string; journal: Journal[] };
const blankAccount = (): Account => ({ personal: emptyPersonal(), journal: [] });
const local = !process.env.VERCEL && !process.env.AWS_LAMBDA_FUNCTION_NAME;
const postgres = process.env.DATABASE_URL;
export const databaseReady = Boolean(postgres) || local;
const table = "encore_documents";
let sqlite: DatabaseSync | undefined;
let pool: Pool | undefined;
let initialized: Promise<unknown> | undefined;

function sqliteDb() {
  if (!sqlite) {
    const file = resolve(/* turbopackIgnore: true */ process.env.ENCORE_LOCAL_DB || ".encore/encore.sqlite");
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    sqlite = new DatabaseSync(file);
    sqlite.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS ${table} (id text primary key, value text not null, revision integer not null)`);
  }
  return sqlite;
}

async function pgDb() {
  if (!pool) pool = new Pool({ connectionString: postgres, max: 5, connectionTimeoutMillis: 4000, statement_timeout: 5000, allowExitOnIdle: true });
  initialized ??= pool.query(`CREATE TABLE IF NOT EXISTS ${table} (id text primary key, value jsonb not null, revision integer not null)`).catch(error => { initialized = undefined; throw error; });
  await initialized;
  return pool;
}

async function read<T>(id: string, fallback: () => T): Promise<Document<T>> {
  if (!databaseReady) return { value: fallback(), revision: 0 };
  if (postgres) {
    const db = await pgDb();
    const row = (await db.query<Document<T>>(`SELECT value, revision FROM ${table} WHERE id=$1`, [id])).rows[0];
    return row || { value: fallback(), revision: 0 };
  }
  const row = sqliteDb().prepare(`SELECT value, revision FROM ${table} WHERE id=?`).get(id) as Document<string> | undefined;
  return row ? { value: JSON.parse(row.value), revision: row.revision } : { value: fallback(), revision: 0 };
}

async function save<T>(id: string, revision: number, value: T) {
  const json = JSON.stringify(value);
  if (postgres) {
    const db = await pgDb();
    const result = revision === 0
      ? await db.query(`INSERT INTO ${table} VALUES($1,$2,1) ON CONFLICT DO NOTHING`, [id, json])
      : await db.query(`UPDATE ${table} SET value=$2, revision=revision+1 WHERE id=$1 AND revision=$3`, [id, json, revision]);
    return result.rowCount === 1;
  }
  return revision === 0
    ? sqliteDb().prepare(`INSERT INTO ${table} VALUES(?,?,1) ON CONFLICT DO NOTHING`).run(id, json).changes === 1
    : sqliteDb().prepare(`UPDATE ${table} SET value=?, revision=revision+1 WHERE id=? AND revision=?`).run(json, id, revision).changes === 1;
}

async function update<T>(id: string, fallback: () => T, change: (prev: T) => T) {
  if (!databaseReady) throw new ServiceError("Account history is unavailable until durable storage is configured.");
  for (let attempt = 0; attempt < 8; attempt++) {
    const old = await read(id, fallback);
    const next = change(old.value);
    if (next === old.value || await save(id, old.revision, next)) return next;
  }
  throw new ServiceError("History changed in another request. Please retry.", 409);
}

const sessionName = "encore_session";
const fingerprint = (token: string) => createHash("sha256").update(token).digest("hex");

export async function session(create = true) {
  const jar = await cookies();
  let token = jar.get(sessionName)?.value;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    if (!create) return;
    token = randomBytes(32).toString("base64url");
    jar.set(sessionName, token, { httpOnly: true, sameSite: "lax", secure: Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production" && !local, path: "/", maxAge: 60 * 60 * 24 * 365 });
  }
  const key = fingerprint(token);
  const document = (await read<Credentials>("session:" + key, () => ({}))).value;
  return { key, guest: "guest:" + key, owner: document.owner || "guest:" + key, connected: Boolean(document.owner) };
}

export const readAccount = async (owner: string) => (await read(owner, blankAccount)).value;
export const updateAccount = (owner: string, transform: (previous: Account) => Account) => update(owner, blankAccount, transform);

export async function bindSession(key: string, owner?: string) {
  await update<Credentials>("session:" + key, () => ({}), () => ({ owner }));
}

export async function limitRequests(bucket: string, maximum: number, windowMs: number) {
  if (!databaseReady) return false;
  const id = "limit:" + fingerprint(bucket);
  const now = Date.now();
  let allowed = false;
  await update(id, () => ({ count: 0, expires: 0 }), previous => {
    allowed = previous.expires <= now || previous.count < maximum;
    if (!allowed) return previous;
    return previous.expires <= now ? { count: 1, expires: now + windowMs } : { ...previous, count: previous.count + 1 };
  });
  return allowed;
}

export async function publishNight(id: string, night: import("./shared-night").SharedNight) {
  if (!databaseReady) throw new ServiceError("Shared plans are temporarily unavailable.");
  await save("shared-night:" + id, 0, night);
}

export async function readNight(id: string) {
  if (!/^[A-Za-z0-9_-]{24}$/.test(id)) return;
  return (await read<import("./shared-night").SharedNight | undefined>("shared-night:" + id, () => undefined)).value;
}

export async function calendarAccess(owner: string, action: "status" | "enable" | "disable") {
  if (action === "status") return (await readAccount(owner)).calendarToken;
  if (action === "disable") {
    await updateAccount(owner, old => old.calendarToken ? { ...old, calendarToken: undefined } : old);
    return;
  }
  const account = await updateAccount(owner, old => old.calendarToken ? old : { ...old, calendarToken: randomBytes(32).toString("base64url") });
  const token = account.calendarToken!;
  await save("calendar:" + fingerprint(token), 0, { owner });
  return token;
}
export async function subscriptionMarks(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return;
  const reference = await read<Credentials>("calendar:" + fingerprint(token), () => ({}));
  if (!reference.value.owner) return;
  const account = await readAccount(reference.value.owner);
  if (account.calendarToken === token) return account.personal.marks;
}
