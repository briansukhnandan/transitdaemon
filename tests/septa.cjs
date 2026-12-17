const { test } = require('node:test');
const assert = require('node:assert/strict');
const { railPredictions, septaArrivals } = require('../.test-build/lib/transit/providers/septa.js');

test('Regional Rail carries delays past midnight and omits skipped stops', () => {
  const now = Date.parse('2026-12-17T00:15:00-05:00') / 1000;
  const times = [10, 20, 30, 40].map((minute, index) => ({
    station: String(index), sequence: index + 1, scheduled: 86400 + minute * 60,
  }));
  const updates = [
    { stopSequence: 2, arrival: { delay: 120 } },
    { stopSequence: 3, scheduleRelationship: 1 },
  ];
  assert.deepEqual(railPredictions(times, updates, now), [
    { station: '1', time: now + 7 * 60 },
    { station: '3', time: now + 27 * 60 },
  ]);
  assert.deepEqual(railPredictions(times, [], now), []);
});

test('partial subway predictions use the published destination and exclude cancelled trips', () => {
  const route = { id: 'L1', mode: 'Subway', directions: [] };
  const catalog = { destinations: new Map([['123', 'Frankford TC']]), railTimes: new Map() };
  const trip = { routeId: 'L1', tripId: '123', directionId: 0 };
  const stopTimeUpdate = [
    { stopId: '416', departure: { time: 1100 } },
    { stopId: '2446', arrival: { time: 1200 }, scheduleRelationship: 1 },
  ];
  const feed = { header: { timestamp: 1000 }, entity: [
    { id: 'a', tripUpdate: { trip, stopTimeUpdate } },
    { id: 'b', tripUpdate: { trip: { ...trip, scheduleRelationship: 3 }, stopTimeUpdate } },
  ] };
  const arrivals = septaArrivals(route, catalog, feed);
  assert.equal(arrivals.length, 1);
  assert.equal(arrivals[0].destination, 'Frankford TC');
  assert.equal(arrivals[0].direction, '0');
  assert.equal(arrivals[0].time, 1100);
});
