import { transit_realtime as RT } from 'gtfs-realtime-bindings';
import { TRAIN_LINE_TO_URL_MAP, TRAIN_LINE_TO_COLOR, TRAIN_LINE_TO_TERMINATING_STOPS } from '../../../app/util';
import { parseFeed, parseAlerts, seconds } from '../../../app/api/gtfs';
import { activeAlert, arrivalState, staleFeed } from '../../../app/arrival';
import type { Board, Route, TransitProvider } from '../types';
const parent = (id: string) => id.replace(/[NS]$/, '');
async function read(url: string) {
  const r = await fetch(url, { next: { revalidate: 15 }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('MTA updates are unavailable. Please try again.');
  return RT.FeedMessage.decode(new Uint8Array(await r.arrayBuffer()));
}
export const mta: TransitProvider = {
  async routes() {
    return Object.keys(TRAIN_LINE_TO_URL_MAP).map(id => ({
      id, name: `${id} train`, color: TRAIN_LINE_TO_COLOR[id], textColor: '#ffffff',
      mode: 'Subway', icon: `/images/${id}_Train.png`,
      directions: Object.entries(TRAIN_LINE_TO_TERMINATING_STOPS[id]).map(([id, terminal]) => ({
        id, name: `Towards ${terminal}`,
      })),
    }));
  },
  async board(route: Route): Promise<Board> {
    const [trips, alerts] = await Promise.allSettled([read(TRAIN_LINE_TO_URL_MAP[route.id]), read('https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/camsys%2Fsubway-alerts')]);
    if (trips.status === 'rejected') throw trips.reason;
    const feed = parseFeed(trips.value, route.id);
    const now = Date.now() / 1000;
    if (alerts.status === 'fulfilled') feed.alerts.push(...parseAlerts(alerts.value));
    return { city: 'nyc', route: route.id, timestamp: feed.timestamp,
      stations: Array.from(new Map(feed.trains.flatMap(t => t.stops.map(s => [parent(s.id), s.name] as const)))).map(([id, name]) => ({ id, name })).sort((a,b) => a.name.localeCompare(b.name)),
      arrivals: feed.trains.flatMap(t => t.stops.map(s => { const status = arrivalState(t, feed, now); return { id: `${t.key}:${s.id}`, station: parent(s.id), direction: s.id.slice(-1), destination: t.stops.at(-1)?.name ?? 'Destination unavailable', time: s.arrival ?? s.departure, status: status ?? (t.vehicle?.stop === s.id && t.vehicle.status === 1 ? 'At station' : t.vehicle?.stop === s.id && t.vehicle.status === 0 ? 'Approaching' : null), uncertain: !!status, stops: t.stops.map(s => s.name) }; })),
      alerts: feed.alerts.filter(a => activeAlert(a, now) && a.selectors.some(s => !s.trip && s.route === route.id)).map(a => ({ id: a.id, title: a.title, description: a.description, stations: a.selectors.some(s => s.route === route.id && !s.stop) ? [] : a.selectors.flatMap(s => s.stop ? [parent(s.stop)] : []) })),
      alertsUnavailable: alerts.status === 'rejected' || staleFeed(alerts.status === 'fulfilled' ? seconds(alerts.value.header.timestamp) : null, now),
    };
  },
};
