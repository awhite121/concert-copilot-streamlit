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
    const state = randomBytes(32).toString("base64url");
    const verifier = randomBytes(48).toString("base64url");
    jar.set(oauthCookie, [state, verifier, current.key].join("."), { httpOnly: true, sameSite: "lax", secure, path: "/api/spotify", maxAge: 600 });
    return NextResponse.redirect(authorize(state, verifier));
  }
  if (step === "callback") {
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
