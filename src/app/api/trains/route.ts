import { NextRequest, NextResponse } from "next/server";
import { transit_realtime as RT } from "gtfs-realtime-bindings";
import { TRAIN_LINE_TO_URL_MAP } from "../../util";
import { parseAlerts, parseFeed, seconds } from "../gtfs";

export const dynamic = "force-dynamic";
async function readFeed(url: string) {
  const response = await fetch(url, { next: { revalidate: 15 }, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`MTA returned ${response.status}`);
  return RT.FeedMessage.decode(new Uint8Array(await response.arrayBuffer()));
}
export async function GET(request: NextRequest) {
  const line = request.nextUrl.searchParams.get("line") ?? "";
  const url = Object.prototype.hasOwnProperty.call(TRAIN_LINE_TO_URL_MAP, line) ? TRAIN_LINE_TO_URL_MAP[line] : null;
  if (!url) return NextResponse.json({ error: "Unknown subway line" }, { status: 400 });
  const [trains, alerts] = await Promise.allSettled([
    readFeed(url),
    readFeed("https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/camsys%2Fsubway-alerts"),
  ]);
  if (trains.status === "rejected") return NextResponse.json({ error: "MTA arrival updates are unavailable. Please try again." }, { status: 502 });
  const result = parseFeed(trains.value, line);
  if (alerts.status === "fulfilled") {
    result.alerts.push(...parseAlerts(alerts.value));
    result.alertsTimestamp = seconds(alerts.value.header.timestamp);
  } else result.alertsUnavailable = true;
  return NextResponse.json(result);
}
