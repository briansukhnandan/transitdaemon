"use client";
import { useEffect, useRef, useState } from "react";
import type { TrainFeed } from "./types";
import { activeAlert, arrivalState, staleFeed } from "./arrival";
import Image from "next/image";
import { TRAIN_LINE_TO_URL_MAP } from "./util";
import styles from "./page.module.css";

const lines = Object.keys(TRAIN_LINE_TO_URL_MAP);
const parent = (id: string) => id.replace(/[NS]$/, "");
export default function Home() {
  const [line, setLine] = useState("A");
  const [feed, setFeed] = useState<TrainFeed | null>(null);
  const [station, setStation] = useState("");
  const [direction, setDirection] = useState("N");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(0);
  const refresh = useRef<() => void>(() => {});
  useEffect(() => {
    let disposed = false;
    let inFlight = false;
    const controller = new AbortController();
    setFeed(null); setError(""); setStation("");
    const update = async () => {
      if (inFlight || document.hidden) return;
      inFlight = true; setLoading(true);
      try {
        const response = await fetch(`/api/trains?line=${encodeURIComponent(line)}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Arrival updates are unavailable. Please try again.");
        const data: TrainFeed = await response.json();
        if (!disposed) { setFeed(data); setError(""); }
      } catch (e) {
        if (!disposed) setError(e instanceof Error ? e.message : "Unable to update arrivals.");
      } finally {
        inFlight = false;
        if (!disposed) setLoading(false);
      }
    };
    refresh.current = update;
    void update();
    const polling = setInterval(update, 30000);
    const visible = () => { if (!document.hidden) void update(); };
    document.addEventListener("visibilitychange", visible);
    return () => { disposed = true; controller.abort(); clearInterval(polling); document.removeEventListener("visibilitychange", visible); };
  }, [line]);
  useEffect(() => {
    setNow(Date.now() / 1000);
    const timer = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(timer);
  }, []);
  const stations = Array.from(new Map((feed?.trains ?? []).flatMap(t => t.stops.map(s => [parent(s.id), s.name] as const))).entries()).sort((a, b) => a[1].localeCompare(b[1]));
  const selectedStation = station || stations[0]?.[0] || "";
  const arrivals = (feed?.trains ?? []).flatMap(train => {
    const stop = train.stops.find(s => s.id === selectedStation + direction);
    return stop ? [{ train, stop, time: stop.arrival ?? stop.departure }] : [];
  }).sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
  const alerts = feed?.alerts.filter(a => activeAlert(a, now) && a.selectors.some(s => !s.trip && (!s.route || s.route === line) && (!s.stop || parent(s.stop) === selectedStation) && (s.route || s.stop))) ?? [];
  const stale = !!feed && (staleFeed(feed.timestamp, now) || !!error);
  return <main className={styles.main}>
    <header><p className={styles.eyebrow}>NYC SUBWAY · LIVE ARRIVALS</p><h1>Where is the train?</h1><p className={styles.muted}>Your station. Your direction. Your next train.</p></header>
    <nav className={styles.lines} aria-label="Subway line">{lines.map(l => <button key={l} aria-label={`${l} train`} aria-pressed={line === l} onClick={() => setLine(l)} className={styles.line}><Image src={`/images/${l}_Train.png`} alt="" width={32} height={32} /></button>)}</nav>
    <section className={styles.controls} aria-label="Choose your stop">
      <label>Station<select value={selectedStation} onChange={e => setStation(e.target.value)} disabled={!stations.length}>{!stations.length && <option value="">{loading ? "Loading stations…" : "No stations available"}</option>}{stations.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <fieldset><legend>Direction</legend><div className={styles.directions}>{[["N", "Northbound"], ["S", "Southbound"]].map(([value, label]) => <button key={value} aria-pressed={direction === value} onClick={() => setDirection(value)}>{label}</button>)}</div></fieldset>
    </section>
    <div className={styles.refresh}><p className={styles.muted}>{feed?.timestamp ? `${stale ? "Last feed" : "Updated"} ${Math.max(0, Math.floor(now - feed.timestamp))} seconds ago` : "Waiting for live updates"}</p><button onClick={() => refresh.current()} disabled={loading}>{loading ? "Updating…" : "Refresh"}</button></div>
    {error && <p role="alert" className={styles.warning}>{error} {feed && "Showing the last received trains."}</p>}
    {stale && !error && <p className={styles.warning}>Updates unavailable — arrival times may be out of date.</p>}
    <section aria-label="Service alerts">{feed && (feed.alertsUnavailable || staleFeed(feed.alertsTimestamp, now)) && <p className={styles.muted}>Service alerts are unavailable or out of date.</p>}{alerts.map((a, i) => <details key={`${a.id}:${i}`} className={styles.alert}><summary>{a.title || "Service change"}</summary><p>{a.description || "Check MTA for more details."}</p></details>)}</section>
    <section aria-labelledby="arrivals-heading" aria-busy={loading}><div className={styles.heading}><h2 id="arrivals-heading">Next arrivals</h2><span>{line} · {direction === "N" ? "Northbound" : "Southbound"}</span></div>
      {!arrivals.length && <p className={styles.empty}>{loading ? "Finding your trains…" : "No arrivals reported for this station and direction. Try another direction or refresh shortly."}</p>}
      {arrivals.slice(0, 3).map(({ train, stop, time }) => {
        const status = feed ? arrivalState(train, feed, now, !!error) : null;
        const destination = train.stops.at(-1)?.name ?? "Destination unavailable";
        const uncertain = !!status || time == null || time < now - 30;
        const atStation = !status && train.vehicle?.stop === stop.id && train.vehicle.status === 1;
        const approaching = !status && train.vehicle?.stop === stop.id && train.vehicle.status === 0;
        return <details key={train.key} className={styles.card}><summary><div><span className={styles.destination}>Toward {destination}</span><span className={status ? styles.badge : styles.muted}>{status ?? (atStation ? "At station" : approaching ? "Approaching" : uncertain ? "Awaiting prediction" : "Expected arrival")}</span></div><div className={styles.eta}>{uncertain ? "—" : atStation ? "Now" : Math.max(0, Math.ceil((time! - now) / 60))}<small>{uncertain ? "Time uncertain" : atStation ? "" : "min"}</small></div><span className={styles.more}>Train details +</span></summary><div className={styles.details}><p>{status === "Possibly stalled" ? "No recent movement reported. This is an estimate, not a confirmed MTA delay." : "Arrival predictions can change. Times shown in New York time."}</p>{time != null && <p>Last prediction: {new Date(time * 1000).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" })}</p>}<p>Remaining reported stops: {train.stops.map(s => s.name).join(" → ")}</p></div></details>;
      })}
      {arrivals.length > 3 && <p className={styles.muted}>{arrivals.length - 3} more trains reported beyond these arrivals.</p>}
    </section>
    <footer className={styles.footer}>Updates every 30 seconds while this page is visible. Predictions provided by MTA.<br/><a href="https://www.mta.info/alerts" target="_blank" rel="noreferrer">MTA service status</a> · <a href="https://github.com/briansukhnandan/where-is-the-train">Source code</a></footer>
  </main>;
}
