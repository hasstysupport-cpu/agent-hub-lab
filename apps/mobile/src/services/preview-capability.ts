/** Validate the response before passing only the scoped, HTTPS-issued viewer
 * capability to Android. Server time is authoritative; a phone clock even
 * 1–2 seconds slow used to reject a fresh full-length token as "invalid".
 * The gateway still verifies its signature, owner, session and expiry on
 * every request. Never increase the server-granted life of a token. */
const MAX_LIFE_MS = 15 * 60_000;
export type ParsedPreview =
  | {status:'ready';viewerToken:string;version:string;expiresAt:number}
  | {status:'response'|'clock'|'authorization'};

export function parsePreviewCapability(body:unknown,sid:string,clientToken:string,serverDate:string|null,receivedAt:number):ParsedPreview{
  if(!body||typeof body!=='object')return {status:'response'};
  const data=body as Record<string,unknown>,expiry=data.expires_at;
  if(data.schema!==1||data.session_id!==sid||data.status!=='ready'||data.provider!=='opencode'||
    typeof data.version!=='string'||!/^\d+\.\d+\.\d+$/.test(data.version)||
    typeof expiry!=='number'||!Number.isSafeInteger(expiry)||
    typeof data.viewer_token!=='string'||data.viewer_token===clientToken||
    data.viewer_token.length<32||data.viewer_token.length>8192||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(data.viewer_token))return {status:'response'};
  // HTTP Date is sent by the same authenticated HTTPS gateway, in seconds.
  // Allow its rounding only, and use a local relative deadline with a margin
  // for network transit. A missing Date falls back to strict local time.
  const parsedDate=serverDate?Date.parse(serverDate):NaN;
  const serverNow=Number.isFinite(parsedDate)?parsedDate:receivedAt;
  const remaining=expiry-serverNow;
  if(!Number.isFinite(receivedAt)||remaining>MAX_LIFE_MS+1000)return {status:'clock'};
  if(remaining<=2000)return {status:'authorization'};
  return {status:'ready',viewerToken:data.viewer_token,version:data.version,
    expiresAt:receivedAt+Math.min(MAX_LIFE_MS,remaining)-2000};
}
