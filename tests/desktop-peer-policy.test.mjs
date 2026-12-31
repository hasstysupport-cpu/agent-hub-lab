import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {Script,createContext} from 'node:vm';
const root=resolve(import.meta.dirname,'..'),out=mkdtempSync(join(tmpdir(),'desktop-peer-policy-'));
try{
 execFileSync(process.env.TS_COMPILER||join(root,'node_modules/.bin/tsc'),[join(root,'apps/mobile/src/services/desktop-peer.ts'),'--outDir',out,'--target','es2022','--module','commonjs','--strict','--skipLibCheck'],{stdio:'pipe'});
 const req=createRequire(import.meta.url),m=req(join(out,'desktop-peer.js'));
 const now=Date.now(),claims={role:'viewer',room:'a'.repeat(32),jti:'b'.repeat(24),exp:Math.floor(now/1000)+60};
 const tok=c=>Buffer.from(JSON.stringify(c)).toString('base64url')+'.'+'C'.repeat(43);
 const endpoint='wss://approved.example/signal',pair=m.parseDesktopPair(endpoint,tok(claims),now);assert.ok(pair);
 for(const value of ['ws://approved.example/signal','https://approved.example/signal','wss://u:p@approved.example/signal','wss://approved.example/evil','wss://approved.example/signal?token=x','wss://approved.example/signal#x'])assert.equal(m.parseDesktopPair(value,tok(claims),now),null);
 for(const patch of [{role:'host'},{room:'wrong'},{jti:'wrong'},{exp:Math.floor(now/1000)-1},{exp:Math.floor(now/1000)+901}])assert.equal(m.parseDesktopPair(endpoint,tok({...claims,...patch}),now),null);
 assert.equal(m.parseDesktopPair(endpoint,'a.b.c',now),null);
 const binding={session_id:'d'.repeat(32),agent_id:'opencode',window_lease:'e'.repeat(32),host_epoch:'f'.repeat(32)};
 const bound=m.parseDesktopPair(endpoint,tok({...claims,...binding}),now);assert.equal(bound.binding.agentId,'opencode');assert.equal(bound.binding.sessionId,binding.session_id);
 assert.equal(m.parseDesktopPair(endpoint,tok({...claims,agent_id:'opencode'}),now),null);
 assert.equal(m.permitsDesktopPeerNavigation('https://evil.example'),false);
 assert.equal(m.permitsDesktopPeerNavigation(m.DESKTOP_PEER_BASE),true);
 assert.equal(m.parseDesktopPeerEvent(pair,JSON.stringify({v:1,nonce:'x',state:'control'})),null);
 const html=m.desktopPeerDocument(pair);assert.match(html,/connect-src wss:\/\/approved.example/);assert.ok(!html.includes('signal?token='));
 const src=html.match(/<script>\((function\(\)\{[\s\S]*)<\/script>/);assert.ok(src);
 const script=html.slice(html.indexOf('<script>')+8,html.lastIndexOf('</script>'));new Script(script); 
 // Unit test of app-owned viewer state machine, using no real network/OS.
 const status=[],elements={},listeners={};for(const id of ['window','note','status','text','send','close','enter','backspace'])elements[id]={disabled:true,textContent:'',value:'',videoWidth:800,videoHeight:480,addEventListener(type,fn){listeners[id+':'+type]=fn},getBoundingClientRect(){return {left:0,top:0,width:800,height:480}},setPointerCapture(){},play:()=>Promise.resolve()};
 let pc,ws;
 class MockSocket{static OPEN=1;constructor(url){this.url=url;this.readyState=1;this.bufferedAmount=0;this.sent=[];ws=this}send(v){this.sent.push(JSON.parse(v))}close(){this.readyState=3}}
 class MockPc{constructor(config){this.config=config;pc=this}close(){this.closed=true}}
 const context=createContext({document:{getElementById:id=>elements[id]},window:{ReactNativeWebView:{postMessage:v=>status.push(JSON.parse(v).state)},addEventListener(){}},WebSocket:MockSocket,RTCPeerConnection:MockPc,MediaStream:class{},Date,JSON,Promise,setTimeout:()=>1,clearTimeout(){}});
 new Script(script).runInContext(context);
 ws.onopen();assert.deepEqual(ws.sent,[{t:'auth',token:pair.token}]);assert.deepEqual(JSON.parse(JSON.stringify(pc.config.iceServers)),[]);
 await ws.onmessage({data:JSON.stringify({t:'authenticated',role:'viewer'})});await Promise.resolve();
 const ch={label:'agenthub-window-control-v1',readyState:'open',bufferedAmount:0,sent:[],send(v){this.sent.push(JSON.parse(v))},close(){this.readyState='closed'}};
 pc.ondatachannel({channel:ch});pc.ontrack({track:{kind:'video',stop(){}}});elements.window.onloadeddata();
 ch.onmessage({data:JSON.stringify({v:1,t:'hello',scope:'window',control:'view-only'})});
 ch.onmessage({data:JSON.stringify({v:1,t:'pong',id:pair.nonce})});
 assert.ok(status.includes('view'));assert.ok(!status.includes('control'));assert.equal(elements.text.disabled,true);
 ws.onclose();assert.equal(pc.closed,true);assert.ok(status.includes('closed'));
 // Control-capable mock context, actual generated viewer script. Overflow,
 // pointer-cancel or lost capture must close rather than silently strand a host button.
 const point=(type)=>({type,pointerId:1,button:0,clientX:200,clientY:100,preventDefault(){}});
 const startControl=async()=>{
   new Script(script).runInContext(context);ws.onopen();
   await ws.onmessage({data:JSON.stringify({t:'authenticated',role:'viewer'})});await Promise.resolve();
   const c={label:'agenthub-window-control-v1',readyState:'open',bufferedAmount:0,sent:[],send(v){this.sent.push(JSON.parse(v))},close(){this.readyState='closed'}};
   pc.ondatachannel({channel:c});pc.ontrack({track:{kind:'video',stop(){}}});elements.window.onloadeddata();
   c.onmessage({data:JSON.stringify({v:1,t:'hello',scope:'window',control:'window-only'})});
   c.onmessage({data:JSON.stringify({v:1,t:'pong',id:pair.nonce})});
   assert.equal(elements.text.disabled,false);return c;
 };
 let c=await startControl();listeners['window:pointerdown'](point('pointerdown'));assert.equal(c.sent.at(-1).phase,'down');
 c.bufferedAmount=16384;listeners['window:pointerup'](point('pointerup'));assert.equal(pc.closed,true);assert.equal(c.readyState,'closed');assert.equal(status.at(-1),'failed');
 c=await startControl();listeners['window:pointerdown'](point('pointerdown'));listeners['window:lostpointercapture'](point('lostpointercapture'));assert.equal(pc.closed,true);assert.equal(status.at(-1),'closed');
 c=await startControl();listeners['window:pointerdown'](point('pointerdown'));listeners['window:pointercancel'](point('pointercancel'));assert.equal(pc.closed,true);
 c=await startControl();listeners['window:pointerdown'](point('pointerdown'));listeners['window:pointerup'](point('pointerup'));listeners['window:lostpointercapture'](point('lostpointercapture'));assert.notEqual(pc.closed,true);assert.equal(c.sent.at(-1).phase,'up');ws.onclose();
 console.log('PASS pairing input constraints, exact navigation, generated JS syntax, viewer role/expiry, view-only forged pong denial, signed binding shape, overflow/lost capture/cancel teardown and signaling close (mocked UI state only)');
}finally{rmSync(out,{recursive:true,force:true})}
