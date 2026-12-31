// Existing Desktop route contract test. Local fixtures only, no real host claim.
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
const root=resolve(process.argv[2]||'.');
const out=mkdtempSync(join(tmpdir(),'desktop-session-policy-'));
let count=0;
try {
 const tsc=process.env.TS_COMPILER||join(root,'apps/mobile/node_modules/.bin/tsc');
 execFileSync(tsc,['--target','ES2022','--module','commonjs','--strict','--skipLibCheck','--outDir',out,join(root,'apps/mobile/src/services/desktop-capability.ts')],{stdio:'inherit'});
 const require=createRequire(import.meta.url);
 const d=require(join(out,'apps/mobile/src/services/desktop-capability.js'));
 const now=Date.now(),sid='a'.repeat(32),origin='https://gateway.example';
 const room='b'.repeat(32),jti='c'.repeat(24),exp=Math.floor(now/1000)+120;
 const agent='opencode',windowLease='d'.repeat(32),hostEpoch='e'.repeat(32);
 const token=(role='viewer', expiry=exp, r=room, binding={session_id:sid,agent_id:agent,window_lease:windowLease,host_epoch:hostEpoch})=>Buffer.from(JSON.stringify({room:r,jti,role,exp:expiry,...binding})).toString('base64url')+'.'+'z'.repeat(43);
 const evidence={native_window_verified:true,owner_consent_active:true,window_scoped_control_verified:true,framebuffer_verified:true,pointer_round_trip_verified:true,keyboard_round_trip_verified:true,isolated_application_framebuffer_verified:true};
 const good={schema:2,status:'ready',session_id:sid,agent_id:agent,window_lease:windowLease,host_epoch:hostEpoch,protocol:'webrtc',scope:'application-window',signal_path:'/signal',host_provider:'authorized-self-hosted',host_platform:'windows',viewer_token:token(),expires_at:exp*1000,width:1280,height:720,room,evidence};
 const state=(raw)=>d.decodeDesktopCapability(origin,sid,raw,now,agent);
 const reject=(raw)=>{assert.notEqual(state(raw).status,'ready');count++};
 const ready=state(good);assert.equal(ready.status,'ready');assert.equal(ready.protocol,'webrtc');assert.equal(ready.pair.endpoint,'wss://gateway.example/signal');count++;
 const src=d.desktopSessionViewerSource(ready,false,now);assert.ok(src.html.includes('agenthub-window-control-v1'));assert.equal(src.baseUrl,'https://appassets.androidplatform.net/agenthub-desktop-peer/');assert.equal(src.headers,undefined);count++;
 assert.equal(d.desktopSessionViewerSource({...ready,expiresAt:now-1},false,now),null);count++;
 assert.equal(d.permitsDesktopSessionNavigation(ready,'https://gateway.example/'),false);assert.equal(d.permitsDesktopSessionNavigation(ready,src.baseUrl),true);count++;
 for(const patch of [
  {agent_id:'codex'},{window_lease:'f'.repeat(32)},{host_epoch:'f'.repeat(32)},{window_lease:undefined},{host_epoch:undefined},
  {viewer_token:token('viewer',exp,room,{})},{viewer_token:token('viewer',exp,room,{session_id:sid,agent_id:'codex',window_lease:windowLease,host_epoch:hostEpoch})},
  {viewer_token:token('viewer',exp,room,{session_id:'f'.repeat(32),agent_id:agent,window_lease:windowLease,host_epoch:hostEpoch})},
  {session_id:'0'.repeat(32)},{host_provider:'github-actions'},{host_platform:'linux'},{host_platform:'unknown'},
  {scope:'desktop'},{signal_path:'/other'},{signal_url:'wss://evil.example/signal'},{viewer_url:'https://evil.example'},
  {target_host:'127.0.0.1'},{room:'d'.repeat(32)},{viewer_token:token('host')},{viewer_token:token('viewer',Math.floor(now/1000)-1)},
  {expires_at:exp*1000+1000},{width:9999},{height:'720'},
  {evidence:{...evidence,owner_consent_active:false}},{evidence:{...evidence,native_window_verified:false}},{evidence:{...evidence,window_scoped_control_verified:false}},
  {evidence:{...evidence,pointer_round_trip_verified:false}},{evidence:{...evidence,keyboard_round_trip_verified:false}},
  {schema:1},{protocol:'rfb'},{status:'unsupported'}
 ])reject({...good,...patch});
 assert.notEqual(d.decodeDesktopCapability(origin,sid,good,now).status,'ready');count++;
 const rfb={schema:1,status:'ready',session_id:sid,agent_id:agent,window_lease:windowLease,host_epoch:hostEpoch,scope:'application-window',protocol:'rfb',host_provider:'authorized-self-hosted',host_platform:'macos',viewer_token:'r'.repeat(32),expires_at:now+10000,width:1024,height:768,viewer_path:'/desktop/'+sid+'/',ws_path:'/desktop/'+sid+'/ws',evidence};
 const legacy=state(rfb);assert.equal(legacy.status,'ready');assert.equal(legacy.protocol,'rfb');assert.equal(d.desktopSessionViewerSource(legacy,false,now).uri,origin+rfb.viewer_path);count++;
 reject({...rfb,host_provider:'github-actions'});
 reject({...rfb,viewer_path:'/desktop/other/'});
 reject({...rfb,scope:undefined});reject({...rfb,evidence:{...evidence,isolated_application_framebuffer_verified:false}});reject({...rfb,agent_id:'codex'});
 assert.equal(d.desktopSessionViewerSource({...ready,windowLease:'f'.repeat(32)},false,now),null);count++;
 assert.equal(d.desktopSessionViewerSource({...legacy,scope:undefined},false,now),null);count++;
 console.log('PASS '+count+' Desktop capability/transport policy assertions (fixtures, not native host)');
}finally{rmSync(out,{recursive:true,force:true})}
