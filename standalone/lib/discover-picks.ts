import { normalize, type Ranked } from "./domain";

export type ListeningArtist = { name: string; url?: string; evidence?: string };

// Compare the already ordered artist list directly with the concert billing.
export function discoverPicks(shows: Ranked[], artists: ListeningArtist[]) {
  const available = shows.filter(s => !["canceled","postponed"].includes(s.status));
  const matches = available.map(show => {
    const names = (show.artists.length ? show.artists.map(a => a.name) : [show.title]).map(normalize);
    const index = artists.findIndex(a => (a.url && show.spotify && a.url.split("?")[0] === show.spotify.split("?")[0]) || names.includes(normalize(a.name)));
    return { show, index };
  });
  return matches.filter(({ show, index }) => index >= 0 || show.score >= 2)
    .sort((a,b) => (a.index < 0 ? Infinity : a.index) - (b.index < 0 ? Infinity : b.index) || b.show.score - a.show.score)
    .map(({ show, index }) => ({ ...show, spotifyRank: index < 0 ? undefined : index + 1, reasons: index < 0 ? show.reasons : [artists[index].name + " is " + (artists[index].evidence || "in your Spotify listening profile") + " and is on this lineup.", ...show.reasons.filter(r => !r.startsWith("Listed near"))] }));
}
