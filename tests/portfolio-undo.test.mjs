import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPortfolioUndo } from '../js/portfolio-undo.js';
import { createPortfolioScope } from '../js/portfolio-session.js';
const deferred=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve};};
class Element {
  children=[];style={};dataset={};textContent='';
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  setAttribute(){}
}
const flatten=el=>[el,...el.children.flatMap(flatten)];
function fixture(repository,onRestore=async()=>{}) {
  globalThis.document={createElement:()=>new Element()};
  const root=new Element(),scope=createPortfolioScope();scope.setUser('A');
  const undo=createPortfolioUndo({root,scope,repository,getRevision:()=>scope.user+'-revision',onRestore});
  return {root,scope,undo,buttons:()=>flatten(root).filter(x=>x.dataset.undoId)};
}
const row={id:'deleted-A',kind:'asset',platform_name:'A-only',item_name:'asset',deleted_at:'2026-12-02T00:00:00Z'};
test('late deletion history after A→B cannot reveal A history',async()=>{
 const wait=deferred(),x=fixture({deletions:u=>u==='A'?wait.promise:Promise.resolve([])});
 const pending=x.undo.load();x.scope.setUser('B');x.undo.reset();await x.undo.load();wait.resolve([row]);await pending;
 assert.equal(x.buttons().length,0);assert.equal(flatten(x.root).some(e=>e.textContent.includes('A-only')),false);
});
test('late restore result after account switch cannot refresh the new account',async()=>{
 const wait=deferred(),calls=[],refresh=[];
 const x=fixture({deletions:async()=>[row],restore:(...args)=>{calls.push(args);return wait.promise;}},async()=>refresh.push(x.scope.user));
 await x.undo.load();const pending=x.buttons()[0].onclick();x.scope.setUser('B');x.undo.reset();wait.resolve();await pending;
 assert.deepEqual(calls,[['A','deleted-A','A-revision']]);assert.deepEqual(refresh,[]);assert.equal(x.root.children.length,0);
});
test('concurrent list refresh does not swallow a successful same-account restore',async()=>{
 const wait=deferred(),refresh=[];const x=fixture({deletions:async()=>[row],restore:()=>wait.promise},async()=>refresh.push('done'));
 await x.undo.load();const pending=x.buttons()[0].onclick();await x.undo.load();wait.resolve();await pending;
 assert.deepEqual(refresh,['done']);assert.equal(x.buttons().length,0);
});
test('restore conflict preserves recovery entry and allows retry without duplicate in-flight writes',async()=>{
 const wait=deferred();let calls=0;
 const x=fixture({deletions:async()=>[row],restore:async()=>{calls++;await wait.promise;throw Error('conflict');}});
 await x.undo.load();const click=x.buttons()[0].onclick;const pending=click();await click();assert.equal(calls,1);wait.resolve();await pending;
 assert.equal(x.buttons().length,1);assert.equal(x.buttons()[0].disabled,false);assert.ok(flatten(x.root).some(x=>x.textContent==='conflict'));
});
