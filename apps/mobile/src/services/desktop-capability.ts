/**
 * Candidate contract for a user-authorized self-hosted graphical session.
 * Keep Desktop disabled in main until an authenticated backend actually
 * satisfies this contract and passes native Android round-trip verification.
 */
import { isEligibleGraphicalHost, type GraphicalHostPlatform } from '../../../../packages/protocol/src/desktop-host';

import { DESKTOP_PEER_BASE, desktopPeerDocument, parseDesktopPair, permitsDesktopPeerNavigation, validDesktopAgent, validDesktopLease, type DesktopPair } from './desktop-peer';

export interface DesktopRfbReady {
  status: 'ready';
  sessionId: string;
  agentId:string;
  windowLease:string;
  hostEpoch:string;
  scope:'application-window';
  protocol: 'rfb';
  hostPlatform: GraphicalHostPlatform;
  hostProvider: 'authorized-self-hosted';
  origin: string;
  viewerPath: string;
  wsPath: string;
  viewerToken: string;
  expiresAt: number;
  width: number;
  height: number;
}
/** A distinct, owner-enrolled graphical application peer; no manual URL and no
 * current Actions runner may supply this capability. The gateway must only
 * issue it after owner consent and verified OS window-scoped capture/control. */
export interface DesktopPeerReady {
  status:'ready';
  sessionId:string;
  agentId:string;
  windowLease:string;
  hostEpoch:string;
  scope:'application-window';
  protocol:'webrtc';
  hostPlatform:GraphicalHostPlatform;
  hostProvider:'authorized-self-hosted';
  origin:string;
  pair:DesktopPair;
  expiresAt:number;
  width:number;
  height:number;
}
export type DesktopReady = DesktopRfbReady | DesktopPeerReady;
export type DesktopUnavailable = { status: 'unsupported' | 'starting' | 'closed' | 'denied' | 'unreachable'; reason: string };
export type DesktopCapability = DesktopReady | DesktopUnavailable;
const unavailable = (status: DesktopUnavailable['status'], reason: string): DesktopUnavailable => ({status, reason});
export const validDesktopSid = (sid: string): boolean => /^[a-f0-9]{16,64}$/.test(sid);

export function desktopGateway(gateway: string): string | null {
  try {
    const url = new URL(gateway);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) return null;
    return url.origin;
  } catch { return null; }
}

export function desktopCapabilityURL(gateway: string, sid: string): string | null {
  const origin = desktopGateway(gateway);
  return origin && validDesktopSid(sid) ? `${origin}/api/sessions/${sid}/desktop` : null;
}

/** A ready response is meaningful only with actual server-verified first
 * framebuffer and both input round trips for this session. Never use an
 * externally supplied URL or host, or allow the client to pick a VNC target.
 */
export function decodeDesktopCapability(gateway: string, sid: string, raw: unknown, now = Date.now(), expectedAgent?:string): DesktopCapability {
  const origin = desktopGateway(gateway);
  if (!origin || !validDesktopSid(sid)) return unavailable('denied', 'Invalid secure gateway or session ID.');
  if (!raw || typeof raw !== 'object') return unavailable('denied', 'Invalid desktop capability response.');
  const value = raw as Record<string, unknown>;
  if ((value.schema !== 1 && value.schema !== 2) || value.session_id !== sid) return unavailable('denied', 'Desktop capability is not valid for this session.');
  if (value.status === 'unsupported') return unavailable('unsupported', 'The authorized desktop backend is not available.');
  if (value.status === 'starting') return unavailable('starting', 'Desktop backend is still starting.');
  if (value.status === 'closed') return unavailable('closed', 'Desktop session is closed.');
  if (value.status !== 'ready' || !((value.schema === 1 && value.protocol === 'rfb') || (value.schema === 2 && value.protocol === 'webrtc'))) return unavailable('denied', 'Desktop display protocol is not authorized.');
  const host = {provider:value.host_provider,platform:value.host_platform};
  if (!isEligibleGraphicalHost(host)) return unavailable('unsupported', 'Desktop requires a verified, enrolled non-Linux graphical host.');
  // Current app only permits an owner-enrolled application window for the
  // exact selected agent. Legacy records without an agent cannot open Desktop.
  // The gateway verifies this identity/lease against its session and native host.
  if(!validDesktopAgent(expectedAgent)||value.agent_id!==expectedAgent||value.scope!=='application-window'||
      !validDesktopLease(value.window_lease)||!validDesktopLease(value.host_epoch))
    return unavailable('denied','Desktop is not bound to the selected agent/window lease.');
  const identity={agentId:expectedAgent,windowLease:value.window_lease,hostEpoch:value.host_epoch,scope:'application-window' as const};
  if (value.schema === 2) {
    // No URL supplied by a runner or a remote peer. The trusted gateway can
    // expose its own dedicated signal route after host enrollment is implemented.
    if (value.scope !== 'application-window' || value.signal_path !== '/signal' ||
        value.viewer_url !== undefined || value.signal_url !== undefined ||
        value.target_host !== undefined || value.target_port !== undefined ||
        value.viewer_path !== undefined || value.ws_path !== undefined)
      return unavailable('denied', 'Untrusted desktop peer target.');
    const ws = new URL(origin); ws.protocol = 'wss:'; ws.pathname = '/signal';
    const pair = typeof value.viewer_token === 'string' ? parseDesktopPair(ws.toString(), value.viewer_token, now) : null;
    const proof = value.evidence as Record<string, unknown> | undefined;
    const width = value.width, height = value.height;
    if (!pair || !pair.binding || pair.binding.sessionId!==sid || pair.binding.agentId!==identity.agentId || pair.binding.windowLease!==identity.windowLease || pair.binding.hostEpoch!==identity.hostEpoch || pair.room !== value.room || pair.expiresAt !== value.expires_at ||
        pair.expiresAt > now + 10 * 60_000)
      return unavailable('denied', 'Invalid owner-bound viewer authorization.');
    if (!Number.isInteger(width) || !Number.isInteger(height) ||
        typeof width !== 'number' || typeof height !== 'number' ||
        width < 320 || height < 200 || width > 4096 || height > 2160 ||
        width * height > 8_847_360)
      return unavailable('denied', 'Invalid or unsupported window dimensions.');
    if (!proof || proof.native_window_verified !== true || proof.owner_consent_active !== true ||
        proof.window_scoped_control_verified !== true || proof.framebuffer_verified !== true ||
        proof.pointer_round_trip_verified !== true || proof.keyboard_round_trip_verified !== true)
      return unavailable('starting', 'Waiting for an authorized native application window.');
    return {status:'ready',sessionId:sid,...identity,protocol:'webrtc',hostProvider:host.provider,hostPlatform:host.platform,origin,pair,expiresAt:pair.expiresAt,width,height};
  }
  const path = `/desktop/${sid}/`;
  if (value.viewer_path !== path || value.ws_path !== `${path}ws` || value.viewer_url !== undefined || value.target_host !== undefined || value.target_port !== undefined) return unavailable('denied', 'Desktop target is not the fixed authenticated session route.');
  const expiry = value.expires_at;
  // Server-issued capability must be short-lived and checked before opening.
  if (typeof expiry !== 'number' || !Number.isFinite(expiry) || expiry <= now || expiry > now + 10 * 60_000) return unavailable('denied', 'Desktop authorization is expired or invalid.');
  if (typeof value.viewer_token !== 'string' || value.viewer_token.length < 16 || value.viewer_token.length > 8192 || /[\s\u0000-\u001f]/.test(value.viewer_token)) return unavailable('denied', 'Invalid viewer authorization.');
  const width = value.width;
  const height = value.height;
  if (typeof width !== 'number' || typeof height !== 'number' || !Number.isInteger(width) || !Number.isInteger(height) || width < 320 || height < 200 || width > 4096 || height > 2160 || width * height > 8_847_360) return unavailable('denied', 'Invalid or unsupported framebuffer dimensions.');
  const proof = value.evidence as Record<string, unknown> | undefined;
  if (!proof || proof.native_window_verified !== true || proof.owner_consent_active !== true || proof.window_scoped_control_verified !== true || proof.isolated_application_framebuffer_verified !== true || proof.framebuffer_verified !== true || proof.pointer_round_trip_verified !== true || proof.keyboard_round_trip_verified !== true) return unavailable('starting', 'Waiting for real framebuffer and pointer/keyboard verification.');
  return {status:'ready',sessionId:sid,...identity,protocol:'rfb',hostProvider:host.provider,hostPlatform:host.platform,origin,viewerPath:path,wsPath:path+'ws',viewerToken:value.viewer_token,expiresAt:expiry,width,height};
}

export function desktopViewerSource(ready: DesktopRfbReady, now = Date.now()): {uri:string;headers:{Authorization:string}} | null {
  if (!isEligibleGraphicalHost({provider:ready.hostProvider,platform:ready.hostPlatform})||ready.scope!=='application-window'||!validDesktopAgent(ready.agentId)||!validDesktopLease(ready.windowLease)||!validDesktopLease(ready.hostEpoch)) return null;
  if (ready.expiresAt <= now || ready.expiresAt > now + 10 * 60_000 || typeof ready.viewerToken !== 'string' || ready.viewerToken.length < 16 || ready.viewerToken.length > 8192 || /[\s\u0000-\u001f]/.test(ready.viewerToken)) return null;
  const origin = desktopGateway(ready.origin);
  if (!origin || !validDesktopSid(ready.sessionId) || ready.viewerPath !== `/desktop/${ready.sessionId}/`) return null;
  return {uri:origin+ready.viewerPath,headers:{Authorization:`Bearer ${ready.viewerToken}`}};
}

/** Only the trusted in-session viewer document is allowed as top-level navigation.
 * The server must still authorize and secure every individual asset/WS request.
 */
export function permitsDesktopNavigation(ready: DesktopRfbReady, candidate: string): boolean {
  try {
    const parsed=new URL(candidate);
    return parsed.protocol==='https:' && !parsed.username && !parsed.password && !parsed.search && parsed.origin===ready.origin &&
      (parsed.pathname===ready.viewerPath || parsed.pathname===ready.viewerPath+'index.html');
  } catch { return false; }
}

export function desktopSessionViewerSource(ready: DesktopReady, ar=false, now=Date.now()): {uri:string;headers:{Authorization:string}} | {html:string;baseUrl:string} | null {
  if (ready.protocol === 'rfb') return desktopViewerSource(ready, now);
  const origin=desktopGateway(ready.origin);
  if (!origin || !isEligibleGraphicalHost({provider:ready.hostProvider,platform:ready.hostPlatform}) || ready.scope!=='application-window'||!validDesktopAgent(ready.agentId)||!validDesktopLease(ready.windowLease)||!validDesktopLease(ready.hostEpoch)||
      !validDesktopSid(ready.sessionId) || ready.expiresAt<=now || ready.expiresAt>now+10*60_000) return null;
  const ws=new URL(origin);ws.protocol='wss:';ws.pathname='/signal';
  const pair=parseDesktopPair(ws.toString(),ready.pair.token,now);
  if(!pair||!pair.binding||pair.binding.sessionId!==ready.sessionId||pair.binding.agentId!==ready.agentId||pair.binding.windowLease!==ready.windowLease||pair.binding.hostEpoch!==ready.hostEpoch||pair.endpoint!==ready.pair.endpoint||pair.room!==ready.pair.room||
      pair.nonce!==ready.pair.nonce||pair.expiresAt!==ready.expiresAt)return null;
  try { return {html:desktopPeerDocument(pair,ar),baseUrl:DESKTOP_PEER_BASE}; } catch { return null; }
}
export function permitsDesktopSessionNavigation(ready:DesktopReady,url:string):boolean {
  return ready.protocol==='rfb'?permitsDesktopNavigation(ready,url):permitsDesktopPeerNavigation(url);
}
export type DesktopViewerEvent = 'connecting' | 'connected' | 'disconnected' | 'denied' | 'error';
export function desktopViewerEvent(sid: string, text: string): DesktopViewerEvent | null {
  if (!validDesktopSid(sid) || text.length>1024) return null;
  try {
    const data=JSON.parse(text) as Record<string,unknown>;
    if(data.schema!==1||data.session_id!==sid)return null;
    if(data.type==='connecting'||data.type==='connected'||data.type==='disconnected'||data.type==='denied'||data.type==='error')return data.type;
  } catch { /* ignore untrusted/malformed message */ }
  return null;
}

export async function requestDesktopCapability(gateway:string,sid:string,sessionToken:string,fetcher:typeof fetch=fetch,expectedAgent?:string):Promise<DesktopCapability>{
  const url=desktopCapabilityURL(gateway,sid);
  if(!validDesktopAgent(expectedAgent))return unavailable('denied','Missing selected agent for Desktop.');
  if(!url||!sessionToken||/[\r\n]/.test(sessionToken))return unavailable('denied','Missing secure session authorization.');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),10_000);
  try {
    const response=await fetcher(url,{method:'GET',headers:{Authorization:`Bearer ${sessionToken}`,Accept:'application/json'},cache:'no-store',redirect:'error',signal:controller.signal});
    // Don't accept a redirected capability even on clients which ignore redirect:error.
    if(response.redirected || (response.url && response.url!==url))return unavailable('denied','Unexpected desktop capability redirect.');
    if(response.status===404||response.status===501)return unavailable('unsupported','No authorized desktop backend on this gateway.');
    if(response.status===401||response.status===403)return unavailable('denied','Session authorization failed.');
    if(response.status===503)return unavailable('starting','Desktop backend not ready.');
    if(!response.ok)return unavailable('unreachable','Desktop capability request failed.');
    const length=Number(response.headers.get('content-length')||0);
    if(length>16_384)return unavailable('denied','Invalid desktop capability response.');
    const text=await response.text();
    if(text.length>16_384)return unavailable('denied','Invalid desktop capability response.');
    return decodeDesktopCapability(gateway,sid,JSON.parse(text),Date.now(),expectedAgent);
  } catch { return unavailable('unreachable','Could not verify desktop capability.'); }
  finally {clearTimeout(timer);}
}

