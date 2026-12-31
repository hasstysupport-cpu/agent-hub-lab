import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const req=createRequire(import.meta.url),ts=req('typescript');
const source=fs.readFileSync(new URL('../apps/mobile/src/services/launch-session-core.ts',import.meta.url),'utf8');
const module={exports:{}};
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
new Function('module','exports',outputText)(module,module.exports);
const {exactGatewayRunId,verifiedStoredRunId,launchDispatchOnce}=module.exports;

test('only exact authenticated repo and safe positive run ID; reject heuristic/legacy provenance',()=>{
  assert.equal(exactGatewayRunId({repo:'Owner/Repo',run_id:101},'owner/repo'),101);
  for(const data of [{repo:'owner/other',run_id:101},{repo:'owner/repo',run_id:'101'},{repo:'owner/repo',run_id:0},{repo:'owner/repo',run_id:1.1},{run_id:101},null]) {
    assert.equal(exactGatewayRunId(data,'owner/repo'),undefined);
  }
  assert.equal(verifiedStoredRunId({runId:101}),undefined);
  assert.equal(verifiedStoredRunId({runId:101,runIdSource:'gateway'}),101);
});
function fixture(overrides={}){
 const calls=[];let state,live=true;
 const deps={
   persist:async next=>{calls.push('persist:'+next);state=next;},
   saveCredential:async()=>{calls.push('credential');},
   canContinue:()=>live,
   dispatch:async()=>{calls.push('dispatch');},
   ...overrides,
 };
 return {deps,calls,state:()=>state,stop:()=>{live=false;}};
}
test('persist non-secret SID and dispatching state BEFORE one dispatch, then confirmed result',async()=>{
 const f=fixture();const result=await launchDispatchOnce(f.deps);
 assert.deepEqual(f.calls,['persist:prepared','credential','persist:dispatching','dispatch','persist:dispatched']);
 assert.deepEqual(result,{state:'dispatched',durable:true});
});
test('failed strict prepare persistence never dispatches',async()=>{
 const f=fixture({persist:async()=>{throw Error('disk full')}});
 await assert.rejects(launchDispatchOnce(f.deps),/disk full/);
 assert.equal(f.calls.includes('dispatch'),false);
});
test('failed credential write leaves explicit no-dispatch record',async()=>{
 const f=fixture({saveCredential:async()=>{throw Error('secure store')}});await assert.rejects(launchDispatchOnce(f.deps));
 assert.equal(f.state(),'not_dispatched');assert.equal(f.calls.includes('dispatch'),false);
});
test('selection change after create still saves record, never dispatches',async()=>{
 const f=fixture();f.stop();const result=await launchDispatchOnce(f.deps);
 assert.equal(result.state,'not_dispatched');assert.deepEqual(f.calls,['persist:prepared','credential','persist:not_dispatched']);
});
test('scope changes while dispatching record is written: do not send request',async()=>{
 const f=fixture();
 const old=f.deps.persist;
 f.deps.persist=async next=>{await old(next);if(next==='dispatching')f.stop()};
 const result=await launchDispatchOnce(f.deps);
 assert.equal(result.state,'not_dispatched');assert.equal(f.calls.includes('dispatch'),false);
});
test('ambiguous timeout persists uncertain once; never auto retry',async()=>{
 const f=fixture(); f.deps.dispatch=async()=>{f.calls.push('dispatch');throw Error('timeout')};
 const result=await launchDispatchOnce(f.deps);
 assert.deepEqual(result,{state:'uncertain',durable:true});assert.equal(f.calls.filter(x=>x==='dispatch').length,1);
});
test('result persistence failure leaves durable dispatching recovery record; no second dispatch',async()=>{
 const f=fixture();const old=f.deps.persist;
 f.deps.persist=async next=>{if(next==='dispatched')throw Error('disk failed');await old(next)};
 const result=await launchDispatchOnce(f.deps);
 assert.deepEqual(result,{state:'dispatched',durable:false});
 assert.equal(f.state(),'dispatching');assert.equal(f.calls.filter(x=>x==='dispatch').length,1);
});
