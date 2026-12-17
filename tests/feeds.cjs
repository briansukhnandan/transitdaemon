const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseFeed, parseAlerts } = require('../.test-build/app/api/gtfs.js');
const { arrivalState, activeAlert } = require('../.test-build/app/arrival.js');
const trip = { tripId: 'train', routeId: 'A', startDate: '20261213' };
function fixture() {
  return { header: { timestamp: 1000 }, entity: [
    { id: 't', tripUpdate: { trip, stopTimeUpdate: [
      { stopId: 'A02N', departure: { time: 1100 } },
      { stopId: 'A03N', arrival: { time: 1200 }, departure: { time: 1200 } },
      { stopId: 'A04N', arrival: { time: 3000 } },
      { stopId: 'A05N', scheduleRelationship: 1, arrival: { time: 3100 } },
    ] } },
    { id: 'v', vehicle: { trip, stopId: 'A02N', currentStatus: 1, timestamp: 990 } },
  ] };
}
test('retains terminal predictions, equal times, and distant arrivals without invented dwell', () => {
  const f = parseFeed(fixture(), 'A');
  assert.equal(f.trains[0].stops.length, 3);
  assert.equal(f.trains[0].stops[0].arrival, null);
  assert.equal(f.trains[0].stops[1].departure, 1200);
  assert.equal(f.trains[0].stops[2].departure, null);
  assert.equal(f.trains[0].vehicle.stop, 'A02N');
});
test('stale feeds and failed requests take precedence over stalled or delayed', () => {
  const f = parseFeed(fixture(), 'A'); f.trains[0].vehicle.timestamp = 800;
  assert.equal(arrivalState(f.trains[0], f, 1000), 'Possibly stalled');
  assert.equal(arrivalState(f.trains[0], f, 1201), 'Updates unavailable');
  assert.equal(arrivalState(f.trains[0], f, 1000, true), 'Updates unavailable');
});
test('route alerts do not imply an individual train delay; date-scoped trip alerts do', () => {
  const f = parseFeed(fixture(), 'A');
  f.alerts = parseAlerts({ entity: [{ id: 'a', alert: { effect: 3, informedEntity: [{ routeId: 'A' }] } }] });
  assert.equal(arrivalState(f.trains[0], f, 1000), null);
  f.alerts[0].selectors = [{ trip: 'train', date: '20261212' }];
  assert.equal(arrivalState(f.trains[0], f, 1000), null);
  f.alerts[0].selectors[0].date = '20261213';
  assert.equal(arrivalState(f.trains[0], f, 1000), 'MTA-reported delay');
  f.alerts[0].periods = [{ start: 1, end: 999 }];
  assert.equal(activeAlert(f.alerts[0], 1000), false);
});
test('vehicles from another service date never match', () => {
  const raw = fixture(); raw.entity[1].vehicle.trip = { ...trip, startDate: '20261212' };
  assert.equal(parseFeed(raw, 'A').trains[0].vehicle, null);
});
test('empty feeds are valid and cancelled trips disappear', () => {
  assert.equal(parseFeed({ header: {}, entity: [] }, 'A').trains.length, 0);
  const raw = fixture(); raw.entity[0].tripUpdate.trip = { ...trip, scheduleRelationship: 3 };
  assert.equal(parseFeed(raw, 'A').trains.length, 0);
});

const { subwayStations } = require('../.test-build/lib/transit/providers/subwayOrder.js');

test('F stations follow the line across overlapping trips in either direction', () => {
  const train = (...ids) => ({ stops: ids.map(id => ({ id, name: id.slice(0, 3) })) });
  const trips = [train('F04N', 'F03N', 'F02N'), train('F01S', 'F02S', 'F04S', 'D43S')];
  const expected = ['F01', 'F02', 'F03', 'F04', 'D43'];
  assert.deepEqual(subwayStations('F', trips).map(s => s.id), expected);
  assert.deepEqual(subwayStations('F', trips.reverse()).map(s => s.id), expected);
});

test('a northbound diversion stays between its neighboring stations', () => {
  const stops = ['F04N', 'X01N', 'F03N'].map(id => ({ id, name: id }));
  assert.deepEqual(subwayStations('F', [{ stops }]).map(s => s.id), ['F03', 'X01', 'F04']);
});

test('the first NYC request after an idle period waits for new data and shares the fetch', async t => {
  const { readSubwayFeed } = require('../.test-build/app/api/gtfs.js');
  const { transit_realtime: RT } = require('gtfs-realtime-bindings');
  let now = 1000;
  t.mock.method(Date, 'now', () => now * 1000);
  const fetchFeed = t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(options.cache, 'no-store');
    const header = { gtfsRealtimeVersion: '2.0', timestamp: now };
    return new Response(RT.FeedMessage.encode({ header, entity: [] }).finish());
  });
  const read = () => readSubwayFeed('https://example.test/nyc');
  await read();
  now += 10;
  await read();
  assert.equal(fetchFeed.mock.callCount(), 1);
  now += 170;
  const feeds = await Promise.all([read(), read()]);
  assert.equal(fetchFeed.mock.callCount(), 2);
  for (const feed of feeds) assert.equal(Number(feed.header.timestamp), now);
});
