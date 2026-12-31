/**
 * Connection manager — one TerminalConnection per session id, shared across the
 * launch / auth / terminal / changes screens so reconnects never duplicate
 * sessions. Every screen registers its own listener and unsubscribes on
 * unmount; the connection itself (and its reconnect loop) is shared.
 */
import { TerminalConnection, GatewayEvent } from './gateway';
import { getGatewayUrl, getSessionCredential } from './secure-store';

const connections = new Map<string, TerminalConnection>();

export function getExistingConnection(sid: string): TerminalConnection | undefined {
  return connections.get(sid);
}

export async function ensureConnection(sid: string, onEvent?: (e: GatewayEvent) => void): Promise<TerminalConnection> {
  const existing = connections.get(sid);
  if (existing) {
    if (onEvent) existing.subscribe(onEvent);
    return existing;
  }
  const gateway = await getGatewayUrl();
  const token = await getSessionCredential(sid);
  if (!token) throw new Error('No session credential found — start a new session.');
  const conn = new TerminalConnection(gateway, sid, token, onEvent);
  connections.set(sid, conn);
  return conn;
}

export function removeConnectionListener(sid: string, onEvent: (e: GatewayEvent) => void): void {
  connections.get(sid)?.unsubscribe(onEvent);
}

export function disposeConnection(sid: string): void {
  const conn = connections.get(sid);
  if (conn) {
    conn.close();
    connections.delete(sid);
  }
}
