const { test } = require('node:test');
const assert = require('node:assert/strict');
const { busRoutes, busDirections, busBoard } = require('../.test-build/lib/transit/providers/bus.js');

test('mobile stop boards isolate the chosen route and direction at shared stops', async t => {
  delete process.env.MTA_BUS_TIME_KEY;
  const visit = ref => `<div class="directionAtStop"><a href="/m/index?q=${ref}-300000">B1&nbsp;&nbsp;Bay Ridge</a>
    <ol><li><strong>2 minutes</strong>, approaching</li></ol></div>`;
  t.mock.method(global, 'fetch', async () => new Response(`
    <div class="stopHeader">Stop</div>
    ${visit('B1#0')}${visit('B1#1')}${visit('B12#0')}
    <div id="refresh"><a href="?cacheBreaker=1797480755000#top">Refresh</a></div>`));
  const board = await busBoard('B1', '0', '300000');
  assert.equal(board.arrivals.length, 1);
  assert.equal(board.arrivals[0].destination, 'Bay Ridge');
  assert.equal(board.arrivals[0].time, 1797480875);
});

test('OneBusAway route and stop IDs carry through to SIRI predictions', async t => {
  process.env.MTA_BUS_TIME_KEY = 'fixture';
  const route = 'MTA NYCT_BX1';
  t.mock.method(global, 'fetch', async url => {
    if (url.pathname.includes('routes-for-agency')) {
      return Response.json({ data: { list: [{ id: route, shortName: 'Bx1' }] } });
    }
    if (url.pathname.includes('stops-for-route')) {
      return Response.json({ data: {
        references: { stops: [{ id: 'MTA_100002', name: 'Broadway' }, { id: 'MTA_100001', name: 'Grand Concourse' }] },
        entry: { stopGroupings: [{ stopGroups: [{ id: '0', name: { names: ['Riverdale'] }, stopIds: ['MTA_100001', 'MTA_100002'] }] }] },
      } });
    }
    assert.equal(url.searchParams.get('LineRef'), route);
    assert.equal(url.searchParams.get('MonitoringRef'), '100001');
    const trip = { LineRef: route, DirectionRef: '0', DestinationName: ['Riverdale'], VehicleRef: 'MTA_123',
      MonitoredCall: { ExpectedArrivalTime: '2026-12-16T12:05:00Z' } };
    return Response.json({ Siri: { ServiceDelivery: { ResponseTimestamp: '2026-12-16T12:00:00Z',
      StopMonitoringDelivery: [{ MonitoredStopVisit: [{ MonitoredVehicleJourney: trip }] }] } } });
  });
  const routes = await busRoutes();
  assert.deepEqual(routes, [{ id: route, name: 'Bx1', borough: 'Bronx' }]);
  const [direction] = await busDirections(routes[0].id);
  assert.deepEqual(direction.stops.map(s => s.name), ['Grand Concourse', 'Broadway']);
  const board = await busBoard(route, direction.id, direction.stops[0].id);
  assert.equal(board.arrivals[0].time - board.timestamp, 300);
});
