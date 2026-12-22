import test from 'node:test';
import assert from 'node:assert/strict';
import {turnoverRatio,foreignImpactRows,impactSummary,percent} from '../js/foreign-impact.js';
import {periodRows} from '../js/flow-panel.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`);
test('gross buy and sell use one-sided turnover; net is signed difference, not ownership',()=>{
  const [r]=foreignImpactRows([{tradingValueKRW:10e12,foreignBuyKRW:3e12,foreignSellKRW:4e12,foreignNetKRW:-1e12,close:99,previousClose:100}]);
  near(r.buyPct,30);near(r.sellPct,40);near(r.netPct,-10);near(r.indexPct,-1);
  near(r.buyPct-r.sellPct,r.netPct);
});
test('zero-net is valid while zero/missing turnover and malformed amounts stay unknown',()=>{
  assert.equal(turnoverRatio(0,10),0);
  for(const amount of [null,undefined,NaN,Infinity,'5',true,-1])assert.equal(turnoverRatio(amount,100),null);
  for(const turnover of [0,-1,null,undefined,NaN,Infinity,'100'])assert.equal(turnoverRatio(10,turnover),null);
  assert.equal(turnoverRatio(-10,100,{signed:true}),-10);
  assert.equal(percent(null),'—');assert.equal(percent(0),'0.00%');assert.equal(percent(-.00001),'0.00%');
});
test('one-day index change uses source previous close even with missing intervening records',()=>{
  const rows=foreignImpactRows([{date:'2026-12-18',close:100,previousClose:101},{date:'2026-12-22',close:110,previousClose:108},{date:'2026-12-23',close:111}]);
  near(rows[1].indexPct,(110/108-1)*100);assert.equal(rows[2].indexPct,null);
  assert.equal(periodRows(rows,'7D')[0].indexPct,rows[0].indexPct);
  assert.equal(foreignImpactRows([{close:0,previousClose:100}])[0].indexPct,null);
});
test('group returns are daily arithmetic means of matched days, exclude flat and missing flows',()=>{
  const s=impactSummary([{netPct:2,indexPct:1},{netPct:4,indexPct:-3},{netPct:-2,indexPct:2},{netPct:-1,indexPct:0},{netPct:0,indexPct:99},{netPct:null,indexPct:5},{netPct:1,indexPct:null}]);
  assert.equal(s.count,5);assert.equal(s.missing,2);assert.equal(s.buy.count,2);assert.equal(s.buy.average,-1);assert.equal(s.buy.upPct,50);assert.equal(s.sell.average,1);assert.equal(s.sell.upPct,50);assert.equal(s.neutral.count,1);
});
test('Pearson correlation handles inverse, same, constant and unavailable series',()=>{
  near(impactSummary([{netPct:-1,indexPct:3},{netPct:0,indexPct:2},{netPct:1,indexPct:1}]).correlation,-1);
  near(impactSummary([{netPct:1,indexPct:3},{netPct:2,indexPct:5},{netPct:3,indexPct:7}]).correlation,1);
  for(const rows of [[],[{netPct:1,indexPct:2}],[{netPct:1,indexPct:2},{netPct:1,indexPct:3}],[{netPct:1,indexPct:2},{netPct:2,indexPct:2}]])assert.equal(impactSummary(rows).correlation,null);
  assert.equal(impactSummary([]).buy.average,null);
});
