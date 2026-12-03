export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).host === (request.headers.get("host") || new URL(request.url).host); }
  catch { return false; }
}

export function publicUrl(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (host && /^[\w.\-:[\]]+$/.test(host)) url.host = host;
  if (process.env.VERCEL) url.protocol = "https:";
  return url;
}
