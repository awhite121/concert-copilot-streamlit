"use client";
import { useEffect, useState } from "react";

async function access(action: string) {
  const res = await fetch("/api/calendar-access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
  if (!res.ok) throw new Error("Couldn’t load calendar access. Try again.");
  const data = await res.json() as {path: string | null};
  return data.path ? new URL(data.path, location.origin).href : "";
}
export default function CalendarSubscription() {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!open) return;
    let active = true;
    setBusy(true); setMessage("");
    access("status").then(value => { if (active) setUrl(value); })
      .catch((e: Error) => { if (active) setMessage(e.message); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [open]);
  async function change(action: "enable" | "disable") {
    setBusy(true); setMessage("");
    try { setUrl(await access(action)); if (action === "disable") setMessage("Subscription link disabled."); }
    catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  return <section className="syncPanel">
    <button type="button" className="textLink" onClick={() => setOpen(!open)}>{open ? "Close calendar settings" : "Manage calendar sync"}</button>{open && <>
    <p>Your calendar app refreshes this feed on its own schedule. Anyone with the private link can read your saved shows.</p>
    {url ? <><div className="inlineActions"><a className="secondary button" href={url.replace(/^https?:/, "webcal:")}>Open calendar app</a>
      <button className="secondary" disabled={busy} onClick={async () => { try { await navigator.clipboard.writeText(url); setMessage("Subscription link copied."); } catch { setMessage("Select the link below to copy it."); }}}>Copy subscription link</button>
      <button className="textLink" disabled={busy} onClick={() => change("disable")}>Disable link</button></div>
      <label>Private calendar URL<input readOnly value={url} onFocus={e => e.target.select()}/></label></>
    : <button className="secondary" disabled={busy} onClick={() => change("enable")}>Create private subscription</button>}
    {message && <p role="status">{message}</p>}
  </>}</section>;
}
