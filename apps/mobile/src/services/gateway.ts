/**
 * Gateway client — session creation + authenticated WebSocket terminal stream.
 *
 * Auth model:
 *  1. The user's GitHub PAT is sent to the gateway ONCE (POST /api/sessions)
 *     to create the session; the gateway verifies it against the GitHub API.
 *  2. The phone then uses the returned short-lived, session-bound client token
 *     as its WebSocket credential — sent as the first control message because
 *     React Native's WebSocket API cannot set headers.
 *  3. Terminal data flows as binary frames; control events as JSON text.
 */

import {
  encodeTerminalInput,
  parseControl,
  ControlMessage,
  EventType,
  PROTOCOL_VERSION,
} from '../../../../packages/protocol/src/index';

export type GatewayEvent =
  | { type: 'status'; phase: string; data?: Record<string, unknown> }
  | { type: 'terminal'; text: string; seq: number }
  | { type: 'device_code'; url: string; code: string; raw?: string }
  | { type: 'git_status'; data: Record<string, unknown> }
  | { type: 'git_push_result'; data: Record<string, unknown> }
  | { type: 'auth_completed' }
  | { type: 'auth_failed'; message: string }
  | { type: 'runner_connected'; data: Record<string, unknown> }
  | { type: 'runner_disconnected'; code: number }
  | { type: 'agent_started'; agent: string; providerAuthenticated?: boolean }
  | { type: 'agent_exited'; code: number }
  | { type: 'session_closed'; reason?: string }
  | { type: 'session_error'; message: string; retryable?: boolean }
  | { type: 'connection'; state: 'connecting' | 'open' | 'closed' | 'error' };

export interface SessionCreateResult {
  session_id: string;
  client_token: string;
  gateway: string;
  expires_at: number;
}

const TIMEOUT_MS = 15000;

export class GatewayError extends Error {
  constructor(message: string, public status = 0) {
    super(message);
  }
}

export async function createSession(
  gatewayUrl: string,
  pat: string,
  repo: string,
  ref: string,
): Promise<SessionCreateResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${gatewayUrl.replace(/\/+$/, '')}/api/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${pat}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ repo, ref }),
      signal: controller.signal,
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new GatewayError(String(body.error || 'session creation failed'), res.status);
    }
    return body as unknown as SessionCreateResult;
  } catch (e) {
    if (e instanceof GatewayError) throw e;
    if (e instanceof Error && e.name === 'AbortError') throw new GatewayError('Gateway timeout');
    throw new GatewayError('Cannot reach the Agent Hub gateway');
  } finally {
    clearTimeout(timer);
  }
}

export async function sessionStatus(gatewayUrl: string, sid: string, token: string): Promise<Record<string, unknown>> {
  const res = await fetch(`${gatewayUrl.replace(/\/+$/, '')}/api/sessions/${sid}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new GatewayError('session status failed', res.status);
  return (await res.json()) as Record<string, unknown>;
}

type Listener = (event: GatewayEvent) => void;

export class TerminalConnection {
  private ws: WebSocket | null = null;
  private closedByUser = false;
  private lastSeq = 0;
  private reconnectAttempts = 0;
  private everOpened = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<Listener>();

  constructor(
    private gatewayUrl: string,
    private sid: string,
    private clientToken: string,
    listener?: Listener,
  ) {
    if (listener) this.listeners.add(listener);
  }

  /** Registers an event listener. Returns an unsubscribe function. */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  unsubscribe(listener: Listener): void {
    this.listeners.delete(listener);
  }

  connect(): void {
    this.closedByUser = false;
    this.emit({ type: 'connection', state: 'connecting' });
    const url = `${this.gatewayUrl.replace(/^http/, 'ws').replace(/\/+$/, '')}/ws/client?sid=${this.sid}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.everOpened = true;
      this.emit({ type: 'connection', state: 'open' });
      // First-message authentication (RN WebSocket cannot set headers).
      ws.send(JSON.stringify({ v: PROTOCOL_VERSION, t: 'auth', ts: Date.now(), d: { token: this.clientToken } }));
      // Ask for status + backlog after auth.
      ws.send(JSON.stringify({ v: PROTOCOL_VERSION, t: 'session.attach', ts: Date.now(), d: { last_seq: this.lastSeq } }));
      if (!this.heartbeat) {
        this.heartbeat = setInterval(() => {
          if (this.ws && this.ws.readyState === 1) {
            this.ws.send(JSON.stringify({ v: PROTOCOL_VERSION, t: 'ping' }));
          }
        }, 20000);
      }
    };

    ws.onmessage = (ev: WebSocketMessageEvent) => {
      const data = ev.data as ArrayBuffer | string;
      if (typeof data === 'string') {
        this.handleControl(data);
      } else if (data instanceof ArrayBuffer || (data as unknown) instanceof Uint8Array) {
        this.handleBinary(data);
      } else {
        const blob = data as unknown as { arrayBuffer?: () => Promise<ArrayBuffer> };
        if (blob && typeof blob.arrayBuffer === 'function') {
          blob.arrayBuffer().then((buf) => this.handleBinary(buf)).catch(() => undefined);
        }
      }
    };

    ws.onerror = () => {
      this.emit({ type: 'connection', state: 'error' });
    };

    ws.onclose = () => {
      this.emit({ type: 'connection', state: 'closed' });
      if (this.heartbeat) {
        clearInterval(this.heartbeat);
        this.heartbeat = null;
      }
      if (!this.closedByUser) this.scheduleReconnect();
    };
  }

  private scheduleReconnect() {
    if (this.closedByUser) return;
    this.reconnectAttempts += 1;
    // A session that never opened is probably gone (expired/ended/closed):
    // stop hammering the gateway after a few attempts.
    if (!this.everOpened && this.reconnectAttempts >= 3) {
      this.emit({ type: 'connection', state: 'closed' });
      return;
    }
    const delay = Math.min(2000 * this.reconnectAttempts, 15000);
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  private handleControl(raw: string): void {
    const msg = parseControl(raw);
    if (!msg) return;
    const d = (msg.d || {}) as Record<string, unknown>;
    switch (msg.t) {
      case 'session.ready':
      case 'session.status':
      case 'session.created':
        this.emit({ type: 'status', phase: String(d.phase || 'pending'), data: d });
        break;
      case 'auth.device_code':
        this.emit({ type: 'device_code', url: String(d.url || ''), code: String(d.code || ''), raw: String(d.raw || '') });
        break;
      case 'git.status':
        this.emit({ type: 'git_status', data: d });
        break;
      case 'git.push_result':
        this.emit({ type: 'git_push_result', data: d });
        break;
      case 'auth.completed':
        this.emit({ type: 'auth_completed' });
        break;
      case 'auth.failed':
        this.emit({ type: 'auth_failed', message: String(d.message || 'authentication failed') });
        break;
      case 'runner.connected':
        this.emit({ type: 'runner_connected', data: d });
        break;
      case 'runner.disconnected':
        this.emit({ type: 'runner_disconnected', code: Number(d.code || 0) });
        break;
      case 'agent.started':
        this.emit({ type: 'agent_started', agent: String(d.agent || 'codex'), providerAuthenticated: typeof d.provider_authenticated === 'boolean' ? d.provider_authenticated : undefined });
        break;
      case 'agent.exited':
        this.emit({ type: 'agent_exited', code: Number(d.exit_code ?? -1) });
        break;
      case 'session.closed':
        this.emit({ type: 'session_closed', reason: String(d.reason || '') });
        this.closedByUser = true;
        break;
      case 'session.error':
      case 'error':
        this.emit({ type: 'session_error', message: String(d.message || 'session error'), retryable: !!d.retryable });
        break;
      default:
        break;
    }
  }

  private handleBinary(buf: ArrayBuffer): void {
    const b = new Uint8Array(buf);
    if (b.length < 5) return;
    const tag = b[0];
    if (tag !== 0x02 && tag !== 0x03) return;
    const seq = new DataView(b.buffer).getUint32(1) >>> 0;
    const text = new TextDecoder().decode(b.subarray(5));
    if (seq > this.lastSeq) this.lastSeq = seq;
    this.emit({ type: 'terminal', text, seq });
  }

  sendInput(text: string): void {
    if (!this.ws || this.ws.readyState !== 1) return;
    this.ws.send(encodeTerminalInput(text));
  }

  sendResize(cols: number, rows: number): void {
    this.sendControl('terminal.resize', { cols, rows });
  }

  /** Generic control message (git.status request, git.push, auth.retry, …). */
  sendControl(t: EventType, d?: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== 1) return;
    const m: ControlMessage = { v: PROTOCOL_VERSION, t, ts: Date.now() };
    if (d !== undefined) m.d = d;
    this.ws.send(JSON.stringify(m));
  }

  /** Ask the runner for live workspace status/diff. */
  requestGitStatus(): void {
    this.sendControl('git.status');
  }

  /** Explicitly user-approved push of a session branch. */
  requestGitPush(branch?: string, reviewId?: string): void {
    // Without the exact reviewed tree ID, the runner refuses the request.
    this.sendControl('git.push', { ...(branch ? { branch } : {}), ...(reviewId ? { review_id: reviewId } : {}) });
  }

  /** Re-run the ChatGPT device-code flow after the user enabled the beta. */
  retryAuth(): void {
    this.sendControl('auth.retry');
  }

  endSession(): void {
    this.closedByUser = true;
    if (!this.ws || this.ws.readyState !== 1) return;
    this.sendControl('session.end');
  }

  close(): void {
    this.closedByUser = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.ws) {
      try { this.ws.close(); } catch { /* already closed */ }
    }
  }

  private emit(e: GatewayEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(e);
      } catch { /* listener error must not kill the socket */ }
    }
  }
}
