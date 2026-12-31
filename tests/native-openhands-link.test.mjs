import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeNativeOpenHandsLink,createNativeOpenHandsLaunch} from '../apps/mobile/src/services/native-openhands-link.ts';
const now=Date.UTC(2026,11,31);
const host={provider:'authorized-development-host',ownerId:42,sessionId:'a'.repeat(24),hostId:'f'.repeat(24),origin:'https://canvas.fixture.example',agentId:'openhands',canvasVersion:'1.60.0',isolation:'single-session-instance',revokeOnClose:true};
const grant={schema:1,kind:'openhands-native-link',owner_id:host.ownerId,session_id:host.sessionId,host_id:host.hostId,expires_at:now+240000,canvas_version:'1.60.0',isolation:'single-session-instance',revoke_on_close:true,url:host.origin+'/pair#'+'A'.repeat(43)};
test('exact official Canvas fragment pair, host identity and exclusive capability accepted once',()=>{
 const link=decodeNativeOpenHandsLink(host,grant,now);assert.ok(link);assert.ok(Object.isFrozen(link));
 const consume=createNativeOpenHandsLaunch(link);assert.equal(consume(now),grant.url);assert.equal(consume(now),null);
});
test('deny shared instances, non-revocable hosts, other agents, versions and arbitrary sources',()=>{
 for(const patch of [{isolation:'shared'},{revokeOnClose:false},{agentId:'opencode'},{canvasVersion:'latest'},{provider:'github-actions'},{origin:'http://canvas.fixture.example'},{hostId:'unknown'},{ownerId:0}])assert.equal(decodeNativeOpenHandsLink({...host,...patch},grant,now),null);
 for(const patch of [{owner_id:43},{session_id:'b'.repeat(24)},{host_id:'d'.repeat(24)},{kind:'opencode-native-link'},{canvas_version:'1.59.0'},{isolation:'shared'},{revoke_on_close:false},{expires_at:now},{expires_at:now+300001},{url:'https://evil.example/pair#'+'A'.repeat(43)},{url:host.origin+'/api/pair#'+'A'.repeat(43)},{url:host.origin+'/pair?token=x#'+'A'.repeat(43)},{url:host.origin+'/pair#'+'A'.repeat(42)+'B'},{url:host.origin+'/pair#'+'A'.repeat(42)},{url:host.origin+'/pair#'+'A'.repeat(43)+'%00'}])assert.equal(decodeNativeOpenHandsLink(host,{...grant,...patch},now),null);
});
test('expired launch cannot be consumed',()=>{
 const link=decodeNativeOpenHandsLink(host,grant,now);assert.ok(link);
 assert.equal(createNativeOpenHandsLaunch(link)(grant.expires_at),null);
});
