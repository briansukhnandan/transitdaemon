import { parse } from 'csv-parse/sync';
import { strFromU8, unzipSync } from 'fflate';
import { transit_realtime as RT } from 'gtfs-realtime-bindings';
import { seconds } from '../../../app/api/gtfs';
import type { Arrival, Board, Route, Station, TransitProvider } from '../types';

type Row = Record<string, string>;
type Pattern = { direction: string; destination: string; stops: Map<number, string>; count: number };
type BusLine = { route: Route; patterns: Map<string, Pattern>; trips: Map<string, Pattern>; stations: Station[] };

export function busCatalog(bytes: Uint8Array) {
  const files = unzipSync(bytes, { filter: file =>
    ['routes.txt', 'stops.txt', 'trips.txt', 'stop_times.txt'].includes(file.name) });
  const rows = (name: string): Row[] => parse(strFromU8(files[name + '.txt']), {
    columns: true, bom: true, skip_empty_lines: true,
  });
  const lines = new Map<string, BusLine>();
  for (const r of rows('routes')) {
    if (r.route_type !== '3') continue;
    const route = { id: r.route_short_name, name: r.route_short_name + ' · ' + r.route_long_name,
      mode: 'Bus', color: '#' + r.route_color, textColor: '#' + r.route_text_color, directions: [] };
    lines.set(r.route_id, { route, patterns: new Map(), trips: new Map(), stations: [] });
  }
  const names = new Map(rows('stops').map(s => [s.stop_id, s.stop_name]));
  const samples = new Map<string, Pattern>();
  for (const trip of rows('trips')) {
    const line = lines.get(trip.route_id);
    if (!line) continue;
    const key = trip.direction_id + ':' + trip.shape_id;
    let pattern = line.patterns.get(key);
    if (!pattern) {
      pattern = { direction: trip.direction_id, destination: trip.trip_headsign, stops: new Map(), count: 0 };
      line.patterns.set(key, pattern);
      samples.set(trip.trip_id, pattern);
    }
    pattern.count++;
    line.trips.set(trip.trip_id, pattern);
  }

  // MARTA groups stop_times by numeric trip ID. Read a single trip per shape
  // instead of materializing millions of duplicate timetable rows.
  const times = Buffer.from(files['stop_times.txt'].buffer, files['stop_times.txt'].byteOffset, files['stop_times.txt'].length);
  const header = times.subarray(0, times.indexOf(10)).toString().trim();
  for (const [id, pattern] of Array.from(samples)) {
    const marker = '\n' + id + ',';
    const start = times.indexOf(marker);
    if (start < 0) continue;
    let end = times.indexOf(10, start + 1);
    while (end >= 0 && times.toString('utf8', end, end + marker.length) === marker) {
      end = times.indexOf(10, end + 1);
    }
    const stops: Row[] = parse(header + times.toString('utf8', start, end < 0 ? times.length : end), { columns: true });
    for (const stop of stops) pattern.stops.set(Number(stop.stop_sequence), stop.stop_id);
  }

  const catalog = new Map<string, BusLine>();
  for (const line of Array.from(lines.values())) {
    const patterns = Array.from(line.patterns.values()).sort((a, b) => b.count - a.count);
    for (const direction of Array.from(new Set(patterns.map(p => p.direction)))) {
      const variants = patterns.filter(p => p.direction === direction);
      const order: string[] = [];
      for (const variant of variants) {
        const ids = Array.from(variant.stops.values());
        for (let index = 0; index < ids.length; index++) {
          const id = ids[index];
          if (order.includes(id)) continue;
          const next = ids.slice(index + 1).find(stop => order.includes(stop));
          order.splice(next ? order.indexOf(next) : order.length, 0, id);
        }
      }
      if (!order.length) continue;
      const destination = variants[0].destination || names.get(order[order.length - 1]);
      line.route.directions.push({ id: direction, name: 'Towards ' + destination });
      for (const id of order) line.stations.push({ id, direction, name: names.get(id) ?? id });
    }
    if (line.stations.length) catalog.set(line.route.id, line);
  }
  if (!catalog.size) throw new Error('MARTA bus routes are unavailable.');
  return catalog;
}

let cached: Promise<Map<string, BusLine>> | undefined;
let expires = 0;
function schedule() {
  if (!cached || Date.now() >= expires) {
    expires = Date.now() + 6 * 3600000;
    cached = fetch('https://itsmarta.com/google_transit_feed/google_transit.zip', {
      cache: 'no-store', signal: AbortSignal.timeout(25000),
    }).then(async response => {
      if (!response.ok) throw new Error();
      return busCatalog(new Uint8Array(await response.arrayBuffer()));
    }).catch(() => {
      cached = undefined;
      throw new Error('MARTA bus schedules are unavailable. Please try again.');
    });
  }
  return cached;
}

export function busBoard(line: BusLine, feed: RT.IFeedMessage): Board {
  const timestamp = seconds(feed.header.timestamp);
  const arrivals: Arrival[] = [];
  for (const entity of feed.entity ?? []) {
    const update = entity.tripUpdate;
    if (!update || update.trip.scheduleRelationship === 3) continue;
    const pattern = line.trips.get(update.trip.tripId ?? '');
    if (!pattern) continue;
    // The live feed uses different stop and direction codes from static GTFS.
    for (const stop of update.stopTimeUpdate ?? []) {
      if (stop.scheduleRelationship === 1 || stop.scheduleRelationship === 2) continue;
      const station = pattern.stops.get(stop.stopSequence ?? -1);
      const time = seconds(stop.arrival?.time) ?? seconds(stop.departure?.time);
      if (!station || !time || time < (timestamp ?? 0) - 30) continue;
      arrivals.push({
        id: entity.id + ':' + stop.stopSequence, station, direction: pattern.direction,
        destination: pattern.destination || line.route.name, time, status: null, uncertain: false, stops: [],
      });
    }
  }
  return { city: 'atlanta', route: line.route.id, stations: line.stations, timestamp, arrivals,
    alerts: [], alertsUnavailable: true };
}

export const martaBus: TransitProvider = {
  async routes() { return Array.from((await schedule()).values(), l => l.route); },
  async board(route) {
    const line = (await schedule()).get(route.id);
    if (!line) throw new Error('Unknown MARTA bus route.');
    const response = await fetch('https://gtfs-rt.itsmarta.com/TMGTFSRealTimeWebService/tripupdate/tripupdates.pb',
      { next: { revalidate: 30 }, signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error('MARTA bus updates are unavailable.');
    return busBoard(line, RT.FeedMessage.decode(new Uint8Array(await response.arrayBuffer())));
  },
};
