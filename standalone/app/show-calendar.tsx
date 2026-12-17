"use client";

import { distinctShows } from "./ticket-links";
import { useEffect, useRef, useState } from "react";
import { api } from "./encore";
import { marketFor, type Search } from "../lib/domain";
import { DateTime } from "luxon";
import { ArrowLeft, ArrowRight, CalendarDays, MapPin } from "lucide-react";
import { dateLabel, localClock, type Mark, type Show } from "../lib/domain";

type Source = "saved" | "discover";
const title = (show: Show) => show.artists[0]?.name || show.title;

export default function ShowCalendar({ demo, marks, results, zone, open, plan, search }: {
  demo: boolean; marks: Mark[];
  results: Show[];
  zone: string;
  open: (show: Show) => void;
  plan: (show: Show) => void;
  search: Search;
}) {
  const today = DateTime.now().setZone(zone);
  const [month, setMonth] = useState(() => today.startOf("month"));
  const [selected, setSelected] = useState("");
  const [source, setSource] = useState<Source>("discover");
  const [monthly, setMonthly] = useState<Show[]>([]);
  const [status, setStatus] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setMonthly([]);
    setStatus("Loading shows…");

    const end = month.endOf("month").toISODate()!;
    const load = async () => {
      const events: Show[] = [];
      let partial = false;
      for (let day = month; day.toISODate()! <= end; day = day.plus({days: 14})) {
        if (controller.signal.aborted) return;
        try {
          const data = await api<{events: Show[]; partial: boolean}>("search", { ...search, demo, genres: [], budget: undefined, start: day.toISODate(), end: DateTime.min(day.plus({days:13}), month.endOf("month")).toISODate() }, controller.signal);
          events.push(...data.events);
          partial ||= data.partial;
        } catch { partial = true; }
      }
      if (!controller.signal.aborted) {
        setMonthly(distinctShows(events));
        setStatus(partial ? "Some listings are unavailable." : "");
      }
    };
    void load();
    return () => controller.abort();
  }, [month, search, demo]);
  const agendaPanel = useRef<HTMLDivElement>(null);
  const prefix = month.toFormat("yyyy-MM");
  const activeDay = selected.startsWith(prefix) ? selected : "";
  const saved = marks.filter(mark => mark.action === "save" || mark.action === "maybe");
  const savedActions = new Map(saved.map(mark => [mark.event.id, mark.action]));
  const hidden = new Set(marks.filter(m => m.action === "hide").map(m => m.event.id));
  const all = new Map([...results, ...monthly].map(show => [show.id, show]));
  const events = (source === "discover" ? [...all.values()].filter(show => !hidden.has(show.id)) : saved.map(mark => mark.event))
    .filter(show => show.date.startsWith(prefix))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || "99").localeCompare(b.time || "99") || title(a).localeCompare(title(b)));
  const byDay = new Map<string, Show[]>();
  for (const event of events) {
    const items = byDay.get(event.date) || [];
    items.push(event);
    byDay.set(event.date, items);
  }
  const agenda = activeDay ? byDay.get(activeDay) || [] : events;
  const changeMonth = (offset: number) => { setMonth(month.plus({ months: offset })); setSelected(""); };
  function changeSource(next: Source) {
    setSource(next);
    setSelected("");
  }
  return <section className="innerPage calendarPage">
    <h1>{marketFor(search.market).city}</h1>
    <div className="calendarViews" aria-label="Calendar shows">
      <button className="secondary" aria-pressed={source === "saved"} onClick={() => changeSource("saved")}>Saved &amp; Maybe</button>
      {<button className="secondary" aria-pressed={source === "discover"} onClick={() => changeSource("discover")}>All shows</button>}
      <button className="calendarToday" onClick={() => { setMonth(today.startOf("month")); setSelected(today.toISODate()!); }}>Today</button>
    </div>
    {source === "discover" && status && <small role="status">{status}</small>}
    <div className="calendarBar">
      <button className="secondary" aria-label="Previous month" onClick={() => changeMonth(-1)}><ArrowLeft size={18}/></button>
      <h2 aria-live="polite">{month.toFormat("MMMM yyyy")}</h2>
      <button className="secondary" aria-label="Next month" onClick={() => changeMonth(1)}><ArrowRight size={18}/></button>
    </div>
    <div className="monthGrid" aria-label={month.toFormat("MMMM yyyy")}>
      {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(day => <span className="calendarWeekday" key={day}>{day}</span>)}
      {Array.from({ length: month.weekday % 7 }, (_, i) => <div key={i}/>)}
      {Array.from({ length: month.daysInMonth || 0 }, (_, i) => {
        const day = month.plus({ days: i });
        const date = day.toISODate()!;
        const shows = byDay.get(date) || [];
        const select = () => {
          setSelected(activeDay === date ? "" : date);
          requestAnimationFrame(() => agendaPanel.current?.scrollIntoView({ block: "start" }));
        };
        return <div onClick={e => { if (e.target === e.currentTarget) select(); }} className="calendarCell" data-today={date === today.toISODate()} data-selected={activeDay === date} key={date}>
          <button className="calendarDay" aria-pressed={activeDay === date} aria-label={`${dateLabel(date)}, ${shows.length} shows`} onClick={select}>
            <span>{day.day}</span>{shows.length > 0 && <small>{shows.length}</small>}
          </button>
          {shows.slice(0, 2).map(show => <button className="calendarEvent" key={show.id} title={title(show)} data-action={savedActions.get(show.id)} onClick={select}>
            <span>{title(show)}</span>
          </button>)}
          {shows.length > 2 && <button className="calendarMore" onClick={select}>+{shows.length - 2}<span> more</span></button>}
        </div>;
      })}
    </div>
    {activeDay && <div className="agenda" ref={agendaPanel}>
      <div className="calendarAgendaHeading">
        <h2>{activeDay ? dateLabel(activeDay) : "Month agenda"}</h2>
        {activeDay && <button className="calendarToday" onClick={() => setSelected("")}>Close</button>}
      </div>
      {agenda.map(show => <div key={show.id} className="agendaRow">
        <button className="agendaShow" onClick={() => open(show)}><CalendarDays size={17}/><span><strong>{title(show)}</strong><small>{dateLabel(show.date)}{show.time ? " · " + localClock(show.time) : ""} · {show.venue} · {show.city}</small></span></button>
        <div className="agendaActions"><button onClick={() => plan(show)}><MapPin size={15}/> Plan night</button></div>
      </div>)}
      {!agenda.length && <p>{activeDay ? "No shows on this day." : source === "saved" ? "Saved and Maybe shows will appear here." : "No search results this month."}</p>}
    </div>}
  </section>;
}
