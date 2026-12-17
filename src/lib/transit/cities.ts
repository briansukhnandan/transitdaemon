import type { City } from './types';
export const cities: City[] = [
  { id: 'nyc', name: 'New York', agency: 'MTA', timezone: 'America/New_York', statusUrl: 'https://www.mta.info/alerts', service: 'Subway + Bus', description: 'The five boroughs, connected.' },
  { id: 'boston', name: 'Boston', agency: 'MBTA', timezone: 'America/New_York', statusUrl: 'https://www.mbta.com/alerts', service: 'Subway + Commuter Rail', description: 'The T and commuter rail.' },
  { id: 'dc', name: 'Washington, DC', agency: 'WMATA', timezone: 'America/New_York', statusUrl: 'https://www.wmata.com/service/status/', service: 'Metrorail', description: 'Across the capital region.' },
  { id: 'philly', name: 'Philadelphia', agency: 'SEPTA', timezone: 'America/New_York', statusUrl: 'https://www.septa.org/alerts/', service: 'Subway, Regional Rail, Bus + Trolley', description: 'Philadelphia and the surrounding region.' },
  { id: 'baltimore', name: 'Baltimore', agency: 'MARC', timezone: 'America/New_York', statusUrl: 'https://www.mta.maryland.gov/service-alerts', service: 'Commuter Rail', description: 'Maryland, West Virginia, and Washington, DC.' },
  { id: 'atlanta', name: 'Atlanta', agency: 'MARTA', timezone: 'America/New_York', statusUrl: 'https://www.itsmarta.com/service-updates.aspx', service: 'Rail + Bus', description: 'Atlanta and the surrounding region.' },
];
