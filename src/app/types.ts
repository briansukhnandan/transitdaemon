export type ServiceAlert = {
  id: string;
  title: string;
  description: string;
  effect: number | null;
  selectors: { route?: string; stop?: string; trip?: string; date?: string }[];
  periods: { start: number | null; end: number | null }[];
};
export type Train = {
  key: string;
  tripId: string;
  date: string;
  route: string;
  stops: { id: string; name: string; arrival: number | null; departure: number | null }[];
  vehicle: { stop: string | null; status: number | null; timestamp: number | null } | null;
};
export type TrainFeed = {
  timestamp: number | null;
  fetchedAt: number;
  trains: Train[];
  alerts: ServiceAlert[];
  alertsTimestamp: number | null;
  alertsUnavailable: boolean;
};
