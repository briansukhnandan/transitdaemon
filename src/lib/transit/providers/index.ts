import { marc } from './marc';
import { septa } from './septa';
import { mta } from './mta';
import { wmata } from './wmata';
import { mbta } from './mbta';
import type { TransitProvider } from '../types';
const providers: Record<string, TransitProvider> = { nyc: mta, boston: mbta, dc: wmata, philly: septa, baltimore: marc };
export const getProvider = (id: string) => Object.prototype.hasOwnProperty.call(providers, id) ? providers[id] : null;
