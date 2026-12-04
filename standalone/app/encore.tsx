"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, AudioLines, Bookmark, CalendarDays, Check, ChevronDown, CircleHelp, Clock, Compass, Heart, MapPin, Music2, Search as SearchIcon, SlidersHorizontal, Sparkles, Ticket, UserRound, X } from "lucide-react";
import { DateTime } from "luxon";
import {
  dateLabel, dateRange, defaultSearch, emptyPersonal, genres, localClock, marketFor, marketSchema, markets,
  markForShow, passReasons, priceLabel, rank, type Action, type Bootstrap, type Genre, type MarketId, type Mark, type Personal, type Ranked, type Search, type Show,
} from "../lib/domain";
import { publicShowPath, returningSearch, setFollow, type FollowTarget } from "../lib/following";
import FollowControls from "./follow-controls";
import FollowingShows from "./following-shows";
import { discoverPicks, type ListeningArtist } from "../lib/discover-picks";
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

function MarketInput({ market, choose }: { market: MarketId; choose: (id: MarketId) => void }) {
  const label = (id: MarketId) => { const m = marketFor(id); return `${m.city}, ${m.region} · ${m.country}`; };
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const matches = markets.filter(m => label(m.id).toLowerCase().includes(query.toLowerCase()));
  return <div className="picker" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) { setOpen(false); setQuery(""); } }}>
    <label htmlFor="market">City</label>
    <div className="inputIcon"><MapPin size={17}/><input id="market" value={open ? query : label(market)} placeholder={label(market)} autoComplete="off" aria-expanded={open} aria-controls="market-options"
      onFocus={() => setOpen(true)} onChange={e => setQuery(e.target.value)} onKeyDown={e => {
        if (e.key === "Escape") { setOpen(false); setQuery(""); }
        if (e.key === "Enter" && open && matches[0]) { e.preventDefault(); choose(matches[0].id); setOpen(false); setQuery(""); }
        if (e.key === "ArrowDown") { e.preventDefault(); document.querySelector<HTMLButtonElement>("#market-options button")?.focus(); }
      }}/></div>
    {open && <div id="market-options" className="options" aria-label="City suggestions">{matches.length ? matches.map((m, i) => <button key={m.id} type="button" onClick={() => { choose(m.id); setOpen(false); setQuery(""); }}
      onKeyDown={e => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); document.querySelectorAll<HTMLButtonElement>("#market-options button")[i + (e.key === "ArrowDown" ? 1 : -1)]?.focus(); } }}>
      {label(m.id)} {m.id === market && <Check size={14}/>}</button>) : <small>No supported city matches this search.</small>}</div>}
  </div>;
}

function Genres({ value, change }: { value: Genre[]; change: (value: Genre[]) => void }) {
  const [query, setQuery] = useState("");
  const toggle = (g: Genre) => change(value.includes(g) ? value.filter(v => v !== g) : [...value, g]);
  return <div className="picker"><span className="fieldLabel">Genres</span><details className="genres">
    <summary><Music2 size={17}/> {value.length ? `${value.length} selected` : "All genres"} <ChevronDown size={15}/></summary>
    <div className="options genreOptions">
      <input aria-label="Search genres" placeholder="Search genres" value={query} onChange={e => setQuery(e.target.value)}/>
      <button type="button" onClick={() => change([])}>All genres {!value.length && <Check size={14}/>}</button>
      {genres.filter(g => g.toLowerCase().includes(query.toLowerCase())).map(g => <label key={g}><input type="checkbox" checked={value.includes(g)} onChange={() => toggle(g)}/>{g}</label>)}
    </div></details>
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
      <p className="reason"><Sparkles size={15}/>{show.reasons[0]}</p>
      <div className="cardLinks"><span>{priceLabel(show)}{show.price && <small>{show.price.source || show.source}</small>}</span>
        {!!extraListings?.length && extraListings.map(listing => <a className="textLink" key={listing.id} href={listing.url} target="_blank" rel="noreferrer">{listing.source} listing <ArrowUpRight size={13}/></a>)}
      </div>
      <div className="cardPrimary">
        {show.tickets && <a className="cardTicket" href={show.tickets} target="_blank" rel="noreferrer"><Ticket size={16}/>{show.source === "Ticketmaster" ? "Get tickets" : show.source === "Venue calendar" ? "Venue listing" : "View listing"}</a>}
        {spotify && <a className="cardSpotify" href={spotify.url} target="_blank" rel="noreferrer"><Music2 size={16}/>{spotify.label}</a>}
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

export default function Encore({ lineup }: { lineup: ReactNode }) {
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
  const [localOnly, setLocalOnly] = useState(false);
  const [venue, setVenue] = useState("");
  const [day, setDay] = useState("");
  const [genre, setGenre] = useState("");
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
    setListening(undefined); setSpotifyProblem(false);
    if (!account.connected || mode !== "manual") return;
    const controller = new AbortController();
    api<{ artists: ListeningArtist[]; partial?: boolean }>("spotify-profile", {}, controller.signal)
      .then(data => { if (!controller.signal.aborted) { setListening(data.artists); setPartialTaste(!!data.partial); } })
      .catch(() => { if (!controller.signal.aborted) setSpotifyProblem(true); });
    return () => controller.abort();
  }, [account.connected, mode, retryTaste]);

  async function run(next: Search) {
    searchRequest.current?.abort();
    const controller = new AbortController();
    searchRequest.current = controller;
    setBusy(true); setError(""); setResult(undefined); setApplied(next); setShowLimit(18); setLocalOnly(false); setVenue(""); setGenre(""); setDay("");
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
      const data = { events: [...events.values()], partial, source: [...sources].join(" · "), unavailable: [...unavailable] };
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
    const prior = requested.get("home") === "1" ? "intro" : status || city.success ? "manual" : localStorage.getItem("encore-mode");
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
  const isVenueListing = (show: Show) => show.source === "Venue calendar" || show.listings?.some(l => l.source === "Venue calendar");
  const visible = ranked.filter(r => (!localOnly || isVenueListing(r)) && (!venue || r.venue === venue) && (!day || r.date === day) && (!genre || r.genres.includes(genre as Genre)));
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
      {mode !== "intro" ? <nav aria-label="Main navigation">{tabs.map(({ name, icon: Icon }) => <button key={name} aria-current={tab === name ? "page" : undefined} onClick={() => navigate(name)}><Icon size={19}/><span>{name}</span></button>)}<button className="assistantNav" onClick={() => setCopilot({})}><Sparkles size={19}/><span>AI Assistant</span></button></nav> : <span className="brandCaption">THE CONCERT FINDER</span>}
      {mode !== "intro" && <button className="secondary" onClick={goHome}>Home</button>}
      {demo && <button className="topMode" onClick={() => enter("manual")}>Exit demo <ArrowUpRight size={15}/></button>}
    </div></header>
    {mode === "intro" ? <main className="shell landing">
      <section className="intro">
        <div className="introCopy">
          <div className="kicker"><span/> YOUR NIGHT STARTS HERE</div>
          <h1>Find your next <em>unforgettable</em> show.</h1>
          <p>Find concerts that fit your taste, save the ones you love, and make a night of it.</p>
          <div className="entryActions">
            <button className="primary" onClick={() => enter("manual")}>Browse live shows <ArrowRight size={17}/></button>
            <a className="secondary button" href="/api/spotify/start"><Music2 size={19}/> {account.connected ? "Reconnect Spotify" : "Connect Spotify"} <ArrowUpRight size={17}/></a>
          </div>
          <button className="skip" onClick={() => enter("demo")}>Try the demo <ArrowRight size={16}/></button>
        </div>
        <div className="introArt" role="img" aria-label="Concert crowd beneath warm amber stage lights"/>
      </section>
      {lineup}
    </main> : <main className="shell appMain">
      {demo && <div className="demoBand"><span><span className="liveDot"/> Demo mode</span><span>Fictional shows · activity stays in this browser</span></div>}
      {tab === "Discover" && <>
        <section className="discoverHero">
          <div className="kicker"><span/> CONCERT DISCOVERY</div>
          <h1>Find your next <em>show.</em></h1>
          <p>Pick a city, set your dates, and see what’s on.</p>
          <div className="inlineActions"><a className="secondary button heroCopilot" href="/api/spotify/start"><Music2 size={17}/> {account.connected ? "Reconnect Spotify" : "Connect Spotify"}</a><button className="secondary heroCopilot" onClick={() => setCopilot({})}><Sparkles size={17}/> Ask the AI Assistant</button>
            <button className="secondary heroCopilot" onClick={() => { setSavedView("following"); navigate("Saved"); }}><Heart size={17}/> Following</button></div>
        </section>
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
            <details className="advanced"><summary><SlidersHorizontal size={14}/> More filters</summary><div className="options">
              <label>Radius (miles)<input type="number" min="5" max="75" value={query.radius} onChange={e => setQuery({ ...query, radius: Number(e.target.value) })}/></label>
              <label>Max starting ticket price<input aria-label="Max starting ticket price" type="number" min="1" max="10000" value={query.budget ?? ""} onChange={e => setQuery({ ...query, budget: e.target.value ? Number(e.target.value) : undefined })}/></label>
            </div></details>
          </div>
        </form>
        {busy && <div className="state" role="status"><div className="equalizer"><i/><i/><i/><i/><i/></div><h2>Finding shows</h2><p>{demo ? "Loading the demo lineup." : "Checking the concert sources for your dates."}</p></div>}
        {error && <div className="state" role="alert"><CircleHelp/><h2>Search unavailable</h2><p>{error}</p><button className="secondary" onClick={() => void run(query)}>Retry search</button></div>}
        {!busy && !error && !result && <div className="state"><ArrowDown size={22}/><h2>Start with a city</h2><p>{account.live ? "Search your dates to see upcoming concerts." : "You can explore the full discovery flow in demo mode."}</p></div>}
        {result && <section className="results">
          <div className="resultsHeader"><div><h2>{personalView ? "Your top picks" : "Shows by date"}</h2><p>{visible.length} {visible.length === 1 ? "show" : "shows"} {applied && `near ${marketFor(applied.market).city}`} · {result.source}{result.partial && " · Partial catalog"}</p></div>
          <div className="calendarViews" aria-label="Discovery view"><button className="secondary" aria-pressed={personalView} onClick={() => setSort("match")}>For you</button><button className="secondary" aria-pressed={!personalView} onClick={() => setSort("soon")}>Browse by date</button></div></div>
          {personalView && account.connected && !demo && <p role="status">{spotifyProblem ? <>Your Spotify artists couldn’t load. <button className="textLink" onClick={() => setRetryTaste(n => n+1)}>Retry Spotify</button></> : listening ? `${direct.length} direct lineup matches across ${visible.length} shows, checked against ${listening.length} artists in your listening profile.${partialTaste ? " Some Spotify lists are temporarily unavailable." : ""}` : "Checking your Spotify artists…"}</p>}
          {personalView && !matches.length && visible.length > 0 && <div className="state"><h3>No personal matches for these dates</h3><p>Try a wider date range, add favorites in Profile, or explore the full lineup.</p><button className="secondary" onClick={() => setSort("soon")}>See all concerts</button></div>}
          {result.partial && <p className="callout">{result.unavailable?.length ? `${result.unavailable.join(", ")} did not return results. The other sources are shown here.` : "The catalog is partial. Try a shorter date range to see more of what’s available."}</p>}
          {!!ranked.length && <div className="resultFilters">
            {ranked.some(isVenueListing) && <button className="venueToggle" aria-pressed={localOnly} onClick={() => { setLocalOnly(!localOnly); setShowLimit(18); }}><MapPin size={14}/> Local venue listings</button>}
            <select aria-label="Filter by date" value={day} onChange={e => { setDay(e.target.value); setShowLimit(18); }}><option value="">Any date</option>{[...new Set(ranked.map(r => r.date))].sort().map(d => <option key={d} value={d}>{dateLabel(d)}</option>)}</select>
            <select aria-label="Filter by venue" value={venue} onChange={e => { setVenue(e.target.value); setShowLimit(18); }}><option value="">Any venue</option>{[...new Set(ranked.map(r => r.venue))].sort().map(v => <option key={v}>{v}</option>)}</select>
            <select aria-label="Filter by genre" value={genre} onChange={e => { setGenre(e.target.value); setShowLimit(18); }}><option value="">Any genre</option>{[...new Set(ranked.flatMap(r => r.genres))].sort().map(g => <option key={g}>{g}</option>)}</select>
          </div>}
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
        <div className="viewFilters"><label>Show status<select value={savedFilter} onChange={e => setSavedFilter(e.target.value)}><option value="save">Saved</option><option value="maybe">Maybe</option><option value="hide">Hidden</option><option value="attended">Attended</option></select></label>
        <label>When<select value={past ? "past" : "upcoming"} onChange={e => setPast(e.target.value === "past")}><option value="upcoming">Upcoming</option><option value="past">Past</option></select></label></div>
        {(() => { const shown = fromMarks(marks.filter(m => (savedFilter === "attended" ? m.attendedAt : m.action === savedFilter)
          && (savedFilter === "attended" || savedFilter === "hide" || (m.event.date < DateTime.now().setZone(m.event.zone).toISODate()!) === past)));
          return shown.length ? <div className="cardGrid">{shown.map(s => card(s))}</div> : <div className="state"><Bookmark/><h2>No shows here yet</h2><button className="secondary" onClick={() => navigate("Discover")}>Discover shows</button></div>;
        })()}</>}
      </section>}
      {tab === "Calendar" && <ShowCalendar demo={demo} key={mode} marks={marks} results={ranked} zone={marketFor(query.market).zone} open={openShow} plan={show => openShow(show, true)} download={downloadCalendar}/>}
      {tab === "Profile" && <Profile replay={search => { setQuery(search); navigate("Discover"); void run(search); }} historyChanged={() => setRetryTaste(n => n + 1)} personal={personal} demo={demo} connected={account.connected} notify={text => setNotice({ text })} update={value => setAccount(p => ({ ...p, [demo ? "demo" : "personal"]: value }))} refresh={() => void api<Bootstrap>("session", {}).then(value => setAccount(p => ({ ...value, demo: p.demo })))}/>}
    </main>}
    {notice && <div className="toast" role="status"><span>{notice.text}</span>{notice.undo && <button onClick={notice.undo}>Undo</button>}<button aria-label="Dismiss message" onClick={() => setNotice(undefined)}><X size={17}/></button></div>}
    {selected && <ShowDialog key={selected.id + String(plannerOnOpen)} startPlanning={plannerOnOpen} show={selected} mark={markForShow(personal.marks, selected)} close={() => setOpen(undefined)} act={(action, reason, attendance) => void feedback(selected, action, reason, attendance)} demo={demo} search={{ ...(applied || query), market: detailMarket }} taste={personal.taste} follow={changeFollow} ask={() => { setOpen(undefined); setCopilot({ event: selected }); }}/>}
    {copilot && <CopilotDialog event={copilot.event} search={applied || query} demoIds={demo ? marks.filter(m => m.action === "save" || m.action === "maybe").map(m => m.event.id) : []} close={() => setCopilot(undefined)} open={(event, plan) => { setCopilot(undefined); openShow(event, plan); }}/>}
  </>;
}

function Profile({ replay, historyChanged, personal, demo, connected, notify, update, refresh }: {
  replay: (search: Search) => void; historyChanged: () => void; personal: Personal; demo: boolean; connected: boolean; notify: (value: string) => void;
  update: (value: Personal) => void; refresh: () => void;
}) {
  const [taste, setTaste] = useState(personal.taste);
  const [artist, setArtist] = useState("");
  const [venue, setVenue] = useState("");
  const [matches, setMatches] = useState<Personal["taste"]["artists"]>([]);
  const [spotify, setSpotify] = useState<{ name: string; artists: { name: string; url?: string }[] }>();
  const [loading, setLoading] = useState(false);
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
        <h2>Spotify</h2><p>{demo ? "You are exploring a preset demo profile." : connected ? "Spotify is connected. Your listening profile is displayed here when you request it." : "Spotify listening profiles are available for invited accounts. Anyone can follow artists and venues in Encore."}</p>
        <a className="secondary button" href="/api/spotify/start"><Music2 size={17}/> {connected ? "Reconnect Spotify" : "Connect Spotify"}</a>
        {!demo && connected && <div className="inlineActions">
          <button className="secondary" disabled={loading} onClick={async () => {
            setLoading(true);
            try { setSpotify(await api("spotify-profile", {})); } catch (error) { notify((error as Error).message); refresh(); } finally { setLoading(false); }
          }}>{loading ? "Loading…" : "Load Spotify taste"}</button>
          <button className="secondary" onClick={async () => {
            try { await api("disconnect", {}); setSpotify(undefined); refresh(); notify("Spotify disconnected."); } catch (error) { notify((error as Error).message); }
          }}>Disconnect Spotify</button>
        </div>}
        {!demo && connected && <div><h3>Lifetime listening history</h3>
          <p>Download your Extended Streaming History from Spotify, unzip it, and select all the audio JSON files. Encore saves the artist names to your account.</p>
          <a href="https://www.spotify.com/account/privacy/" target="_blank" rel="noreferrer">Get my Spotify archive</a>
          <label>Import listening history<input type="file" multiple accept=".json,application/json" disabled={loading} onChange={async e => {
            const files = Array.from(e.target.files || []);
            e.target.value = "";
            if (!files.length) return;
            setLoading(true);
            try {
              const names = new Set<string>();
              for (const file of files) {
                const rows = JSON.parse(await file.text());
                if (!Array.isArray(rows)) continue;
                for (const row of rows) {
                  const name = row?.master_metadata_album_artist_name ?? row?.artistName;
                  if (typeof name === "string" && name.trim() && Number(row.ms_played ?? row.msPlayed) > 0) names.add(name.trim());
                }
              }
              if (!names.size) throw new Error("No music plays found. Select the streaming history audio JSON files.");
              const all = [...names];
              for (let i = 0; i < all.length; i += 20) await api("import-listening", { names: all.slice(i, i + 20) });
              setSpotify(undefined); historyChanged(); notify("Imported listening history for " + all.length + " artists.");
            } catch (error) { notify((error as Error).message); } finally { setLoading(false); }
          }}/></label></div>}
        {spotify && <><h3>{spotify.name}</h3><ul>{spotify.artists.map(a => <li key={a.name}>{a.url ? <a href={a.url} target="_blank" rel="noreferrer">{a.name}</a> : a.name}</li>)}</ul></>}
        {!!personal.searches?.length && <details><summary>Past concert searches ({personal.searches.length})</summary><ul>{personal.searches.map(search =>
          <li key={JSON.stringify(search)}><button className="textLink" onClick={() => replay(search)}>{marketFor(search.market).city} · {search.start} to {search.end} · {search.radius} mi{search.genres.length ? " · " + search.genres.join(", ") : ""}{search.budget ? " · Budget " + search.budget : ""}</button></li>)}</ul></details>}
        <h2>Show history</h2>
        <p>{Object.values(personal.marks).filter(m => m.action === "save").length} saved · {Object.values(personal.marks).filter(m => m.attendedAt).length} attended</p>
      </section>
    </div>
  </section>;
}

function downloadCalendar(event: Show) {
  const params = new URLSearchParams({ id: event.id, market: markets.find(m => m.city === event.city)?.id || "austin", demo: String(event.source === "Demo") });
  if (event.source === "Demo") params.set("market", event.id.split(":")[1]);
  window.location.assign("/api/calendar?" + params);
}

type Plan = { shareToken?: string; title: string; steps: { time?: string; title: string; note?: string }[]; notes: string[]; directions?: string; alternative?: { title: string; steps: { time?: string; title: string; note?: string }[]; directions?: string } };

function ShowDialog({ show, mark, close, act, demo, search, ask, startPlanning, taste, follow }: {
  taste: Personal["taste"]; follow: (target: FollowTarget, active: boolean) => Promise<void>;
  show: Ranked; mark?: Mark; close: () => void; act: (action?: Action, reason?: string, attendance?: boolean) => void; demo: boolean; search: Search; ask: () => void; startPlanning: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [planning, setPlanning] = useState(startPlanning);
  const [plan, setPlan] = useState<Plan>();
  const [problem, setProblem] = useState("");
  const [working, setWorking] = useState(false);
  const [reason, setReason] = useState("");
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    if (startPlanning) node?.querySelector(".planner")?.scrollIntoView({ block: "nearest" });
    return () => node?.close();
  }, [startPlanning]);
  async function makePlan(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setProblem(""); setWorking(true);
    const fields = new FormData(e.currentTarget);
    try {
      setPlan(await api<Plan>("plan", { id: show.id, market: demo ? show.id.split(":")[1] : search.market, demo, start: fields.get("start"), mode: fields.get("mode"), stop: fields.get("stop"), budget: Number(fields.get("budget")) || undefined, ticketIncluded: fields.get("ticketIncluded") === "on", buffer: Number(fields.get("buffer")) }));
    } catch (error) { setProblem((error as Error).message); }
    finally { setWorking(false); }
  }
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
      <p>{priceLabel(show)} {show.price && `· ${show.price.source || show.source}`}</p>
      {["canceled", "postponed", "rescheduled"].includes(show.status) && <p className="callout">Event status: {show.status}. Check the original listing for updates.</p>}
      {show.description && <p>{show.description}</p>}
      <FollowControls show={show} taste={taste} change={follow}/>
      {publicShowPath(show, search.market) && <a className="textLink permalink" href={publicShowPath(show, search.market)} target="_blank" rel="noreferrer">Open shareable concert page <ArrowUpRight size={14}/></a>}
      <h3>Why this fits</h3><ul>{show.reasons.map(why => <li key={why}>{why}</li>)}</ul>
      {show.presale?.map(entry => <p key={entry.name + entry.start}><strong>Presale {entry.name}</strong> {entry.start && DateTime.fromISO(entry.start).setZone(show.zone).toFormat("MMM d, h:mm a")} {entry.end && "to " + DateTime.fromISO(entry.end).setZone(show.zone).toFormat("MMM d, h:mm a")} {(entry.url || show.tickets) && <a href={entry.url || show.tickets} target="_blank" rel="noreferrer">{entry.url ? "Presale details" : "Original listing"}</a>}</p>)}
      <div className="inlineActions">
        {show.tickets && <a className="primary button" href={show.tickets} target="_blank" rel="noreferrer">{show.source === "SeatGeek" ? "View listings" : show.source === "Songkick" ? "Event listing" : "Get tickets"} <ArrowUpRight size={16}/></a>}
        {show.listings?.filter(listing => listing.id !== show.id && listing.url).map(listing => <a key={listing.id} className="secondary button" href={listing.url} target="_blank" rel="noreferrer">{listing.source} listing</a>)}
        {show.spotify && <a className="secondary button" href={show.spotify} target="_blank" rel="noreferrer">Listen on Spotify</a>}
        <button className="secondary" onClick={() => downloadCalendar(show)}>Export .ics</button>
        <button className="secondary" onClick={() => setPlanning(!planning)}>Plan my night</button>
        <button className="secondary" onClick={ask}><Sparkles size={16}/> Ask Copilot</button>
      </div>
      <div className="inlineActions feedbackLine">
        <button className="secondary" aria-pressed={mark?.action === "save"} onClick={() => act(mark?.action === "save" ? undefined : "save")}>{mark?.action === "save" ? "Saved" : "Save"}</button>
        <button className="secondary" aria-pressed={mark?.action === "maybe"} onClick={() => act(mark?.action === "maybe" ? undefined : "maybe")}>Maybe</button>
        <button className="secondary" onClick={() => act(mark?.action === "hide" ? undefined : "hide", reason || undefined)}>{mark?.action === "hide" ? "Restore show" : "Not for me"}</button>
        {mark?.action !== "hide" && <select aria-label="Optional feedback reason" value={reason} onChange={e => setReason(e.target.value)}><option value="">Optional reason</option>{Object.entries(passReasons).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>}
        {past && <button className="secondary" onClick={() => act(mark?.action, mark?.reason, !mark?.attendedAt)}>{mark?.attendedAt ? "Remove attendance" : "Mark attended"}</button>}
      </div>
      {planning && <form className="planner" onSubmit={makePlan}>
        <h3>Plan my night</h3>
        <label>Starting neighborhood or landmark<input name="start" placeholder="Optional" maxLength={100}/></label>
        <div className="viewFilters"><label>Travel<select name="mode"><option value="walk">Walking</option><option value="drive">Driving</option><option value="transit">Transit</option><option value="rideshare">Rideshare</option></select></label>
          <label>Stop<select name="stop"><option value="dinner">Dinner</option><option value="drinks">Drinks</option><option value="coffee">Coffee</option><option value="parking">Parking</option><option value="none">Go straight to venue</option></select></label></div>
        <div className="viewFilters"><label>Budget per person<input name="budget" type="number" min="1" max="10000" placeholder="Optional"/></label><label>Arrival buffer (minutes)<input name="buffer" type="number" min="0" max="120" defaultValue="20" required/></label></div>
        <label className="checkbox"><input type="checkbox" name="ticketIncluded"/> Include the ticket in my budget</label>
        <button className="primary" disabled={working} type="submit">{working ? "Building your plan…" : "Build itinerary"}</button>
        {problem && <p role="alert">{problem}</p>}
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
    {plan.alternative && <details><summary>{plan.alternative.title}</summary>{timeline(plan.alternative.steps)}
      {plan.alternative.directions && <a href={plan.alternative.directions} target="_blank" rel="noreferrer">Open alternative in Google Maps</a>}</details>}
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
