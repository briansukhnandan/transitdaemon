const { test } = require('node:test');
const assert = require('node:assert/strict');
const { railBoard, railRoutes } = require('../.test-build/lib/transit/providers/marta.js');
const { busBoard } = require('../.test-build/lib/transit/providers/martaBus.js');

test('MARTA normalizes rail names and preserves actual turnbacks on shared tracks', () => {
  const row = { STATION: 'NORTH AVE STATION', LINE: 'RED', TRAIN_ID: '101', DIRECTION: 'S',
    WAITING_SECONDS: '50', WAITING_TIME: 'Arriving', DESTINATION: 'Lindbergh Center', IS_REALTIME: 'true' };
  const board = railBoard(railRoutes.find(r => r.id === 'RED'), [row, { ...row, LINE: 'GOLD' }], 1000);
  assert.equal(board.arrivals.length, 1);
  assert.equal(board.arrivals[0].time, 1050);
  assert.equal(board.arrivals[0].headline, 'Arriving');
  assert.equal(board.arrivals[0].station, board.stations.find(s => s.name === 'North Avenue').id);
  assert.equal(board.directions.find(d => d.id === 'S').name, 'Towards Lindbergh Center');
});

test('MARTA matches bus stop sequences and scheduled directions despite differing live IDs', () => {
  const pattern = { direction: '0', destination: 'Lenox Stn', stops: new Map([[37, '902321']]) };
  const line = { route: { id: '17' }, trips: new Map([['12159561', pattern]]), stations: [] };
  const tripUpdate = { trip: { tripId: '12159561', directionId: 5 },
    stopTimeUpdate: [{ stopId: '60084', stopSequence: 37, arrival: { time: 1100 } }] };
  const board = busBoard(line, { header: { timestamp: 1000 }, entity: [{ id: '1', tripUpdate }] });
  assert.equal(board.arrivals[0].station, '902321');
  assert.equal(board.arrivals[0].direction, '0');
  assert.equal(board.arrivals[0].time, 1100);
});
