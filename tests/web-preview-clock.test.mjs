import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
// Node >=22 native TypeScript stripping; no React Native mock needed for the pure validator.
const {parsePreviewCapability}=await import('../apps/mobile/src/services/preview-capability.ts');
const server=Date.parse('Thu, 31 Dec 2026 10:25:00 GMT'),sid='a'.repeat(32),client='client-credential',viewer='a'.repeat(40)+'.'+'b'.repeat(43);
const date=new Date(server).toUTCString();
const valid={schema:1,session_id:sid,provider:'opencode',status:'ready',version:'1.19.6',expires_at:server+900000,viewer_token:viewer};
test('a fresh gateway token succeeds even when handset is slow or fast',()=>{
 for(const skew of [-3_600_000,-5000,-1000,0,1000,5000,3600000]){
  const phone=server+skew;
  const result=parsePreviewCapability(valid,sid,client,date,phone);
  assert.equal(result.status,'ready');
  assert.equal(result.expiresAt-phone,898000);
 }
 // Reproduce the obsolete client-side rejection from 1.0.6.
 assert.ok(valid.expires_at>server-5000+15*60_000);
});
test('shorter gateway expiry remains shorter',()=>{
 const r=parsePreviewCapability({...valid,expires_at:server+30000},sid,client,date,server+5000);
 assert.equal(r.status,'ready');assert.equal(r.expiresAt-(server+5000),28000);
});
test('reject malformed, wrong scope, reused client credential, expired, and excessive TTL',()=>{
 for(const body of [null,{}, {...valid,session_id:'b'.repeat(32)}, {...valid,viewer_token:client}, {...valid,version:'garbage'}, {...valid,viewer_token:'x'.repeat(40)}])assert.equal(parsePreviewCapability(body,sid,client,date,server).status,'response');
 assert.equal(parsePreviewCapability({...valid,expires_at:server-1},sid,client,date,server).status,'authorization');
 assert.equal(parsePreviewCapability({...valid,expires_at:server+910000},sid,client,date,server).status,'clock');
 assert.equal(parsePreviewCapability(valid,sid,client,null,server-5000).status,'clock');
 assert.equal(parsePreviewCapability(valid,sid,client,null,server).status,'ready');
});
