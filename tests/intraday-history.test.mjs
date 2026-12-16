import test from 'node:test';
import assert from 'node:assert/strict';
import {availableDates,validDate,sessionRows,IntradayArchive,intradaySession} from '../js/intraday-history.js';
import {intradayPoints} from '../js/intraday-flow.js';

const row=(date,time='10:00')=>({date,time,foreign:1,individual:-1,institution:0});
const saved=date=>({schemaVersion:1,date,marketFlowBasis:'KRX',marketFlowUnit:'KRW 100M',marketIntraday:{KOSPI:[row(date)],KOSDAQ:[]}});

test('confirmed shifted session includes 16:30 and excludes pre-open observations',()=>{
 const date='2026-11-19',rows=[row(date,'09:30'),row(date,'10:00'),row(date,'16:30'),row(date,'20:00')];
 const selected=sessionRows(rows,date);
 assert.deepEqual(selected,[rows[1],rows[2]]);
 assert.deepEqual(intradayPoints(selected,'foreign',undefined,intradaySession(date)),[{x:600,y:1},{x:990,y:1}]);
});

test('available dates merge live and archived observations by market, not calendar days',()=>{
 const live={marketIntraday:{KOSPI:[row('2026-12-16'),row('2026-12-16','18:00'),row('2026-12-15','08:00'),row('broken')]}};
 const index={dates:[{date:'2026-08-14',markets:{KOSPI:27,KOSDAQ:0}},{date:'2026-12-16',markets:{KOSPI:1}},{date:'2026-12-15',markets:{KOSDAQ:3}},{date:'../../oops',markets:{KOSPI:5}}]};
 assert.deepEqual(availableDates(live,index,'KOSPI'),['2026-08-14','2026-12-16']);
 assert.deepEqual(availableDates(live,index,'KOSDAQ'),['2026-12-15']);
 assert.deepEqual(availableDates(null,null,'KOSPI'),[]);
});

test('strict dates and session selection never substitute another day or invent missing corporations',()=>{
 for(const value of ['2026-02-30','2026-13-01','2026-2-01','../../a',null])assert.equal(validDate(value),false);
 assert.equal(validDate('2024-02-29'),true);
 const rows=[row('2026-12-15','15:30'),row('2026-12-16'),row('2026-12-15','16:00'),row('2026-12-15','09:00'),row('2026-12-15','bad')];
 assert.deepEqual(sessionRows(rows,'2026-12-15'),[rows[3],rows[0]]);
 assert.deepEqual(sessionRows(rows,'2026-12-13'),[]);
 assert.equal(sessionRows(rows,'2026-12-15')[0].otherCorporation,undefined);
});

test('late parallel archive replies remain associated with their own dates, and requests coalesce',async()=>{
 const resolvers=new Map();let calls=0;
 const archive=new IntradayArchive(url=>{calls++;return new Promise(resolve=>resolvers.set(url,resolve));});
 const a=archive.load('2026-08-14'),duplicate=archive.load('2026-08-14'),b=archive.load('2026-08-18');
 assert.equal(a,duplicate);assert.equal(calls,2);
 resolvers.get('./data/market-intraday/2026-08-18.json')(saved('2026-08-18'));await b;
 resolvers.get('./data/market-intraday/2026-08-14.json')(saved('2026-08-14'));await a;
 assert.equal(archive.cache.get('2026-08-18').date,'2026-08-18');
 await archive.load('2026-08-14');assert.equal(calls,2);assert.equal(archive.pending.size,0);
});

test('wrong dates, units and failed reads do not poison the cache; retry is possible',async()=>{
 for(const invalid of [saved('2026-08-18'),{...saved('2026-08-14'),marketFlowUnit:'KRW'}, {...saved('2026-08-14'),marketIntraday:{KOSPI:[row('2026-08-18')],KOSDAQ:[]}}]){
  const archive=new IntradayArchive(async()=>invalid);
  await assert.rejects(archive.load('2026-08-14'));
  assert.equal(archive.cache.size,0);assert.equal(archive.pending.size,0);
  archive.read=async()=>saved('2026-08-14');assert.equal((await archive.load('2026-08-14')).date,'2026-08-14');
 }
 const archive=new IntradayArchive(async()=>{throw Error('offline');});
 await assert.rejects(archive.load('2026-08-14'),/offline/);
 await assert.rejects(archive.load('../secret'),/Invalid archive date/);
 assert.equal(archive.cache.size,0);
});
