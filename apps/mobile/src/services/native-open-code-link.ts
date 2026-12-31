/** Validate a native, one-use OpenCode connection grant from an enrolled host.
 * This is a transport boundary, not a credential issuer or relay.  The trusted
 * issuer must authenticates owner+session+host and mint a fresh genuine link.
 * Never accept URLs pasted from chat, agent output, launch logs or route params.
 */
export type EnrolledWebHost = {
  hostId: string; ownerId: number; sessionId: string;
  origin: string; provider: 'authorized-development-host';
};
export type NativeWebLink = Readonly<{url:string;origin:string;sessionId:string;hostId:string;expiresAt:number}>;
const sid = /^[a-f0-9]{16,64}$/;
const hostId = /^[a-zA-Z0-9_-]{16,80}$/;
const pairPath = /^\/auth\/connect\/[A-Za-z0-9_-]{16,128}$/;
const maxLife = 5*60_000;
function trustedOrigin(input:unknown):string|null{
  if(typeof input!=='string')return null;
  try{const u=new URL(input);
    if(u.protocol!=='https:'||u.origin!==input||u.username||u.password||u.search||u.hash||!u.hostname)return null;
    return u.origin;
  }catch{return null}
}
export function decodeNativeWebLink(host:EnrolledWebHost, raw:unknown, now=Date.now()):NativeWebLink|null{
  if(host.provider!=='authorized-development-host'||!sid.test(host.sessionId)||!hostId.test(host.hostId)||!Number.isSafeInteger(host.ownerId)||host.ownerId<=0)return null;
  const origin=trustedOrigin(host.origin);
  if(!origin||!raw||typeof raw!=='object')return null;
  const g=raw as Record<string,unknown>;
  if(g.schema!==1||g.kind!=='opencode-native-link'||g.owner_id!==host.ownerId||g.session_id!==host.sessionId||g.host_id!==host.hostId||typeof g.expires_at!=='number'||!Number.isSafeInteger(g.expires_at)||g.expires_at<=now||g.expires_at-now>maxLife)return null;
  if(typeof g.url!=='string'||g.url.length>1024)return null;
  try{
    const u=new URL(g.url);
    if(u.origin!==origin||u.protocol!=='https:'||u.username||u.password||u.search||u.hash||!pairPath.test(u.pathname)||u.href!==g.url)return null;
    return Object.freeze({url:u.href,origin,sessionId:host.sessionId,hostId:host.hostId,expiresAt:g.expires_at});
  }catch{return null}
}
/** Consume the launch URL once in memory, with fresh authorization on retry. */
export function createNativeWebLaunch(link:NativeWebLink){
  let available=true;
  return (now=Date.now()):string|null=>{
    if(!available||link.expiresAt<=now)return null;
    available=false;return link.url;
  };
}
