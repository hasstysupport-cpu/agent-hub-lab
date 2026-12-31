import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeNativeWebLink,createNativeWebLaunch} from '../apps/mobile/src/services/native-open-code-link.ts';
const now=Date.UTC(2026,11,31);
const host={provider:'authorized-development-host',ownerId:42,sessionId:'a'.repeat(24),hostId:'f'.repeat(24),origin:'https://fixture.example'};
const grant={schema:1,kind:'opencode-native-link',owner_id:42,session_id:host.sessionId,host_id:host.hostId,expires_at:now+240000,url:host.origin+'/auth/connect/'+'A'.repeat(22)};
test('accepts exact origin, owner and session then consumes once',()=>{
 const link=decodeNativeWebLink(host,grant,now);assert.ok(link);
 const consume=createNativeWebLaunch(link);assert.equal(consume(now),grant.url);assert.equal(consume(now),null);
});
test('denies arbitrary origins, expired or cross-account grants, broad host, query tokens',()=>{
 for(const b of [{owner_id:43},{session_id:'b'.repeat(24)},{host_id:'d'.repeat(24)},{expires_at:now-1},{expires_at:now+300001},{url:'https://evil.example/auth/connect/'+'A'.repeat(22)},{url:grant.url+'?token=x'},{url:grant.url+'#fragment'},{url:host.origin+'/api/info'},{url:'http://fixture.example/auth/connect/'+'A'.repeat(22)}]) assert.equal(decodeNativeWebLink(host,{...grant,...b},now),null);
 assert.equal(decodeNativeWebLink({...host,provider:'github-actions'},grant,now),null);
});
test('fresh URL cannot be used after expiry',()=>{const link=decodeNativeWebLink(host,grant,now);assert.ok(link);assert.equal(createNativeWebLaunch(link)(grant.expires_at),null)});
