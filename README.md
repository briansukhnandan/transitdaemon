# transitdaemon

[transitdaemon](https://transitdaemon.com) tracks live bus and train arrivals
in New York, Atlanta, Baltimore, Boston, Philadelphia, and Washington, DC.

| City | Supported services |
| --- | --- |
| New York (MTA) | Subway and buses across all five boroughs |
| Atlanta (MARTA) | Red, Gold, Blue, and Green rail lines and buses |
| Baltimore (MARC) | Penn, Camden, and Brunswick commuter rail lines |
| Boston (MBTA) | Subway, light rail (including Green Line branches and Mattapan), and commuter rail |
| Philadelphia (SEPTA) | Subway and Norristown High Speed Line, Regional Rail, buses, and trolleys |
| Washington, DC (WMATA) | All six Metrorail lines |

Choose a city, route, stop, and direction to see up to three upcoming arrivals.
Tap an arrival card for details. The board refreshes every minute while
visible and when you return to the page. If a refresh fails or the data is more
than two minutes old, the board keeps the last predictions and hides countdowns.

## Development

Run `npm install`, then `npm run dev`. `npm test` runs feed regression checks;
`npm run build` validates the production bundle.

## New York (MTA)

Step 1 defaults to **Train**. Switch to **Bus** to choose a borough and route.
In Step 2, pick a direction to see bus stops in travel order. Each stop
includes its six-digit MTA code. The bus board links to MTA service alerts.

### Buses

The bus tracker works without a key using public MTA Bus Time mobile pages.
To use the developer APIs, [request a Bus Time key](https://register.developer.obanyc.com/),
set `MTA_BUS_TIME_KEY` in `.env.local`, and restart the dev server. For Vercel,
set the same server-side variable and redeploy.

With a key, `src/lib/transit/providers/bus.ts` uses OneBusAway REST for routes
and stops and SIRI Stop Monitoring for live predictions. `GET /api/bus` lists
routes. Pass the returned route ID as `route` to get directions and stops, then
include `direction` and `stop` to fetch arrivals.

### Subway

Stations follow MTA route order in both directions. The list uses stops from
the current feed, so a station may disappear when no trips report it. Direction buttons show destinations. The A train groups
Queens-bound branches under **Towards Queens**. Each card shows the individual
train’s reported destination.

`/api/trains?line=A` fetches and decodes MTA protobuf feeds on the server, with a
15-second fetch cache and a 10-second upstream timeout.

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

## Atlanta (MARTA)

Select Train for the Red, Gold, Blue, or Green Line. Rail arrivals use the
[realtime rail API](https://itsmarta.com/app-developer-resources.aspx).
Set `MARTA_API_KEY` in the server environment or `.env.local` before starting
the app. For Vercel, set the same variable and redeploy.

Bus routes use MARTA’s public GTFS schedule and trip updates without a key.
Choose Bus, then a route, direction, and stop. The first bus request loads
the schedule. Live bus predictions match scheduled trips by trip ID and stop
sequence. Both modes link to MARTA service alerts.

`/api/transit?city=atlanta&line=RED` returns a rail board.
`/api/transit?city=atlanta&mode=bus&line=17` returns a bus board.

## Baltimore (MARC)

Choose the Penn, Camden, or Brunswick Line, then a direction and boarding
station. The board shows departures in the next 24 hours. Each card includes
the train number, destination, and local departure time. **Scheduled** times
come from the published timetable. **Live estimate** means a trip update
provided a departure time or delay.

The provider uses [Maryland MTA’s public feeds](https://www.mta.maryland.gov/developer-resources)
for schedules, trip updates, and service alerts. No API key is required.
`/api/transit?city=baltimore` lists the lines. Add `&line=penn`, `&line=camden`,
or `&line=brunswick` to fetch a board.

## Boston (MBTA)

Boston’s route catalog and direction labels come from MBTA. The tracker
requests rail routes only. The Silver Line runs buses, so its routes are
currently outside Boston’s coverage.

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
`providers/index.ts` implementing `routes()` and `board()`. The rail views share these contracts. NYC buses use the separate
`/api/bus` endpoint for direction-specific stop selection.

MBTA sources: https://api-v3.mbta.com/docs/swagger/index.html and
https://www.mbta.com/developers/real-time-display-guidelines .

## Philadelphia (SEPTA)

Choose Subway, Regional Rail, Bus, or Trolley, then a route and direction.
The stop list follows that direction’s published stop order. Look under Bus
for overnight Owl routes and replacement shuttles.

The SEPTA provider reads the [public GTFS schedule](https://www3.septa.org/developer/gtfs_public.zip)
and caches the route catalog in memory for six hours. No API key is required.
Subway, bus, and trolley predictions use stop times from the transit feed.
Regional Rail estimates apply reported delays to the matching train’s
timetable. A listed route can have no current predictions.

`/api/transit?city=philly` lists routes. Add `&line=L1` for the Market–Frankford
board or `&line=AIR` for the Airport Line.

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
