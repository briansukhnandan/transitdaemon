# Where is the Train?
- A simple tracker for the MTA NYC Subway
- Fetches realtime data from the MTA's GTFS feeds
- See it live! https://www.whereisthetrain.lol/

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
