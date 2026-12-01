import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPortfolioController} from '../js/portfolio-controller.js';
import {createPortfolioRepository} from '../js/portfolio-repository.js';
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const data=owner=>({assets:[{id:owner,user_id:owner,asset_class:'stock',quantity:2,currency:'USD'}],cryptoEntries:[],platformBalances:{},cryptoTotalSource:'assets',revision:owner});
const quotes=()=>({fx:1000,fxValid:true,prices:{A:10,B:20},cryptoPrices:{},priceErrors:new Set(),cryptoPriceErrors:new Set()});
function setup(load,marketLoad=async()=>quotes()){
 const writes=[],states=[],histories=[],errors=[];
 const controller=createPortfolioController({repository:{load,saveSnapshot:async(...args)=>writes.push(args),history:async user=>[user]},market:{load:marketLoad},onState:s=>states.push(s.user),onHistory:h=>histories.push(h),onError:e=>errors.push(e)});
 return {controller,writes,states,histories,errors};
}
test('late previous-account read cannot publish state or create a snapshot under the new account',async()=>{
 const wait=deferred(),x=setup(user=>user==='A'?wait.promise:Promise.resolve(data(user)));
 x.controller.setUser('A');const old=x.controller.reload();x.controller.setUser('B');await x.controller.reload();wait.resolve(data('A'));await old;
 assert.deepEqual(x.states,['B']);assert.deepEqual(x.writes.map(x=>x[0]),['B']);assert.equal(x.writes[0][3].total_value_krw,40000);
});
test('late quotes after logout cannot save or render holdings',async()=>{
 const wait=deferred(),x=setup(async user=>data(user),()=>wait.promise);
 x.controller.setUser('A');const old=x.controller.reload();await Promise.resolve();x.controller.setUser(null);wait.resolve(quotes());await old;
 assert.deepEqual(x.states,[]);assert.deepEqual(x.writes,[]);
});
test('newer refresh wins even for the same account',async()=>{
 const wait=deferred();let n=0;const x=setup(()=>++n===1?wait.promise:Promise.resolve(data('A')));
 x.controller.setUser('A');const old=x.controller.reload();await x.controller.reload();wait.resolve(data('A'));await old;
 assert.deepEqual(x.states,['A']);assert.equal(x.writes.length,1);
});
test('incomplete quotes never save a zero-valued replacement',async()=>{
 const x=setup(async()=>data('A'),async()=>({...quotes(),priceErrors:new Set(['A'])}));x.controller.setUser('A');await x.controller.reload();assert.equal(x.writes.length,0);
});
test('failed history read preserves the previously displayed history',async()=>{
 const shown=[],errors=[];let fail=false;
 const c=createPortfolioController({repository:{load:async()=>data('A'),saveSnapshot:async()=>{},history:async()=>{if(fail)throw Error('offline');return ['previous'];}},market:{load:async()=>quotes()},onHistory:rows=>shown.push(rows),onError:(e,kind)=>errors.push(kind)});
 c.setUser('A');await c.reload();fail=true;await c.reload();assert.deepEqual(shown,[['previous']]);assert.deepEqual(errors,['history']);
});
test('editing requires both account and original row revision; no match is a conflict',async()=>{
 const filters=[];const query={update(){return this;},eq(k,v){filters.push([k,v]);return this;},select(){return this;},async single(){return {data:null,error:{code:'PGRST116'}};}};
 await assert.rejects(createPortfolioRepository({from:()=>query}).update('portfolio_assets','A',{id:'holding',updated_at:'old'},{quantity:1}),/다른 창/);
 assert.deepEqual(filters,[['id','holding'],['user_id','A'],['updated_at','old']]);
});

test('empty account reads history without creating a zero snapshot',async()=>{
 const x=setup(async()=>({...data('A'),assets:[],cryptoEntries:[]}));x.controller.setUser('A');await x.controller.reload();assert.equal(x.writes.length,0);assert.deepEqual(x.histories,[['A']]);
});
