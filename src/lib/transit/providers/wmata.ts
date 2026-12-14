import type { Arrival, Board, Route, TransitProvider } from '../types';
export type WmataStation = { Code: string; Name: string; LineCode1?: string | null; LineCode2?: string | null; LineCode3?: string | null; LineCode4?: string | null; StationTogether1?: string | null; StationTogether2?: string | null };
export type WmataPrediction = { Line: string | null; LocationCode: string; LocationName: string; DestinationCode: string | null; DestinationName: string | null; Destination?: string | null; Group: string | null; Min: string | null; Car?: string | null };
export type WmataIncident = { IncidentID: string; IncidentType: string; Description: string; LinesAffected: string | null };
// Track groups are not compass directions or guaranteed platform numbers.
// Offer destination filters instead, including intermediate turnbacks.
export const wmataRoutes: Route[] = [
  ['RD', 'Red', '#BF0D3E'], ['BL', 'Blue', '#009CDE'], ['OR', 'Orange', '#ED8B00'],
  ['SV', 'Silver', '#919D9D'], ['GR', 'Green', '#00B140'], ['YL', 'Yellow', '#FFD100'],
].map(([id, name, color]) => ({ id, name: `${name} Line`, color, textColor: '#ffffff', mode: 'Metrorail', directions: [{ id: 'all', name: 'All destinations' }] }));

type Envelope = { Stations?: WmataStation[]; Trains?: WmataPrediction[]; Incidents?: WmataIncident[] };
async function read(path: string, cache: number): Promise<{ data: Envelope; timestamp: number }> {
  const key = process.env.WMATA_API_KEY;
  if (!key) throw new Error('Washington, DC arrivals are not configured yet. A WMATA API key is required.');
  const response = await fetch(`https://api.wmata.com${path}`, { headers: { api_key: key }, next: { revalidate: cache }, signal: AbortSignal.timeout(10000) });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error('WMATA access is unavailable. Please check the server API key and subscription.');
    if (response.status === 429) throw new Error('WMATA request limit reached. Please wait a moment and refresh.');
    throw new Error('WMATA updates are unavailable. Please try again.');
  }
  // The prediction payload has no observation timestamp. Use the response date,
  // including cache Age, rather than renewing old predictions on every request.
  const date = Date.parse(response.headers.get('date') ?? '');
  const timestamp = Math.min(Date.now() / 1000, Number.isFinite(date) ? date / 1000 : Date.now() / 1000 - Number(response.headers.get('age') ?? 0));
  return { data: await response.json(), timestamp };
}
export function normalizeWmataBoard(route: Route, stations: WmataStation[], predictions: WmataPrediction[], incidents: WmataIncident[] | null, timestamp: number): Board {
  const onLine = stations.filter(s => [s.LineCode1, s.LineCode2, s.LineCode3, s.LineCode4].includes(route.id));
  // Combine linked station codes only when both serve this line. Never merge
  // unrelated stations just because they happen to have the same name.
  const codes = new Set(onLine.map(s => s.Code));
  const stationId = new Map(onLine.map(s => [s.Code, [s.Code, s.StationTogether1, s.StationTogether2].filter((id): id is string => !!id && codes.has(id)).sort()[0]]));
  const catalog = new Map(onLine.map(s => [stationId.get(s.Code)!, { id: stationId.get(s.Code)!, name: s.Name }]));
  const arrivals: Arrival[] = [];
  const occurrences = new Map<string, number>();
  const directions = new Map<string, string>();
  for (const p of predictions) {
    if (p.Line !== route.id || !codes.has(p.LocationCode) || /no passenger/i.test(p.DestinationName ?? p.Destination ?? '')) continue;
    const destination = p.DestinationName || p.Destination || 'Destination unavailable';
    const direction = p.DestinationCode || destination;
    directions.set(direction, destination);
    const min = (p.Min ?? '').trim();
    const status = min === 'ARR' ? 'Arriving' : min === 'BRD' ? 'Boarding' : null;
    const minutes = /^\d+$/.test(min) ? Number(min) : null;
    const station = stationId.get(p.LocationCode)!;
    // Prediction rows do not contain stable train IDs. An occurrence suffix
    // preserves multiple trains to the same destination without React key clashes.
    const key = `${station}:${direction}:${p.Group ?? ''}`;
    const occurrence = occurrences.get(key) ?? 0; occurrences.set(key, occurrence + 1);
    arrivals.push({ id: `${key}:${occurrence}`, station, direction, destination,
      time: minutes == null ? null : timestamp + minutes * 60,
      status, headline: status ?? undefined, uncertain: minutes == null && !status,
      cars: p.Car && /^\d+$/.test(p.Car) ? Number(p.Car) : undefined, stops: [],
    });
  }
  return { city: 'dc', route: route.id, timestamp, stations: Array.from(catalog.values()).sort((a,b) => a.name.localeCompare(b.name)), arrivals,
    directions: [{ id: 'all', name: 'All destinations' }, ...Array.from(directions, ([id, name]) => ({ id, name: `Toward ${name}` })).sort((a,b) => a.name.localeCompare(b.name))],
    alertsUnavailable: incidents == null,
    alerts: (incidents ?? []).filter(i => !i.LinesAffected?.trim() || i.LinesAffected.split(';').map(s => s.trim()).includes(route.id)).map(i => ({ id: i.IncidentID, title: i.IncidentType || 'Service alert', description: i.Description, stations: [] })),
  };
}
export const wmata: TransitProvider = {
  async routes() { return wmataRoutes; },
  async board(route) {
    const [stations, predictions, incidents] = await Promise.allSettled([
      read('/Rail.svc/json/jStations', 3600),
      read('/StationPrediction.svc/json/GetPrediction/All', 20),
      read('/Incidents.svc/json/Incidents', 60),
    ]);
    if (stations.status === 'rejected') throw stations.reason;
    if (predictions.status === 'rejected') throw predictions.reason;
    if (!Array.isArray(stations.value.data.Stations) || !Array.isArray(predictions.value.data.Trains)) throw new Error('WMATA returned an invalid arrival response.');
    return normalizeWmataBoard(route, stations.value.data.Stations, predictions.value.data.Trains, incidents.status === 'fulfilled' && Array.isArray(incidents.value.data.Incidents) ? incidents.value.data.Incidents : null, predictions.value.timestamp);
  },
};
