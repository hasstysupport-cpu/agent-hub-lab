/** Independent, user-confirmed WebRTC page pairing. No Agent Hub session
 * credential or PAT ever reaches the peer. Only a scoped viewer pairing token. */
export const WEB_PEER_BASE='https://appassets.androidplatform.net/agenthub-web-peer/';
export const MAX_PEER_TTL_MS=15*60_000;
export type WebPair={endpoint:string;token:string;room:string;nonce:string;expiresAt:number};
const b64='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function decodeAscii(value:string):string|null{
 if(!/^[A-Za-z0-9_-]+$/.test(value)||value.length>900)return null;
 let out='',acc=0,bits=0;for(const char of value){acc=(acc<<6)|b64.indexOf(char);bits+=6;if(bits>=8){bits-=8;const byte=(acc>>bits)&255;if(byte>127)return null;out+=String.fromCharCode(byte);}}
 return out;
}
export function parseWebPair(endpoint:string,token:string,now=Date.now()):WebPair|null{
 try{
  const u=new URL(endpoint.trim());
  if(u.protocol!=='wss:'||!u.hostname||u.username||u.password||u.pathname!=='/signal'||u.search||u.hash)return null;
  const value=token.trim();const parts=value.split('.');
  if(value.length>1024||parts.length!==2||!/^[A-Za-z0-9_-]{43}$/.test(parts[1]))return null;
  const body=decodeAscii(parts[0]);if(!body)return null;
  const c=JSON.parse(body) as Record<string,unknown>;
  if(c.role!=='viewer'||typeof c.room!=='string'||!/^[a-f0-9]{32}$/.test(c.room)||typeof c.jti!=='string'||!/^[a-f0-9]{24}$/.test(c.jti)||typeof c.exp!=='number'||!Number.isSafeInteger(c.exp)||c.exp*1000<=now||c.exp*1000>now+MAX_PEER_TTL_MS)return null;
  // The signaling server, not this local parser, verifies the HMAC signature.
  return {endpoint:u.toString(),token:value,room:c.room,nonce:c.jti,expiresAt:c.exp*1000};
 }catch{return null}
}
export type PeerState='connecting'|'authenticated'|'waiting'|'negotiating'|'view'|'control'|'closed'|'denied'|'failed';
export function parseWebPeerEvent(pair:WebPair,raw:string):PeerState|null{
 try{if(raw.length>512)return null;const v=JSON.parse(raw) as Record<string,unknown>;
 if(v.v!==1||v.nonce!==pair.nonce||typeof v.state!=='string'||!['connecting','authenticated','waiting','negotiating','view','control','closed','denied','failed'].includes(v.state))return null;
 return v.state as PeerState;}catch{return null}
}
export function permitsWebPeerNavigation(url:string):boolean{
 return url==='about:blank'||url===WEB_PEER_BASE;
}
function literal(value:unknown){return JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');}
export function webPeerDocument(pair:WebPair,ar=false):string{
 const endpoint=new URL(pair.endpoint);
 const verified=parseWebPair(pair.endpoint,pair.token);
 if(!verified||verified.nonce!==pair.nonce||verified.expiresAt!==pair.expiresAt||verified.room!==pair.room)throw Error('invalid web pair');
 const labels=ar?{waiting:'انتظار صفحة OpenCode...',view:'عرض الصفحة',control:'لمس مربع النص وتمرير الصفحة فقط',up:'أعلى',down:'أسفل',close:'قطع الاتصال',closed:'انتهى الاتصال؛ يلزم كودان جديدان'}:{waiting:'Waiting for the OpenCode page…',view:'Page video received',control:'Prompt focus and scroll only',up:'Scroll up',down:'Scroll down',close:'Disconnect',closed:'Pair ended; both peers need fresh tickets'};
 return '<!doctype html><html lang="'+(ar?'ar':'en')+'" dir="'+(ar?'rtl':'ltr')+'"><head><meta name="viewport" content="width=device-width,initial-scale=1"/><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; connect-src '+endpoint.origin+'; media-src blob:; object-src \'none\'; frame-src \'none\'; base-uri \'none\'; form-action \'none\'; worker-src \'none\'"><style>html,body{margin:0;height:100%;background:#0b0f17;color:#dbe4ee;font:14px system-ui}body{display:flex;flex-direction:column}#stage{flex:1;min-height:0;position:relative;display:flex;align-items:center;justify-content:center;background:#06080e}video{width:100%;height:100%;object-fit:contain;touch-action:none;user-select:none}#note{position:absolute;pointer-events:none;padding:16px;text-align:center}#tools{display:flex;gap:8px;align-items:center;padding:8px;background:#111a27}button{min-height:44px;flex:1;border:1px solid #34445a;border-radius:8px;background:#1a2939;color:#fff;padding:6px 10px}button:disabled{opacity:.4}#status{padding:8px;color:#a0b7cb;text-align:center}</style></head><body><div id="stage"><video id="page" autoplay playsinline muted></video><div id="note"></div></div><div id="status" aria-live="polite"></div><div id="tools"><button id="up" disabled></button><button id="down" disabled></button><button id="close"></button></div><script>(function(){\n'+
 'const config='+literal({endpoint:pair.endpoint,token:pair.token,nonce:pair.nonce,expiresAt:pair.expiresAt,labels})+';\n'+
 `const q=id=>document.getElementById(id),video=q('page'),note=q('note'),status=q('status'),up=q('up'),down=q('down'),close=q('close');
 note.textContent=config.labels.waiting;up.textContent=config.labels.up;down.textContent=config.labels.down;close.textContent=config.labels.close;
 let ws,pc,dc,closed=false,authenticated=false,paired=false,media=false,offered=false,pending=[],serial=Promise.resolve(),last=0;
 const event=state=>{try{window.ReactNativeWebView?.postMessage(JSON.stringify({v:1,nonce:config.nonce,state}))}catch{}};
 const ready=()=>!closed&&authenticated&&paired&&media&&dc?.readyState==='open'&&Date.now()<config.expiresAt;
 const refresh=()=>{if(media){note.textContent='';event('view');}const ok=ready();up.disabled=down.disabled=!ok;status.textContent=ok?config.labels.control:media?config.labels.view:'';if(ok)event('control');};
 const halt=state=>{if(closed)return;closed=true;config.token='';up.disabled=down.disabled=true;clearTimeout(expiry);try{dc?.close()}catch{}try{pc?.close()}catch{}try{ws?.close()}catch{}if(video.srcObject)for(const tr of video.srcObject.getTracks())tr.stop();video.srcObject=null;note.textContent=config.labels.closed;status.textContent='';event(state);};
 const expiry=setTimeout(()=>halt('closed'),Math.max(0,config.expiresAt-Date.now()));
 const signal=msg=>{if(!closed&&ws?.readyState===WebSocket.OPEN&&ws.bufferedAmount<65536)ws.send(JSON.stringify(msg));else halt('failed')};
 const send=msg=>{if(!ready()||dc.bufferedAmount>=16384||Date.now()-last<100)return;last=Date.now();dc.send(JSON.stringify(msg));};
 try{
  pc=new RTCPeerConnection({iceServers:[],bundlePolicy:'max-bundle'});
  pc.onicecandidate=e=>{if(!paired)return;signal({t:'ice',candidate:e.candidate?e.candidate.toJSON():null});};
  pc.onconnectionstatechange=()=>{if(['failed','disconnected','closed'].includes(pc.connectionState))halt('closed');};
  pc.ontrack=e=>{if(!paired||e.track.kind!=='video'||video.srcObject){e.track.stop();halt('denied');return;}video.srcObject=new MediaStream([e.track]);e.track.onended=()=>halt('closed');void video.play().catch(()=>{});};
  video.onloadeddata=()=>{if(video.videoWidth>=240&&video.videoWidth<=1280&&video.videoHeight>=240&&video.videoHeight<=1280){media=true;refresh();}else halt('denied');};
  pc.ondatachannel=e=>{
   if(!paired||dc||e.channel.label!=='agenthub-web-control'||!e.channel.ordered){e.channel.close();halt('denied');return;}
   dc=e.channel;dc.onopen=refresh;dc.onclose=()=>halt('closed');dc.onerror=()=>halt('failed');
   dc.onmessage=e=>{if(typeof e.data!=='string'||e.data.length>256)return;try{const m=JSON.parse(e.data);if(m.t==='ack'&&['tap','scroll'].includes(m.kind))refresh()}catch{}};
   if(dc.readyState==='open')refresh();
  };
  ws=new WebSocket(config.endpoint);ws.onopen=()=>{signal({t:'auth',token:config.token});config.token='';};ws.onclose=()=>halt('closed');ws.onerror=()=>halt('failed');
  ws.onmessage=e=>{serial=serial.then(async()=>{
   if(closed)return;if(typeof e.data!=='string'||e.data.length>65000){halt('denied');return;}const m=JSON.parse(e.data);
   if(m.t==='authenticated'&&m.role==='viewer'&&!authenticated){authenticated=true;event('authenticated');event('waiting');return;}
   if(!authenticated){halt('denied');return;}
   if(m.t==='paired'&&!paired){paired=true;event('negotiating');return;}if(m.t==='waiting'){event('waiting');return;}if(m.t==='peer-left'){halt('closed');return;}
   if(!paired){halt('denied');return;}
   if(m.t==='offer'){
    if(offered||typeof m.sdp!=='string'||m.sdp.length>48000||!m.sdp.startsWith('v=0')){halt('denied');return;}
    const sections=m.sdp.split(/\\r?\\n/).filter(l=>l.startsWith('m='));
    if(sections.length!==2||sections.filter(l=>l.startsWith('m=video ')).length!==1||sections.filter(l=>l.startsWith('m=application ')).length!==1){halt('denied');return;}
    offered=true;await pc.setRemoteDescription({type:'offer',sdp:m.sdp});if(closed)return;for(const c of pending)await pc.addIceCandidate(c);pending=[];
    await pc.setLocalDescription(await pc.createAnswer());if(!closed)signal({t:'answer',sdp:pc.localDescription.sdp});return;
   }
   if(m.t==='ice'){const c=m.candidate;if(c!==null&&(!c||typeof c.candidate!=='string'||c.candidate.length>2048)){halt('denied');return;}if(!pc.remoteDescription){if(pending.length>=100){halt('denied');return;}pending.push(c);}else await pc.addIceCandidate(c);return;}
   halt('denied');
  }).catch(()=>halt('failed'));};
  event('connecting');
 }catch{halt('failed')}
 video.addEventListener('click',e=>{if(!ready())return;const r=video.getBoundingClientRect(),w=video.videoWidth,h=video.videoHeight;if(!w||!h||w>1280||h>1280)return;const scale=Math.min(r.width/w,r.height/h),dw=w*scale,dh=h*scale;const x=(e.clientX-r.left-(r.width-dw)/2)/scale,y=(e.clientY-r.top-(r.height-dh)/2)/scale;if(x>=0&&x<w&&y>=0&&y<h)send({t:'tap',x:Math.floor(x),y:Math.floor(y)});});
 up.onclick=()=>send({t:'scroll',dx:0,dy:-240});down.onclick=()=>send({t:'scroll',dx:0,dy:240});close.onclick=()=>halt('closed');window.addEventListener('pagehide',()=>halt('closed'));
 })();`+'</script></body></html>';
}
