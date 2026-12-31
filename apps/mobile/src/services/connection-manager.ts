/**
 * Connection manager — exactly one live TerminalConnection and one asynchronous
 * credential read per session. Screens reuse the PTY; navigating is not a new
 * WebSocket connection or session.
 */
import { TerminalConnection, GatewayEvent } from './gateway';
import { getGatewayUrl, getSessionCredential, getAccountScope, isAccountCurrent, subscribeAccountScope } from './secure-store';

const connections = new Map<string, TerminalConnection>();
const pending = new Map<string, Promise<TerminalConnection>>();
// Sign-out/account switch closes only local sockets, never sends session.end.
subscribeAccountScope(scope => {
  if (scope) return;
  pending.clear();
  const previous = [...connections.values()];
  connections.clear();
  for (const conn of previous) conn.close();
});

export function getExistingConnection(sid: string): TerminalConnection | undefined {
  return connections.get(sid);
}

export async function ensureConnection(sid: string, onEvent?: (e: GatewayEvent) => void): Promise<TerminalConnection> {
  const scope = await getAccountScope();
  if (!scope || !isAccountCurrent(scope)) throw new Error('No account connected.');
  let conn = connections.get(sid);
  if (!conn) {
    let flight = pending.get(sid);
    if (!flight) {
      flight = (async () => {
        const gateway = await getGatewayUrl();
        const token = await getSessionCredential(sid);
        if (!token) throw new Error('No session credential found — start a new session.');
        if (!isAccountCurrent(scope) || pending.get(sid) !== flight) throw new Error('Session closed while connecting.');
        const created = new TerminalConnection(gateway, sid, token);
        connections.set(sid, created);
        return created;
      })();
      pending.set(sid, flight);
    }
    try { conn = await flight; }
    finally { if (pending.get(sid) === flight) pending.delete(sid); }
  }
  if (!isAccountCurrent(scope) || connections.get(sid) !== conn) throw new Error('Session closed while connecting.');
  if (onEvent) conn.subscribe(onEvent);
  return conn;
}

export function removeConnectionListener(sid: string, onEvent: (e: GatewayEvent) => void): void {
  connections.get(sid)?.unsubscribe(onEvent);
}

export function disposeConnection(sid: string): void {
  pending.delete(sid);
  const conn = connections.get(sid);
  connections.delete(sid);
  conn?.close();
}
