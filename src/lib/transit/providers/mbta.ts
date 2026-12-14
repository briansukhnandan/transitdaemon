import type { Board, Route, Station, TransitProvider } from '../types';
// JSON:API resource envelope; attributes vary by resource type.
export type Resource = { id: string; type: string; attributes: Record<string, any>; relationships?: Record<string, { data: { id: string; type?: string } | null }> };
export type Document = { data: Resource[]; included?: Resource[]; links?: { next?: string | null } };
const origin = 'https://api-v3.mbta.com';
const relation = (r: Resource, key: string) => r.relationships?.[key]?.data?.id;
export const epoch = (s: unknown) => typeof s === 'string' && Number.isFinite(Date.parse(s)) ? Date.parse(s) / 1000 : null;
async function read(path: string, cache = 20): Promise<{ doc: Document; timestamp: number }> {
  const resources: Resource[] = [], included: Resource[] = [];
  let url: string | null = origin + path;
  let timestamp = Date.now() / 1000;
  for (let page = 0; url && page < 20; page++) {
    if (new URL(url).origin !== origin) throw new Error('Unexpected MBTA pagination URL');
    const response = await fetch(url, { headers: process.env.MBTA_API_KEY ? { 'x-api-key': process.env.MBTA_API_KEY } : {}, next: { revalidate: cache }, signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(response.status === 429 ? 'MBTA request limit reached. Please wait a moment and refresh.' : 'MBTA updates are unavailable. Please try again.');
    timestamp = Math.min(timestamp, epoch(response.headers.get('last-modified')) ?? epoch(response.headers.get('date')) ?? timestamp);
    const doc: Document = await response.json();
    if (!Array.isArray(doc.data)) throw new Error('Invalid MBTA response');
    resources.push(...doc.data); included.push(...doc.included ?? []);
    url = doc.links?.next ? new URL(doc.links.next, origin).href : null;
  }
  if (url) throw new Error('MBTA returned too many pages');
  return { doc: { data: resources, included }, timestamp };
}
export function normalizeRoutes(doc: Document): Route[] {
  return doc.data.filter(r => [0,1,2].includes(r.attributes.type)).map(r => ({ id: r.id, name: r.attributes.long_name || r.attributes.short_name || r.id, color: `#${r.attributes.color || '888888'}`, textColor: `#${r.attributes.text_color || 'ffffff'}`, mode: r.attributes.type === 2 ? 'Commuter rail' : 'Subway & light rail', directions: (r.attributes.direction_names ?? ['Outbound', 'Inbound']).map((name: string, i: number) => ({ id: String(i), name: `${name}${r.attributes.direction_destinations?.[i] ? ` · ${r.attributes.direction_destinations[i]}` : ''}` })) }));
}
export function normalizeBoard(route: Route, predictions: Document, stops: Document, alerts: Document | null, timestamp: number): Board {
  const all = [...stops.data, ...stops.included ?? [], ...predictions.included ?? []];
  const lookup = new Map(all.map(r => [`${r.type}:${r.id}`, r]));
  const stationId = (id: string) => { const s = lookup.get(`stop:${id}`); return s ? relation(s, 'parent_station') ?? id : id; };
  const stationMap = new Map<string, Station>();
  for (const s of stops.data) { const id = stationId(s.id); stationMap.set(id, { id, name: lookup.get(`stop:${id}`)?.attributes.name ?? s.attributes.name ?? id }); }
  const now = Date.now() / 1000;
  const arrivals = predictions.data.flatMap(p => {
    const a = p.attributes;
    if (['CANCELLED', 'CANCELED', 'SKIPPED', 'NO_DATA'].includes(a.schedule_relationship)) return [];
    const stopId = relation(p, 'stop');
    if (!stopId || a.direction_id == null) return [];
    const stop = lookup.get(`stop:${stopId}`);
    const station = stationId(stopId);
    stationMap.set(station, { id: station, name: lookup.get(`stop:${station}`)?.attributes.name ?? stop?.attributes.name ?? station });
    const trip = lookup.get(`trip:${relation(p, 'trip')}`);
    const departure = epoch(a.departure_time);
    const status: string | null = a.status || null;
    // An expired departure means boarding is over; a status can still explain
    // a held train when no usable timestamp is available.
    if (!status && (departure == null || departure < now)) return [];
    const commuter = route.mode === 'Commuter rail';
    return [{ id: p.id, station, direction: String(a.direction_id), destination: trip?.attributes.headsign ?? 'Destination unavailable', time: commuter ? departure : epoch(a.arrival_time) ?? departure, status, uncertain: !!status && !commuter, platform: stop?.attributes.platform_code ?? undefined, stops: [] }];
  });
  return { city: 'boston', route: route.id, timestamp, stations: Array.from(stationMap.values()).sort((a,b) => a.name.localeCompare(b.name)), arrivals,
    alertsUnavailable: alerts == null,
    alerts: (alerts?.data ?? []).filter(r => !(r.attributes.active_period?.length) || r.attributes.active_period.some((p: {start: string | null; end: string | null}) => (epoch(p.start) ?? -Infinity) <= now && (epoch(p.end) ?? Infinity) > now)).map(r => ({ id: r.id, title: r.attributes.header || r.attributes.effect || 'Service change', description: r.attributes.description || '', stations: (r.attributes.informed_entity ?? []).some((e: {stop?: string}) => !e.stop) ? [] : (r.attributes.informed_entity ?? []).flatMap((e: {stop?: string}) => e.stop ? [stationId(e.stop)] : []) })),
  };
}
export const mbta: TransitProvider = {
  async routes() { return normalizeRoutes((await read('/routes?filter[type]=0,1,2&sort=sort_order', 3600)).doc); },
  async board(route) {
    const filter = encodeURIComponent(route.id);
    const [predictions, stops, alerts] = await Promise.allSettled([
      read(`/predictions?filter[route]=${filter}&include=trip,stop,stop.parent_station&sort=arrival_time`),
      read(`/stops?filter[route]=${filter}&include=parent_station`, 3600),
      read(`/alerts?filter[route]=${filter}&filter[activity]=BOARD,EXIT,RIDE`, 60),
    ]);
    if (predictions.status === 'rejected') throw predictions.reason;
    if (stops.status === 'rejected') throw stops.reason;
    return normalizeBoard(route, predictions.value.doc, stops.value.doc, alerts.status === 'fulfilled' ? alerts.value.doc : null, predictions.value.timestamp);
  },
};
