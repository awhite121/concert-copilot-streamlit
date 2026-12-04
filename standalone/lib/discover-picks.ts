import { normalize, type Ranked } from "./domain";

export type ListeningArtist = { name: string; url?: string; evidence?: string };

// Compare the already ordered artist list directly with the concert billing.
export function discoverPicks(shows: Ranked[], artists: ListeningArtist[]) {
  const available = shows.filter(s => !["canceled","postponed"].includes(s.status));
  const artistKey = (name: string) => normalize(name).normalize("NFKD").replace(/\p{M}/gu, "").replace(/[’‘]/g, "'").replace(/[‐‑–—]/g, "-");
  const names = new Map<string, number>();
  const urls = new Map<string, number>();
  for (const [i, artist] of artists.entries()) {
    const key = artistKey(artist.name);
    if (!names.has(key)) names.set(key, i);
    if (artist.url) urls.set(artist.url.split("?")[0], i);
  }
  const matches = available.map(show => {
    const positions = (show.artists.length ? show.artists.map(a => a.name) : [show.title])
      .map(name => names.get(artistKey(name)));
    if (show.spotify) positions.push(urls.get(show.spotify.split("?")[0]));
    const found = positions.filter((i): i is number => i !== undefined);
    const index = found.length ? Math.min(...found) : -1;
    return { show, index };
  });
  return matches.filter(({ show, index }) => index >= 0 || show.score >= 2)
    .sort((a,b) => (a.index < 0 ? Infinity : a.index) - (b.index < 0 ? Infinity : b.index) || b.show.score - a.show.score)
    .map(({ show, index }) => ({ ...show, spotifyRank: index < 0 ? undefined : index + 1, reasons: index < 0 ? show.reasons : [artists[index].name + " is " + (artists[index].evidence || "in your Spotify listening profile") + " and is on this lineup.", ...show.reasons.filter(r => !r.startsWith("Listed near"))] }));
}
