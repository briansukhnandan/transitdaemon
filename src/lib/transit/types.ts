export type City = { id: string; name: string; agency: string; timezone: string; statusUrl: string; description: string; service: string };
export type Route = { id: string; name: string; color: string; textColor: string; mode: string; icon?: string; directions: { id: string; name: string }[] };
export type Station = { id: string; name: string; direction?: string };
export type Arrival = { id: string; station: string; direction: string; destination: string; time: number | null; status: string | null; uncertain: boolean; scheduled?: boolean; platform?: string; headline?: string; cars?: number; stops: string[] };
export type Alert = { id: string; title: string; description: string; stations: string[] };
export type Board = { city: string; route: string; timestamp: number | null; arrivals: Arrival[]; stations: Station[]; alerts: Alert[]; alertsUnavailable: boolean; scheduleOnly?: boolean; directions?: { id: string; name: string }[] };
export interface TransitProvider { routes(): Promise<Route[]>; board(route: Route): Promise<Board> }
