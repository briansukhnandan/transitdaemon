"use client";
import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import CityPicker from './CityPicker';
import type { BusDirection, BusRoute } from '../lib/transit/providers/bus';
import { cities } from '../lib/transit/cities';
import type { Board, City, Route } from '../lib/transit/types';
import { staleFeed } from './arrival';
import styles from './page.module.css';

async function get<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Unable to load transit data.');
  return data;
}
export default function Home() {
  const [city, setCity] = useState(cities[0]);
  return <main className={styles.main}>
    <header className={styles.hero}><div className={styles.brand}><span className={styles.brandMark} aria-hidden="true">↗</span><span>transitdaemon<span className={styles.brandSub}>Transit updates made simple.</span></span></div><p className={styles.eyebrow}>LIVE TRANSIT ARRIVALS</p><h1>Find your Line.<br/><span>Know when to arrive.</span></h1></header>
    <CityPicker city={city} onSelect={setCity}/>
    <CityTracker key={city.id} city={city}/>
  </main>;
}
function CityTracker({ city }: { city: City }) {
  const [bus, setBus] = useState(false);
  const heading = <>
      <div className={styles.sectionLabel}><span>01 / YOUR LINE</span><span>{city.name} · {city.agency}</span></div>
      {(city.id === 'nyc' || city.id === 'atlanta') && <div className={styles.directions} role="group" aria-label="Travel mode">
        <button aria-pressed={!bus} onClick={() => setBus(false)}>Train</button>
        <button aria-pressed={bus} onClick={() => setBus(true)}>Bus</button>
      </div>}
  </>;
  return <>
    {bus && city.id === 'nyc' ? <BusPicker city={city} heading={heading}/> :
      <RoutePicker key={String(bus)} city={city} heading={heading} bus={bus}/>}
    <footer className={styles.footer}>
      <span>Built for your journey ツ</span>
      <p>{city.id === 'baltimore' ? 'Schedules and live estimates' : 'Live predictions'} from {city.agency}. Refreshes every minute while visible.</p>
      <p><a href={city.statusUrl} target="_blank" rel="noreferrer">{city.agency} service status ↗</a> · <a href="https://github.com/briansukhnandan/transitdaemon">Source code</a></p>
      <p><a href="https://briansukhnandan.xyz">See more of my work!</a></p>
    </footer>
  </>;
}
type PickerProps = { city: City; heading: React.ReactNode };

function RoutePicker({ city, heading, bus }: PickerProps & { bus: boolean }) {
  const url = `/api/transit?city=${city.id}${bus ? '&mode=bus' : ''}`;
  const [routes, setRoutes] = useState<Route[]>([]);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    get<{routes: Route[]}>(url, controller.signal).then(data => { setRoutes(data.routes); setSelected(data.routes[0]?.id ?? ''); }).catch(e => { if (!controller.signal.aborted) setError(e.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [url, retry]);
  const route = routes.find(r => r.id === selected);
  return <>
    <section className={styles.routePanel} aria-label="Choose a line">{heading}
      {loading && <p role="status" className={styles.empty}>Loading {city.agency} lines…</p>}
      {error && <div role="alert" className={styles.warning}>{error} <button onClick={() => setRetry(r => r+1)}>Try again</button></div>}
      {bus && route ? <label className={styles.routeSelect}>Bus route
        <select value={route.id} onChange={e => setSelected(e.target.value)}>
          {routes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </label> : city.id === 'philly' && route ? <>
        <div className={styles.directions} role="group" aria-label="Travel mode">
          {['Subway', 'Regional Rail', 'Bus', 'Trolley'].map(mode => {
            const first = routes.find(r => r.mode === mode);
            return first && <button key={mode} aria-pressed={route.mode === mode}
              onClick={() => setSelected(first.id)}>{mode}</button>;
          })}
        </div>
        <label className={styles.routeSelect}>Route
          <select value={route.id} onChange={e => setSelected(e.target.value)}>
            {routes.filter(r => r.mode === route.mode).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
      </> : Array.from(new Set(routes.map(r => r.mode))).map(mode => <div key={mode}><p className={styles.mode}>{mode}</p><div className={styles.lines}>{routes.filter(r => r.mode === mode).map(r => <button key={r.id} aria-pressed={selected === r.id} onClick={() => setSelected(r.id)} className={styles.line} aria-label={r.name}>{r.icon ? <Image src={r.icon} alt="" width={32} height={32}/> : <><span className={styles.routeDot} style={{background: r.color}} aria-hidden="true"/><span>{r.name}</span></>}</button>)}</div></div>)}
    </section>
    {route && <RouteTracker key={`${city.id}:${route.id}`} city={city} route={route} url={url}/>}
  </>;
}

function useBusOptions<T>(url: string) {
  const [options, setOptions] = useState<T[]>([]);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    get<T[]>(url, controller.signal).then(data => {
      if (!controller.signal.aborted) setOptions(data);
    }).catch(e => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, [url, retry]);
  const status = error
    ? <div role="alert" className={styles.warning}>{error} <button onClick={() => setRetry(r => r + 1)}>Try again</button></div>
    : <p role="status" className={styles.empty}>Loading MTA bus service…</p>;
  return { options, status };
}

function BusPicker({ city, heading }: PickerProps) {
  const { options, status } = useBusOptions<BusRoute>('/api/bus');
  const [borough, setBorough] = useState('Brooklyn');
  const [routeId, setRouteId] = useState('');
  if (!options.length) return <section className={styles.routePanel}>{heading}{status}</section>;
  const boroughs = Array.from(new Set(options.map(r => r.borough))).sort();
  const active = boroughs.includes(borough) ? borough : boroughs[0];
  const routes = options.filter(r => r.borough === active);
  const route = routes.find(r => r.id === routeId) ?? routes[0];
  return <>
    <section className={styles.routePanel} aria-label="Choose a bus route">
      {heading}
      <div className={styles.busFilters}>
        <label>Borough<select value={active} onChange={e => setBorough(e.target.value)}>
          {boroughs.map(name => <option key={name}>{name}</option>)}
        </select></label>
        <label>Bus route<select value={route.id} onChange={e => setRouteId(e.target.value)}>
          {routes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select></label>
      </div>
    </section>
    <BusStops key={route.id} route={route} city={city}/>
  </>;
}

function BusStops({ city, route }: { city: City; route: BusRoute }) {
  const base = `/api/bus?route=${encodeURIComponent(route.id)}`;
  const { options, status } = useBusOptions<BusDirection>(base);
  const [directionId, setDirectionId] = useState('');
  const [stopId, setStopId] = useState('');
  if (!options.length) return status;
  const direction = options.find(d => d.id === directionId) ?? options[0];
  const stop = direction.stops.find(s => s.id === stopId) ?? direction.stops[0];
  const url = `${base}&direction=${direction.id}&stop=${stop.id}`;
  return <>
    <section className={styles.controls} aria-label="Choose your bus stop">
      <div className={styles.sectionLabel}><span>02 / YOUR STOP</span><span>{route.name}</span></div>
      <fieldset><legend>Direction</legend><div className={styles.directions}>
        {options.map(d => <button key={d.id} aria-pressed={d.id === direction.id}
          onClick={() => setDirectionId(d.id)}>Towards {d.name}</button>)}
      </div></fieldset>
      <label>Bus stop<select value={stop.id} onChange={e => setStopId(e.target.value)}>
        {direction.stops.map(s => <option key={s.id} value={s.id}>{s.name} · {s.id}</option>)}
      </select></label>
    </section>
    <BusArrivals key={url} url={url} city={city} stop={stop.id}/>
  </>;
}

function BusArrivals({ url, city, stop }: { url: string; city: City; stop: string }) {
  const live = useBoard(url);
  return <ArrivalList live={live} city={city} selected={stop} arrivals={live.board?.arrivals ?? []} bus/>;
}

function useBoard(url: string) {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now()/1000);
  const refresh = useRef<() => void>(() => {});
  useEffect(() => {
    const controller = new AbortController(); let busy = false;
    const update = async () => {
      if (busy || document.hidden) return;
      busy = true; setLoading(true);
      try { const data = await get<Board>(url, controller.signal); if (!controller.signal.aborted) { setBoard(data); setError(''); } }
      catch(e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Unable to refresh arrivals.'); }
      finally { busy = false; if (!controller.signal.aborted) setLoading(false); }
    };
    refresh.current = update; void update();
    const poll = setInterval(update, 60_000);
    const tick = setInterval(() => setNow(Date.now()/1000), 1000);
    const visible = () => { if (!document.hidden) void update(); };
    document.addEventListener('visibilitychange', visible);
    return () => { controller.abort(); clearInterval(poll); clearInterval(tick); document.removeEventListener('visibilitychange', visible); };
  }, [url]);
  return { board, error, loading, now, refresh };
}

function RouteTracker({ city, route, url }: { city: City; route: Route; url: string }) {
  const [station, setStation] = useState('');
  const [direction, setDirection] = useState(route.directions[0]?.id ?? '');
  const live = useBoard(`${url}&line=${encodeURIComponent(route.id)}`);
  const { board, loading } = live;
  const stations = (board?.stations ?? []).filter(s => s.direction == null || s.direction === direction);
  const selected = stations.some(s => s.id === station) ? station : stations[0]?.id ?? '';
  const stationArrivals = board?.arrivals.filter(a => a.station === selected) ?? [];
  const directions = board?.directions ?? route.directions.map(direction => {
    if ((city.id !== 'nyc' && city.id !== 'atlanta') || route.id === 'A') return direction;
    const trains = stationArrivals.filter(a => a.direction === direction.id);
    const terminal = trains[0]?.destination;
    if (!terminal || !trains.every(a => a.destination === terminal)) return direction;
    return { ...direction, name: `Towards ${terminal}` };
  });
  const selectedDirection = directions.some(d => d.id === direction) ? direction : directions[0]?.id ?? '';
  const arrivals = stationArrivals.filter(a => selectedDirection === 'all' || a.direction === selectedDirection).sort((a,b) => (a.headline ? -Infinity : a.time ?? Infinity) - (b.headline ? -Infinity : b.time ?? Infinity));
  const directionFirst = city.id === 'philly' || city.id === 'baltimore' || route.mode === 'Bus';
  const directionPicker = <fieldset>
    <legend>{board?.directions ? 'Destination' : 'Direction'}</legend>
    <div className={styles.directions}>{directions.map(d =>
      <button key={d.id} aria-pressed={selectedDirection === d.id} onClick={() => setDirection(d.id)}>{d.name}</button>
    )}</div>
  </fieldset>;
  return <>
    <section className={styles.controls} aria-label="Choose your stop">
      <div className={styles.sectionLabel}><span>02 / YOUR STOP</span><span>{route.name}</span></div>
      {directionFirst && directionPicker}
      <label>{route.mode === 'Bus' || route.mode === 'Trolley' ? 'Stop' : 'Station'}
        <select value={selected} onChange={e => setStation(e.target.value)} disabled={!stations.length}>
          {!stations.length && <option value="">{loading ? 'Loading stops…' : 'No stops available'}</option>}
          {stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      {!directionFirst && directionPicker}
    </section>
    <ArrivalList live={live} city={city} selected={selected} arrivals={arrivals}/>
  </>;
}

function ArrivalList({ live, city, selected, arrivals, bus = false }: {
  live: ReturnType<typeof useBoard>; city: City; selected: string; arrivals: Board['arrivals']; bus?: boolean;
}) {
  const { board, error, loading, now, refresh } = live;
  const stale = !!board && (!!error || staleFeed(board.timestamp, now));
  const alerts = board?.alerts.filter(a => !a.stations.length || a.stations.includes(selected)) ?? [];
  return <>
    <div className={styles.refresh}><p className={styles.muted}>{board?.timestamp ? `${stale ? 'Last update' : 'Updated'} ${Math.max(0, Math.floor(now-board.timestamp))}s ago` : 'Waiting for live updates'}</p><button onClick={() => refresh.current()} disabled={loading}>{loading ? 'Updating…' : '↻ Refresh'}</button></div>
    {error && <p role="alert" className={styles.warning}>{error}{board ? ' Showing the last received predictions.' : ''}</p>}
    {board?.scheduleOnly && !error && <p role="status" className={styles.warning}>Live updates unavailable. Showing scheduled MARC departures.</p>}
    {stale && !error && <p className={styles.warning}>Updates unavailable — arrival times may be out of date.</p>}
    <section aria-label="Service alerts">{board?.alertsUnavailable && <p className={styles.muted}>{bus || city.id === 'atlanta' ? <a href={city.statusUrl} target="_blank" rel="noreferrer">Check {bus ? 'MTA bus' : city.agency} service alerts ↗</a> : 'Service alerts are unavailable or out of date.'}</p>}{alerts.map((a,i) => <details key={`${a.id}:${i}`} className={styles.alert}><summary>{a.title || 'Service change'}</summary><p>{a.description}</p></details>)}</section>
    <section aria-labelledby="arrivals" aria-busy={loading}><div className={styles.heading}><h2 id="arrivals">{city.id === 'baltimore' ? 'Next departures' : 'Next arrivals'}</h2><span>{arrivals.length} reported</span></div>
      {!arrivals.length && <p className={styles.empty}>{loading ? 'Finding your next arrival…' : city.id === 'baltimore' ? 'No departures in the next 24 hours for this station and direction.' : 'No arrivals reported for this stop and direction.'}</p>}
      {arrivals.slice(0,3).map(a => { const uncertain = stale || a.uncertain || (!a.headline && (a.time == null || a.time < now - 30)); const status = stale ? 'Updates unavailable' : a.status; return <details key={a.id} className={styles.card}><summary><div><span className={styles.destination}>Toward {a.destination}</span><span className={uncertain ? styles.badge : styles.muted}>{status ?? (uncertain ? 'Awaiting prediction' : 'Expected arrival')}</span>{a.cars && <span className={styles.platform}>{a.cars} cars</span>}{a.platform && <span className={styles.platform}>Track {a.platform}</span>}</div><div className={`${styles.eta} ${a.headline && !uncertain ? styles.statusEta : ''}`}><span>{uncertain ? '—' : a.headline ? a.headline : status === 'At station' ? 'Now' : Math.max(0, Math.ceil((a.time! - now)/60))}</span><small>{uncertain ? 'Time uncertain' : a.headline || status === 'At station' ? '' : 'min'}</small></div><span className={styles.more}>{a.scheduled ? 'Schedule details' : 'Details & prediction'} ↗</span></summary><div className={styles.details}><p>{a.scheduled ? `This time comes from the ${city.agency} timetable. Live delays may affect service.` : status === 'Possibly stalled' ? 'No recent movement reported. This is an estimate, not a confirmed delay.' : `Predictions supplied by ${city.agency} can change.`}</p>{a.time != null && <p>{a.scheduled ? 'Scheduled time' : 'Last prediction'}: {new Date(a.time*1000).toLocaleTimeString('en-US', { timeZone: city.timezone, hour: 'numeric', minute: '2-digit' })} (local time)</p>}{a.stops.length > 0 && <p>Reported stops: {a.stops.join(' → ')}</p>}</div></details>; })}
    </section>
  </>;
}
