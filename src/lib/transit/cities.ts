import type { City } from './types';
export const cities: City[] = [
  { id: 'nyc', name: 'New York', agency: 'MTA', timezone: 'America/New_York', statusUrl: 'https://www.mta.info/alerts', description: 'The five boroughs, connected.' },
  { id: 'boston', name: 'Boston', agency: 'MBTA', timezone: 'America/New_York', statusUrl: 'https://www.mbta.com/alerts', description: 'The T and commuter rail.' },
];
