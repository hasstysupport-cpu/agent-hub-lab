/** Memory-only experimental host pairing grant. No route params, clipboard,
 * PAT, or ordinary gateway credential may provide a file endpoint or token. */
import {getAccountScope,isAccountCurrent,subscribeAccountScope,type AccountScope} from './secure-store';
import {workspaceFilesTransport} from './workspace-files';
import type {WorkspaceFilesTransport} from '../components/WorkspaceFilesPanel';
const MAX_TTL=5*60*1000;
const SID=/^[a-f0-9]{16,64}$/;
const FILE_TOKEN=/^ahf_[A-Za-z0-9_-]{43}$/;
export interface VerifiedFilePairing {
 ownerId:number; sessionId:string; hostType:'user-authorized-development';
 scope:'workspace-files'; origin:string; endpoint:string; token:string; expiresAt:number;
}
type Active={owner:AccountScope;grant:VerifiedFilePairing;transport:WorkspaceFilesTransport;timer:ReturnType<typeof setTimeout>};
const active=new Map<string,Active>();
const listeners=new Set<()=>void>();
function notify(){for(const fn of listeners){try{fn();}catch{/* subscriber */}}}
export function subscribeFileCapabilities(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}
export function revokeFileCapability(sid:string){const old=active.get(sid);if(old){clearTimeout(old.timer);active.delete(sid);notify();}}
subscribeAccountScope(()=>{for(const [sid,value] of active)if(!isAccountCurrent(value.owner))revokeFileCapability(sid);});
function valid(g:VerifiedFilePairing,sid:string,owner:AccountScope,now:number){
 try{
  const origin=new URL(g.origin),endpoint=new URL(g.endpoint);
  return g.ownerId===owner.id&&g.sessionId===sid&&SID.test(sid)&&g.hostType==='user-authorized-development'&&g.scope==='workspace-files'
   &&origin.protocol==='https:'&&origin.origin===g.origin&&!origin.username&&!origin.password
   &&endpoint.origin===origin.origin&&endpoint.pathname==='/api/dev/sessions/'+sid+'/files'
   &&!endpoint.username&&!endpoint.password&&!endpoint.search&&!endpoint.hash&&FILE_TOKEN.test(g.token)
   &&Number.isSafeInteger(g.expiresAt)&&g.expiresAt>now&&g.expiresAt-now<=MAX_TTL;
 }catch{return false;}
}
/** Integration boundary: trusted pairing code must authenticate/pin the host,
 * bind challenge/proof to the current GitHub identity + session and verify the
 * host-issued file token response. No screen invokes this with a user URL.
 * Deliberately no production caller until that pairing transport is approved. */
export async function acceptHostFilePairing(sid:string,proof:unknown,verify:(proof:unknown,expected:{ownerId:number;sessionId:string})=>Promise<VerifiedFilePairing|null>):Promise<boolean>{
 const owner=await getAccountScope();if(!owner||!isAccountCurrent(owner)||!SID.test(sid))return false;
 let grant:VerifiedFilePairing|null;try{grant=await verify(proof,{ownerId:owner.id,sessionId:sid});}catch{return false;}
 if(!grant||!valid(grant,sid,owner,Date.now())||!isAccountCurrent(owner))return false;
 revokeFileCapability(sid);
 const g=Object.freeze({...grant});
 const live=()=>active.get(sid)?.grant===g&&isAccountCurrent(owner)&&g.expiresAt>Date.now();
 const transport=workspaceFilesTransport({endpoint:g.endpoint,sessionId:sid,isCurrent:live,getCredential:async()=>live()?g.token:null});
 const timer=setTimeout(()=>{if(active.get(sid)?.grant===g)revokeFileCapability(sid);},g.expiresAt-Date.now());
 active.set(sid,{owner,grant:g,transport,timer});notify();return true;
}
export function currentFileCapability(sid:string):WorkspaceFilesTransport|null{
 const v=active.get(sid);
 if(!v||!isAccountCurrent(v.owner)||v.grant.expiresAt<=Date.now())return null;
 return v.transport;
}
