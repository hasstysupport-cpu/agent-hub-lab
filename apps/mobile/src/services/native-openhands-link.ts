/** Candidate only: upstream Canvas 1.60.0 one-use device pairing.
 * The upstream redemption returns the full instance's session API key. A
 * trusted host MUST isolate the Canvas instance AND its HTTPS origin to the
 * exact Agent Hub session, and revoke/tear it down at close or logout.
 * This validator is not enrollment, an issuer, revocation, or a launcher.
 * Never accept pairing URLs from user input, logs or agent output.
 */
import type { EnrolledWebHost,NativeWebLink } from './native-open-code-link';
export const OPENHANDS_CANVAS_PAIR_VERSION='1.60.0' as const;
export type EnrolledOpenHandsHost=EnrolledWebHost&{
 agentId:'openhands';
 canvasVersion:typeof OPENHANDS_CANVAS_PAIR_VERSION;
 isolation:'single-session-instance';
 revokeOnClose:true;
};
export type NativeOpenHandsLink=NativeWebLink&{kind:'openhands-native-link'};
const validSid=/^[a-f0-9]{16,64}$/;
const validHost=/^[A-Za-z0-9_-]{16,80}$/;
// Canvas randomBytes(32).toString('base64url'), with canonical final bits.
const pairFragment=/^#[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;
const maxLife=5*60_000;
function originOf(value:unknown):string|null{
 if(typeof value!=='string')return null;
 try{const u=new URL(value);return u.protocol==='https:'&&u.origin===value&&!u.username&&!u.password&&!u.search&&!u.hash&&!!u.hostname?u.origin:null;}catch{return null}
}
export function decodeNativeOpenHandsLink(host:EnrolledOpenHandsHost,raw:unknown,now=Date.now()):NativeOpenHandsLink|null{
 if(!host||host.provider!=='authorized-development-host'||host.agentId!=='openhands'||host.canvasVersion!==OPENHANDS_CANVAS_PAIR_VERSION||host.isolation!=='single-session-instance'||host.revokeOnClose!==true||!validSid.test(host.sessionId)||!validHost.test(host.hostId)||!Number.isSafeInteger(host.ownerId)||host.ownerId<1||!Number.isSafeInteger(now))return null;
 const origin=originOf(host.origin);if(!origin||!raw||typeof raw!=='object')return null;
 const g=raw as Record<string,unknown>;
 if(g.schema!==1||g.kind!=='openhands-native-link'||g.owner_id!==host.ownerId||g.host_id!==host.hostId||g.session_id!==host.sessionId||g.canvas_version!==OPENHANDS_CANVAS_PAIR_VERSION||g.isolation!=='single-session-instance'||g.revoke_on_close!==true||typeof g.expires_at!=='number'||!Number.isSafeInteger(g.expires_at)||g.expires_at<=now||g.expires_at-now>maxLife||typeof g.url!=='string'||g.url.length>1024)return null;
 try{
  const u=new URL(g.url);
  // Exact native npm stack route. No arbitrary target, URL credentials,
  // search tokens, alternative paths or redirect-bearing query.
  if(u.origin!==origin||u.protocol!=='https:'||u.href!==g.url||u.username||u.password||u.search||u.pathname!=='/pair'||!pairFragment.test(u.hash))return null;
  return Object.freeze({kind:'openhands-native-link',url:u.href,origin,hostId:host.hostId,sessionId:host.sessionId,expiresAt:g.expires_at});
 }catch{return null}
}
/** Local consumption plus upstream one-use redemption; a retry requires a new grant. */
export function createNativeOpenHandsLaunch(link:NativeOpenHandsLink){
 let available=true;
 return (now=Date.now()):string|null=>{
  if(!available||!Number.isSafeInteger(now)||link.expiresAt<=now)return null;
  available=false;return link.url;
 };
}
