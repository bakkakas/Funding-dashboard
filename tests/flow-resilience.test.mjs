import test from 'node:test';
import assert from 'node:assert/strict';
import {strengthBand,responseStats,responseWindows,responseChange} from '../js/flow-resilience.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`);
const rows=n=>Array.from({length:n},(_,i)=>({date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),netPct:i%2?-3:3,indexPct:i}));
test('sell/buy intensity boundaries are exclusive and sign-aware; flat/missing excluded',()=>{
 for(const [value,band] of [[.001,'small'],[1.9999,'small'],[2,'medium'],[4.999,'medium'],[5,'large'],[9.9999,'large'],[10,'extreme'],[30,'extreme']]){
  assert.equal(strengthBand(-value),band);assert.equal(strengthBand(value,'buy'),band);assert.equal(strengthBand(value),null);assert.equal(strengthBand(-value,'buy'),null);
 }
 for(const v of [null,undefined,NaN,Infinity,'-3',0])assert.equal(strengthBand(v),null);
});
test('windows partition all market sessions before filtering; no overlap or future observations',()=>{
 const input=rows(65),before=JSON.stringify(input),windows=responseWindows([...input].reverse(),{size:20});
 assert.deepEqual(windows.map(w=>w.sessions),[5,20,20,20]);
 assert.equal(windows[0].complete,false);assert.equal(windows.at(-1).start,input[45].date);
 assert.equal(windows.at(-2).end,input[44].date);assert.equal(windows.at(-1).end,input[64].date);
 assert.equal(windows.at(-1).bands.medium.count,10);near(windows.at(-1).bands.medium.average,54);
 assert.equal(JSON.stringify(input),before);
 assert.equal(responseWindows(rows(200),{size:20}).length,6);
 assert.throws(()=>responseWindows(input,{size:7}),RangeError);
});
test('missing return/flow stays in window positions but never enters event statistics',()=>{
 const input=rows(40);input[39].indexPct=null;input[37].netPct=null;
 const w=responseWindows(input,{size:20});assert.equal(w.at(-1).start,input[20].date);assert.equal(w.at(-1).bands.medium.count,8);assert.equal(w.at(-1).missing,2);
});
test('means, medians and up/down rates use matched days and flat counts remain distinct',()=>{
 const s=responseStats([{netPct:-2,indexPct:-2},{netPct:-3,indexPct:0},{netPct:-4,indexPct:4},{netPct:null,indexPct:99}]);
 near(s.average,2/3);assert.equal(s.median,0);assert.equal(s.count,3);assert.equal(s.up,1);assert.equal(s.down,1);near(s.upPct,100/3);near(s.strength,3);
 assert.equal(responseStats([{netPct:-2,indexPct:1},{netPct:-3,indexPct:5}]).median,3);
 assert.equal(responseStats([]).average,null);assert.equal(responseStats([]).upPct,null);
});
test('interpretation distinguishes smaller declines from smaller gains, delta is percentage points',()=>{
 const s=average=>({count:5,average});
 for(const [a,b,kind] of [[-3,-1,'lessDown'],[-1,-3,'moreDown'],[-1,1,'turnedUp'],[1,-1,'turnedDown'],[1,3,'moreUp'],[3,1,'lessUp'],[1,1.001,'similar']]){
  const c=responseChange(s(a),s(b));assert.equal(c.kind,kind);near(c.delta,b-a);
 }
 assert.equal(responseChange({count:4,average:-2},s(2)).kind,'limited');
 assert.equal(responseChange(s(-1),s(1),{complete:false}).kind,'limited');
 assert.equal(responseChange(undefined,s(1)).delta,null);
});
test('comparing one intensity band does not mix in stronger sells or opposing buys',()=>{
 const input=rows(40).map((r,i)=>({...r,netPct:i<20?-3:-12,indexPct:i<20?-1:-4}));
 const w=responseWindows(input,{size:20});assert.equal(w[0].bands.medium.count,20);assert.equal(w[1].bands.medium.count,0);assert.equal(w[1].bands.extreme.average,-4);
 assert.equal(responseChange(w[0].bands.medium,w[1].bands.medium).kind,'limited');
 assert.equal(responseWindows(input,{size:20,direction:'buy'}).at(-1).bands.extreme.count,0);
});
