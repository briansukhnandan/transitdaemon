import { get } from 'node:https';
import type { Arrival, Board, Route, TransitProvider } from '../types';

const sharedNorth = ['Airport', 'College Park', 'East Point', 'Lakewood', 'Oakland City', 'West End',
  'Garnett', 'Five Points', 'Peachtree Center', 'Civic Center', 'North Avenue', 'Midtown', 'Arts Center', 'Lindbergh Center'];
const sharedEast = ['Ashby', 'Vine City', 'SEC District', 'Five Points', 'Georgia State', 'King Memorial',
  'Inman Park/Reynoldstown', 'Edgewood/Candler Park'];
const railStops: Record<string, string[]> = {
  RED: [...sharedNorth, 'Buckhead', 'Medical Center', 'Dunwoody', 'Sandy Springs', 'North Springs'],
  GOLD: [...sharedNorth, 'Lenox', 'Brookhaven', 'Chamblee', 'Doraville'],
  BLUE: ['Hamilton E. Holmes', 'West Lake', ...sharedEast, 'East Lake', 'Decatur', 'Avondale', 'Kensington', 'Indian Creek'],
  GREEN: ['Bankhead', ...sharedEast],
};

const colors: Record<string, string> = { RED: '#CE242B', GOLD: '#D4A723', BLUE: '#0075B2', GREEN: '#009D4B' };
export const railRoutes: Route[] = Object.entries(railStops).map(([id, stops]) => {
  const north = id === 'RED' || id === 'GOLD';
  return {
    id, name: id[0] + id.slice(1).toLowerCase() + ' Line', mode: 'Rail', color: colors[id], textColor: '#ffffff',
    directions: [
      { id: north ? 'N' : 'E', name: 'Towards ' + stops.at(-1) },
      { id: north ? 'S' : 'W', name: 'Towards ' + stops[0] },
    ],
  };
});

const aliases: Record<string, string> = {
  NORTHAVE: 'NORTHAVENUE', LINDBERGH: 'LINDBERGHCENTER', HEHOLMES: 'HAMILTONEHOLMES',
  CNN: 'SECDISTRICT', CNNCENTER: 'SECDISTRICT', OMNI: 'SECDISTRICT', GWCCCNNCENTER: 'SECDISTRICT',
  INMANPARK: 'INMANPARKREYNOLDSTOWN', EDGEWOOD: 'EDGEWOODCANDLERPARK',
  LAKEWOODFTMCPHERSON: 'LAKEWOOD', BROOKHAVENOGLETHORPE: 'BROOKHAVEN',
};
function stationId(name: string) {
  const id = name.toUpperCase().replace(/ STATION\s*$/, '').replace(/[^A-Z0-9]/g, '');
  return aliases[id] ?? id;
}

type Prediction = {
  STATION: string; LINE: string; DESTINATION: string; DIRECTION: string; TRAIN_ID: string;
  WAITING_SECONDS: string; WAITING_TIME: string; IS_REALTIME: string;
};

export function railBoard(route: Route, rows: Prediction[], timestamp: number): Board {
  const stations = railStops[route.id].map(name => ({ id: stationId(name), name }));
  const arrivals: Arrival[] = [];
  for (const row of rows) {
    if (row.LINE !== route.id || !row.STATION || !row.DESTINATION) continue;
    const station = stationId(row.STATION);
    if (!stations.some(s => s.id === station)) continue;
    const seconds = /^\d+$/.test(row.WAITING_SECONDS) ? Number(row.WAITING_SECONDS) : null;
    const headline = /^(arriving|boarding)$/i.test(row.WAITING_TIME) ? row.WAITING_TIME : undefined;
    const scheduled = String(row.IS_REALTIME).toLowerCase() === 'false';
    arrivals.push({
      id: `${row.TRAIN_ID}:${station}:${arrivals.length}`, station, destination: row.DESTINATION,
      direction: row.DIRECTION, time: seconds == null ? null : timestamp + seconds,
      uncertain: seconds == null && !headline, headline, scheduled, stops: [],
      status: scheduled ? 'Scheduled' : headline ?? null,
    });
  }
  const directions = route.directions.map(d => {
    const destinations = new Set(arrivals.filter(a => a.direction === d.id).map(a => a.destination));
    return destinations.size === 1 ? { id: d.id, name: 'Towards ' + Array.from(destinations)[0] } : d;
  });
  return { city: 'atlanta', route: route.id, timestamp, stations, arrivals, directions, alerts: [], alertsUnavailable: true };
}

const endpoint = 'https://developerservices.itsmarta.com/mcsmrail/itsmarta/railrealtimearrivals/developerservices/traindata';
type RailFeed = { rows: Prediction[]; timestamp: number };

// Keep the query-string key out of Next's fetch logs and disk cache.
function readRail(key: string): Promise<RailFeed> {
  return new Promise((resolve, reject) => {
    const url = new URL(endpoint);
    url.searchParams.set('apiKey', key);
    const failure = new Error('MARTA rail updates are unavailable. Please try again.');
    const request = get(url, {
      headers: { 'User-Agent': 'TransitDaemon/1.0 (https://transitdaemon.com)', Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    }, response => {
      response.on('error', () => reject(failure));
      if (response.statusCode !== 200) {
        response.resume();
        const denied = response.statusCode === 401 || response.statusCode === 403;
        reject(denied ? new Error('MARTA denied rail access. Check the server API key.') : failure);
        return;
      }
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => {
        try {
          const rows = JSON.parse(body);
          if (!Array.isArray(rows)) return reject(failure);
          const date = Date.parse(response.headers.date ?? '');
          resolve({ rows, timestamp: (Number.isFinite(date) ? date : Date.now()) / 1000 });
        } catch { reject(failure); }
      });
    });
    request.on('error', () => reject(failure));
  });
}

let railFeed: Promise<RailFeed> | undefined;
let expires = 0;
export const marta: TransitProvider = {
  async routes() { return railRoutes; },
  async board(route) {
    const key = process.env.MARTA_API_KEY;
    if (!key) throw new Error('Atlanta rail arrivals require MARTA_API_KEY on the server.');
    if (!railFeed || expires <= Date.now()) {
      expires = Date.now() + 15000;
      railFeed = readRail(key).catch(error => { railFeed = undefined; throw error; });
    }
    const { rows, timestamp } = await railFeed;
    return railBoard(route, rows, timestamp);
  },
};
