const { test } = require('node:test');
const assert = require('node:assert/strict');
const { marcArrivals } = require('../.test-build/lib/transit/providers/marc.js');

const now = Date.parse('2026-12-17T04:00:00-05:00') / 1000;
const data = {
  names: new Map([['11958', 'Washington Union Station']]),
  calendar: [{ service_id: 'P', start_date: '20260101', end_date: '20261231', thursday: '1' }],
  exceptions: new Map(),
};
const line = { trips: [{
  id: 'Train401', name: 'Train 401', direction: '0', service: 'P',
  stops: ['11980', '11981', '11982', '11958'].map((id, sequence) =>
    ({ id, sequence, departure: 16200 + sequence * 600, pickup: true })),
}] };
const trip = { tripId: 'Train401', startDate: '20261217' };

test('MARC labels scheduled departures and respects calendar exceptions and terminals', () => {
  const departures = marcArrivals(data, line, undefined, now);
  assert.equal(departures.length, 3);
  assert.equal(departures[0].time, now + 1800);
  assert.equal(departures[0].scheduled, true);
  assert.equal(departures[0].destination, 'Washington Union Station');
  const holiday = { ...data, exceptions: new Map([['20261217:P', '2']]) };
  assert.deepEqual(marcArrivals(holiday, line, undefined, now), []);
});

test('MARC applies a departure update to later stops, skips closed stops and excludes cancelled trains', () => {
  const update = { trip, stopTimeUpdate: [
    { stopSequence: 0, departure: { time: now + 2100 } },
    { stopId: '11981', scheduleRelationship: 1 },
  ] };
  const feed = { entity: [{ tripUpdate: update }] };
  const departures = marcArrivals(data, line, feed, now);
  assert.deepEqual(departures.map(d => d.time), [now + 2100, now + 3300]);
  assert.equal(departures[1].scheduled, false);
  update.trip = { ...trip, scheduleRelationship: 3 };
  assert.deepEqual(marcArrivals(data, line, feed, now), []);
});
