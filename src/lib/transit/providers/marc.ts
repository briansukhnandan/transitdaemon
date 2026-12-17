import { parse } from 'csv-parse/sync';
import { strFromU8, unzipSync } from 'fflate';
import { transit_realtime as RT } from 'gtfs-realtime-bindings';
import { parseAlerts, seconds } from '../../../app/api/gtfs';
import { activeAlert, staleFeed } from '../../../app/arrival';
import type { Arrival, Route, Station, TransitProvider } from '../types';

type Row = Record<string, string>;
type Stop = { id: string; sequence: number; departure: number; pickup: boolean };
type Trip = { id: string; name: string; direction: string; service: string; stops: Stop[] };
type Line = { sourceId: string; route: Route; trips: Trip[]; stations: Station[] };
const lines = [
  { id: 'penn', name: 'Penn', outbound: 'Baltimore / Perryville', start: 'Baltimore Penn Station' },
  { id: 'camden', name: 'Camden', outbound: 'Baltimore Camden', start: 'Camden Station' },
  { id: 'brunswick', name: 'Brunswick', outbound: 'Martinsburg / Frederick', start: 'Brunswick MD' },
];
const zone = 'America/New_York';
const departureClock = new Intl.DateTimeFormat('en-US', {
  timeZone: zone, weekday: 'short', hour: 'numeric', minute: '2-digit',
});

function stationName(raw: string) {
  return raw.replace(/ MARC.*$/, '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
    .replace('Penn Station', 'Baltimore Penn Station').replace('Union Station', 'Washington Union Station')
    .replace('Bwi', 'BWI').replace(' W Va', ', WV').replace(' Md', ' MD').replace(' Of ', ' of ');
}

export function parseMarc(bytes: Uint8Array) {
  const files = unzipSync(bytes, { filter: file => file.name !== 'shapes.txt' });
  const rows = (name: string): Row[] => parse(strFromU8(files[name + '.txt']), {
    columns: true, bom: true, skip_empty_lines: true,
  });
  const names = new Map(rows('stops').map(s => [s.stop_id, stationName(s.stop_name)]));
  const times = new Map<string, Stop[]>();
  for (const row of rows('stop_times')) {
    const [h, m, s] = (row.departure_time || row.arrival_time).split(':').map(Number);
    const stops = times.get(row.trip_id) ?? [];
    stops.push({ id: row.stop_id, sequence: Number(row.stop_sequence), departure: h * 3600 + m * 60 + s,
      pickup: row.pickup_type !== '1' });
    times.set(row.trip_id, stops);
  }
  const routes = rows('routes');
  const trips = rows('trips');
  const catalog = new Map<string, Line>();
  for (const line of lines) {
    const source = routes.find(r => r.route_long_name.toLowerCase().startsWith(line.id));
    if (!source) continue;
    const route: Route = {
      id: line.id, name: line.name + ' Line', mode: 'Commuter rail',
      color: '#' + source.route_color, textColor: '#' + source.route_text_color,
      directions: [{ id: '0', name: 'Towards Washington' }, { id: '1', name: 'Towards ' + line.outbound }],
    };
    const services: Trip[] = [];
    const stations = new Map<string, Station>();
    for (const row of trips.filter(t => t.route_id === source.route_id)) {
      const stops = times.get(row.trip_id);
      if (!stops?.length) continue;
      stops.sort((a, b) => a.sequence - b.sequence);
      services.push({ id: row.trip_id, name: row.trip_short_name, direction: row.direction_id,
        service: row.service_id, stops });
      for (const stop of stops.slice(0, -1)) {
        if (!stop.pickup) continue;
        stations.set(row.direction_id + ':' + stop.id, {
          id: stop.id, name: names.get(stop.id) ?? stop.id, direction: row.direction_id,
        });
      }
    }
    const preferred = (s: Station) => s.name === (s.direction === '0' ? line.start : 'Washington Union Station');
    const sorted = Array.from(stations.values()).sort((a, b) =>
      Number(preferred(b)) - Number(preferred(a)) || a.name.localeCompare(b.name));
    catalog.set(line.id, { route, trips: services, stations: sorted, sourceId: source.route_id });
  }
  const exceptions = new Map(rows('calendar_dates').map(r => [r.date + ':' + r.service_id, r.exception_type]));
  return { catalog, names, exceptions, calendar: rows('calendar') };
}

type Schedule = ReturnType<typeof parseMarc>;
let lastSchedule: Schedule | undefined;
let refreshAfter = 0;

async function schedule() {
  if (lastSchedule && Date.now() < refreshAfter) return lastSchedule;
  const response = await fetch('https://feeds.mta.maryland.gov/gtfs/marc', {
    next: { revalidate: 21600 }, signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('MARC schedules are unavailable.');
  lastSchedule = parseMarc(new Uint8Array(await response.arrayBuffer()));
  refreshAfter = Date.now() + 3600000;
  return lastSchedule;
}

async function readFeed(url: string) {
  const response = await fetch(url, { next: { revalidate: 30 }, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('MARC updates are unavailable.');
  return RT.FeedMessage.decode(new Uint8Array(await response.arrayBuffer()));
}

const weekday = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const localHour = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' });
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: zone });

// GTFS service days start twelve hours before local noon and can run past 24:00.
function serviceDays(data: Schedule, now: number) {
  const today = Date.parse(localDate.format(now * 1000) + 'T00:00:00Z');
  return [-1, 0, 1].map(offset => {
    const date = new Date(today + offset * 86400000);
    const key = date.toISOString().slice(0, 10).replace(/-/g, '');
    const hour = Number(localHour.format(date.getTime() + 12 * 3600000));
    const start = date.getTime() / 1000 + (12 - hour) * 3600;
    const active = new Set<string>();
    for (const row of data.calendar) {
      const exception = data.exceptions.get(key + ':' + row.service_id);
      const regular = row.start_date <= key && key <= row.end_date && row[weekday[date.getUTCDay()]] === '1';
      if (exception === '1' || (!exception && regular)) active.add(row.service_id);
    }
    return { key, start, active };
  });
}

export function marcArrivals(data: Schedule, line: Line, feed: RT.IFeedMessage | undefined, now: number) {
  const arrivals: Arrival[] = [];
  const days = serviceDays(data, now);
  const updates = new Map<string, RT.ITripUpdate>();
  for (const entity of feed?.entity ?? []) {
    const update = entity.tripUpdate;
    if (update?.trip.tripId) updates.set(update.trip.tripId + ':' + (update.trip.startDate || ''), update);
  }
  for (const trip of line.trips) {
    const destination = data.names.get(trip.stops.at(-1)!.id) ?? line.route.name;
    const activeDays = days.filter(day => day.active.has(trip.service));
    // An undated update belongs to only one occurrence of a repeating train.
    const nearest = activeDays.reduce((best, day) =>
      Math.abs(day.start + trip.stops[0].departure - now) < Math.abs(best.start + trip.stops[0].departure - now)
        ? day : best, activeDays[0]);
    for (const day of activeDays) {
      const update = updates.get(trip.id + ':' + day.key) ?? (day === nearest ? updates.get(trip.id + ':') : undefined);
      // GTFS CANCELED and DELETED. The installed bindings predate DELETED.
      if ([3, 7].includes(Number(update?.trip.scheduleRelationship))) continue;
      let delay = update && Object.prototype.hasOwnProperty.call(update, 'delay') ? update.delay : null;
      for (const stop of trip.stops.slice(0, -1)) {
        const scheduled = day.start + stop.departure;
        const change = update?.stopTimeUpdate?.find(s =>
          s.stopId ? s.stopId === stop.id : s.stopSequence === stop.sequence);
        if (change?.scheduleRelationship === 1) continue;
        if (change?.scheduleRelationship === 2) delay = null;
        else if (change) {
          const event = change.departure ?? change.arrival;
          const time = seconds(event?.time);
          if (time) delay = time - scheduled;
          else if (event && Object.prototype.hasOwnProperty.call(event, 'delay')) delay = event.delay;
        }
        const time = scheduled + (delay ?? 0);
        if (!stop.pickup || time < now - 30 || time >= now + 86400) continue;
        arrivals.push({
          id: `${day.key}:${trip.id}:${stop.sequence}`, station: stop.id, direction: trip.direction,
          destination, time, uncertain: false, scheduled: delay == null,
          status: [trip.name, delay == null ? 'Scheduled' : 'Live estimate', departureClock.format(time * 1000)].join(' · '),
          stops: [],
        });
      }
    }
  }
  return arrivals;
}

export const marc: TransitProvider = {
  async routes() {
    return Array.from((await schedule()).catalog.values(), line => line.route);
  },
  async board(route) {
    const [data, realtime, notices] = await Promise.all([
      schedule(),
      readFeed('https://mdotmta-gtfs-rt.s3.amazonaws.com/MARC+RT/marc-tu.pb').catch(() => undefined),
      readFeed('https://feeds.mta.maryland.gov/alerts.pb').catch(() => undefined),
    ]);
    const line = data.catalog.get(route.id);
    if (!line) throw new Error('MARC line unavailable.');
    const now = Math.floor(Date.now() / 1000);
    const timestamp = seconds(realtime?.header.timestamp);
    const unavailable = staleFeed(timestamp, now);
    const alerts = notices ? parseAlerts(notices).filter(a => activeAlert(a, now)).flatMap(a => {
      const wholeLine = a.selectors.some(s => s.route === line.sourceId && !s.stop);
      const stations = a.selectors.flatMap(s => s.stop && (!s.route || s.route === line.sourceId) &&
        line.stations.some(stop => stop.id === s.stop) ? [s.stop] : []);
      if (!wholeLine && !stations.length) return [];
      return [{ id: a.id, title: a.title, description: a.description, stations: wholeLine ? [] : stations }];
    }) : [];
    return {
      city: 'baltimore', route: route.id, stations: line.stations, alerts,
      timestamp: unavailable ? now : timestamp, scheduleOnly: unavailable,
      alertsUnavailable: staleFeed(seconds(notices?.header.timestamp), now),
      arrivals: marcArrivals(data, line, unavailable ? undefined : realtime, now),
    };
  },
};
