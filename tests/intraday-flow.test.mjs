import test from 'node:test';
import assert from 'node:assert/strict';
import {visibleInvestorTotal,intradayPoints} from '../js/intraday-flow.js';

test('four-investor total sums signed raw amounts without rounding',()=>{
 assert.equal(visibleInvestorTotal({foreign:-5638,individual:-177,institution:869,otherCorporation:4946}),0);
 assert.ok(Math.abs(visibleInvestorTotal({foreign:-740,individual:1365,institution:-616,otherCorporation:-8.99})-0.01)<1e-10);
 assert.equal(visibleInvestorTotal({foreign:0,individual:0,institution:0,otherCorporation:0}),0);
 assert.equal(visibleInvestorTotal({foreign:0.125,individual:-0.25,institution:1.5,otherCorporation:-1}),0.375);
});

test('a missing or invalid investor amount cannot become a partial total',()=>{
 for(const value of [null,undefined,NaN,Infinity,'100']){
  for(const key of ['foreign','individual','institution','otherCorporation']){
   assert.equal(visibleInvestorTotal({foreign:1,individual:2,institution:3,otherCorporation:4,[key]:value}),null);
  }
 }
 assert.equal(visibleInvestorTotal(undefined),null);
});

test('intraday total preserves gaps, session endpoints and actual observed times',()=>{
 const rows=[
  {time:'15:30',foreign:1,individual:2,institution:3,otherCorporation:4},
  {time:'09:16',foreign:-3,individual:null,institution:1,otherCorporation:2},
  {time:'09:00',foreign:0,individual:0,institution:0,otherCorporation:0},
  {time:'08:59',foreign:1,individual:1,institution:1},
  {time:'15:31',foreign:1,individual:1,institution:1},
  {time:'bad',foreign:1,individual:1,institution:1},
 ];
 const before=structuredClone(rows);
 assert.deepEqual(intradayPoints(rows,'total'),[{x:540,y:0},{x:556,y:null},{x:930,y:10}]);
 assert.deepEqual(intradayPoints(rows.slice(1),'total'),[{x:540,y:0},{x:556,y:null}]);
 assert.deepEqual(intradayPoints(rows,'individual'),[{x:540,y:0},{x:556,y:null},{x:930,y:2}]);
 assert.deepEqual(rows,before);
});

test('legacy rows without collected corporations remain unknown, never derived by negating the other groups',()=>{
 assert.equal(visibleInvestorTotal({foreign:-2,individual:1,institution:4}),null);
 assert.deepEqual(intradayPoints([{time:'10:00',foreign:-2,individual:1,institution:4}],'otherCorporation'),[{x:600,y:null}]);
});


test('visible-group total handles every legend selection and does not include the total itself',()=>{
 const keys=['foreign','individual','institution','otherCorporation'];
 const row={foreign:-100,individual:35,institution:15,otherCorporation:50,total:999};
 for(let mask=0;mask<16;mask++){
  const selected=keys.filter((_,i)=>mask&(1<<i));
  const expected=selected.length?selected.reduce((sum,k)=>sum+row[k],0):null;
  assert.equal(visibleInvestorTotal(row,selected),expected);
  assert.equal(visibleInvestorTotal(row,[...selected,'total']),expected);
 }
 assert.equal(visibleInvestorTotal(row,['foreign','foreign']),-100);
});

test('hidden missing groups do not erase a valid selected sum or historical line',()=>{
 const row={time:'10:00',foreign:-100,individual:35,institution:15};
 assert.equal(visibleInvestorTotal(row,['foreign','institution']),-85);
 assert.equal(visibleInvestorTotal(row,['foreign','otherCorporation']),null);
 assert.deepEqual(intradayPoints([row],'total',['foreign','institution']),[{x:600,y:-85}]);
 assert.deepEqual(intradayPoints([row],'total',[]),[{x:600,y:null}]);
 assert.deepEqual(intradayPoints([row],'foreign',[]),[{x:600,y:-100}]);
});
