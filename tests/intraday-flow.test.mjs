import test from 'node:test';
import assert from 'node:assert/strict';
import {threeInvestorTotal,intradayPoints} from '../js/intraday-flow.js';

test('three-investor total sums signed raw amounts without rounding',()=>{
 assert.equal(threeInvestorTotal({foreign:-5638,individual:-177,institution:869}),-4946);
 assert.equal(threeInvestorTotal({foreign:-740,individual:1365,institution:-616}),9);
 assert.equal(threeInvestorTotal({foreign:0,individual:0,institution:0}),0);
 assert.equal(threeInvestorTotal({foreign:0.125,individual:-0.25,institution:1.5}),1.375);
});

test('a missing or invalid investor amount cannot become a partial total',()=>{
 for(const value of [null,undefined,NaN,Infinity,'100']){
  for(const key of ['foreign','individual','institution']){
   assert.equal(threeInvestorTotal({foreign:1,individual:2,institution:3,[key]:value}),null);
  }
 }
 assert.equal(threeInvestorTotal(undefined),null);
});

test('intraday total preserves gaps, session endpoints and actual observed times',()=>{
 const rows=[
  {time:'15:30',foreign:1,individual:2,institution:3},
  {time:'09:16',foreign:-3,individual:null,institution:1},
  {time:'09:00',foreign:0,individual:0,institution:0},
  {time:'08:59',foreign:1,individual:1,institution:1},
  {time:'15:31',foreign:1,individual:1,institution:1},
  {time:'bad',foreign:1,individual:1,institution:1},
 ];
 const before=structuredClone(rows);
 assert.deepEqual(intradayPoints(rows,'total'),[{x:540,y:0},{x:556,y:null},{x:930,y:6}]);
 assert.deepEqual(intradayPoints(rows.slice(1),'total'),[{x:540,y:0},{x:556,y:null}]);
 assert.deepEqual(intradayPoints(rows,'individual'),[{x:540,y:0},{x:556,y:null},{x:930,y:2}]);
 assert.deepEqual(rows,before);
});
