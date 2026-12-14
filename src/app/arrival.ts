import type { ServiceAlert, Train, TrainFeed } from "./types";
export const activeAlert = (a: ServiceAlert, now: number) => !a.periods.length || a.periods.some(p => (p.start == null || p.start <= now) && (p.end == null || p.end > now));
export const staleFeed = (timestamp: number | null, now: number) => timestamp == null || now - timestamp > 120 || timestamp > now + 60;
export function arrivalState(train: Train, feed: TrainFeed, now: number, failed = false) {
  if (failed || staleFeed(feed.timestamp, now)) return "Updates unavailable";
  const delayed = feed.alerts.some(a => activeAlert(a, now) && (a.effect === 3 || /\bdelay/i.test(a.title)) && a.selectors.some(s => s.trip === train.tripId && (!s.date || s.date === train.date) && (!s.route || s.route === train.route)));
  if (delayed) return "MTA-reported delay";
  if (train.vehicle?.timestamp && feed.timestamp! - train.vehicle.timestamp > 90) return "Possibly stalled";
  return null;
}
