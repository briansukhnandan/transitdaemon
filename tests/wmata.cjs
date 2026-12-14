const {test} = require('node:test');
const assert = require('node:assert/strict');
const {wmata,wmataRoutes,normalizeWmataBoard} = require('../.test-build/lib/transit/providers/wmata.js');
const route = wmataRoutes[0];
const stations = [{Code:'A01',Name:'Metro Center',LineCode1:'RD',StationTogether1:'C01'},{Code:'C01',Name:'Metro Center',LineCode1:'BL',StationTogether1:'A01'},{Code:'B11',Name:'Glenmont',LineCode1:'RD'}];
const row = (extra={}) => ({Line:'RD',LocationCode:'A01',LocationName:'Metro Center',DestinationCode:'B11',DestinationName:'Glenmont',Group:'1',Min:'5',Car:'8',...extra});
const board = (rows, incidents=[]) => normalizeWmataBoard(route,stations,rows,incidents,1000);
test('six lines use destination filtering, not track-group compass guesses',()=>{assert.equal(wmataRoutes.length,6); const b=board([row()]); assert.equal(b.arrivals[0].direction,'B11');assert.equal(b.arrivals[0].platform,undefined);assert.equal(b.directions[0].id,'all');assert.equal(b.arrivals[0].cars,8);});
test('numeric predictions use response time and special statuses never invent a timestamp',()=>{const b=board([row(),row({Min:'ARR'}),row({Min:'BRD'}),row({Min:'0'})]);assert.equal(b.arrivals[0].time,1300);assert.equal(b.arrivals[1].headline,'Arriving');assert.equal(b.arrivals[2].headline,'Boarding');assert.equal(b.arrivals[1].time,null);assert.equal(b.arrivals[1].uncertain,false);assert.equal(b.arrivals[3].time,1000);});
test('unknown countdowns remain uncertain rather than becoming zero minutes',()=>{for(const Min of [null,'','---','DLY','-1','12:30']) {const a=board([row({Min})]).arrivals[0];assert.equal(a.time,null);assert.equal(a.uncertain,true);assert.equal(a.status,null);}});
test('station catalog is complete for line even without predictions',()=>{const b=board([]);assert.deepEqual(b.stations.map(s=>s.id).sort(),['A01','B11']);assert.equal(b.arrivals.length,0);});
test('non-passenger trains and other lines are excluded; repeated rows get unique keys',()=>{const b=board([row(),row(),row({Line:'BL'}),row({DestinationName:'No Passenger'}),row({LocationCode:'C01'})]);assert.equal(b.arrivals.length,2);assert.notEqual(b.arrivals[0].id,b.arrivals[1].id);});
test('route incidents stay separate from arrival statuses and failures remain visible',()=>{const b=board([row()],[{IncidentID:'1',IncidentType:'Delay',Description:'Single tracking',LinesAffected:'BL; RD; '},{IncidentID:'2',IncidentType:'Alert',Description:'Other line',LinesAffected:'OR;'}]);assert.equal(b.alerts.length,1);assert.equal(b.arrivals[0].status,null);assert.equal(board([],null).alertsUnavailable,true);});
test('adapter requires key, sends it in header, and handles partial alerts and auth errors',async()=>{
 const oldKey=process.env.WMATA_API_KEY, oldFetch=global.fetch;
 try {
   delete process.env.WMATA_API_KEY;
   await assert.rejects(wmata.board(route),/API key is required/);
   process.env.WMATA_API_KEY='test-only';
   global.fetch=async(url,options)=>{assert.equal(options.headers.api_key,'test-only'); assert.ok(!url.includes('test-only')); if(url.includes('Incidents')) return new Response('',{status:503}); return new Response(JSON.stringify(url.includes('jStations')?{Stations:stations}:{Trains:[row()]}),{headers:{date:new Date(1000000).toUTCString()}});};
   const b=await wmata.board(route); assert.equal(b.timestamp,1000);assert.equal(b.alertsUnavailable,true);assert.equal(b.arrivals.length,1);
   global.fetch=async()=>new Response('',{status:401}); await assert.rejects(wmata.board(route),/server API key/);
   global.fetch=async()=>new Response('',{status:429}); await assert.rejects(wmata.board(route),/request limit/);
   global.fetch=async()=>new Response('{}'); await assert.rejects(wmata.board(route),/invalid arrival/);
 } finally {global.fetch=oldFetch; if(oldKey===undefined) delete process.env.WMATA_API_KEY; else process.env.WMATA_API_KEY=oldKey;}
});
