import { transit_realtime as RT } from "gtfs-realtime-bindings";
import { staleFeed } from "../arrival";
import stops from "./stops.json";
import type { ServiceAlert, Train, TrainFeed } from "../types";

const stopNames = new Map(stops.map(s => [s.stop_id, s.stop_name]));
export const seconds = (value: unknown): number | null => {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};
// Next's time-based revalidation can serve an expired feed while refreshing it.
// Share concurrent reads per MTA endpoint, but wait for a new feed after expiry.
const feeds = new Map<string, { expires: number; timestamp?: number; request: Promise<RT.FeedMessage> }>();

export function readSubwayFeed(url: string): Promise<RT.FeedMessage> {
  const cached = feeds.get(url);
  if (cached && Date.now() < cached.expires &&
      (cached.timestamp === undefined || !staleFeed(cached.timestamp, Date.now() / 1000))) {
    return cached.request;
  }

  const request: Promise<RT.FeedMessage> = fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10000) })
    .then(async response => {
      if (!response.ok) throw new Error("MTA updates are unavailable. Please try again.");
      const feed = RT.FeedMessage.decode(new Uint8Array(await response.arrayBuffer()));
      const timestamp = seconds(feed.header.timestamp);
      if (timestamp === null || staleFeed(timestamp, Date.now() / 1000)) feeds.delete(url);
      else feeds.set(url, { expires: Date.now() + 15000, timestamp, request });
      return feed;
    })
    .catch(error => {
      feeds.delete(url);
      throw error;
    });
  feeds.set(url, { expires: Infinity, request });
  return request;
}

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
