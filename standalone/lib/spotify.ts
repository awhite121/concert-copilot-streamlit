import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import { safeUrl } from "./domain";
import { bindSession, databaseReady, readAccount, session, updateAccount } from "./store";
import { ServiceError } from "./catalog";

const config = () => ({ id: process.env.SPOTIFY_CLIENT_ID, callback: process.env.SPOTIFY_REDIRECT_URI, encore: process.env.ENCORE_SECRET });
export const spotifyReady = () => { const c = config(); return Boolean(databaseReady && c.id && c.callback && c.encore && c.encore.length >= 32); };
const tokenSchema = z.object({ access_token: z.string(), refresh_token: z.string().optional(), expires_in: z.number() });
const tokenFromDb = tokenSchema.extend({ expires_at: z.number() });
type Token = z.infer<typeof tokenFromDb>;

function cipherKey() {
  const secret = config().encore;
  if (!secret || secret.length < 32) throw new ServiceError("Spotify is not configured.");
  return createHash("sha256").update(secret).digest();
}

function encrypt(value: Token) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cipherKey(), iv);
  const payload = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return [iv, cipher.getAuthTag(), payload].map(item => item.toString("base64url")).join(".");
}

function decrypt(value: string) {
  const [iv, tag, payload] = value.split(".").map(item => Buffer.from(item, "base64url"));
  const cipher = createDecipheriv("aes-256-gcm", cipherKey(), iv);
  cipher.setAuthTag(tag);
  return tokenFromDb.parse(JSON.parse(Buffer.concat([cipher.update(payload), cipher.final()]).toString()));
}

export function authorize(state: string, verifier: string) {
  const c = config();
  const url = new URL("https://accounts.spotify.com/authorize");
  url.search = new URLSearchParams({
    response_type: "code", client_id: c.id!, redirect_uri: c.callback!, scope: "user-top-read", state,
    code_challenge_method: "S256", code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  }).toString();
  return url;
}

class ReconnectSpotify extends ServiceError {
  constructor() { super("Spotify authorization expired. Reconnect Spotify to view your taste.", 401); }
}

async function exchange(input: Record<string, string>, old?: Token): Promise<Token> {
  const c = config();
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...input, client_id: c.id! }), cache: "no-store", signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) {
    if (old && [400, 401].includes(response.status)) throw new ReconnectSpotify();
    throw new ServiceError("Spotify could not authorize this account. Confirm app access or continue manually.", 502);
  }
  const result = tokenSchema.parse(await response.json());
  return { ...result, refresh_token: result.refresh_token || old?.refresh_token, expires_at: Date.now() + result.expires_in * 1000 };
}

async function spotifyGet(path: string, token: Token) {
  const response = await fetch("https://api.spotify.com/v1/" + path, { headers: { Authorization: "Bearer " + token.access_token }, cache: "no-store", signal: AbortSignal.timeout(7000) });
  if (!response.ok) throw new ServiceError(response.status === 403 ? "This Spotify account is outside the app’s allowed access." : "Spotify profile is temporarily unavailable.", response.status === 403 ? 403 : 502);
  return response.json();
}

const profile = z.object({ id: z.string().min(1), display_name: z.string().nullable().optional() });
export function spotifyOwner(id: string) {
  return "spotify:" + createHmac("sha256", cipherKey()).update(id).digest("hex");
}

export async function connectSpotify(code: string, verifier: string) {
  const existing = await session(false);
  if (!existing) throw new ServiceError("Start Spotify authorization again.", 400);
  const token = await exchange({ grant_type: "authorization_code", code, redirect_uri: config().callback!, code_verifier: verifier });
  const me = profile.parse(await spotifyGet("me", token));
  const owner = spotifyOwner(me.id);
  const guest = await readAccount(existing.guest);
  const enc = encrypt(token);
  await updateAccount(owner, previous => ({
    ...previous, spotifyToken: enc,
    personal: {
      ...previous.personal,
      taste: previous.personal.lastSearch || previous.personal.taste.genres.length || previous.personal.taste.artists.length || previous.personal.taste.venues.length ? previous.personal.taste : guest.personal.taste,
      lastSearch: previous.personal.lastSearch || guest.personal.lastSearch,
      marks: { ...guest.personal.marks, ...previous.personal.marks },
    },
  }));
  await bindSession(existing.key, owner);
}

export async function spotifyProfile(owner: string, preview = false) {
  const account = await readAccount(owner);
  if (!account.spotifyToken) throw new ReconnectSpotify();
  const cached = account.spotifySnapshot;
  if (cached && Date.now() - cached.updated < (cached.partial ? 300_000 : 21_600_000)) {
    return { name: "Your Spotify artists", artists: cached.artists, partial: cached.partial };
  }
  let token = decrypt(account.spotifyToken);
  if (Date.now() + 45_000 >= token.expires_at) {
    try {
      if (!token.refresh_token) throw new ReconnectSpotify();
      token = await exchange({ grant_type: "refresh_token", refresh_token: token.refresh_token }, token);
      const updated = encrypt(token);
      const current = await updateAccount(owner, previous => previous.spotifyToken === account.spotifyToken ? { ...previous, spotifyToken: updated } : previous);
      if (!current.spotifyToken) throw new ReconnectSpotify();
      token = decrypt(current.spotifyToken);
    } catch (error) {
      if (error instanceof ReconnectSpotify) {
        const current = await updateAccount(owner, previous => previous.spotifyToken === account.spotifyToken ? { ...previous, spotifyToken: undefined } : previous);
        if (!current.spotifyToken) throw error;
        token = decrypt(current.spotifyToken);
      } else throw error;
    }
  }
  const artist = z.object({ name: z.string(), external_urls: z.object({ spotify: z.string().optional() }).optional() });
  const page = z.object({ items: z.array(z.union([artist.extend({ artists: z.array(artist) }), artist])), total: z.number(), next: z.string().nullable() });
  if (preview) {
    const first = page.parse(await spotifyGet("me/top/artists?time_range=long_term&limit=50", token));
    return { name: "Your Spotify artists", partial: true, artists: first.items.map((a, i) => ({
      name: a.name, url: safeUrl(a.external_urls?.spotify), evidence: "#" + (i + 1) + " on your long-term Spotify artist list",
    })) };
  }
  const ranges = ["long_term", "medium_term", "short_term"];
  const requests = (["artists", "tracks"] as const).flatMap(kind => ranges.map(range => ({ kind, range })));
  const lists = await Promise.allSettled(requests.map(async ({ kind, range }) => {
    const items: z.infer<typeof artist>[] = [];
    let offset = 0;
    while (true) {
      const batch = page.parse(await spotifyGet("me/top/" + kind + "?time_range=" + range + "&limit=50&offset=" + offset, token));
      for (const item of batch.items) {
        if ("artists" in item) items.push(...item.artists);
        else if (kind === "artists") items.push(item);
      }
      offset += batch.items.length;
      if (!batch.next || !batch.items.length || offset >= batch.total) break;
    }
    return items;
  }));
  const artists = new Map<string, { name: string; url?: string; evidence: string }>();
  const labels = ["long-term", "medium-term", "short-term"];
  for (const [i, list] of lists.entries()) {
    if (list.status !== "fulfilled") continue;
    for (const [index, item] of list.value.entries()) {
      const key = item.name.toLowerCase();
      if (!artists.has(key)) artists.set(key, { name: item.name, url: safeUrl(item.external_urls?.spotify), evidence: requests[i].kind === "artists" ? "#" + (index + 1) + " on your " + labels[i] + " Spotify artist list" : "credited on one of your " + labels[i % 3] + " top Spotify tracks" });
    }
  }
  if (!artists.size && !account.listeningHistory?.length && lists.every(list => list.status === "rejected")) throw new ServiceError("Spotify listening data is temporarily unavailable.", 502);
  const partial = lists.some(list => list.status === "rejected");
  const current = await updateAccount(owner, prev => {
    if (!prev.spotifyToken) throw new ReconnectSpotify();
    for (const item of prev.spotifySnapshot?.artists || []) {
      if (!artists.has(item.name.toLowerCase())) artists.set(item.name.toLowerCase(), { ...item, evidence: "in your Spotify listening history" });
    }
    for (const name of prev.listeningHistory || []) {
      if (!artists.has(name.toLowerCase())) artists.set(name.toLowerCase(), { name, evidence: "in your Spotify listening history" });
    }
    const saved = [...artists.values()];
    return { ...prev, listeningHistory: saved.map(a => a.name), spotifySnapshot: { artists: saved, updated: Date.now(), partial } };
  });
  return { name: "Your Spotify artists", artists: current.spotifySnapshot!.artists, partial };
}
