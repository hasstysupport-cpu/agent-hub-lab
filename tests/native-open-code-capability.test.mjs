import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
const hook=registerHooks({resolve(specifier,context,next){return next(specifier==='./native-open-code-link'?specifier+'.ts':specifier,context)}});
const {requestNativeOpenCode}=await import('../apps/mobile/src/services/native-open-code-capability.ts');
hook.deregister();
const gateway='https://gateway.example',origin='https://owned-session.example',sid='a'.repeat(32),host_id='b'.repeat(24),owner_id=42,credential='synthetic-session-credential';
const enrollment={schema:1,status:'ready',kind:'opencode-native-host',agent:'opencode',provider:'authorized-development-host',isolation:'dedicated-session-origin',owner_id,session_id:sid,host_id,origin};
const grant={lease_expires_at:Date.now()+3600000,schema:1,kind:'opencode-native-link',owner_id,session_id:sid,host_id,expires_at:Date.now()+60000,url:origin+'/auth/connect/'+'x'.repeat(43)};
const endpoint=gateway+'/api/sessions/'+sid+'/native-web',healthEndpoint=gateway+'/health';
const health={ok:true,service:'agent-hub-gateway',version:1,isolated_web_preview:true,native_web:true};
const fakeResponse=(status,body,extras={})=>({status,ok:status>=200&&status<300,redirected:false,url:endpoint,text:async()=>JSON.stringify(body),...extras});
function scenario({responses,feature=fakeResponse(200,health,{url:healthEndpoint}),current=()=>true,controller=new AbortController()}){
 const calls=[];const fetcher=async(url,init)=>{calls.push({url,init});if(url===healthEndpoint)return feature;const next=responses.shift();if(typeof next==='function')return next();if(!next)throw Error('unexpected request');if(next instanceof Error)throw next;return next};
 return {calls,run:()=>requestNativeOpenCode(gateway,sid,owner_id,credential,{signal:controller.signal,isCurrent:current},fetcher)};
}
test('automatic discovery and exact host issuance: one-use source no gateway credential',async()=>{
 const s=scenario({responses:[fakeResponse(200,enrollment),fakeResponse(200,grant)]});const r=await s.run();
 assert.deepEqual(r,{status:'ready',source:{kind:'opencode-native',sid,url:grant.url,origin},expiresAt:grant.lease_expires_at,bootstrapExpiresAt:grant.expires_at});assert.equal(s.calls.length,3);
 assert.equal(s.calls[0].url,healthEndpoint);assert.equal(s.calls[0].init.headers.Authorization,undefined);
 for(const call of s.calls.slice(1)){assert.equal(call.url,endpoint);assert.equal(call.init.headers.Authorization,'Bearer '+credential);assert.equal(call.init.redirect,'error');assert.equal(call.init.cache,'no-store');}
 assert.equal(s.calls[1].init.method,'GET');assert.equal(s.calls[2].init.method,'POST');assert.deepEqual(JSON.parse(s.calls[2].init.body),{schema:1,kind:'opencode-native-link',host_id});
 assert.ok(!JSON.stringify(r.source).includes(credential));
});
test('only authoritative legacy health permits fallback; advertised native host failure never absent',async()=>{
 for(const value of [undefined,false]){const s=scenario({responses:[],feature:fakeResponse(200,{...health,native_web:value},{url:healthEndpoint})});assert.equal((await s.run()).status,'absent');assert.equal(s.calls.length,1);}
 const malformed=scenario({responses:[],feature:fakeResponse(200,{ok:true},{url:healthEndpoint})});assert.equal((await malformed.run()).status,'response');
 for(const [responses,status] of [
  [[fakeResponse(404,{})],'response'],[[fakeResponse(401,{})],'authorization'],[[fakeResponse(503,{})],'waiting'],[[fakeResponse(502,{})],'network'],[[new Error('GET dropped')],'network'],[[fakeResponse(200,{})],'response'],
  [[fakeResponse(200,enrollment),fakeResponse(404,{})],'response'],[[fakeResponse(200,enrollment),new Error('network')],'response'],
  [[fakeResponse(200,enrollment),fakeResponse(403,{})],'authorization'],
  [[fakeResponse(200,enrollment),fakeResponse(503,{})],'response'],
 ])assert.equal((await scenario({responses}).run()).status,status);
});
test('wrong owner/session/host, shared origin, untrusted host/agent, malformed grant cannot open',async()=>{
 for(const patch of [{owner_id:43},{session_id:'c'.repeat(32)},{origin:gateway},{provider:'github-actions'},{isolation:'shared-origin'},{agent:'claude'},{origin:'http://owned.example'},{origin:origin+'/path'}]){
  const s=scenario({responses:[fakeResponse(200,{...enrollment,...patch})]});assert.equal((await s.run()).status,'response');assert.equal(s.calls.length,2);
 }
 for(const patch of [{host_id:'d'.repeat(24)},{url:'https://evil.example/auth/connect/'+'x'.repeat(43)},{url:grant.url+'?token=leak'},{expires_at:Date.now()-1},{lease_expires_at:undefined},{lease_expires_at:Date.now()+7*60*60_000},{lease_expires_at:Date.now()+1000}]){
  assert.equal((await scenario({responses:[fakeResponse(200,enrollment),fakeResponse(200,{...grant,...patch})]}).run()).status,'response');
 }
});
test('stale account or canceled operation never issues or opens; redirects denied',async()=>{
 let current=true;
 const s=scenario({current:()=>current,responses:[()=>{current=false;return fakeResponse(200,enrollment);}]});assert.equal((await s.run()).status,'authorization');assert.equal(s.calls.length,2);
 const controller=new AbortController(),x=scenario({controller,responses:[fakeResponse(200,enrollment),()=>{controller.abort();return fakeResponse(200,grant)}]});assert.equal((await x.run()).status,'authorization');
 assert.equal((await scenario({responses:[fakeResponse(200,enrollment,{redirected:true,url:'https://evil.example'})]}).run()).status,'authorization');
});
test('existing Web route directly calls gateway issuer; native branch mounts fresh profile without credential header',()=>{
 const route=readFileSync(new URL('../apps/mobile/app/web-ui/[sessionId].tsx',import.meta.url),'utf8');
 const java=readFileSync(new URL('../apps/mobile/plugins/native/AgentHubPreviewPackage.java',import.meta.url),'utf8');
 assert.match(route,/requestNativeOpenCode\(gateway,sid,scope.id,token,current\)/);assert.match(route,/direct.status==='absent'&&webAccess==='opencode'/);assert.match(route,/webAccess==='unavailable'/);
 assert.match(route,/subscribeAccountScope/);assert.match(route,/key=\{\x60\$\{sid\}:\$\{attempt\}\x60\}/);
 assert.match(java,/WebViewCompat.setProfile\(web,profile\)/);assert.match(java,/if\(direct\)\{web.loadUrl\(url\);\}/);
 assert.match(java,/pairRequestUsed.compareAndSet\(false,true\)/);assert.match(java,/if\(direct\)return !pairRoute\(u\)/);
 assert.match(java,/handler.cancel\(\)/);assert.match(java,/clearOwnedProfile\(owned,name\)/);assert.match(java,/sameOrigin\(u\)/);
});
test('exact native document-start readiness observer ignores unauthenticated API and requires actual pairing/API responses',async()=>{
 const vm=await import('node:vm');
 const java=readFileSync(new URL('../apps/mobile/plugins/native/AgentHubPreviewPackage.java',import.meta.url),'utf8');
 const path=new URL(grant.url).pathname;
 function observer(){
  const expr=java.split('String script=')[1].split('WebViewCompat.addDocumentStartJavaScript')[0].trim().replace(/;\s*$/,'');
  const script=vm.runInNewContext(expr,{pairPath:path});
  const win={};win.top=win;win.fetch=async x=>x;const context={window:win,URL,location:{origin}};
  vm.runInNewContext(script,context);return win;
 }
 const fresh=observer();await fresh.fetch({url:origin+'/api/info',ok:false,status:401});assert.equal(fresh.__agentHubNativeReady,0);
 await fresh.fetch({url:origin+path,ok:true,status:200});assert.equal(fresh.__agentHubNativeReady,0);
 await fresh.fetch({url:'https://foreign.example/api/info',ok:true,status:200});assert.equal(fresh.__agentHubNativeReady,0);
 await fresh.fetch({url:origin+'/api/info',ok:true,status:200});assert.equal(fresh.__agentHubNativeReady,2);
 const replay=observer();await replay.fetch({url:origin+path,ok:false,status:401});await replay.fetch({url:origin+'/api/info',ok:false,status:401});assert.equal(replay.__agentHubNativeReady,-1);
});
