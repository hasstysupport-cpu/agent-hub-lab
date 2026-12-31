import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {parseWebPair,parseWebPeerEvent,permitsWebPeerNavigation,webPeerDocument,WEB_PEER_BASE} from '../apps/mobile/src/services/web-peer.ts';
const url='wss://owned.example/signal',now=Date.now(),room='a'.repeat(32),jti='b'.repeat(24),exp=Math.floor(now/1000)+120;
const ticket=claims=>Buffer.from(JSON.stringify({room,jti,exp,role:'viewer',...claims})).toString('base64url')+'.'+'a'.repeat(43);
test('strict viewer ticket and secure destination',()=>{
 for(const u of ['ws://owned.example/signal','wss://u:p@owned.example/signal','wss://owned.example/signal?token=x','wss://owned.example/signal#x','wss://owned.example/other'])assert.equal(parseWebPair(u,ticket({})),null);
 for(const t of [ticket({role:'host'}),ticket({exp:1}),ticket({exp:Math.floor(now/1000)+1000}),ticket({jti:'invalid'}),'ghp_example'])assert.equal(parseWebPair(url,t),null);
 assert.ok(parseWebPair(url,ticket({})));assert.equal(permitsWebPeerNavigation(url),false);assert.equal(permitsWebPeerNavigation(WEB_PEER_BASE),true);
});
test('events must bind nonce; document contains no navigation/input devices',()=>{
 const pair=parseWebPair(url,ticket({})),html=webPeerDocument(pair);
 assert.equal(parseWebPeerEvent(pair,JSON.stringify({v:1,nonce:'other',state:'control'})),null);
 assert.equal(parseWebPeerEvent(pair,JSON.stringify({v:1,nonce:jti,state:'control'})),'control');
 assert.ok(html.includes('connect-src wss://owned.example'));assert.ok(!html.includes('<input'));assert.ok(!html.includes('getUserMedia'));assert.ok(!html.includes('getDisplayMedia'));assert.throws(()=>webPeerDocument({...pair,expiresAt:1}));
});
async function fixture(){
 const pair=parseWebPair(url,ticket({}));const script=webPeerDocument(pair).match(/<script>([\s\S]+)<\/script>/)[1],events=[],signals=[],inputs=[],el={};
 let socket,pc,dc,stopped=false,clock=now,timeout;
 for(const id of ['page','note','status','up','down','close'])el[id]={disabled:true,addEventListener(k,fn){this[k]=fn}};
 Object.assign(el.page,{videoWidth:360,videoHeight:760,play:async()=>{},getBoundingClientRect:()=>({left:0,top:0,width:720,height:800})});
 class WS{static OPEN=1;constructor(endpoint){assert.equal(endpoint,url);socket=this;this.readyState=1;this.bufferedAmount=0;}send(s){signals.push(JSON.parse(s))}close(){this.readyState=3;}}
 class PC{constructor(opts){assert.deepEqual(Array.from(opts.iceServers),[]);pc=this;}async setRemoteDescription(d){this.remoteDescription=d;}async addIceCandidate(){}async createAnswer(){return{type:'answer',sdp:'v=0 answer'}}async setLocalDescription(d){this.localDescription=d;}close(){this.closed=true;}}
 const realm={document:{getElementById:id=>el[id]},window:{ReactNativeWebView:{postMessage:s=>events.push(JSON.parse(s).state)},addEventListener(){}},WebSocket:WS,RTCPeerConnection:PC,MediaStream:class{constructor(tracks){this.tracks=tracks;}getTracks(){return this.tracks;}},Date:{now:()=>clock},setTimeout:f=>(timeout=f,1),clearTimeout(){},JSON,Promise,Math};
 vm.runInNewContext(script,realm);socket.onopen();
 const signal=async m=>{socket.onmessage({data:JSON.stringify(m)});await new Promise(r=>setImmediate(r))};
 const connect=async()=>{
  await signal({t:'authenticated',role:'viewer'});await signal({t:'paired'});await signal({t:'offer',sdp:'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel'});
  dc={label:'agenthub-web-control',ordered:true,readyState:'open',bufferedAmount:0,send:m=>inputs.push(JSON.parse(m)),close(){this.readyState='closed';}};
  pc.ondatachannel({channel:dc});pc.ontrack({track:{kind:'video',stop(){stopped=true;}}});el.page.onloadeddata();
 };
 return {signals,inputs,events,el,signal,connect,advance:()=>{clock+=200},expire:()=>timeout(),stopped:()=>stopped,getPc:()=>pc};
}
test('generated script authenticates, answers actual host protocol and gates tap/scroll until video',async()=>{
 const x=await fixture();assert.equal(x.signals[0].t,'auth');x.el.down.onclick();assert.equal(x.inputs.length,0);await x.connect();assert.ok(x.signals.some(s=>s.t==='answer'));assert.ok(x.events.includes('control'));assert.equal(x.el.down.disabled,false);
 x.el.page.click({clientX:360,clientY:400});assert.deepEqual(x.inputs[0],{t:'tap',x:180,y:380});x.advance();x.el.page.click({clientX:1,clientY:400});assert.equal(x.inputs.length,1);x.el.down.onclick();assert.deepEqual(x.inputs[1],{t:'scroll',dx:0,dy:240});
});
test('peer-left immediately tears down and denies any subsequent action',async()=>{
 const x=await fixture();await x.connect();await x.signal({t:'peer-left'});assert.equal(x.getPc().closed,true);assert.equal(x.stopped(),true);assert.equal(x.el.down.disabled,true);x.el.down.onclick();assert.equal(x.inputs.length,0);assert.equal(x.events.at(-1),'closed');
});
test('unauthenticated offer and expiry are fail closed',async()=>{
 const y=await fixture();await y.signal({t:'offer',sdp:'v=0'});assert.equal(y.events.at(-1),'denied');
 const x=await fixture();await x.connect();x.expire();assert.equal(x.getPc().closed,true);assert.equal(x.stopped(),true);
});
