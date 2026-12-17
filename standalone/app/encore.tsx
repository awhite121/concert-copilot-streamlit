"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, AudioLines, Bookmark, CalendarDays, Check, ChevronDown, CircleHelp, Clock, Compass, Heart, MapPin, Music2, Search as SearchIcon, SlidersHorizontal, Sparkles, Ticket, UserRound, X } from "lucide-react";
import { DateTime } from "luxon";
import {
  dateLabel, dateRange, defaultSearch, emptyPersonal, genres, localClock, marketFor, marketSchema, markets,
  markForShow, passReasons, priceLabel, rank, type Action, type Bootstrap, type Genre, type MarketId, type Mark, type Personal, type Ranked, type Search, type Show,
} from "../lib/domain";
import { returningSearch, setFollow, type FollowTarget } from "../lib/following";
import FollowControls from "./follow-controls";
import FollowingShows from "./following-shows";
import { discoverPicks, type ListeningArtist } from "../lib/discover-picks";
import CalendarSubscription from "./calendar-subscription";
import { distinctShows, ticketLink } from "./ticket-links";
import ShowCalendar from "./show-calendar";

type Tab = "Discover" | "Saved" | "Calendar" | "Profile";
type Catalog = { events: Show[]; partial: boolean; source: string; unavailable?: string[] };
type Notice = { text: string; undo?: () => void };
const tabs = [{ name: "Discover", icon: Compass }, { name: "Saved", icon: Bookmark }, { name: "Calendar", icon: CalendarDays }, { name: "Profile", icon: UserRound }] as const;
const initial = { personal: emptyPersonal(), demo: emptyPersonal(true), durable: false, live: false, spotify: false, copilot: false, connected: false };
export async function api<T>(operation: string, data: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/" + operation, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data), signal });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || "Something went wrong. Try again.");
  return value as T;
}

function Collection({ title, children }: { title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return <div><button type="button" className="textLink" onClick={() => dialog.current?.showModal()}>{title} ↗</button>
    <dialog ref={dialog} className="chooseDialog"><button className="closeDialog" aria-label="Close" onClick={() => dialog.current?.close()}><X/></button>
      <h3>{title}</h3>{children}
    </dialog></div>;
}

function Choices({ label, options, value, change }: {label: string; options: string[]; value: string; change: (value: string) => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [term, setTerm] = useState("");
  return <div className="choice"><span className="fieldLabel">{label}</span>
    <button type="button" className="choiceTrigger" onClick={() => { setTerm(""); dialog.current?.showModal(); }}>{value}</button>
    <dialog ref={dialog} className="chooseDialog">
      <button type="button" className="closeDialog" aria-label="Close" onClick={() => dialog.current?.close()}><X/></button>
      <h3>{label}</h3>
      <input type="search" placeholder={"Search " + label.toLowerCase()} value={term} onChange={e => setTerm(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); dialog.current?.querySelector<HTMLButtonElement>(".choiceList button")?.click(); } }}/>
      <div className="choiceList">{options.filter(item => item.toLowerCase().includes(term.trim().toLowerCase())).map(item =>
        <button key={item} type="button" aria-pressed={item === value} onClick={() => { change(item); dialog.current?.close(); }}>{item}</button>)}</div>
    </dialog>
  </div>;
}

function MarketInput({ market, choose }: { market: MarketId; choose: (id: MarketId) => void }) {
  const cities = markets.map(m => m.city + ", " + m.region);
  return <Choices label="City" options={cities} value={cities[markets.findIndex(m => m.id === market)]} change={city => choose(markets[cities.indexOf(city)].id)}/>;
}

function Genres({ value, change }: { value: Genre[]; change: (value: Genre[]) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const toggle = (g: Genre) => change(value.includes(g) ? value.filter(v => v !== g) : [...value, g]);
  return <div className="picker"><span className="fieldLabel">Genres</span>
    <button className="choiceTrigger" type="button" onClick={() => dialog.current?.showModal()}><Music2 size={17}/> {value.length ? `${value.length} selected` : "All genres"} </button>
    <dialog className="chooseDialog" ref={dialog}><h3>Genres</h3><div className="choiceList">

      <button type="button" onClick={() => change([])}>All genres {!value.length && <Check size={14}/>}</button>
      {genres.map(g => <label key={g}><input type="checkbox" checked={value.includes(g)} onChange={() => toggle(g)}/>{g}</label>)}
    </div><button className="primary" type="button" onClick={() => dialog.current?.close()}>Done</button></dialog>
    {!!value.length && <div className="chips">{value.map(g => <button type="button" key={g} onClick={() => toggle(g)} aria-label={`Remove ${g}`}>{g}<X size={13}/></button>)}</div>}
  </div>;
}

function Artwork({ show }: { show: Show }) {
  const [choice, setChoice] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const images = [...new Set([show.image, ...(show.images || [])].filter((item): item is string => Boolean(item)))].filter(item => !failed.includes(item));
  const index = choice % Math.max(1, images.length);
  const image = images[index];
  const genres = show.genres;
  const palettes = genres.includes("Electronic") ? [1, 1, 5]
    : genres.some(g => g === "Country" || g === "Folk") ? [2, 2, 5, 0]
    : genres.some(g => g === "Hip-Hop" || g === "Pop" || g === "Latin") ? [3, 3, 1]
    : genres.some(g => g === "Jazz" || g === "Blues" || g === "R&B") ? [4, 4, 3]
    : genres.some(g => g === "Indie" || g === "Alternative") ? [5, 5, 3, 0]
    : genres.some(g => g === "Rock" || g === "Metal") ? [0, 0, 5]
    : [0, 1, 2, 3, 4, 5];
  const hash = [...show.id].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 0);
  const color = palettes[hash % palettes.length];
  return <div className="cardArt" data-cover={color} data-provider-art={Boolean(image)}>
    <div className="artFallback" aria-hidden="true"/>
    {image && <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(items => [...items, image])}/>}
    <span className="imageDate">{dateLabel(show.date)}</span>
    {["canceled", "postponed", "rescheduled"].includes(show.status) && <span className="eventStatus">{show.status}</span>}
    {images.length > 1 && <div className="artControls" aria-label="Show photos">
      <button onClick={() => setChoice(index + images.length - 1)} aria-label="Previous photo"><ArrowLeft size={14}/></button>
      <span>{index + 1}/{images.length}</span>
      <button onClick={() => setChoice(index + 1)} aria-label="Next photo"><ArrowRight size={14}/></button>
    </div>}
  </div>;
}

function spotifyLink(show: Show) {
  if (show.spotify) return { url: show.spotify, label: "Listen on Spotify" };
  const headliner = show.artists[0]?.name?.trim() || (show.source === "Venue calendar" ? show.title : undefined);
  return headliner && show.source !== "Demo" ? { url: "https://open.spotify.com/search/" + encodeURIComponent(headliner), label: "Find on Spotify" } : undefined;
}

function Card({ show, mark, open, plan, act, hero = false }: {
  show: Ranked; mark?: Mark; open: () => void; plan: () => void; act: (action: Action, reason?: string) => void; hero?: boolean;
}) {
  const [choosingReason, setChoosingReason] = useState(false);
  const title = show.artists[0]?.name || show.title;
  const spotify = spotifyLink(show);
  const extraListings = show.listings?.filter(listing => listing.id !== show.id && listing.url && listing.url !== show.tickets);
  return <article className={`card ${hero ? "featured" : "compact"}`} data-event={show.id}>
    <Artwork key={show.id} show={show}/>
    <div className="cardBody">
      <div className="cardMeta"><span>{show.genres.join(" · ")}</span><span>{show.time ? localClock(show.time) : "Time TBA"}</span></div>
      <h3><button onClick={open}>{title}<ArrowUpRight size={17}/></button></h3>
      {show.title !== title && <p className="tour">{show.title}</p>}
      <p className="venue"><MapPin size={15}/>{show.venue} · {show.city}{show.age && " · " + show.age}</p>
      {show.reasons[0] && !show.reasons[0].startsWith("Listed near") && <p className="reason"><Sparkles size={15}/>{show.reasons[0]}</p>}
      <div className="cardLinks"><span>{show.price && priceLabel(show)}{show.price && <small>{show.price.source || show.source}</small>}</span>
        {!!extraListings?.length && extraListings.map(listing => <a className="textLink" key={listing.id} href={ticketLink(listing.url)} target="_blank" rel="noreferrer">{listing.source} listing <ArrowUpRight size={13}/></a>)}
      </div>
      <div className="cardPrimary">
        {show.tickets && <a className="cardTicket" href={ticketLink(show.tickets)} target="_blank" rel="noreferrer"><Ticket size={16}/>{show.source === "Ticketmaster" ? "Get tickets" : show.source === "Venue calendar" ? "Venue listing" : "View listing"}</a>}
        {spotify && <a className="cardSpotify" href={spotify.url} target="_blank" rel="noreferrer"><Music2 size={16}/>{spotify.label.startsWith("Find") ? "Find on Spotify" : "Spotify"}</a>}
        <button className="cardPlan" onClick={plan}><MapPin size={16}/> Plan night</button>
      </div>
      <div className="cardActions">
        <button aria-pressed={mark?.action === "save"} onClick={() => act("save")}><Bookmark size={16}/>{mark?.action === "save" ? "Saved" : "Save"}</button>
        <button aria-pressed={mark?.action === "maybe"} onClick={() => act("maybe")}>Maybe</button>
        <button aria-pressed={mark?.action === "hide"} aria-expanded={choosingReason} onClick={() => mark?.action === "hide" ? act("hide") : setChoosingReason(!choosingReason)}>{mark?.action === "hide" ? "Restore" : "Not for me"}</button>
      </div>
      {choosingReason && <div className="passReasons" aria-label="Reason for passing">
        {Object.entries(passReasons).map(([key, label]) => <button key={key} onClick={() => { setChoosingReason(false); act("hide", key); }}>{label}</button>)}
        <button onClick={() => { setChoosingReason(false); act("hide"); }}>Just hide it</button>
      </div>}
    </div>
  </article>;
}

export default function Encore() {
  const [account, setAccount] = useState<Bootstrap>(initial);
  const [mode, setMode] = useState<"intro" | "demo" | "manual">("intro");
  const [tab, setTab] = useState<Tab>("Discover");
  const [query, setQuery] = useState<Search>(() => defaultSearch());
  const [applied, setApplied] = useState<Search>();
  const [result, setResult] = useState<Catalog>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<Notice>();
  const [open, setOpen] = useState<Show>();
  const [plannerOnOpen, setPlannerOnOpen] = useState(false);
  const [copilot, setCopilot] = useState<{ event?: Show }>();
  const [sort, setSort] = useState<"match" | "soon">();
  const [listening, setListening] = useState<ListeningArtist[]>();
  const [partialTaste, setPartialTaste] = useState(false);
  const [spotifyProblem, setSpotifyProblem] = useState(false);
  const [retryTaste, setRetryTaste] = useState(0);
  const [showLimit, setShowLimit] = useState(18);
  const [venue, setVenue] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [savedView, setSavedView] = useState<"shows" | "following">("shows");
  const [detailMarket, setDetailMarket] = useState<MarketId>("austin");
  const [savedFilter, setSavedFilter] = useState("save");
  const [past, setPast] = useState(false);
  const searchRequest = useRef<AbortController | undefined>(undefined);
  const bootstrapRequest = useRef<Promise<Bootstrap> | undefined>(undefined);
  const currentMode = useRef(mode);
  const pending = useRef(false);
  const demo = mode === "demo";
  const personal = demo ? account.demo : account.personal;

  useEffect(() => {
    setListening(account.connected && mode === "manual" ? account.savedArtists : undefined); setSpotifyProblem(false);
    if (!account.connected || mode !== "manual") return;
    const controller = new AbortController();
    let finished = false;
    if (!account.savedArtists?.length) {
      void api<{ artists: ListeningArtist[] }>("spotify-preview", {}, controller.signal).then(data => {
        if (!finished && !controller.signal.aborted && data.artists.length) { setListening(data.artists); setPartialTaste(true); }
      }).catch(() => {});
    }
    api<{ artists: ListeningArtist[]; partial?: boolean }>("spotify-profile", {}, controller.signal)
      .then(data => { finished = true; if (!controller.signal.aborted) { setListening(data.artists); setPartialTaste(!!data.partial); } })
      .catch(() => { if (!controller.signal.aborted) setSpotifyProblem(true); });
    return () => controller.abort();
  }, [account.connected, account.savedArtists, mode, retryTaste]);

  async function run(next: Search) {
    searchRequest.current?.abort();
    const controller = new AbortController();
    searchRequest.current = controller;
    setBusy(true); setError(""); setResult(undefined); setApplied(next); setShowLimit(18); setVenue("");
    try {
      await bootstrapRequest.current?.catch(() => undefined);
      if (controller.signal.aborted) return;
      const first = DateTime.fromISO(next.start, { zone: "utc" });
      const last = DateTime.fromISO(next.end, { zone: "utc" });
      const span = last.diff(first, "days").days;
      const windows: Search[] = [];
      if (!next.demo && span >= 28) {
        for (let start = first; start <= last; start = start.plus({ days: 28 })) {
          windows.push({ ...next, start: start.toISODate()!, end: DateTime.min(last, start.plus({ days: 27 })).toISODate()! });
        }
      } else windows.push(next);
      const events = new Map<string, Show>();
      const sources = new Set<string>();
      const unavailable = new Set<string>();
      let partial = false;
      let completed = 0;
      for (const window of windows) {
        if (controller.signal.aborted) return;
        try {
          const page = await api<Catalog>("search", window, controller.signal);
          for (const show of page.events) events.set(show.id, show);
          for (const source of page.source.split(" · ")) sources.add(source);
          for (const missing of page.unavailable || []) unavailable.add(missing);
          partial ||= page.partial;
          completed++;
        } catch (error) {
          if (controller.signal.aborted) return;
          if (windows.length === 1) throw error;
          partial = true;
          unavailable.add(window.start + " through " + window.end);
        }
      }
      if (!completed) throw new Error("Concert search could not load these dates. Please retry.");
      const data = { events: distinctShows([...events.values()]), partial, source: [...sources].join(" · "), unavailable: [...unavailable] };
      if (!controller.signal.aborted && searchRequest.current === controller) {
        setResult(data);
        if (next.demo) localStorage.setItem("encore-demo-search", JSON.stringify(next));
        else void api<{ searches: Search[] }>("remember", next, controller.signal).then(({ searches }) => {
          if (!controller.signal.aborted) setAccount(p => ({ ...p, personal: { ...p.personal, lastSearch: next, searches } }));
        }).catch(() => {});
      }
    } catch (err) {
      if (!controller.signal.aborted) setError((err as Error).message);
    } finally {
      if (searchRequest.current === controller) setBusy(false);
    }
  }

  useEffect(() => {
    let mounted = true;
    const requested = new URLSearchParams(window.location.search);
    const status = requested.get("spotify");
    if (status) {
      window.history.replaceState({}, "", "/");
      if (status === "connected") setNotice({ text: "Spotify connected. Discover will check local lineups for your top artists." });
      else setNotice({ text: status === "unconfigured" ? "Spotify is unavailable here. You can continue without Spotify." : status === "restricted" ? "Spotify access is invite-only. You can follow artists, save concerts, and plan your night here." : "Spotify couldn’t connect. Live concert discovery is available below." });
    }
    const city = marketSchema.safeParse(requested.get("city"));
    const sharedId = city.success ? requested.get("show") : null;
    const prior: string | null = requested.get("home") === "1" ? "intro" : status || city.success ? "manual" : requested.get("demo") === "1" ? "demo" : "intro";
    if (requested.get("home") === "1") localStorage.setItem("encore-mode", "intro");
    else if (status || city.success) localStorage.setItem("encore-mode", "manual");
    let demoState: Personal | undefined;
    try { demoState = JSON.parse(localStorage.getItem("encore-demo") || "null") || undefined; } catch { /* Local demo state is optional. */ }
    if (demoState) setAccount(previous => ({ ...previous, demo: demoState! }));
    if (prior === "demo" || prior === "manual") {
      currentMode.current = prior;
      setMode(prior);
    }
    bootstrapRequest.current ??= api<Bootstrap>("session", {});
    bootstrapRequest.current.then(data => {
      if (!mounted) return;
      setAccount(previous => ({ ...data, demo: previous.demo }));
      if (currentMode.current === "manual" && prior) {
        const next = city.success ? defaultSearch(city.data) : returningSearch(data.personal);
        setQuery(next);
        if (searchRequest.current == null) void run(next);
        if (sharedId && city.success) {
          void api<Show>("event", { id: sharedId, market: city.data }).then(show => {
            if (mounted && currentMode.current === "manual") { setOpen(show); setDetailMarket(city.data); setPlannerOnOpen(requested.get("plan") === "1"); }
          }).catch(() => { if (mounted) setNotice({ text: "That listing is unavailable. Browse upcoming shows below." }); });
        }
      }
    }).catch(() => {});
    if (prior === "demo") {
      let next = defaultSearch("austin", true);
      try { next = { ...next, ...JSON.parse(localStorage.getItem("encore-demo-search") || "{}") }; } catch { /* Use the preset. */ }
      setQuery(next); void run(next);
    }
    return () => { mounted = false; searchRequest.current?.abort(); };
    // Restore the latest search only when this screen mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function enter(nextMode: "intro" | "demo" | "manual") {
    searchRequest.current?.abort();
    setBusy(false); setError(""); setNotice(undefined); setResult(undefined); setApplied(undefined); setOpen(undefined); setCopilot(undefined);
    currentMode.current = nextMode;
    setSort(undefined); setMode(nextMode); setTab("Discover");
    localStorage.setItem("encore-mode", nextMode);
    if (nextMode === "demo") {
      const next = defaultSearch("austin", true);
      setQuery(next); void run(next);
    } else if (nextMode === "manual") {
      const next = returningSearch(account.personal);
      setQuery(next); void run(next);
    }
    window.scrollTo(0, 0);
  }

  function goHome() {
    window.history.replaceState({}, "", "/");
    enter("intro");
  }

  function navigate(next: Tab) { setOpen(undefined); setCopilot(undefined); setTab(next); window.scrollTo(0, 0); }

  async function feedback(event: Show, action?: Action, reason?: string, attendance?: boolean) {
    if (pending.current) return;
    const old = markForShow(personal.marks, event);
    const markId = old?.event.id || event.id;
    const newMark: Mark = { event: { ...event, id: markId }, action, reason, attendedAt: attendance == null ? old?.attendedAt : attendance ? new Date().toISOString() : undefined, updatedAt: new Date().toISOString(), context: applied };
    const key = demo ? "demo" : "personal";
    const update = (mark?: Mark) => setAccount(previous => {
      const marks = { ...previous[key].marks };
      if (mark && (mark.action || mark.attendedAt)) marks[markId] = mark;
      else delete marks[markId];
      const replacement = { ...previous[key], marks };
      return { ...previous, [key]: replacement };
    });
    pending.current = true;
    update(newMark);
    try {
      if (demo) {
        const marks = { ...personal.marks };
        if (newMark.action || newMark.attendedAt) marks[markId] = newMark;
        else delete marks[markId];
        localStorage.setItem("encore-demo", JSON.stringify({ ...personal, marks }));
      } else {
        const value = await api<{ mark?: Mark }>("feedback", { id: markId, action: action ?? null, reason, context: applied, market: (applied || query).market, attendance });
        update(value.mark);
      }
      if (action === "hide") setOpen(undefined);
      setNotice({ text: attendance !== undefined ? (attendance ? "Marked as attended." : "Attendance removed.") : action === "save" ? "Added to Saved." : action === "maybe" ? "Added to Maybe." : action === "hide" ? "Show hidden." : "Feedback cleared.",
        undo: () => { void feedback(event, old?.action, old?.reason, attendance === undefined ? undefined : Boolean(old?.attendedAt)); } });
    } catch (err) { update(old); setNotice({ text: (err as Error).message }); }
    finally { pending.current = false; }
  }

  const ranked = useMemo(() => result && applied ? rank(result.events, personal, applied).filter(r => markForShow(personal.marks, r)?.action !== "hide") : [], [result, applied, personal]);
  const visible = ranked.filter(r => !venue || r.venue === venue);
  const personalView = sort ? sort === "match" : demo || account.connected || !!(personal.taste.genres.length || personal.taste.artists.length || personal.taste.venues.length || Object.keys(personal.marks).length);
  const personalRanks = useMemo(() => applied && result ? rank(result.events, personal, { ...applied, genres: [] }) : [], [applied, result, personal]);
  const byId = new Map(personalRanks.map(show => [show.id, show]));
  const matches = personalView ? discoverPicks(visible.map(show => byId.get(show.id) || show), listening || []) : [];
  const direct = matches.filter(show => show.spotifyRank !== undefined);
  const picks = direct.length ? direct : matches.slice(0, 3);
  const featured = new Set(picks.map(s => s.id));
  const matched = new Set(matches.map(s => s.id));
  const rest = personalView ? [...matches.filter(s => !featured.has(s.id)), ...visible.filter(s => !matched.has(s.id))] : [...visible].sort((a,b) => a.date.localeCompare(b.date) || (a.time || "99").localeCompare(b.time || "99"));
  const marks = Object.values(personal.marks);
  const selected = open ? matches.find(show => show.id === open.id) || rank([open], personal, applied || query)[0] : undefined;
  const openShow = (show: Show, plan = false, market = (applied || query).market) => { setPlannerOnOpen(plan); setDetailMarket(market); setOpen(show); };
  async function changeFollow(target: FollowTarget, active: boolean) {
    const taste = demo ? setFollow(personal.taste, target, active) : await api<Personal["taste"]>("follow", { ...target, active });
    const key = demo ? "demo" : "personal";
    if (demo) localStorage.setItem("encore-demo", JSON.stringify({ ...personal, taste }));
    setAccount(previous => ({ ...previous, [key]: { ...previous[key], taste } }));
  }
  const card = (show: Ranked, hero = false, market = (applied || query).market) => <Card key={show.id} show={show} mark={markForShow(personal.marks, show)} hero={hero} open={() => openShow(show, false, market)} plan={() => openShow(show, true, market)}
    act={(action, reason) => void feedback(show, markForShow(personal.marks, show)?.action === action ? undefined : action, reason)}/>;
  const fromMarks = (entries: Mark[]) => rank(entries.map(m => m.event), personal, applied || query);

  return <>
    <header className="top"><div className="shell topInner">
      <button className="brand" aria-label="Encore home" onClick={goHome}><span className="brandMark"><AudioLines size={21}/></span>encore<span className="brandDot">.</span></button>
      {mode !== "intro" ? <nav aria-label="Main navigation">{tabs.map(({ name, icon: Icon }) => <button key={name} aria-current={tab === name ? "page" : undefined} onClick={() => navigate(name)}><Icon size={19}/><span>{name}</span></button>)}<button className="assistantNav" onClick={() => setCopilot({})}><Sparkles size={19}/><span>AI Assistant</span></button></nav> : <span className="brandCaption">LIVE MUSIC</span>}
      {mode !== "intro" && <button className="secondary" onClick={goHome}>Home</button>}
      {demo && <button className="topMode" onClick={() => enter("manual")}>Exit demo <ArrowUpRight size={15}/></button>}
    </div></header>
    {mode === "intro" ? <main className="shell landing">
      <section className="intro">
        <div className="introCopy">
          <h1>Find your<br/>next <em>show.</em></h1>
          <p>Discover live music near you or match concerts to your Spotify listening.</p>
          <div className="entryActions">
            <button className="primary" onClick={() => enter("manual")}>Browse live shows <ArrowRight size={17}/></button>
            <a className="secondary button" href="/api/spotify/start"><Music2 size={19}/> {account.connected ? "Reconnect Spotify" : "Connect Spotify"} <ArrowUpRight size={17}/></a>
          </div>
          <button className="skip" onClick={() => enter("demo")}>Try the demo <ArrowRight size={16}/></button>
        </div>
        <div className="deck" aria-hidden="true"><div className="disc"><div className="label"><AudioLines size={44}/><b>encore.</b></div></div></div>
      </section>
    </main> : <main className="shell appMain">
      {demo && <div className="demoBand"><span><span className="liveDot"/> Demo mode</span><span>Fictional shows · activity stays in this browser</span></div>}
      {tab === "Discover" && <>
        <form className="searchPanel" onSubmit={e => { e.preventDefault(); void run(query); }}>
          <div className="searchGrid">
            <MarketInput market={query.market} choose={market => setQuery({ ...query, market })}/>
            <label>Start date<input type="date" value={query.start} required onChange={e => setQuery({ ...query, start: e.target.value })}/></label>
            <label>End date<input type="date" value={query.end} min={query.start} required onChange={e => setQuery({ ...query, end: e.target.value })}/></label>
            <Genres value={query.genres} change={chosen => setQuery({ ...query, genres: chosen })}/>
            <button className="primary find" type="submit"><SearchIcon size={18}/> Find shows</button>
          </div>
          <div className="shortcuts">
            <button type="button" onClick={() => setQuery({ ...query, ...dateRange(query.market, "weekend") })}>This weekend</button>
            <button type="button" onClick={() => setQuery({ ...query, ...dateRange(query.market) })}>Next 30 days</button>
            {ranked.length > 0 && <label className="venueSelect">Venue
              <select value={venue} onChange={e => { setVenue(e.target.value); setShowLimit(18); }}>
                <option value="">All venues</option>
                {Array.from(new Set(ranked.map(r => r.venue))).sort().map(name => <option key={name}>{name}</option>)}
              </select>
            </label>}
            <button type="button" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}><SlidersHorizontal size={14}/> More filters</button>
            {advanced && <div className="extraFields">
              <label>Radius (miles)<input type="number" min="5" max="75" value={query.radius} onChange={e => setQuery({ ...query, radius: Number(e.target.value) })}/></label>
              <label>Max starting ticket price<input aria-label="Max starting ticket price" type="number" min="1" max="10000" value={query.budget ?? ""} onChange={e => setQuery({ ...query, budget: e.target.value ? Number(e.target.value) : undefined })}/></label>
            </div>}
          </div>
        </form>
        {busy && <div className="state" role="status"><div className="equalizer"><i/><i/><i/><i/><i/></div><h2>Finding shows</h2><p>{demo ? "Loading the demo lineup." : "Checking the concert sources for your dates."}</p></div>}
        {error && <div className="state" role="alert"><CircleHelp/><h2>Search unavailable</h2><p>{error}</p><button className="secondary" onClick={() => void run(query)}>Retry search</button></div>}
        {!busy && !error && !result && <div className="state"><ArrowDown size={22}/><h2>Start with a city</h2><p>{account.live ? "Search your dates to see upcoming concerts." : "You can explore the full discovery flow in demo mode."}</p></div>}
        {result && <section className="results">
          <div className="resultsHeader"><h2>{applied && marketFor(applied.market).city}</h2>
          <div className="calendarViews" aria-label="Discovery view"><button className="secondary" aria-pressed={personalView} onClick={() => setSort("match")}>For you</button><button className="secondary" aria-pressed={!personalView} onClick={() => setSort("soon")}>Browse by date</button></div></div>
          {spotifyProblem && !listening && <button className="textLink" onClick={() => setRetryTaste(n => n+1)}>Retry Spotify</button>}
          {result.partial && <p role="status">Some listings are unavailable. <button className="textLink" onClick={() => applied && void run(applied)}>Retry</button></p>}
          {!visible.length && <div className="state"><h2>No matching shows</h2><p>Try a wider date range or clear some filters.</p></div>}
          {direct.length > 0 && <h3>Direct Spotify matches</h3>}
          {picks.length > 0 && <div className="cardGrid">{picks.map(s => card(s, true))}</div>}
          {rest.length > 0 && <>{picks.length > 0 && <h2 className="sectionHeading">More concerts</h2>}<div className="cardGrid">{rest.slice(0, showLimit).map(s => card(s))}</div>{rest.length > showLimit && <button className="secondary moreShows" onClick={() => setShowLimit(showLimit + 18)}>Show more concerts ({rest.length - showLimit} remaining)</button>}</>}
        </section>}
      </>}
      {tab === "Saved" && <section className="innerPage">
        <div className="kicker"><span/> YOUR LINEUP</div><h1>Saved <em>shows.</em></h1>
        <div className="calendarViews"><button className="secondary" aria-pressed={savedView === "shows"} onClick={() => setSavedView("shows")}>My shows</button>
        <button className="secondary" aria-pressed={savedView === "following"} onClick={() => setSavedView("following")}>Following</button></div>
        {savedView === "following" ? <FollowingShows personal={personal} demo={demo} manage={() => navigate("Profile")} card={(show, market) => card(show, false, market)}/> : <>
        <div className="viewFilters">{(["save","maybe","hide","attended"] as const).map((id,i) => <button key={id} className="secondary" aria-pressed={savedFilter===id} onClick={() => {setSavedFilter(id);setPast(id==="attended");}}>{["Saved","Maybe","Hidden","Attended"][i]}</button>)}<button className="textLink" onClick={() => setPast(!past)}>{past?"View upcoming":"View past"}</button></div>
        {(() => { const shown = fromMarks(marks.filter(m => (savedFilter === "attended" ? m.attendedAt : m.action === savedFilter)
          && (savedFilter === "attended" || savedFilter === "hide" || (m.event.date < DateTime.now().setZone(m.event.zone).toISODate()!) === past)));
          return shown.length ? <div className="cardGrid">{shown.map(s => card(s))}</div> : <div className="state"><Bookmark/><h2>No shows here yet</h2><button className="secondary" onClick={() => navigate("Discover")}>Discover shows</button></div>;
        })()}</>}
      </section>}
      {tab === "Calendar" && <ShowCalendar demo={demo} key={mode} marks={marks} results={ranked} zone={marketFor((applied || query).market).zone} open={openShow} plan={show => openShow(show, true)} search={applied || query}/>}
      {tab === "Profile" && <Profile replay={search => { setQuery(search); navigate("Discover"); void run(search); }} artists={listening} personal={personal} demo={demo} connected={account.connected} notify={text => setNotice({ text })} update={value => setAccount(p => ({ ...p, [demo ? "demo" : "personal"]: value }))} refresh={() => void api<Bootstrap>("session", {}).then(value => setAccount(p => ({ ...value, demo: p.demo })))}/>}
    </main>}
    {notice && <div className="toast" role="status"><span>{notice.text}</span>{notice.undo && <button onClick={notice.undo}>Undo</button>}<button aria-label="Dismiss message" onClick={() => setNotice(undefined)}><X size={17}/></button></div>}
    {selected && <ShowDialog key={selected.id + String(plannerOnOpen)} startPlanning={plannerOnOpen} show={selected} mark={markForShow(personal.marks, selected)} close={() => setOpen(undefined)} act={(action, reason, attendance) => void feedback(selected, action, reason, attendance)} demo={demo} search={{ ...(applied || query), market: detailMarket }} taste={personal.taste} follow={changeFollow}/>}
    {copilot && <CopilotDialog event={copilot.event} search={applied || query} demoIds={demo ? marks.filter(m => m.action === "save" || m.action === "maybe").map(m => m.event.id) : []} close={() => setCopilot(undefined)} open={(event, plan) => { setCopilot(undefined); openShow(event, plan); }}/>}
  </>;
}

function Profile({ replay, artists, personal, demo, connected, notify, update, refresh }: {
  replay: (search: Search) => void; artists?: ListeningArtist[]; personal: Personal; demo: boolean; connected: boolean; notify: (value: string) => void;
  update: (value: Personal) => void; refresh: () => void;
}) {
  const [taste, setTaste] = useState(personal.taste);
  const [artist, setArtist] = useState("");
  const [venue, setVenue] = useState("");
  const [matches, setMatches] = useState<Personal["taste"]["artists"]>([]);
  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      const next = demo ? { ...personal, taste } : await api<Personal>("taste", taste);
      if (demo) localStorage.setItem("encore-demo", JSON.stringify(next));
      update(next);
      notify("Taste preferences saved.");
    } catch (error) { notify((error as Error).message); }
  }
  function addArtist(entry: { name: string; id?: string }) {
    if (!entry.name.trim() || taste.artists.some(a => a.name.toLowerCase() === entry.name.toLowerCase())) return;
    setTaste({ ...taste, artists: [...taste.artists, { ...entry, name: entry.name.trim() }] }); setArtist(""); setMatches([]);
  }
  return <section className="innerPage profile">
    <div className="kicker"><span/> YOUR LISTENING PROFILE</div><h1>Make it <em>yours.</em></h1>
    <div className="profileGrid">
      <form className="panel" onSubmit={save}>
        <h2>Your taste</h2><p>Favorite artists, genres and venues help Encore rank your results.</p>
        <MarketInput market={taste.market} choose={market => setTaste({ ...taste, market })}/>
        <Genres value={taste.genres} change={selected => setTaste({ ...taste, genres: selected })}/>
        <label>Favorite artists<input value={artist} placeholder="Artist name" onChange={e => { setArtist(e.target.value); setMatches([]); }}/></label>
        <div className="inlineActions">
          <button type="button" className="secondary" disabled={!artist.trim()} onClick={async () => {
            const requested = artist;
            try { setMatches(await api("artists", { keyword: requested, demo })); } catch (error) { notify((error as Error).message); }
          }}>Search artists</button>
          <button type="button" className="secondary" disabled={!artist.trim()} onClick={() => addArtist({ name: artist })}>Add by name</button>
        </div>
        {matches.map(match => <button type="button" key={match.id || match.name} onClick={() => addArtist(match)}>{match.name} <Check size={14}/></button>)}
        <div className="chips">{taste.artists.map(a => <button type="button" key={a.id || a.name} onClick={() => setTaste({ ...taste, artists: taste.artists.filter(item => item !== a) })}>{a.name}<X size={13}/></button>)}</div>
        <label>Favorite venues<input value={venue} placeholder="Venue name" onChange={e => setVenue(e.target.value)}/></label>
        <button type="button" className="secondary" disabled={!venue.trim()} onClick={() => { setTaste({ ...taste, venues: [...new Set([...taste.venues, venue.trim()])] }); setVenue(""); }}>Add venue</button>
        <div className="chips">{taste.venues.map(v => <button type="button" key={v} onClick={() => setTaste({ ...taste, venues: taste.venues.filter(item => item !== v) })}>{v}<X size={13}/></button>)}</div>
        <button className="primary" type="submit">Save taste preferences</button>
      </form>
      <section className="panel">
        <h2>Spotify</h2><p>{demo ? "You are exploring a preset demo profile." : connected ? "Spotify is connected. Encore automatically syncs your artists and track credits when you open Discover." : "Spotify listening profiles are available for invited accounts. Anyone can follow artists and venues in Encore."}</p>
        <a className="secondary button" href="/api/spotify/start"><Music2 size={17}/> {connected ? "Reconnect Spotify" : "Connect Spotify"}</a>
        {!demo && connected && <div className="inlineActions">
          <button className="secondary" onClick={async () => {
            try { await api("disconnect", {}); refresh(); notify("Spotify disconnected."); } catch (error) { notify((error as Error).message); }
          }}>Disconnect Spotify</button>
        </div>}
        {!demo && connected && artists && <Collection title="Spotify artists"><ul>{artists.map(a => <li key={a.name}>{a.name}</li>)}</ul></Collection>}
        {!!personal.searches?.length && <Collection title="Past concert searches"><ul>{personal.searches.map(search =>
          <li key={JSON.stringify(search)}><button className="textLink" onClick={() => replay(search)}>{marketFor(search.market).city} · {search.start} to {search.end} · {search.radius} mi{search.genres.length ? " · " + search.genres.join(", ") : ""}{search.budget ? " · Budget " + search.budget : ""}</button></li>)}</ul></Collection>}
        {!demo && <CalendarSubscription/>}
        <h2>Show history</h2>
        <p>{Object.values(personal.marks).filter(m => m.action === "save").length} saved · {Object.values(personal.marks).filter(m => m.attendedAt).length} attended</p>
      </section>
    </div>
  </section>;
}

type Plan = { shareToken?: string; title: string; steps: { time?: string; title: string; note?: string }[]; notes: string[]; directions?: string; alternative?: { title: string; steps: { time?: string; title: string; note?: string }[]; directions?: string } };

function ShowDialog({ show, mark, close, act, demo, search, startPlanning, taste, follow }: {
  taste: Personal["taste"]; follow: (target: FollowTarget, active: boolean) => Promise<void>;
  show: Ranked; mark?: Mark; close: () => void; act: (action?: Action, reason?: string, attendance?: boolean) => void; demo: boolean; search: Search; startPlanning: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [planning, setPlanning] = useState(startPlanning);
  const [plan, setPlan] = useState<Plan>();
  const [problem, setProblem] = useState("");
  const [working, setWorking] = useState(false);
  const place = [show.venue, show.address, show.city, show.region].filter(Boolean).join(", ");
  const [stop, setStop] = useState("dinner");
  const [travel, setTravel] = useState("drive");
  const [chat, setChat] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const support = show.artists.slice(1).map(a => a.name).filter(name => !show.title.includes(name));
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState("");
  async function askPlanner() {
    if (working || !question.trim()) return;
    setWorking(true);
    setProblem("");
    setPlan(undefined); setReply("");
    const prompt = "Plan my night. " + travel + ", stop: " + stop + ". " + question.trim();
    try {
      const answer = await api<CopilotAnswer>("copilot", {
        question: prompt, search: { ...search, start: show.date, end: show.date },
        demoIds: [], event: { id: show.id, market: demo ? show.id.split(":")[1] : search.market, demo },
      });
      setReply(answer.plan ? "" : answer.text);
      setPlan(answer.plan);
    } catch (error) { setProblem((error as Error).message); }
    finally { setWorking(false); }
  }
  const nearby = stop === "none" ? "restaurants" : stop;

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    if (node) node.scrollTop = 0;
    return () => node?.close();
  }, [startPlanning]);
  async function makePlan(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setProblem(""); setReply(""); setPlan(undefined); setWorking(true);
    const fields = new FormData(e.currentTarget);
    try {
      setPlan(await api<Plan>("plan", { id: show.id, market: demo ? show.id.split(":")[1] : search.market, demo, start: fields.get("start"), mode: fields.get("mode"), stop: fields.get("stop"), budget: Number(fields.get("budget")) || undefined, ticketIncluded: fields.get("ticketIncluded") === "on", buffer: Number(fields.get("buffer")) }));
    } catch (error) { setProblem((error as Error).message); }
    finally { setWorking(false); }
  }
  useEffect(() => { if (plan) dialog.current?.querySelector(".itinerary")?.scrollIntoView({block:"start"}); }, [plan]);
  const past = show.date < DateTime.now().setZone(show.zone).toISODate()!;
  return <dialog ref={dialog} className="detail" aria-labelledby="show-dialog-title" onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div className="detailInner">
      <button className="closeDialog" aria-label="Close show details" onClick={close}><X/></button>
      <div className="kicker"><span/> {show.source}</div>
      <h2 id="show-dialog-title">{show.artists[0]?.name || show.title}</h2>
      {show.artists.length > 0 && show.title !== show.artists[0].name && <p>{show.title}</p>}
      <p className="venue"><MapPin size={17}/> {show.venue} · {show.city}, {show.region}</p>
      <p className="venue"><Clock size={17}/> {dateLabel(show.date)} · {show.time ? `Showtime ${localClock(show.time)}` : "Showtime to be announced"} · {show.zone}</p>
      {show.age && <p>{show.age}</p>}
      {show.doors && <p>Doors {DateTime.fromISO(show.doors.includes("T") ? show.doors : show.date + "T" + show.doors, { zone: show.zone }).toFormat("h:mm a")}</p>}
      {show.price && <p>{priceLabel(show)} · {show.price.source || show.source}</p>}
      {!planning && support.length > 0 && <p>Also playing: {new Intl.ListFormat("en").format(support)}</p>}
      {!planning && show.address && <p>{show.address}</p>}
      {["canceled", "postponed", "rescheduled"].includes(show.status) && <p className="callout">Event status: {show.status}. Check the original listing for updates.</p>}
      {!planning && show.description && <p>{show.description}</p>}
      {!planning && <> <FollowControls show={show} taste={taste} change={follow}/>
      {show.reasons.some(why => !why.startsWith("Listed near")) && <><h3>Why this fits</h3><ul>{show.reasons.filter(why => !why.startsWith("Listed near")).slice(0,2).map(why => <li key={why}>{why}</li>)}</ul></>}
      {show.presale?.map(entry => <p key={entry.name + entry.start}><strong>Presale {entry.name}</strong> {entry.start && DateTime.fromISO(entry.start).setZone(show.zone).toFormat("MMM d, h:mm a")} {entry.end && "to " + DateTime.fromISO(entry.end).setZone(show.zone).toFormat("MMM d, h:mm a")} {(entry.url || show.tickets) && <a href={ticketLink(entry.url || show.tickets)} target="_blank" rel="noreferrer">{entry.url ? "Presale details" : "Original listing"}</a>}</p>)}
      </>}
      <div className="inlineActions">
        {show.tickets && <a className="primary button" href={ticketLink(show.tickets)} target="_blank" rel="noreferrer">{show.source === "SeatGeek" ? "View listings" : show.source === "Songkick" ? "Event listing" : "Get tickets"} <ArrowUpRight size={16}/></a>}
        {show.listings?.filter(item => item.url && item.url !== show.tickets).map(item => <a className="textLink" key={item.id} href={ticketLink(item.url)} target="_blank" rel="noreferrer">{item.source} ↗</a>)}
        <a className="textLink" href={"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(place)} target="_blank" rel="noreferrer">View map ↗</a>
        <button className="textLink" onClick={() => setPlanning(!planning)}>{planning ? "Show details" : "Plan my night"}</button>
        {past && <button className="secondary" onClick={() => act(mark?.action, mark?.reason, !mark?.attendedAt)}>{mark?.attendedAt ? "Remove attendance" : "Mark attended"}</button>}
      </div>
      {planning && <form className="planner" onChange={e => { if (e.target instanceof HTMLInputElement && e.target.name) setPlan(undefined); }} onSubmit={e => { if (chat) { e.preventDefault(); void askPlanner(); } else void makePlan(e); }}>
        <h3>Plan my night</h3>
        <fieldset disabled={working}>
        <div className="planHead">
          <span>{chat ? "Ask about the show and nearby spots" : "Before the show, near the venue"}</span>
          <button type="button" className="textLink" onClick={() => { setChat(!chat); setPlan(undefined); setProblem(""); setReply(""); }}>{chat ? "Plan a route" : "Ask instead"}</button>
        </div>
        <div className="segments">{["dinner","drinks","coffee","parking","none"].map(id => <button type="button" key={id} aria-pressed={id===stop} onClick={() => { setPlan(undefined); setStop(id); setReply(""); }}>{id==="none"?"Just the show":id}</button>)}</div>
        <input type="hidden" name="stop" value={stop}/>
        {stop !== "none" && <div className="planHead"><a href={"https://www.yelp.com/search?find_desc="+encodeURIComponent(nearby)+"&find_loc="+encodeURIComponent(place)} target="_blank" rel="noreferrer">Nearby on Yelp ↗</a><a href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(nearby+" near "+place)} target="_blank" rel="noreferrer">Explore on Maps ↗</a></div>}
        {chat && <>
        <div className="planChat"><input aria-label="Ask about this night" placeholder="Dinner under $35 near the venue" value={question} maxLength={500} onChange={e => { setQuestion(e.target.value); setPlan(undefined); setReply(""); }} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); void askPlanner(); } }}/>
          <button className="primary" type="button" disabled={working || !question.trim()} onClick={askPlanner}>Ask</button></div>
        {reply && <p className="chatResponse">{reply}</p>}
        </>}
        <fieldset className="routeFields" disabled={chat} hidden={chat}>
        <label>Starting point in {show.city}<input name="start" placeholder="Street address or landmark (optional)" maxLength={100}/></label>
        <div className="segments">{["walk","drive","transit","rideshare"].map(id => <button key={id} type="button" aria-pressed={travel===id} onClick={() => { setPlan(undefined); setTravel(id); }}>{id}</button>)}</div>
        <input type="hidden" name="mode" value={travel}/>
        <button type="button" className="textLink" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>{advanced ? "Hide budget & timing" : "Budget & timing"}</button>
        <div hidden={!advanced}>
        <div className="viewFilters"><label>Budget per person<input name="budget" type="number" min="1" max="10000" placeholder="Optional"/></label><label>Arrival buffer (minutes)<input name="buffer" type="number" min="0" max="120" defaultValue="20" required/></label></div>
        <label className="checkbox"><input type="checkbox" name="ticketIncluded"/> Include the ticket in my budget</label>
        </div>
        <button className="primary" disabled={working} type="submit">{working ? "Building your plan…" : "Build itinerary"}</button>
        </fieldset>
        </fieldset>
        {problem && <p role="alert">{problem}</p>}
        {plan && !chat && travel === "walk" && parseInt(plan.steps[0]?.note || "0", 10) >= 30 && <p role="status">That’s a long walk. Try Drive or Transit above and rebuild your route.</p>}
        {plan && <PlanView plan={plan}/>}
      </form>}
    </div>
  </dialog>;
}

function PlanView({ plan }: { plan: Plan }) {
  const [share, setShare] = useState<{ token: string; url: string }>();
  const [sharing, setSharing] = useState(false);
  const [message, setMessage] = useState("");
  async function shareNight() {
    const token = plan.shareToken;
    if (!token) return;
    setSharing(true); setMessage("");
    try {
      const { path } = await api<{ path: string }>("share-night", { token });
      const url = new URL(path, window.location.origin).href;
      setShare({ token, url });
      try { await navigator.clipboard.writeText(url); setMessage("Link copied."); }
      catch { setMessage("Select the link to copy it."); }
    } catch (error) { setMessage((error as Error).message); }
    finally { setSharing(false); }
  }
  const timeline = (steps: Plan["steps"]) => <ol className="timeline">{steps.map((step, index) => <li key={index}><span>{step.time || "Time TBD"}</span><div><strong>{step.title}</strong>{step.note && <p>{step.note}</p>}</div></li>)}</ol>;
  return <section className="itinerary">
    <h3>{plan.title}</h3>{timeline(plan.steps)}
    {plan.shareToken && <div className="shareActions">
      <button className="secondary" type="button" disabled={sharing} onClick={shareNight}>{sharing ? "Creating link…" : "Share night plan"}</button>
      <small>Anyone with the link can see the stops and times. Your starting address stays private.</small>
      {share && share.token === plan.shareToken && <input aria-label="Shared night link" readOnly value={share.url} onFocus={e => e.target.select()}/>}
      {message && <span role="status">{message}</span>}
    </div>}
    {plan.notes.map(note => <p key={note}>{note}</p>)}
    {plan.directions && <a href={plan.directions} target="_blank" rel="noreferrer">Open in Google Maps <ArrowUpRight size={15}/></a>}
    {plan.alternative && <Collection title={plan.alternative.title}>{timeline(plan.alternative.steps)}
      {plan.alternative.directions && <a href={plan.alternative.directions} target="_blank" rel="noreferrer">Open alternative in Google Maps</a>}</Collection>}
  </section>;
}

type CopilotAnswer = {
  engine: "guided" | "openai";
  text: string;
  search?: Search;
  events?: Ranked[];
  plan?: Plan;
  comparisons?: { market: MarketId; city: string; count?: number; partial?: boolean; top?: Ranked[]; error?: string }[];
};

function CopilotDialog({ event, search, demoIds, close, open }: {
  event?: Show; search: Search; demoIds: string[]; close: () => void; open: (event: Show, plan?: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | undefined>(undefined);
  const [question, setQuestion] = useState("");
  const [context, setContext] = useState(search);
  const [answer, setAnswer] = useState<CopilotAnswer>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => { node?.close(); request.current?.abort(); };
  }, []);
  const suggestions = event ? ["Why did you pick this show?", "Plan dinner and a walk to the venue"] : [
    "What indie and alternative shows are in Austin next weekend?", "Show me the ones under $75", "Compare Austin, Dallas, and Houston", "Which concerts do I have saved?",
  ];
  async function ask(prompt: string) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setQuestion(prompt); setError(""); setBusy(true);
    const market = event?.source === "Demo" ? event.id.split(":")[1] : search.market;
    try {
      const result = await api<CopilotAnswer>("copilot", { question: prompt, search: context, demoIds, event: event ? { id: event.id, market, demo: context.demo } : undefined }, controller.signal);
      setAnswer(result);
      if (result.search) setContext(result.search);
    } catch (fail) { if (!controller.signal.aborted) setError((fail as Error).message); }
    finally { if (request.current === controller) setBusy(false); }
  }
  const list = (events: Ranked[]) => <div className="copilotList">{events.map(show => <div className="assistantEvent" key={show.id}><button type="button" onClick={() => open(show)}>
    <span><strong>{show.artists[0]?.name || show.title}</strong><small>{dateLabel(show.date)} · {show.venue} · {priceLabel(show)}</small></span><ArrowUpRight size={15}/>
  </button><button type="button" onClick={() => open(show, true)}><MapPin size={15}/> Plan night</button></div>)}</div>;
  return <dialog ref={dialog} className="detail" aria-labelledby="assistant-title" onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div className="detailInner">
      <button className="closeDialog" aria-label="Close Copilot" onClick={close}><X/></button>
      <div className="kicker"><span/> {search.demo ? "Demo catalog" : marketFor(context.market).city}</div>
      <h2 id="assistant-title">Encore AI Assistant</h2>
      {event && <p>Open show: {event.artists[0]?.name || event.title}</p>}
      <div className="chips">{suggestions.map(prompt => <button disabled={busy} key={prompt} onClick={() => void ask(prompt)}>{prompt}</button>)}</div>
      <form className="copilotForm" onSubmit={e => { e.preventDefault(); void ask(question); }}>
        <label>Ask about concerts<input value={question} maxLength={600} placeholder="Ask a question" required onChange={e => setQuestion(e.target.value)}/></label>
        <button className="primary" disabled={busy || !question.trim()} type="submit">{busy ? "Checking…" : "Ask"}</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {answer && <section className="copilotAnswer" aria-live="polite">
        <small>{answer.engine === "guided" ? "Guided answer" : "Copilot answer"}</small><p>{answer.text}</p>
        {!!answer.events?.length && list(answer.events)}
        {answer.comparisons?.map(city => <section key={city.market}><h3>{city.city}</h3><p>{city.error || `${city.count} shows${city.partial ? " · Partial catalog" : ""}`}</p>{city.top && list(city.top)}</section>)}
        {answer.plan && <PlanView plan={answer.plan}/>}
      </section>}
    </div>
  </dialog>;
}
