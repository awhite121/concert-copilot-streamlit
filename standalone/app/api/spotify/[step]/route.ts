import { randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authorize, connectSpotify, spotifyReady } from "../../../../lib/spotify";
import { ServiceError } from "../../../../lib/catalog";
import { publicUrl } from "../../../../lib/request";
import { session } from "../../../../lib/store";

export const maxDuration = 20;
const oauthCookie = "encore_spotify_flow";
const secure = Boolean(process.env.VERCEL) || process.env.SPOTIFY_REDIRECT_URI?.startsWith("https:");
const brandedHost = "encoreconcerts.vercel.app";
const registeredHost = "encore-concerts-five.vercel.app";

function sameValue(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function GET(request: Request, { params }: { params: Promise<{ step: string }> }) {
  const { step } = await params;
  const url = publicUrl(request);
  const finish = (status: string) => NextResponse.redirect(new URL("/?spotify=" + status, url));
  if (!spotifyReady()) return finish("unconfigured");
  const jar = await cookies();
  if (step === "start") {
    const current = await session();
    if (!current) return finish("failed");
    const nonce = randomBytes(32).toString("base64url");
    const state = url.hostname === brandedHost ? "branded_" + nonce : nonce;
    const verifier = randomBytes(48).toString("base64url");
    jar.set(oauthCookie, [state, verifier, current.key].join("."), { httpOnly: true, sameSite: "lax", secure, path: "/api/spotify", maxAge: 600 });
    return NextResponse.redirect(authorize(state, verifier));
  }
  if (step === "callback") {
    // Spotify returns to its registered host. Finish on the origin holding the PKCE cookie.
    const returnedState = url.searchParams.get("state") || "";
    if (url.hostname === registeredHost && /^branded_[A-Za-z0-9_-]{43}$/.test(returnedState)) {
      const target = new URL("/api/spotify/callback", "https://" + brandedHost);
      for (const name of ["state", "code", "error"]) {
        const value = url.searchParams.get(name);
        if (value) target.searchParams.set(name, value);
      }
      return NextResponse.redirect(target, { headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
    }
    const [state, verifier, key] = (jar.get(oauthCookie)?.value || "").split(".");
    jar.set(oauthCookie, "", { path: "/api/spotify", maxAge: 0 });
    const current = await session(false);
    const code = url.searchParams.get("code");
    if (!state || !verifier || !current || key !== current.key || !code || !sameValue(state, url.searchParams.get("state") || "")) return finish("failed");
    try { await connectSpotify(code, verifier); return finish("connected"); }
    catch (error) { return finish(error instanceof ServiceError && error.status === 403 ? "restricted" : "failed"); }
  }
  return NextResponse.json({ error: "Unknown operation." }, { status: 404 });
}
