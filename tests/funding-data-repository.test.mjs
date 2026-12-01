import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFundingDataRepository} from '../js/funding-data-repository.js';
const file='a'.repeat(64)+'.json';
test('initial data does not fetch history; concurrent selection shares one immutable request',async()=>{
 const calls=[],rows=[{fundingTime:1,fundingRate:0.1}];
 const repo=createFundingDataRepository(async(url,options)=>{calls.push({url,cache:options.cache});return {ok:true,json:async()=>url.includes('summary')?{schemaVersion:2,meta:{windows:{'7D':7}},pairs:{p:{key:'p',windows:{},history:{file}}}}:{schemaVersion:1,key:'p',rows}};});
 const data=await repo.load();assert.equal(calls.length,1);assert.deepEqual(data.pairs.p.rows,[]);
 await Promise.all([repo.history(data.pairs.p),repo.history(data.pairs.p)]);assert.equal(calls.length,2);assert.equal(calls[1].cache,'force-cache');assert.deepEqual(data.pairs.p.rows,rows);
});
test('failed history can retry and never becomes a successful empty history',async()=>{
 let fail=true;const pair={key:'p',rows:[],history:{file}};
 const repo=createFundingDataRepository(async()=>({ok:!fail,status:503,json:async()=>({schemaVersion:1,key:'p',rows:[]})}));
 await assert.rejects(repo.history(pair),/503/);assert.notEqual(pair.historyLoaded,true);fail=false;await repo.history(pair);assert.equal(pair.historyLoaded,true);
});
