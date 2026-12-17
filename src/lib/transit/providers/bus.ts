import { parse } from 'node-html-parser';
import type { Arrival, Board, Station } from '../types';

export type BusRoute = { id: string; name: string; borough: string };
export type BusDirection = { id: string; name: string; stops: Station[] };

function borough(name: string) {
  if (/^BX/i.test(name)) return 'Bronx';
  if (/^[BX]/i.test(name)) return 'Brooklyn';
  if (/^M/i.test(name)) return 'Manhattan';
  if (/^Q/i.test(name)) return 'Queens';
  if (/^S/i.test(name)) return 'Staten Island';
  return 'Other';
}

async function read(url: URL, revalidate: number) {
  const response = await fetch(url, { next: { revalidate }, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('Bus Time request failed');
  return response;
}

async function api(path: string, params: Record<string, string>, ttl: number) {
  const url = new URL(path, 'https://bustime.mta.info/api/');
  url.search = new URLSearchParams({ key: process.env.MTA_BUS_TIME_KEY!, version: '2', ...params }).toString();
  const data = await (await read(url, ttl)).json();
  if (data.code && data.code !== 200) throw new Error('Bus Time API error');
  return data;
}

// Bus Time also publishes a mobile directory and stop boards without an API key.
async function mobile(query: string, ttl: number) {
  const url = new URL(query ? 'index' : 'routes', 'https://bustime-classic.mta.info/m/');
  if (query) url.searchParams.set('q', query);
  return parse(await (await read(url, ttl)).text());
}

export async function busRoutes(): Promise<BusRoute[]> {
  let routes: BusRoute[];
  if (process.env.MTA_BUS_TIME_KEY) {
    const agencies: BusRoute[][] = await Promise.all(['MTA NYCT', 'MTABC'].map(async agency => {
      const { data } = await api(`where/routes-for-agency/${encodeURIComponent(agency)}.json`, {}, 3600);
      return data.list.map(({ id, shortName }: { id: string; shortName: string }) =>
        ({ id, name: shortName, borough: borough(shortName) }));
    }));
    routes = Array.from(new Map<string, BusRoute>(agencies.flat().map(r => [r.id, r])).values());
  } else {
    const page = await mobile('', 3600);
    routes = page.querySelectorAll('.routeList a').map(link => {
      const name = link.text.trim();
      return { id: name, name, borough: borough(name) };
    });
  }
  if (!routes.length) throw new Error('Missing routes');
  return routes.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
}

type StopGroup = { id: string; name: { names: string[] }; stopIds: string[] };
export async function busDirections(route: string): Promise<BusDirection[]> {
  if (process.env.MTA_BUS_TIME_KEY) {
    const { data } = await api(`where/stops-for-route/${encodeURIComponent(route)}.json`, { includePolylines: 'false' }, 900);
    const stops = new Map<string, string>(data.references.stops.map((s: Station) => [s.id, s.name]));
    const groups: StopGroup[] = data.entry.stopGroupings[0].stopGroups;
    return groups.map(group => ({
      id: String(group.id), name: group.name.names.join(' / '),
      stops: group.stopIds.map(id => ({ id: id.replace(/^MTA_/, ''), name: stops.get(id) ?? id })),
    }));
  }
  const page = await mobile(route, 900);
  return page.querySelectorAll('.directionForRoute').map(group => {
    const name = group.querySelector('.directionTitle')!.text.replace(/^.*?\s+to\s+/i, '').trim();
    const anchors = group.querySelectorAll('.anchor');
    const id = anchors[0].id.split('-')[0];
    const stops = anchors.map(anchor => ({
      id: anchor.id.split('-')[1], name: anchor.parentNode.querySelector('a')!.text.trim(),
    }));
    return { id, name, stops };
  });
}

type Visit = { MonitoredVehicleJourney: {
  LineRef: string; DirectionRef: string; DestinationName: string | string[]; VehicleRef: string;
  MonitoredCall: { ExpectedArrivalTime?: string; ExpectedDepartureTime?: string; ArrivalProximityText?: string };
} };

export async function busBoard(route: string, direction: string, stop: string): Promise<Board> {
  const arrivals: Arrival[] = [];
  let timestamp: number;
  if (process.env.MTA_BUS_TIME_KEY) {
    const { Siri } = await api('siri/stop-monitoring.json', { OperatorRef: 'MTA', MonitoringRef: stop, LineRef: route, DirectionRef: direction }, 15);
    const delivery = Siri.ServiceDelivery.StopMonitoringDelivery[0];
    if (delivery.ErrorCondition) throw new Error('Stop monitoring unavailable');
    timestamp = Date.parse(delivery.ResponseTimestamp ?? Siri.ServiceDelivery.ResponseTimestamp) / 1000;
    const visits: Visit[] = delivery.MonitoredStopVisit ?? [];
    for (const { MonitoredVehicleJourney: trip } of visits) {
      if (trip.LineRef !== route || String(trip.DirectionRef) !== direction) continue;
      const call = trip.MonitoredCall;
      const time = Date.parse(call.ExpectedArrivalTime ?? call.ExpectedDepartureTime ?? '') / 1000;
      const destination = Array.isArray(trip.DestinationName) ? trip.DestinationName[0] : trip.DestinationName;
      arrivals.push({ id: trip.VehicleRef, station: stop, direction, destination: destination || route,
        time: Number.isFinite(time) ? time : null, uncertain: !Number.isFinite(time),
        status: call.ArrivalProximityText ?? null, stops: [] });
    }
  } else {
    const page = await mobile(stop, 15);
    const refresh = page.querySelector('#refresh a')?.getAttribute('href');
    timestamp = Number(refresh?.match(/cacheBreaker=(\d+)/)?.[1]) / 1000;
    if (!page.querySelector('.stopHeader')) throw new Error('Missing stop');
    for (const group of page.querySelectorAll('.directionAtStop')) {
      const link = group.querySelector('a');
      const ref = link?.getAttribute('href')?.split('?q=')[1];
      if (!link || ref?.toUpperCase() !== `${route}#${direction}-${stop}`.toUpperCase()) continue;
      const destination = link.text.trim().replace(/^\S+\s+/, '');
      for (const row of group.querySelectorAll('li')) {
        const minutes = row.querySelector('strong')?.text.match(/^(\d+)\s+min/i);
        const status = row.text.replace(/^\d+\s+minutes?\s*,?\s*/i, '').replace(/\s+/g, ' ').trim();
        const time = minutes ? timestamp + Number(minutes[1]) * 60 : null;
        arrivals.push({ id: String(arrivals.length), station: stop, direction, destination,
          time, uncertain: time === null, status, stops: [] });
      }
    }
  }
  if (!Number.isFinite(timestamp)) throw new Error('Missing update time');
  return { city: 'nyc', route, timestamp, arrivals, stations: [], alerts: [], alertsUnavailable: true };
}
