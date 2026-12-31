/** Enrollment and pairing are issued only by the existing authenticated
 * session gateway. No URL, token, or host record from agent output/user input.
 * An issuer must independently verify owner, session, enrolled development
 * host identity and dedicated session origin before creating a new pair. */
import {decodeNativeWebLink,createNativeWebLaunch,type EnrolledWebHost} from './native-open-code-link';
export type DirectNativeSource={kind:'opencode-native';sid:string;url:string;origin:string};
export type NativeCapability={status:'ready';source:DirectNativeSource;expiresAt:number;bootstrapExpiresAt:number}|{status:'absent'|'authorization'|'invalid'|'response'|'network'|'timeout'|'waiting'};
export type NativeCurrent={signal:AbortSignal;isCurrent:()=>boolean};
const SID=/^[a-f0-9]{16,64}$/;
const HOST=/^[A-Za-z0-9_-]{16,80}$/;
function originOf(raw:unknown):string|null{
 if(typeof raw!=='string')return null;
 try{const u=new URL(raw);return u.protocol==='https:'&&typeof u.hostname==='string'&&u.hostname&&(!u.username&&!u.password&&!u.search&&!u.hash)&&u.pathname==='/'&&u.origin===raw?u.origin:null}catch{return null}
}
function enrolled(raw:unknown,sid:string,ownerId:number,gatewayOrigin:string):EnrolledWebHost|null{
 if(!raw||typeof raw!=='object')return null;
 const data=raw as Record<string,unknown>;
 if(data.schema!==1||data.kind!=='opencode-native-host'||data.status!=='ready'||data.agent!=='opencode'||data.provider!=='authorized-development-host'||data.isolation!=='dedicated-session-origin'||data.owner_id!==ownerId||data.session_id!==sid||typeof data.host_id!=='string'||!HOST.test(data.host_id))return null;
 const origin=originOf(data.origin);
 // A direct host must be a distinct, dedicated session origin, not shared
 // gateway root. Server enrollment is authoritative; this is defense in depth.
 if(!origin||origin===gatewayOrigin)return null;
 return {provider:'authorized-development-host',hostId:data.host_id,sessionId:sid,ownerId,origin};
}
export async function requestNativeOpenCode(gateway:string,sid:string,ownerId:number,sessionCredential:string,current:NativeCurrent,fetcher:typeof fetch=fetch):Promise<NativeCapability>{
 const gatewayOrigin=originOf(gateway.replace(/\/$/,''));
 if(!gatewayOrigin||!SID.test(sid)||!Number.isSafeInteger(ownerId)||ownerId<=0||!sessionCredential||/[\r\n]/.test(sessionCredential))return {status:'invalid'};
 if(current.signal.aborted||!current.isCurrent())return {status:'authorization'};
 const endpoint=gatewayOrigin+'/api/sessions/'+sid+'/native-web',healthEndpoint=gatewayOrigin+'/health';
 const controller=new AbortController();
 const cancel=()=>controller.abort();
 current.signal.addEventListener('abort',cancel,{once:true});
 const timer=setTimeout(cancel,20000);
 let issuanceStarted=false;
 const allowed=()=>!controller.signal.aborted&&current.isCurrent();
 const discoverFeature=async()=>{
  if(!allowed())throw Error('cancelled');
  const r=await fetcher(healthEndpoint,{method:'GET',headers:{Accept:'application/json'},redirect:'error',cache:'no-store',signal:controller.signal});
  if(!allowed())throw Error('cancelled');
  if(r.redirected||(r.url&&r.url!==healthEndpoint))return 'authorization' as const;
  if(!r.ok)return 'network' as const;
  const body=await r.text();if(!allowed())throw Error('cancelled');
  if(body.length>16384)return 'response' as const;
  try{
   const h=JSON.parse(body);
   if(h?.ok!==true||h.service!=='agent-hub-gateway'||h.version!==1||typeof h.isolated_web_preview!=='boolean')return 'response' as const;
   if(h.native_web===true)return 'advertised' as const;
   // Exact legacy gateway health response predates this feature. The native
   // endpoint must not be probed on it (generic session GET returns 400).
   if(h.native_web===false||h.native_web===undefined)return 'absent' as const;
   return 'response' as const;
  }catch{return 'response' as const}
 };
 const call=async(method:'GET'|'POST',host?:EnrolledWebHost)=>{
  if(!allowed())throw Error('cancelled');
  const r=await fetcher(endpoint,{method,headers:{Authorization:'Bearer '+sessionCredential,Accept:'application/json',...(host?{'content-type':'application/json'}:{})},...(host?{body:JSON.stringify({schema:1,kind:'opencode-native-link',host_id:host.hostId})}:{}),redirect:'error',cache:'no-store',signal:controller.signal});
  if(!allowed())throw Error('cancelled');
  if(r.redirected||(r.url&&r.url!==endpoint))return {status:'authorization' as const};
  if(r.status===401||r.status===403)return {status:'authorization' as const};
  // Only initial explicit absence allows the caller to try the independently
  // authenticated legacy preview. Never downgrade a host/grant that failed.
  if(r.status===404)return {status:'response' as const};
  if(r.status===503)return {status:'waiting' as const};
  if(!r.ok)return {status:'network' as const};
  const body=await r.text();if(!allowed())throw Error('cancelled');
  if(body.length>16384)return {status:'response' as const};
  try{return {status:'ok' as const,data:JSON.parse(body) as unknown}}catch{return {status:'response' as const}}
 };
 try{
  const feature=await discoverFeature();
  if(feature!=='advertised')return {status:feature};
  const discovery=await call('GET');
  // GET discovery has no one-use issuance side effect: waiting/network may retry.
  if(discovery.status!=='ok')return {status:discovery.status};
  const host=enrolled(discovery.data,sid,ownerId,gatewayOrigin);
  if(!host)return {status:'response'};
  // A lost POST response may represent a minted grant. Without issuer
  // idempotency/supersession, never automatically repeat that issuance.
  issuanceStarted=true;
  const issued=await call('POST',host);
  if(issued.status!=='ok')return {status:issued.status==='authorization'?'authorization':'response'};
  if(!allowed())return {status:'authorization'};
  const grant=decodeNativeWebLink(host,issued.data);
  const lease=(issued.data as {lease_expires_at?:unknown}|null)?.lease_expires_at;
  const now=Date.now();
  // Bootstrap code expiry is not the independently authorized session lease.
  // Issuer must cap the lease to the enrolled host + session expiry.
  if(!grant||typeof lease!=='number'||!Number.isSafeInteger(lease)||lease<grant.expiresAt||lease>now+6*60*60_000)return {status:'response'};
  const url=createNativeWebLaunch(grant)();
  if(!url)return {status:'authorization'};
  // A consumed pairing URL is mounted once in a fresh native browser profile.
  // Client session credential never appears in this source.
  return {status:'ready',source:{kind:'opencode-native',sid,url,origin:grant.origin},expiresAt:lease,bootstrapExpiresAt:grant.expiresAt};
 }catch{return {status:current.signal.aborted||!current.isCurrent()?'authorization':issuanceStarted?'response':controller.signal.aborted?'timeout':'network'}}
 finally{clearTimeout(timer);current.signal.removeEventListener('abort',cancel)}
}
