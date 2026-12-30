import RFB from './core/rfb.js';
import K from './core/input/keysym.js';
import { fixedDesktopEndpoint, remoteTextKeysyms } from './policy.js';

const endpoint = fixedDesktopEndpoint(location.href);
const status = document.getElementById('status');
const waiting = document.getElementById('waiting');
const target = document.getElementById('viewer');
const fit = document.getElementById('fit');
const pan = document.getElementById('pan');
const panel = document.getElementById('textPanel');
const input = document.getElementById('textInput');
const keyActions = {esc:[K.XK_Escape,'Escape'],tab:[K.XK_Tab,'Tab'],enter:[K.XK_Return,'Enter'],backspace:[K.XK_BackSpace,'Backspace'],left:[K.XK_Left,'ArrowLeft'],right:[K.XK_Right,'ArrowRight'],up:[K.XK_Up,'ArrowUp'],down:[K.XK_Down,'ArrowDown']};
let rfb = null;
let connected = false;
let closing = false;
function post(type) {
  if(!endpoint)return;
  // Session-bound event only; never send credentials, host URLs or key text
  // through the React Native message channel.
  window.ReactNativeWebView?.postMessage(JSON.stringify({schema:1,session_id:endpoint.sid,type}));
}
function setStatus(message, type) {
  status.textContent=message;
  if(type!=='connected'){waiting.hidden=false;waiting.textContent=message}
  else waiting.hidden=true;
  if(type)post(type);
}
function enable(on) {
  connected=on;
  for(const id of [...Object.keys(keyActions),'focus','text'])document.getElementById(id).disabled=!on;
  pan.disabled=!on||!!rfb?.scaleViewport;
  if(!on){panel.hidden=true;input.value=''}
}
function disconnect(reason, type) {
  if(closing)return;closing=true;
  enable(false);setStatus(reason,type);
  try{rfb?.disconnect()}catch{}
}
if(!endpoint) {
  setStatus('Secure desktop route required','denied');
  fit.disabled=true;
} else {
  try {
    // Fixed same-origin WSS endpoint. Session authorization comes from the
    // gateway's short-lived HttpOnly cookie established on the viewer document.
    // No external URL, target port, raw RFB password, URL token or public tunnel.
    setStatus('Connecting to authenticated display…','connecting');
    rfb = new RFB(target, endpoint.wsUrl, { shared:false });
    rfb.scaleViewport=true;
    rfb.clipViewport=false;
    rfb.resizeSession=false;
    rfb.dragViewport=false;
    rfb.viewOnly=false;
    rfb.focusOnClick=true;
    rfb.background='#0a0e15';
    rfb.addEventListener('connect',()=>{
      if(closing)return;
      enable(true);
      setStatus('VNC connected · input enabled','connected');
    });
    rfb.addEventListener('disconnect',()=>{
      if(closing)return;
      enable(false);setStatus('Desktop disconnected','disconnected');
    });
    rfb.addEventListener('securityfailure',()=>disconnect('Desktop authorization refused','denied'));
    rfb.addEventListener('credentialsrequired',()=>disconnect('Desktop authorization required','denied'));
    // No clipboard bridging: an incoming remote clipboard event is not copied
    // to Android, and local text is sent only by an explicit user action.
  }catch{disconnect('Could not start desktop viewer','error')}
}
fit.onclick=()=>{
  if(!rfb)return;
  rfb.scaleViewport=!rfb.scaleViewport;
  rfb.clipViewport=!rfb.scaleViewport;
  rfb.dragViewport=false;
  fit.textContent=rfb.scaleViewport?'Fit desktop':'1:1 desktop';
  fit.setAttribute('aria-pressed',String(rfb.scaleViewport));
  pan.setAttribute('aria-pressed','false');pan.disabled=!connected||rfb.scaleViewport;
};
pan.onclick=()=>{
  if(!connected||!rfb||rfb.scaleViewport)return;
  rfb.dragViewport=!rfb.dragViewport;
  pan.setAttribute('aria-pressed',String(rfb.dragViewport));
};
document.getElementById('focus').onclick=()=>{if(connected)rfb.focus({preventScroll:true})};
for(const [id,[keysym,code]] of Object.entries(keyActions)) {
 document.getElementById(id).onclick=()=>{if(connected){rfb.sendKey(keysym,code);rfb.focus({preventScroll:true})}};
}
document.getElementById('text').onclick=()=>{if(connected){panel.hidden=false;input.focus()}};
document.getElementById('cancelText').onclick=()=>{input.value='';panel.hidden=true;if(connected)rfb.focus({preventScroll:true})};
panel.onsubmit=e=>{
 e.preventDefault();
 if(!connected)return;
 const codes=remoteTextKeysyms(input.value);
 if(!codes.length)return;
 for(const keysym of codes)rfb.sendKey(keysym,'Unidentified');
 input.value='';panel.hidden=true;rfb.focus({preventScroll:true});
};
// WebView unload stops viewer transport. This does not stop the remote session;
// the authenticated backend owns its lifetime and revokes capability on close.
addEventListener('pagehide',()=>{closing=true;try{rfb?.disconnect()}catch{}});

