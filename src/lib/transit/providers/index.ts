import { marta } from './marta';
import { martaBus } from './martaBus';
import { marc } from './marc';
import { septa } from './septa';
import { mta } from './mta';
import { wmata } from './wmata';
import { mbta } from './mbta';
import type { TransitProvider } from '../types';
const providers: Record<string, TransitProvider> = { nyc: mta, boston: mbta, dc: wmata, philly: septa, baltimore: marc, atlanta: marta };
export function getProvider(id: string, mode?: string | null) {
  if (id === 'atlanta' && mode === 'bus') return martaBus;
  return Object.prototype.hasOwnProperty.call(providers, id) ? providers[id] : null;
}
