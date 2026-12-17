import { parse } from 'csv-parse/sync';
import { unzipSync, strFromU8 } from 'fflate';
import { transit_realtime as RT } from 'gtfs-realtime-bindings';
import { parseAlerts, seconds } from '../../../app/api/gtfs';
import { activeAlert, staleFeed } from '../../../app/arrival';
import type { Arrival, Route, Station, TransitProvider } from '../types';

type Row = Record<string, string>;
type RailStop = { station: string; sequence: number; scheduled: number };
type Catalog = {
  routes: Route[];
  stations: Map<string, Station[]>;
  stopNames: Map<string, string>;
  destinations: Map<string, string>;
  railTimes: Map<string, RailStop[]>;
};

const origin = 'https://www3.septa.org';
const modes: Record<string, string> = { 0: 'Trolley', 1: 'Subway', 2: 'Regional Rail', 3: 'Bus' };

export function parseCatalog(bytes: Uint8Array): Catalog {
  const catalog: Catalog = {
    routes: [], stations: new Map(), stopNames: new Map(), destinations: new Map(), railTimes: new Map(),
  };
  const archives = unzipSync(bytes, { filter: file => ['google_bus.zip', 'google_rail.zip'].includes(file.name) });
  for (const name of ['google_bus.zip', 'google_rail.zip']) {
    const files = ['routes.txt', 'directions.txt', 'stops.txt', 'route_stops.txt', 'trips.txt'];
    if (name === 'google_rail.zip') files.push('stop_times.txt');
    const tables = unzipSync(archives[name], { filter: file => files.includes(file.name) });
    const rows = (file: string): Row[] => parse(strFromU8(tables[file + '.txt']), {
      columns: true, bom: true, skip_empty_lines: true,
    });
    const directions = rows('directions');
    for (const row of rows('routes')) {
      const id = row.route_id;
      const mode = modes[row.route_type];
      if (!mode) continue;
      const name = mode === 'Regional Rail' ? row.route_long_name : `${row.route_short_name} · ${row.route_long_name}`;
      catalog.routes.push({
        id, mode, name, color: '#' + row.route_color, textColor: '#' + row.route_text_color,
        directions: directions.filter(d => d.route_id === id).map(d => ({
          id: d.direction_id, name: d.direction_destination ? 'Towards ' + d.direction_destination : d.direction,
        })),
      });
      catalog.stations.set(id, []);
    }
    for (const trip of rows('trips')) {
      if (trip.trip_headsign) catalog.destinations.set(trip.trip_id, trip.trip_headsign);
    }
    for (const stop of rows('stops')) catalog.stopNames.set(stop.stop_id, stop.stop_name);
    for (const row of rows('route_stops')) {
      const id = row.stop_id;
      catalog.stations.get(row.route_id)?.push({ id, name: catalog.stopNames.get(id) ?? id, direction: row.direction_id });
    }
    if (name === 'google_rail.zip') {
      for (const row of rows('stop_times')) {
        const [h, m, s] = (row.arrival_time || row.departure_time).split(':').map(Number);
        const trip = catalog.railTimes.get(row.trip_id) ?? [];
        trip.push({ station: row.stop_id, sequence: Number(row.stop_sequence), scheduled: h * 3600 + m * 60 + s });
        catalog.railTimes.set(row.trip_id, trip);
      }
    }
  }
  return catalog;
}

let cached: Catalog | undefined;
let expires = 0;
let pending: Promise<Catalog> | undefined;

async function catalog(): Promise<Catalog> {
  if (cached && Date.now() < expires) return cached;
  if (!pending) {
    // The nested schedule archive exceeds Next's per-response cache limit.
    pending = fetch(origin + '/developer/gtfs_public.zip', { cache: 'no-store', signal: AbortSignal.timeout(20000) })
      .then(async response => {
        if (!response.ok) throw new Error();
        cached = parseCatalog(new Uint8Array(await response.arrayBuffer()));
        expires = Date.now() + 6 * 3600000;
        return cached;
      }).catch(() => {
        if (!cached) throw new Error('SEPTA schedules are unavailable. Please try again.');
        expires = Date.now() + 60000;
        return cached;
      }).finally(() => { pending = undefined; });
  }
  return pending;
}

async function feed(agency: string, path: string) {
  const response = await fetch(`${origin}/gtfsrt/${agency}-pa-us/${path}.pb`, {
    next: { revalidate: 15 }, signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('SEPTA updates are unavailable.');
  return RT.FeedMessage.decode(new Uint8Array(await response.arrayBuffer()));
}

const clock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

// Regional Rail sends a sequence and delay, often without a service date.
// Match the reported stop to the nearest service day, including 24:xx trips.
export function railPredictions(times: RailStop[], updates: RT.ITripUpdate['stopTimeUpdate'], now: number) {
  const predictions: { station: string; time: number }[] = [];
  if (!updates?.length || !times.length) return predictions;
  const first = times.find(s => s.sequence >= (updates[0].stopSequence ?? 0));
  if (!first) return predictions;
  const [h, m, s] = clock.format(new Date(now * 1000)).split(':').map(Number);
  const elapsed = h * 3600 + m * 60 + s;
  const midnight = now - elapsed + Math.round((elapsed - first.scheduled) / 86400) * 86400;
  let delay: number | undefined;
  let cursor = 0;
  for (const stop of times) {
    let skipped = false;
    while (cursor < updates.length && (updates[cursor].stopSequence ?? 0) <= stop.sequence) {
      const update = updates[cursor++];
      if (update.scheduleRelationship === 1) {
        skipped = update.stopSequence === stop.sequence;
      } else if (update.scheduleRelationship === 2) {
        delay = undefined;
      } else {
        const event = update.arrival ?? update.departure;
        const absolute = seconds(event?.time);
        delay = absolute ? absolute - midnight - stop.scheduled : event?.delay ?? undefined;
      }
    }
    if (skipped || delay == null) continue;
    const time = midnight + stop.scheduled + delay;
    if (time >= now - 30 && time < now + 4 * 3600) predictions.push({ station: stop.station, time });
  }
  return predictions;
}

export function septaArrivals(route: Route, data: Catalog, trips: RT.IFeedMessage): Arrival[] {
  const now = seconds(trips.header.timestamp);
  if (!now) return [];
  const arrivals: Arrival[] = [];
  for (const entity of trips.entity ?? []) {
    const update = entity.tripUpdate;
    if (!update || update.trip.routeId !== route.id || update.trip.scheduleRelationship === 3) continue;
    const direction = String(update.trip.directionId);
    const rail = route.mode === 'Regional Rail';
    const timetable = data.railTimes.get(update.trip.tripId ?? '') ?? [];
    const predictions = rail ? railPredictions(timetable, update.stopTimeUpdate, now)
      : (update.stopTimeUpdate ?? []).flatMap(stop => {
        const time = seconds(stop.arrival?.time) ?? seconds(stop.departure?.time);
        if (!stop.stopId || !time || time < now - 30 || stop.scheduleRelationship === 1 || stop.scheduleRelationship === 2) return [];
        return [{ station: stop.stopId, time }];
      });
    // Partial stop updates can end well before the actual terminal.
    const destination = data.destinations.get(update.trip.tripId ?? '') ??
      route.directions.find(d => d.id === direction)?.name.replace(/^Towards /, '') ?? route.name;
    for (const { station, time } of predictions) {
      arrivals.push({ id: `${entity.id}:${station}:${time}`, station, direction, destination, time,
        status: rail ? 'Estimated from schedule and reported delay' : null, uncertain: false, stops: [] });
    }
  }
  return arrivals;
}

export const septa: TransitProvider = {
  async routes() { return (await catalog()).routes; },
  async board(route) {
    const data = await catalog();
    const agency = route.mode === 'Regional Rail' ? 'septarail' : 'septa';
    const [trips, notices] = await Promise.allSettled([
      feed(agency, 'Trip/rtTripUpdates'), feed(agency, 'Service/rtServiceAlerts'),
    ]);
    if (trips.status === 'rejected') throw new Error('SEPTA predictions are unavailable. Please try again.');
    const now = Date.now() / 1000;
    const alerts = notices.status === 'fulfilled' ? parseAlerts(notices.value)
      .filter(a => activeAlert(a, now) && a.selectors.some(s => s.route === route.id && !s.trip))
      .map(a => ({ id: a.id, title: a.title, description: a.description, stations: [] })) : [];
    const arrivals = septaArrivals(route, data, trips.value);
    // Detours and schedule changes can add stops outside the published pattern.
    const stations = [...(data.stations.get(route.id) ?? [])];
    const seen = new Set(stations.map(s => `${s.direction}:${s.id}`));
    for (const { station, direction } of arrivals) {
      const key = `${direction}:${station}`;
      if (seen.has(key)) continue;
      seen.add(key);
      stations.push({ id: station, name: data.stopNames.get(station) ?? station, direction });
    }
    return {
      city: 'philly', route: route.id, timestamp: seconds(trips.value.header.timestamp),
      stations, arrivals,
      alerts, alertsUnavailable: notices.status === 'rejected' || staleFeed(seconds(notices.value.header.timestamp), now),
    };
  },
};
