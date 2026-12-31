import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const clean=s=>stripTypeScriptTypes(s.replace(/^import\s+[\s\S]*?\sfrom\s+['"][^'"]+['"]\s*;\n/gm,'').replace(/^export\s+/gm,''),{mode:'transform'});
let scope={id:123,login:'demo',epoch:1},accountListener;let now=1000;let timers=[];
const ctx={Date:{now:()=>now},URL,Number,getAccountScope:async()=>scope,isAccountCurrent:s=>s===scope,subscribeAccountScope:f=>{accountListener=f;return()=>{};},setTimeout:f=>{timers.push(f);return f;},clearTimeout:()=>{},workspaceFilesTransport:options=>options};
vm.runInNewContext(clean(read('apps/mobile/src/services/workspace-file-capability.ts'))+'\nthis.api={acceptHostFilePairing,currentFileCapability,revokeFileCapability};',ctx);
const {acceptHostFilePairing,currentFileCapability}=ctx.api;
const sid='abcdef0123456789',origin='https://fixture.invalid',valid={ownerId:123,sessionId:sid,hostType:'user-authorized-development',scope:'workspace-files',origin,endpoint:origin+'/api/dev/sessions/'+sid+'/files',token:'ahf_'+'A'.repeat(43),expiresAt:now+300000};
assert.equal(currentFileCapability(sid),null);
for(const invalid of [{...valid,ownerId:456},{...valid,sessionId:'fedcba9876543210'},{...valid,hostType:'github-actions'},{...valid,token:'github_pat_fixture'},{...valid,endpoint:'https://wrong.invalid/api/dev/sessions/'+sid+'/files'},{...valid,expiresAt:now+300001}]){
 assert.equal(await acceptHostFilePairing(sid,'proof',async()=>invalid),false);
}
assert.equal(await acceptHostFilePairing(sid,'proof',async(proof,expected)=>{assert.equal(expected.ownerId,123);assert.equal(expected.sessionId,sid);return valid;}),true);
const transport=currentFileCapability(sid);assert.ok(transport);assert.equal(await transport.getCredential(),valid.token);assert.ok(transport.isCurrent());
scope={id:456,login:'new',epoch:2};accountListener(scope);assert.equal(currentFileCapability(sid),null);assert.equal(await transport.getCredential(),null);
scope={id:123,login:'demo',epoch:3};assert.equal(await acceptHostFilePairing(sid,'proof',async()=>valid),true);now=valid.expiresAt;assert.equal(currentFileCapability(sid),null);
const route=read('apps/mobile/app/files/[sessionId].tsx');assert.ok(route.includes('currentFileCapability(sid)===transport'));assert.ok(route.includes('GitHub Actions sessions do not provide this feature'));assert.ok(!route.includes('getPat('));
console.log('PASS memory-only owner/session/origin/scope/expiry and no-grant route source gates');
