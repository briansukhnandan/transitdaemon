import { transit_realtime as RT } from "gtfs-realtime-bindings";
import stops from "./stops.json";
import type { ServiceAlert, Train, TrainFeed } from "../types";

const stopNames = new Map(stops.map(s => [s.stop_id, s.stop_name]));
export const seconds = (value: unknown): number | null => {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const translated = (value: RT.ITranslatedString | null | undefined) => {
  const list = value?.translation ?? [];
  return (list.find(t => t.language === "en") ?? list[0])?.text ?? "";
};
export function parseAlerts(feed: RT.IFeedMessage): ServiceAlert[] {
  return (feed.entity ?? []).flatMap(entity => {
    const a = entity.alert;
    if (!a) return [];
    return [{ id: entity.id, title: translated(a.headerText), description: translated(a.descriptionText),
      effect: a.effect ?? null,
      selectors: (a.informedEntity ?? []).map(s => ({ route: s.routeId ?? undefined, stop: s.stopId ?? undefined, trip: s.trip?.tripId ?? undefined, date: s.trip?.startDate ?? undefined })),
      periods: (a.activePeriod ?? []).map(p => ({ start: seconds(p.start), end: seconds(p.end) })) }];
  });
}
export function parseFeed(feed: RT.IFeedMessage, route: string): TrainFeed {
  const vehicles = (feed.entity ?? []).flatMap(e => e.vehicle ? [e.vehicle] : []);
  const trains: Train[] = (feed.entity ?? []).flatMap(e => {
    const u = e.tripUpdate;
    if (!u?.trip.tripId || u.trip.routeId !== route || u.trip.scheduleRelationship === 3) return [];
    // Never match a vehicle with a conflicting service date. Missing dates are
    // accepted only when there is a single unambiguous candidate.
    const candidates = vehicles.filter(v => v.trip?.tripId === u.trip.tripId && (!v.trip?.startDate || !u.trip.startDate || v.trip.startDate === u.trip.startDate));
    const v = candidates.length === 1 ? candidates[0] : undefined;
    return [{ key: `${u.trip.startDate ?? ""}:${u.trip.tripId}`, tripId: u.trip.tripId, date: u.trip.startDate ?? "", route,
      stops: (u.stopTimeUpdate ?? []).filter(s => s.stopId && s.scheduleRelationship !== 1).map(s => ({ id: s.stopId!, name: stopNames.get(s.stopId!) ?? s.stopId!, arrival: seconds(s.arrival?.time), departure: seconds(s.departure?.time) })),
      vehicle: v ? { stop: v.stopId ?? null, status: v.currentStatus ?? null, timestamp: seconds(v.timestamp) } : null }];
  });
  return { timestamp: seconds(feed.header.timestamp), fetchedAt: Date.now() / 1000, trains, alerts: parseAlerts(feed), alertsTimestamp: null, alertsUnavailable: false };
}
