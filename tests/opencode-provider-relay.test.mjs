import test from 'node:test';
import assert from 'node:assert/strict';
import {relayWebStream,relayWebRequest,WEB_UI_LIMIT,WEB_PROVIDER_LIMIT,RELAY_CHUNK_CHARS,webResponseLimit} from '../runner/bridge/web-ui.mjs';
const path='/provider?directory=%2Fhome%2Frunner%2Fwork%2Ffixture%2Ffixture';
const size=9_151_103, data=Buffer.alloc(size, 97);
function fake(size){return async()=>new Response(Buffer.alloc(size,97),{headers:{'content-type':'application/json'}})}
test('exact GET provider catalog can exceed old cap but all other methods and paths stay capped',()=>{
 assert.equal(webResponseLimit('GET',path),WEB_PROVIDER_LIMIT);
 for(const [method,p] of [['POST',path],['GET','/provider/auth'],['GET','/another?path=/provider'],['GET','/assets/file.js']])assert.equal(webResponseLimit(method,p),WEB_UI_LIMIT);
});
test('9.15MB catalogue preserves every byte and bounded frame size over actual relay code',async()=>{
 let head,end=false,error;const parts=[];
 await relayWebStream({port:4096,path,method:'GET'},e=>{
  if(e.type==='head')head=e.status;
  else if(e.type==='chunk'){assert.ok(e.data.length<=RELAY_CHUNK_CHARS);parts.push(Buffer.from(e.data,'base64'));}
  else if(e.type==='end')end=true;else error=e;
 },fake(size));
 assert.equal(head,200);assert.equal(end,true);assert.equal(error,undefined);assert.deepEqual(Buffer.concat(parts),data);
});
test('same oversized non-provider response and >16MiB provider still rejected',async()=>{
 for(const [p,n] of [['/assets/file.js',size],[path,WEB_PROVIDER_LIMIT+1]]){
  let result;await relayWebStream({port:4096,path:p,method:'GET'},e=>{if(e.type==='error'||e.type==='result')result=e},fake(n));
  assert.equal(result.status,502);
  const buffered=await relayWebRequest({port:4096,path:p,method:'GET'},fake(n));
  assert.equal(buffered.status,502);
 }
});
