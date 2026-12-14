import { mta } from './mta';
import { mbta } from './mbta';
import type { TransitProvider } from '../types';
const providers: Record<string, TransitProvider> = { nyc: mta, boston: mbta };
export const getProvider = (id: string) => Object.prototype.hasOwnProperty.call(providers, id) ? providers[id] : null;
