"use client";

import { useRef, useState } from "react";
import CalendarSubscription from "./calendar-subscription";
import { DateTime } from "luxon";
import { ArrowLeft, ArrowRight, CalendarDays, MapPin } from "lucide-react";
import { dateLabel, localClock, type Mark, type Show } from "../lib/domain";

type Source = "saved" | "discover";
const title = (show: Show) => show.artists[0]?.name || show.title;

export default function ShowCalendar({ demo, marks, results, zone, open, plan, download }: {
  demo: boolean; marks: Mark[];
  results: Show[];
  zone: string;
  open: (show: Show) => void;
  plan: (show: Show) => void;
  download: (show: Show) => void;
}) {
  const today = DateTime.now().setZone(zone);
  const [month, setMonth] = useState(() => today.startOf("month"));
  const [selected, setSelected] = useState("");
  const [source, setSource] = useState<Source>(() => marks.some(m => m.action === "save" || m.action === "maybe") || !results.length ? "saved" : "discover");
  const agendaPanel = useRef<HTMLDivElement>(null);
  const prefix = month.toFormat("yyyy-MM");
  const activeDay = selected.startsWith(prefix) ? selected : "";
  const saved = marks.filter(mark => mark.action === "save" || mark.action === "maybe");
  const savedActions = new Map(saved.map(mark => [mark.event.id, mark.action]));
  const events = (source === "discover" ? results : saved.map(mark => mark.event))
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
    if (next === "discover" && results.length && !results.some(show => show.date.startsWith(prefix))) {
      const first = results.reduce((date, show) => show.date < date ? show.date : date, results[0].date);
      setMonth(DateTime.fromISO(first, { zone }).startOf("month"));
    }
  }

  return <section className="innerPage calendarPage">
    <h1>Your <em>calendar.</em></h1>
    <div className="calendarViews" aria-label="Calendar shows">
      <button className="secondary" aria-pressed={source === "saved"} onClick={() => changeSource("saved")}>Saved &amp; Maybe</button>
      {results.length > 0 && <button className="secondary" aria-pressed={source === "discover"} onClick={() => changeSource("discover")}>Search results</button>}
      <button className="calendarToday" onClick={() => { setMonth(today.startOf("month")); setSelected(today.toISODate()!); }}>Today</button>
    </div>
    {!demo && <CalendarSubscription/>}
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
          if (window.matchMedia("(max-width:650px)").matches) agendaPanel.current?.scrollIntoView({ block: "start" });
        };
        return <div className="calendarCell" data-today={date === today.toISODate()} data-selected={activeDay === date} key={date}>
          <button className="calendarDay" aria-pressed={activeDay === date} aria-label={`${dateLabel(date)}, ${shows.length} shows`} onClick={select}>
            <span>{day.day}</span>{shows.length > 0 && <small>{shows.length}</small>}
          </button>
          {shows.slice(0, 2).map(show => <button className="calendarEvent" key={show.id} title={title(show)} data-action={savedActions.get(show.id)} onClick={() => open(show)}>
            <span>{title(show)}</span>
          </button>)}
          {shows.length > 2 && <button className="calendarMore" onClick={select}>+{shows.length - 2}<span> more</span></button>}
        </div>;
      })}
    </div>
    <div className="agenda" ref={agendaPanel}>
      <div className="calendarAgendaHeading">
        <h2>{activeDay ? dateLabel(activeDay) : "Month agenda"}</h2>
        {activeDay && <button className="calendarToday" onClick={() => setSelected("")}>Show full month</button>}
      </div>
      {agenda.map(show => <div key={show.id} className="agendaRow">
        <button className="agendaShow" onClick={() => open(show)}><CalendarDays size={17}/><span><strong>{title(show)}</strong><small>{dateLabel(show.date)}{show.time ? " · " + localClock(show.time) : ""} · {show.city}</small></span></button>
        <div className="agendaActions"><button onClick={() => plan(show)}><MapPin size={15}/> Plan night</button><button onClick={() => download(show)}>Export .ics</button></div>
      </div>)}
      {!agenda.length && <p>{activeDay ? "No shows on this day." : source === "saved" ? "Saved and Maybe shows will appear here." : "No search results this month."}</p>}
    </div>
  </section>;
}
