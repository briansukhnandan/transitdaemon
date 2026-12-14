# transitdaemon

Your next train. In your city. A mobile-friendly rail tracker for New York (MTA),
Boston (MBTA), and Washington, DC (WMATA), with live arrivals and service alerts.

Website: https://transitdaemon.com

## Development

Run `npm install`, then `npm run dev`. `npm test` runs feed regression checks;
`npm run build` validates the production bundle.

The mobile view shows the next three reported trains for a line, station and
platform direction. Station choices are the union of stops in the current feed,
not a complete static route map. A station missing from the live feed may therefore
not be selectable. Details expand by tapping each arrival card.

`/api/trains?line=A` fetches and decodes MTA protobuf feeds on the server, with a
15-second fetch cache and a 10-second upstream timeout. The client refreshes every
30 seconds while visible and refreshes on return. Failed refreshes retain the last
snapshot but suppress countdowns. Train feeds older than 120 seconds are stale.

Trip-specific delay alerts are distinguished from route/station service alerts.
A vehicle movement timestamp more than 90 seconds behind a fresh feed produces
“Possibly stalled”; this is a heuristic, not a confirmed delay. Missing vehicle
records do not imply a stall. Expired predictions show an unknown time. No delay
minutes or artificial station dwell times are invented. Arrival-only and
departure-only stops are preserved; skipped stops and cancelled trips are excluded.

Feed references: https://www.mta.info/developers and
https://www.mta.info/document/134521. The latter is an older MTA reference; movement
semantics and coverage can vary across lines. Standard GTFS-RT fields are decoded;
NYCT/Mercury-specific protobuf extensions are not currently decoded.

## Multiple cities

The city selector supports New York (existing MTA subway lines) and Boston
(MBTA subway/light rail, including Green Line branches and Mattapan, plus commuter
rail). Boston's rail route catalog and direction labels come directly from MBTA.
The interface retains NYC's official route images and uses MBTA route colors.

For reliable MBTA access, copy `.env.example` to `.env.local` and set
`MBTA_API_KEY` using a key from https://api-v3.mbta.com/ . Restart the dev server.
The key is used only on the server. Requests without a key work subject to MBTA's
stricter shared-IP limits; rate-limit failures are shown with a retry message.

`src/lib/transit/types.ts` defines the shared route, station, arrival and alert
contracts. `providers/mta.ts` adapts the existing protobuf parser;
`providers/mbta.ts` adapts MBTA V3 JSON:API, follows pagination, joins platforms to
parent stations, and interprets statuses independently of MTA. MBTA subway status
messages replace countdowns; commuter rail uses departures. Skipped/cancelled and
unboardable predictions are omitted. Missing predictions retain MBTA's station
catalog. No NYC movement-timestamp heuristic is applied to Boston.

`GET /api/transit?city=boston` returns rail routes.
`GET /api/transit?city=boston&line=Red` returns a normalized board.
The existing `/api/trains?line=A` endpoint remains for compatibility.
To add a city, register its display metadata in `cities.ts` and a provider in
`providers/index.ts` implementing `routes()` and `board()`. The UI consumes only
these common contracts; agency-specific interpretation belongs in the adapter.

MBTA sources: https://api-v3.mbta.com/docs/swagger/index.html and
https://www.mbta.com/developers/real-time-display-guidelines .

## Washington, DC (WMATA)

The city selector now includes all six Metrorail lines: Red, Blue, Orange, Silver,
Green, and Yellow. Set `WMATA_API_KEY` in `.env.local` for local use, or in Vercel's
Production/Preview environment variables and redeploy. Obtain a key and API
subscription at https://developer.wmata.com/ . The key stays on the server in the
`api_key` header. Without it, the UI explains that DC arrivals are not configured;
NYC and Boston continue to work independently.

The WMATA provider uses `/Rail.svc/json/jStations`,
`/StationPrediction.svc/json/GetPrediction/All`, and
`/Incidents.svc/json/Incidents`. Station metadata is cached for an hour,
predictions for 20 seconds, and incidents for 60 seconds. The HTTP response date
anchors numeric minute predictions (the payload has no observation timestamp).
`ARR` and `BRD` display Arriving/Boarding; blank, `---`, and unrecognized values
remain uncertain. Non-passenger trains are excluded. No minutes-late estimate or
NYC stall heuristic is applied. Route incidents do not mark every train delayed.

Destination filters include intermediate turnbacks. Track groups are not displayed
as platform numbers or compass directions. Each line retains its correct station
codes at transfer stations. WMATA has no stable train IDs in prediction rows and
may duplicate predictions at terminals; we retain rows rather than risk merging
distinct trains. Unknown destinations and empty prediction sets are supported.
Alert failures do not hide successful predictions. Missing/invalid keys and rate
limits have explicit messages. `/api/transit?city=dc&line=RD` returns the board.

WMATA API catalog: https://developer.wmata.com/apis .
