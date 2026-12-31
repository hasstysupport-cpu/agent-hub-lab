import { ensureConnection, removeConnectionListener, disposeConnection } from './connection-manager';
import { getGatewayUrl, getSessionCredential, deleteSessionCredential } from './secure-store';
import { sessionStatus, type GatewayEvent } from './gateway';
import { isConfirmedEnded, observedSessionState, type LiveState } from './session-lifecycle';
import type { SessionRecord } from './session-store';

export async function fetchSessionState(record: SessionRecord): Promise<LiveState> {
  if (isConfirmedEnded(record)) return record.phase as 'closed' | 'expired';
  try {
    const [url, credential] = await Promise.all([getGatewayUrl(), getSessionCredential(record.sid)]);
    if (!credential) return 'unknown';
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const status = await Promise.race([sessionStatus(url, record.sid, credential), new Promise<never>((_, reject) => {timer=setTimeout(()=>reject(new Error('Status timeout')),8000);})]);
      return observedSessionState(status);
    } finally { if(timer) clearTimeout(timer); }
  } catch { return 'unknown'; } // 401/404/transport failure isn't evidence a remote run ended.
}

export async function requestSessionStop(record: SessionRecord): Promise<'confirmed'|'unconfirmed'|'not-sent'> {
  if (isConfirmedEnded(record)) return 'confirmed';
  let sent = false;
  let settled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let listener: ((e: GatewayEvent) => void) | undefined;
  let settle: (result:'confirmed'|'unconfirmed'|'not-sent')=>void = () => {};
  const result = new Promise<'confirmed'|'unconfirmed'|'not-sent'>(resolve=> { settle = value => {if(!settled){settled=true;resolve(value);}}; });
  try {
    const connection = await ensureConnection(record.sid);
    listener = event => {
      if (event.type === 'session_closed') settle('confirmed');
      if (event.type === 'status' && event.phase === 'closed') settle('confirmed');
      // Send precisely once, never retry an ambiguous stop automatically.
      if (!sent && !settled && (event.type === 'status' || (event.type === 'connection' && event.state === 'open'))) {
        sent = connection.endSession();
      }
    };
    connection.subscribe(listener);
    if (!settled && !sent) sent=connection.endSession();
    if (!sent && !settled) connection.connect();
    timer = setTimeout(()=>settle(sent?'unconfirmed':'not-sent'),12000);
    return await result;
  } catch { return sent?'unconfirmed':'not-sent'; }
  finally { if(timer) clearTimeout(timer); if(listener) removeConnectionListener(record.sid,listener); }
}

export async function removeEndedCredential(record: SessionRecord): Promise<void> {
  if (!isConfirmedEnded(record)) throw new Error('Session end has not been confirmed.');
  await deleteSessionCredential(record.sid);
  disposeConnection(record.sid);
}
