/**
 * Experimental self-hosted desktop gateway. A single owner-authorized,
 * fixed loopback VNC target per process. No public bind, arbitrary host/port,
 * general proxy, remote process launch, or automatic re-launch.
 */
import {createServer} from 'node:https';
import {connect} from 'node:net';
import {createHmac,createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {readFile,realpath,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {WebSocket,WebSocketServer} from 'ws';

const isSid=s=>typeof s==='string'&&/^[a-f0-9]{16,64}$/.test(s);
const AUD='agent-hub-desktop-viewer';
const MAX_TTL=10*60_000;
const hash=s=>createHash('sha256').update(s).digest();
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&timingSafeEqual(hash(a),hash(b));
const sign=(key,payload)=>createHmac('sha256',key).update(payload).digest('base64url');
export function mintDesktopViewerToken(key,sid,expiresAt,now=Date.now()){
  if(!Buffer.isBuffer(key)||key.length<32||!isSid(sid)||!Number.isSafeInteger(expiresAt)||expiresAt<=now||expiresAt>now+MAX_TTL)throw new Error('invalid viewer token parameters');
  const payload=Buffer.from(JSON.stringify({aud:AUD,session_id:sid,exp:expiresAt,nonce:randomBytes(16).toString('base64url')})).toString('base64url');
  return payload+'.'+sign(key,payload);
}
export function verifyDesktopViewerToken(key,token,sid,now=Date.now()){
  if(typeof token!=='string'||token.length>8192||!isSid(sid))return null;
  const parts=token.split('.');
  if(parts.length!==2||!equal(parts[1],sign(key,parts[0])))return null;
  try{
    const p=JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'));
    if(p.aud!==AUD||p.session_id!==sid||!Number.isSafeInteger(p.exp)||p.exp<=now||p.exp>now+MAX_TTL)return null;
    return {expiresAt:p.exp};
  }catch{return null}
}
export function validDesktopProof(proof,sid,port,now=Date.now()){
  return proof&&proof.session_id===sid&&proof.protocol==='rfb'&&proof.actual_desktop===true&&proof.synthetic!==true&&proof.target_port===port&&
    proof.framebuffer_verified===true&&proof.pointer_round_trip_verified===true&&proof.keyboard_round_trip_verified===true&&
    Number.isSafeInteger(proof.verified_at)&&now-proof.verified_at>=0&&now-proof.verified_at<=120_000&&
    Number.isInteger(proof.width)&&Number.isInteger(proof.height)&&proof.width>=320&&proof.width<=4096&&proof.height>=200&&proof.height<=2160;
}
const bearer=req=>{
  const m=/^Bearer ([^\s]+)$/.exec(req.headers.authorization||'');
  return m?m[1]:null;
};
const cookieToken=req=>{
  const cookies=String(req.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('ah_desktop='));
  return cookies.length===1?cookies[0].slice('ah_desktop='.length):null;
};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.wasm':'application/wasm'};
const json=(res,code,body)=>{res.writeHead(code,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(body))};
function exactOrigin(raw){
  try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==='/'?u:null}catch{return null}
}
function exactPath(value){
  if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||/[?#\\\u0000-\u001f]/.test(value)||/%(?:2e|2f|5c|00)/i.test(value))return null;
  if(value.split('/').some(x=>x==='.'||x==='..'))return null;
  return value;
}

export async function createSelfHostedDesktopServer(config){
 const origin=exactOrigin(config.origin);
 const sid=config.sessionId,port=config.vncPort;
 if(!origin||!isSid(sid)||!Number.isInteger(port)||port<5900||port>65535)throw new Error('invalid authorized session/time-independent loopback target configuration');
 if(typeof config.sessionToken!=='string'||config.sessionToken.length<32||/\s/.test(config.sessionToken)||!Buffer.isBuffer(config.signingKey)||config.signingKey.length<32)throw new Error('strong local session and signing credentials required');
 const viewerRoot=await realpath(config.viewerDir);
 const prefix='/desktop/'+sid+'/';
 const api='/api/sessions/'+sid+'/desktop';
 const wsPath=prefix+'ws';
 const readiness=typeof config.readiness==='function'?config.readiness:async()=>null;
 const socketServer=new WebSocketServer({noServer:true,maxPayload:1024*1024,perMessageDeflate:false});
 const peers=new Set();
 const pendingPeers=new Set();
 let closed=false;
 const matchesHost=req=>String(req.headers.host||'').toLowerCase()===origin.host.toLowerCase();
 const matchesHttpOrigin=req=>!req.headers.origin||req.headers.origin===origin.origin;
 const verified=req=>{
   // Never let ambiguous duplicate sources create a cross-session token fallback.
   const token=bearer(req)||cookieToken(req);
   return verifyDesktopViewerToken(config.signingKey,token,sid);
 };
 const securityHeaders={
   'cache-control':'no-store','x-content-type-options':'nosniff','x-frame-options':'DENY',
   'referrer-policy':'no-referrer',
   'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' wss://"+origin.host+"; worker-src 'self' blob:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
   'permissions-policy':'camera=(), microphone=(), geolocation=()',
 };
 const server=createServer(config.tls,async(req,res)=>{
   try{
     if(closed||!matchesHost(req)||!matchesHttpOrigin(req))return json(res,403,{error:'Untrusted desktop origin'});
     if(req.method!=='GET'&&req.method!=='HEAD')return json(res,405,{error:'Unsupported desktop method'});
     const path=exactPath(req.url);
     if(!path)return json(res,400,{error:'Invalid desktop route'});
     if(path===api){
       if(req.method!=='GET'||!equal(bearer(req),config.sessionToken))return json(res,401,{error:'Unauthorized session'});
       let proof=null;
       try{proof=await readiness()}catch{}
       if(!validDesktopProof(proof,sid,port)){
         return json(res,200,{schema:1,session_id:sid,status:'unsupported'});
       }
       const exp=Date.now()+5*60_000;
       const viewerToken=mintDesktopViewerToken(config.signingKey,sid,exp);
       return json(res,200,{schema:1,session_id:sid,status:'ready',protocol:'rfb',viewer_path:prefix,ws_path:wsPath,viewer_token:viewerToken,expires_at:exp,width:proof.width,height:proof.height,evidence:{framebuffer_verified:true,pointer_round_trip_verified:true,keyboard_round_trip_verified:true}});
     }
     if(!path.startsWith(prefix)||path===wsPath)return json(res,404,{error:'Unknown desktop route'});
     const auth=verified(req);
     if(!auth)return json(res,401,{error:'Desktop viewer authorization required'});
     const rel=path.slice(prefix.length)||'index.html';
     // Only this viewer's own HTML/CSS/JS and vendored noVNC assets.
     if(!['index.html','viewer.js','viewer.css','policy.js'].includes(rel)&&!(/^(core|vendor)\/[A-Za-z0-9_./-]+$/.test(rel)))return json(res,404,{error:'Unknown viewer asset'});
     if(rel.split('/').some(x=>x==='..'||x==='.'||x===''))return json(res,400,{error:'Invalid viewer asset path'});
     let file;
     try{file=await realpath(resolve(viewerRoot,rel));if(!file.startsWith(viewerRoot+sep))throw new Error('file escape')}catch{return json(res,404,{error:'Viewer asset unavailable'})}
     const info=await stat(file);
     const contentType=types[extname(file)];
     if(!info.isFile()||info.size>2*1024*1024||!contentType)return json(res,404,{error:'Viewer asset unavailable'});
     const headers={...securityHeaders,'content-type':contentType};
     // Initial WebView document receives the scoped capability in a header.
     // Only that document establishes a host-only, path-bound HttpOnly cookie.
     if(rel==='index.html'&&bearer(req)){
       const age=Math.max(1,Math.floor((auth.expiresAt-Date.now())/1000));
       headers['set-cookie']='ah_desktop='+bearer(req)+'; Path='+prefix+'; Max-Age='+age+'; HttpOnly; Secure; SameSite=Strict';
     }
     res.writeHead(200,headers);res.end(req.method==='HEAD'?undefined:await readFile(file));
   }catch{if(!res.headersSent)json(res,500,{error:'Desktop service unavailable'});else res.end()}
 });
 function rejectUpgrade(socket,status=403){socket.end('HTTP/1.1 '+status+' Rejected\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')}
 server.on('upgrade',(req,socket,head)=>{
    if(closed||!matchesHost(req)||req.headers.origin!==origin.origin||exactPath(req.url)!==wsPath)return rejectUpgrade(socket);
    const auth=verified(req);
    if(!auth)return rejectUpgrade(socket,401);
    if(peers.size+pendingPeers.size>0)return rejectUpgrade(socket,409);
    pendingPeers.add(socket);socket.once('close',()=>pendingPeers.delete(socket));
    socketServer.handleUpgrade(req,socket,head,ws=>{
      pendingPeers.delete(socket);peers.add(ws);
      // Port is immutable process configuration; never comes from URL/HTTP/WS.
      const upstream=connect({host:'127.0.0.1',port});
      upstream.setNoDelay(true);upstream.setTimeout(30_000);
      let done=false;let windowAt=Date.now(),inputBytes=0;
      const timer=setTimeout(()=>finish(1008,'Desktop authorization expired'),Math.max(1,auth.expiresAt-Date.now()));
      function finish(code=1000,reason='Desktop closed'){
        if(done)return;done=true;clearTimeout(timer);peers.delete(ws);
        upstream.destroy();
        if(ws.readyState===WebSocket.OPEN)ws.close(code,reason);
        else if(ws.readyState!==WebSocket.CLOSED)ws.terminate();
      }
      const connectTimer=setTimeout(()=>finish(1013,'Desktop unavailable'),5000);
      upstream.once('connect',()=>{clearTimeout(connectTimer);upstream.setTimeout(0)});
      upstream.on('data',chunk=>{
        if(done||ws.readyState!==WebSocket.OPEN)return;
        if(ws.bufferedAmount+chunk.length>4*1024*1024)return finish(1013,'Desktop stream backpressure');
        ws.send(chunk,{binary:true},e=>{if(e)finish(1011,'Desktop stream closed')});
      });
      upstream.on('error',()=>{clearTimeout(connectTimer);finish(1011,'Desktop upstream unavailable')});
      upstream.on('close',()=>{clearTimeout(connectTimer);finish()});
      upstream.on('timeout',()=>finish(1013,'Desktop upstream timeout'));
      ws.on('message',(payload,isBinary)=>{
        if(done)return;
        if(!isBinary)return finish(1003,'Binary desktop protocol required');
        const buf=Buffer.isBuffer(payload)?payload:Buffer.from(payload);
        const now=Date.now();
        if(now-windowAt>1000){inputBytes=0;windowAt=now}
        inputBytes+=buf.length;
        if(buf.length>64*1024||inputBytes>1024*1024||upstream.writableLength+buf.length>1024*1024)return finish(1008,'Desktop input limit reached');
        upstream.write(buf);
      });
      ws.on('close',()=>finish());ws.on('error',()=>finish());
    });
 });
 return {
   listen(listenPort){return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(listenPort,'127.0.0.1',()=>{server.removeListener('error',reject);resolve(server.address())})})},
   close(){closed=true;for(const socket of pendingPeers)socket.destroy();for(const ws of peers)ws.terminate();socketServer.close();server.closeAllConnections?.();return new Promise(resolve=>server.close(()=>resolve()))},
 };
}

