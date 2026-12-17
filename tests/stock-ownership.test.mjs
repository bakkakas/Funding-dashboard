import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {canonicalStock,researchTarget,researchHref} from '../js/asset-identity.js';
import {validateOwnership,loadOwnership,renderOwnership} from '../js/stock-ownership.js';
const data=JSON.parse(await readFile(new URL('../data/ownership/stock-ant.json',import.meta.url)));

test('ANT stock and ANT.O share the Anthropic issuer; Aragon ANT does not',()=>{
 const issuer=canonicalStock('ANT');
 assert.equal(issuer.code,'ANT.O');assert.equal(issuer.id,'stock-ant');
 assert.equal(canonicalStock('NAVER:ANT.O').id,issuer.id);
 assert.match(issuer.primaryListing,/Class A/);assert.match(issuer.quoteNote,/토큰이나 무기한 선물/);
 assert.equal(issuer.archiveAvailable,false);assert.equal(issuer.ownershipAvailable,true);
 const target=researchTarget({asset_class:'stock',quote_symbol:'NAVER:ANT.O'});
 assert.match(researchHref(target),/asset=stock-ant&stock=ANT.O/);
 assert.equal(researchTarget({asset_class:'crypto',symbol:'ANT',quote_symbol:'CG:aragon'}).id,'coin-aragon');
});
test('prospectus denominators stay distinct from votes and current ownership',()=>{
 validateOwnership(data,'stock-ant');
 const capitalShares=7583103996+5636538278;
 for(const holder of data.strategicHolders){
  assert.equal(Number((holder.shares/capitalShares*100).toFixed(1)),holder.capitalPercent);
  assert.equal(holder.shareClass,'N');
 }
 assert.equal(data.founders.length,7);
 assert.equal(data.founders[0].beneficialShares,237259602); // separate from voting proxies
 assert.equal(data.founders[0].classAPercent,3.1);
 assert.equal(data.founders[0].capitalPercent,undefined);
 assert.match(data.basis,/미행사/);assert.match(data.notice,/현재 실시간 지분율이 아닙니다/);
 const html=renderOwnership(data);
 assert.match(html,/Class A 내 비율/);assert.match(html,/50\.1%라는 뜻이 아닙니다/);
 assert.match(html,/공시 기준 2026-11-18/);assert.match(html,/수동 갱신/);
});
test('ownership fetch failures and mismatched identity cannot become a zero or another issuer',async()=>{
 assert.equal(await loadOwnership(canonicalStock('AMZN'),()=>{throw Error('Must not fetch');}),null);
 const issuer=canonicalStock('ANT');
 assert.deepEqual(await loadOwnership(issuer,async()=>({ok:false})),{unavailable:true});
 assert.deepEqual(await loadOwnership(issuer,async()=>({ok:true,json:async()=>({...data,issuerId:'stock-amzn'})})),{unavailable:true});
 const missing=structuredClone(data);missing.strategicHolders[0].capitalPercent=null;
 assert.match(renderOwnership(validateOwnership(missing,'stock-ant')),/미공개/);
 const invalid=structuredClone(data);invalid.founders[0].classAPercent=-1;
 assert.throws(()=>validateOwnership(invalid,'stock-ant'));
});
test('ownership source content is text, not executable HTML',()=>{
 const malicious=structuredClone(data);malicious.founders[0].name='<img src=x onerror=alert(1)>';
 assert.ok(!renderOwnership(malicious).includes('<img src=x'));
 malicious.sources[0].url='javascript:alert(1)';
 assert.throws(()=>validateOwnership(malicious,'stock-ant'));
});
