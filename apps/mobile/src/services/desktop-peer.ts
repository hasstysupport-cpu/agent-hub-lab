/** Independent, user-confirmed WebRTC window pairing. No Agent Hub session
 * credential or PAT ever reaches the peer. Only a scoped viewer pairing token. */
export const DESKTOP_PEER_BASE='https://appassets.androidplatform.net/agenthub-desktop-peer/';
export const MAX_PEER_TTL_MS=15*60_000;
export type DesktopWindowBinding={sessionId:string;agentId:string;windowLease:string;hostEpoch:string};
export type DesktopPair={endpoint:string;token:string;room:string;nonce:string;expiresAt:number;binding?:DesktopWindowBinding};
export const validDesktopAgent=(value:unknown):value is string=>typeof value==='string'&&/^[a-z0-9][a-z0-9_-]{0,63}$/.test(value);
export const validDesktopLease=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{24,64}$/.test(value);
const b64='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function decodeAscii(value:string):string|null{
 if(!/^[A-Za-z0-9_-]+$/.test(value)||value.length>900)return null;
 let out='',acc=0,bits=0;for(const char of value){acc=(acc<<6)|b64.indexOf(char);bits+=6;if(bits>=8){bits-=8;const byte=(acc>>bits)&255;if(byte>127)return null;out+=String.fromCharCode(byte);}}
 return out;
}
export function parseDesktopPair(endpoint:string,token:string,now=Date.now()):DesktopPair|null{
 try{
  const u=new URL(endpoint.trim());
  if(u.protocol!=='wss:'||!u.hostname||u.username||u.password||u.pathname!=='/signal'||u.search||u.hash)return null;
  const value=token.trim();const parts=value.split('.');
  if(value.length>1024||parts.length!==2||!/^[A-Za-z0-9_-]{43}$/.test(parts[1]))return null;
  const body=decodeAscii(parts[0]);if(!body)return null;
  const c=JSON.parse(body) as Record<string,unknown>;
  if(c.role!=='viewer'||typeof c.room!=='string'||!/^[a-f0-9]{32}$/.test(c.room)||typeof c.jti!=='string'||!/^[a-f0-9]{24}$/.test(c.jti)||typeof c.exp!=='number'||!Number.isSafeInteger(c.exp)||c.exp*1000<=now||c.exp*1000>now+MAX_PEER_TTL_MS)return null;
  const fields=['session_id','agent_id','window_lease','host_epoch'];
  let binding:DesktopWindowBinding|undefined;
  if(fields.some(k=>c[k]!==undefined)){
   if(typeof c.session_id!=='string'||!/^[a-f0-9]{16,64}$/.test(c.session_id)||!validDesktopAgent(c.agent_id)||!validDesktopLease(c.window_lease)||!validDesktopLease(c.host_epoch))return null;
   binding={sessionId:c.session_id,agentId:c.agent_id,windowLease:c.window_lease,hostEpoch:c.host_epoch};
  }
  // Signaling server independently verifies HMAC, exact role, room and binding.
  // Standalone engineering fixtures may omit binding; session route may not.
  return {endpoint:u.toString(),token:value,room:c.room,nonce:c.jti,expiresAt:c.exp*1000,...(binding?{binding}:{})};
 }catch{return null}
}
export type PeerState='connecting'|'authenticated'|'waiting'|'negotiating'|'view'|'control'|'closed'|'denied'|'failed';
export function parseDesktopPeerEvent(pair:DesktopPair,raw:string):PeerState|null{
 try{if(raw.length>512)return null;const v=JSON.parse(raw) as Record<string,unknown>;
 if(v.v!==1||v.nonce!==pair.nonce||typeof v.state!=='string'||!['connecting','authenticated','waiting','negotiating','view','control','closed','denied','failed'].includes(v.state))return null;
 return v.state as PeerState;}catch{return null}
}
export function permitsDesktopPeerNavigation(url:string):boolean{
 return url==='about:blank'||url===DESKTOP_PEER_BASE;
}
function literal(value:unknown){return JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');}
export function desktopPeerDocument(pair:DesktopPair,ar=false):string{
 const endpoint = new URL(pair.endpoint);
 if(!parseDesktopPair(pair.endpoint,pair.token))throw Error('invalid desktop pair');
 const text=ar?{wait:'في انتظار نافذة المضيف...',view:'عرض فقط حتى يسمح المضيف بالتحكم',input:'النص للنافذة المختارة',send:'إرسال نص',close:'إغلاق',connected:'تم استقبال صورة النافذة',control:'قناة التحكم متصلة',unauth:'انتهى الاتصال',enter:'Enter',backspace:'⌫'}:{wait:'Waiting for the host window…',view:'View only until the host enables window control',input:'Text for the selected window',send:'Send text',close:'Disconnect',connected:'Window video received',control:'Control channel connected',unauth:'Connection closed',enter:'Enter',backspace:'⌫'};
 return '<!doctype html><html lang="'+(ar?'ar':'en')+'" dir="'+(ar?'rtl':'ltr')+'"><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"/><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; connect-src '+endpoint.origin+'; media-src blob:; object-src \'none\'; frame-src \'none\'; base-uri \'none\'; form-action \'none\'; worker-src \'none\'"><style>html,body{margin:0;height:100%;background:#0b0f17;color:#dbe4ee;font:14px system-ui}body{display:flex;flex-direction:column}#stage{flex:1;min-height:0;position:relative;display:flex;align-items:center;justify-content:center;background:#06080e}video{width:100%;height:100%;object-fit:contain;touch-action:none;user-select:none}#note{position:absolute;pointer-events:none;padding:16px;text-align:center}#tools{display:flex;gap:6px;align-items:center;padding:8px;background:#111a27}input{min-width:0;flex:1;background:#0b0f17;color:#fff;border:1px solid #34445a;border-radius:7px;padding:10px}button{min-height:42px;border:1px solid #34445a;border-radius:8px;background:#1a2939;color:#fff;padding:6px 10px}button:disabled,input:disabled{opacity:.4}#status{padding:8px;color:#a0b7cb;text-align:center}</style></head><body><div id="stage"><video id="window" autoplay playsinline muted></video><div id="note"></div></div><div id="status"></div><div id="tools"><button id="backspace" disabled>⌫</button><button id="enter" disabled>↵</button><input id="text" disabled maxlength="256" autocomplete="off"/><button id="send" disabled></button><button id="close"></button></div><script>(function(){\n'+
 'const config='+literal({endpoint:pair.endpoint,token:pair.token,nonce:pair.nonce,expiresAt:pair.expiresAt,text})+';\n'+
 `const q=id=>document.getElementById(id),video=q('window'),note=q('note'),status=q('status'),input=q('text'),send=q('send'),close=q('close'),enter=q('enter'),backspace=q('backspace');
 note.textContent=config.text.wait;status.textContent=config.text.view;input.placeholder=config.text.input;send.textContent=config.text.send;close.textContent=config.text.close;
 let ws,pc,dc,closed=false,authenticated=false,media=false,hello=false,windowOnly=false,control=false,pong=false,seq=0,offered=false,pending=[],serial=Promise.resolve(),lastMove=0,activePointer=null,lastPoint=null;
 const event=state=>{try{window.ReactNativeWebView?.postMessage(JSON.stringify({v:1,nonce:config.nonce,state}))}catch{}};
 const enable=ok=>{control=ok;for(const el of [input,send,enter,backspace])el.disabled=!ok;status.textContent=ok?config.text.control:config.text.view;};
 const halt=state=>{if(closed)return;closed=true;enable(false);clearTimeout(expiry);try{dc?.close()}catch{}try{pc?.close()}catch{}try{ws?.close()}catch{}video.srcObject=null;note.textContent=config.text.unauth;event(state);};
 const expiry=setTimeout(()=>halt('closed'),Math.max(0,config.expiresAt-Date.now()));
 const signal=msg=>{if(!closed&&ws?.readyState===WebSocket.OPEN&&ws.bufferedAmount<65536)ws.send(JSON.stringify(msg));else halt('failed')};
 const channelSend=msg=>{
  if(closed)return false;
  // Never silently lose pointer-up or key/text. Failure closes the channel;
  // the host then aborts and releases its scoped pointer.
  if(dc?.readyState!=='open'||dc.bufferedAmount>=16384||Date.now()>=config.expiresAt){halt('failed');return false;}
  try{dc.send(JSON.stringify(msg));return true;}catch{halt('failed');return false;}
 };
 const refresh=()=>{if(media&&hello){note.textContent='';event('view');if(windowOnly&&pong&&dc?.readyState==='open'){enable(true);event('control');}}};
 try{
  // No camera/microphone, no STUN/TURN by default, no arbitrary input URL.
  pc=new RTCPeerConnection({iceServers:[],bundlePolicy:'max-bundle'});
  pc.onicecandidate=e=>signal({t:'ice',candidate:e.candidate?e.candidate.toJSON():null});
  pc.onconnectionstatechange=()=>{if(['failed','disconnected','closed'].includes(pc.connectionState))halt('closed');};
  pc.ontrack=e=>{if(e.track.kind!=='video'||video.srcObject){e.track.stop();halt('denied');return;}video.srcObject=new MediaStream([e.track]);e.track.onended=()=>halt('closed');void video.play().catch(()=>{});};
  video.onloadeddata=()=>{if(video.videoWidth>0&&video.videoHeight>0){media=true;refresh();}};
  pc.ondatachannel=e=>{
   if(dc||e.channel.label!=='agenthub-window-control-v1'){e.channel.close();return;}
   dc=e.channel;dc.onclose=()=>halt('closed');dc.onerror=()=>halt('failed');
   dc.onmessage=e=>{try{if(typeof e.data!=='string'||e.data.length>512)return;const m=JSON.parse(e.data);
    if(!hello&&m.v===1&&m.t==='hello'&&m.scope==='window'&&['view-only','window-only'].includes(m.control)){hello=true;windowOnly=m.control==='window-only';
      if(windowOnly)channelSend({v:1,t:'ping',id:config.nonce});refresh();}
    else if(hello&&windowOnly&&m.v===1&&m.t==='pong'&&m.id===config.nonce){pong=true;refresh();}
   }catch{}};
  };
  ws=new WebSocket(config.endpoint);ws.onopen=()=>signal({t:'auth',token:config.token});ws.onclose=()=>halt('closed');ws.onerror=()=>halt('failed');
  ws.onmessage=e=>{serial=serial.then(async()=>{
   if(closed||typeof e.data!=='string'||e.data.length>65000)return;const m=JSON.parse(e.data);
   if(m.t==='authenticated'&&m.role==='viewer'){authenticated=true;event('authenticated');return;}
   if(!authenticated){halt('denied');return;}
   if(m.t==='paired'){event('negotiating');return;}if(m.t==='waiting'){event('waiting');return;}if(m.t==='peer-left'){halt('closed');return;}
   if(m.t==='offer'){
    if(offered||typeof m.sdp!=='string'||m.sdp.length>48000||!m.sdp.startsWith('v=0')){halt('denied');return;}
    offered=true;await pc.setRemoteDescription({type:'offer',sdp:m.sdp});for(const c of pending)await pc.addIceCandidate(c);pending=[];
    await pc.setLocalDescription(await pc.createAnswer());signal({t:'answer',sdp:pc.localDescription.sdp});return;
   }
   if(m.t==='ice'){const c=m.candidate;if(c!==null&&(!c||typeof c.candidate!=='string'||c.candidate.length>2048)){halt('denied');return;}if(!pc.remoteDescription){if(pending.length>=100){halt('denied');return;}pending.push(c);}else await pc.addIceCandidate(c);}
  }).catch(()=>halt('failed'));};
  event('connecting');
 }catch{halt('failed')}
 const position=e=>{const r=video.getBoundingClientRect(),w=video.videoWidth,h=video.videoHeight;if(!w||!h)return null;const scale=Math.min(r.width/w,r.height/h),dw=w*scale,dh=h*scale;const x=(e.clientX-r.left-(r.width-dw)/2)/dw,y=(e.clientY-r.top-(r.height-dh)/2)/dh;return x>=0&&x<=1&&y>=0&&y<=1?{x,y}:null;};
 const pointer=e=>{if(!control||!media||e.button>0)return;let phase=e.type==='pointerdown'?'down':e.type==='pointerup'||e.type==='pointercancel'?'up':'move';const p=position(e)||(phase==='up'&&activePointer===e.pointerId?lastPoint:null);if(!p)return;if(phase==='down'){if(activePointer!==null)return;activePointer=e.pointerId;try{video.setPointerCapture(e.pointerId)}catch{}}else if(activePointer!==e.pointerId)return;if(phase==='move'&&Date.now()-lastMove<34)return;lastMove=Date.now();lastPoint=p;if(phase==='up')activePointer=null;channelSend({v:1,t:'pointer',seq:++seq,phase,x:p.x,y:p.y});e.preventDefault();};
 for(const type of ['pointerdown','pointermove','pointerup'])video.addEventListener(type,pointer,{passive:false});
 // A lost/cancelled active pointer may conceal an undelivered release. Close
 // rather than reusing an unknown host button state. Normal up clears first.
 for(const type of ['pointercancel','lostpointercapture'])video.addEventListener(type,e=>{if(activePointer===e.pointerId){activePointer=null;halt('closed');}},{passive:false});
 send.onclick=()=>{const value=input.value;if(control&&value.length&&value.length<=256&&!(/[\\u0000-\\u001f\\u007f]/.test(value))){if(channelSend({v:1,t:'text',seq:++seq,value}))input.value='';}};
 enter.onclick=()=>control&&channelSend({v:1,t:'key',seq:++seq,key:'Enter'});
 backspace.onclick=()=>control&&channelSend({v:1,t:'key',seq:++seq,key:'Backspace'});
 close.onclick=()=>halt('closed');window.addEventListener('pagehide',()=>halt('closed'));
 })();`+'</script></body></html>';
}
