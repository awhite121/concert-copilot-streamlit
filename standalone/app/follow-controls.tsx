"use client";
import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { follows, type FollowTarget } from "../lib/following";
import type { Show, Taste } from "../lib/domain";

export default function FollowControls({ show, taste, change }: { show: Show; taste: Taste; change: (target: FollowTarget, active: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const targets: FollowTarget[] = [];
  const artist = show.artists[0]?.name;
  if (artist && artist.length <= 100) targets.push({ kind: "artist", name: artist });
  if (show.venue && show.venue.length <= 100 && show.venue !== "Venue to be announced") targets.push({ kind: "venue", name: show.venue });
  return <div className="followControls">{targets.map(target => {
    const active = follows(taste, target);
    return <button type="button" className="secondary" aria-pressed={active} disabled={busy} key={target.kind} onClick={async () => {
      setBusy(true); setMessage("");
      try { await change(target, !active); setMessage(active ? "Removed from Following." : "Added to Following."); }
      catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
    }}>{active ? <Check size={15}/> : <Plus size={15}/>} {active ? "Following" : "Follow"} {target.name}</button>;
  })}{message && <small role="status">{message}</small>}</div>;
}
