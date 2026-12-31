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
  HEARTBEAT_MS,
  REPLAY_BUFFER_BYTES,
} from '../../../../packages/protocol/src/index';

export type GatewayEvent =
  | { type: 'status'; phase: string; data?: Record<string, unknown> }
  | { type: 'terminal'; text: string; seq: number }
  | { type: 'terminal_reset'; streamId?: string }
  | { type: 'device_code'; url: string; code: string; raw?: string }
  | { type: 'git_status'; data: Record<string, unknown> }
  | { type: 'git_push_result'; data: Record<string, unknown> }
  | { type: 'auth_completed' }
  | { type: 'auth_failed'; message: string }
  | { type: 'runner_connected'; data: Record<string, unknown>; projectShell: boolean }
  | { type: 'runner_disconnected'; code: number }
  | { type: 'agent_started'; agent: string; providerAuthenticated?: boolean }
  | { type: 'agent_exited'; code: number }
  | { type: 'session_closed'; reason?: string }
  | { type: 'session_error'; message: string; retryable?: boolean }
  | { type: 'connection'; state: 'connecting' | 'open' | 'closed' | 'error'; message?: string };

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

type OutputEvent = Extract<GatewayEvent, { type: 'terminal' }>;
type ConnectionEvent = Extract<GatewayEvent, { type: 'connection' }>;

export class TerminalConnection {
  private ws: WebSocket | null = null;
  private closedByUser = false;
  private ready = false;
  private lastSeq = 0;
  // Output sequence numbers are scoped to one bridge process, not the app session.
  private streamId: string | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private handshakeTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<Listener>();
  private connectionState: ConnectionEvent = { type: 'connection', state: 'connecting' };
  private cachedStatus: GatewayEvent | null = null;
  private cachedRunner: GatewayEvent | null = null;
  private cachedAgent: GatewayEvent | null = null;
  private cachedCode: GatewayEvent | null = null;
  // Session-scoped in-memory scrollback. New UI screens receive the existing
  // output without replacing an authenticated socket.
  private output: Array<{ event: OutputEvent; bytes: number }> = [];
  private outputBytes = 0;
  private pendingResize: { cols: number; rows: number } | null = null;

  constructor(
    private gatewayUrl: string,
    private sid: string,
    private clientToken: string,
    listener?: Listener,
  ) {
    if (listener) this.listeners.add(listener);
  }

  subscribe(listener: Listener): () => void {
    if (this.listeners.has(listener)) return () => this.listeners.delete(listener);
    this.listeners.add(listener);
    const snapshot: GatewayEvent[] = [this.connectionState];
    if (this.cachedStatus) snapshot.push(this.cachedStatus);
    if (this.cachedRunner) snapshot.push(this.cachedRunner);
    if (this.cachedAgent) snapshot.push(this.cachedAgent);
    if (this.cachedCode) snapshot.push(this.cachedCode);
    snapshot.push(...this.output.map((item) => item.event));
    for (const event of snapshot) {
      try { listener(event); } catch { /* a view cannot break transport */ }
    }
    return () => this.listeners.delete(listener);
  }

  unsubscribe(listener: Listener): void {
    this.listeners.delete(listener);
  }

  /** Launch, auth, terminal and changes all use one socket per session. */
  connect(): void {
    if (this.closedByUser || this.reconnectTimer || this.ws) return;
    this.reconnectAttempts = 0;
    this.openSocket();
  }

  private openSocket(): void {
    if (this.closedByUser || this.ws) return;
    this.ready = false;
    this.emit({ type: 'connection', state: 'connecting' });
    const url = `${this.gatewayUrl.replace(/^http/, 'ws').replace(/\/+$/, '')}/ws/client?sid=${encodeURIComponent(this.sid)}`;
    let ws: WebSocket;
    try { ws = new WebSocket(url); }
    catch { this.scheduleReconnect(); return; }
    this.ws = ws;
    try { ws.binaryType = 'arraybuffer'; } catch { /* older RN fallback below */ }
    let incoming = Promise.resolve();
    const current = () => this.ws === ws && !this.closedByUser;
    // Bound a socket stuck in CONNECTING as well as an unanswered auth.
    this.handshakeTimer = setTimeout(() => {
      if (current() && !this.ready) this.retire(ws, true);
    }, TIMEOUT_MS);

    ws.onopen = () => {
      if (!current()) return;
      // Authentication verifies asynchronously on the gateway. Attach must
      // wait for session.ready rather than racing the auth gate.
      try { ws.send(JSON.stringify({ v: PROTOCOL_VERSION, t: 'auth', ts: Date.now(), d: { token: this.clientToken } })); }
      catch { this.retire(ws, true); return; }
    };

    ws.onmessage = (ev: WebSocketMessageEvent) => {
      if (!current()) return;
      const data = ev.data as unknown;
      // Preserve wire order across asynchronous Blob decoding.
      incoming = incoming.then(async () => {
        if (!current()) return;
        if (typeof data === 'string') {
          const msg = parseControl(data);
          if (msg?.t === 'session.ready' && !this.ready) {
            // The auth-ready snapshot identifies the current bridge generation
            // before replay is requested, including a restart while offline.
            this.observeStatusStream(msg.d);
            this.ready = true;
            this.reconnectAttempts = 0;
            if (this.handshakeTimer) clearTimeout(this.handshakeTimer);
            this.handshakeTimer = null;
            this.sendControl('session.attach', {
              last_seq: this.lastSeq,
              ...(this.streamId ? { stream_id: this.streamId } : {}),
            });
            this.flushResize();
            if (!current()) return;
            this.startHeartbeat(ws);
            this.emit({ type: 'connection', state: 'open' });
          }
          if (this.ready) this.handleControl(data);
          return;
        }
        if (!this.ready) return;
        if (data instanceof ArrayBuffer || data instanceof Uint8Array) {
          this.handleBinary(data);
          return;
        }
        const blob = data as { arrayBuffer?: () => Promise<ArrayBuffer> } | null;
        if (blob && typeof blob.arrayBuffer === 'function') {
          const buf = await blob.arrayBuffer();
          if (current() && this.ready) this.handleBinary(buf);
        }
      }).catch(() => { /* malformed frame */ });
    };

    ws.onerror = () => {
      // RN can report error without close; invalidate only the owning socket.
      if (current()) this.retire(ws, true);
    };
    ws.onclose = (event) => {
      if (!current()) return;
      const code = Number(event?.code ?? 0);
      // The gateway uses 4000 for replacement by another client. Do not fight
      // the new client by automatically reconnecting in an endless loop.
      const message = code === 4000 ? 'This terminal was opened in another client. Return to Sessions to reconnect.'
        : code === 4001 || code === 1008 ? 'Session authentication expired or was refused. Start a new session.'
        : undefined;
      this.retire(ws, ![4000, 4001, 1000, 1008, 1009].includes(code), message);
    };
  }

  private startHeartbeat(ws: WebSocket): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = setInterval(() => {
      if (this.ws !== ws || !this.ready || ws.readyState !== 1) return;
      // Exact JSON string is required by Workers' hibernation auto-response.
      try { ws.send(JSON.stringify({ v: PROTOCOL_VERSION, t: 'ping' })); }
      catch { this.retire(ws, true); }
    }, HEARTBEAT_MS);
  }

  private clearSocketTimers(): void {
    if (this.handshakeTimer) clearTimeout(this.handshakeTimer);
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.handshakeTimer = null;
    this.heartbeat = null;
  }

  private retire(ws: WebSocket, retry: boolean, message?: string): void {
    if (this.ws !== ws) return;
    this.ws = null; // invalidate callbacks before close() can fire them
    this.ready = false;
    this.clearSocketTimers();
    try { ws.close(); } catch { /* already closed */ }
    this.emit({ type: 'connection', state: retry ? 'error' : 'closed', message });
    if (retry) this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.closedByUser || this.ws || this.reconnectTimer) return;
    this.reconnectAttempts += 1;
    if (this.reconnectAttempts > 5) {
      this.emit({ type: 'connection', state: 'closed', message: 'Reconnect could not reach the session. Return to Sessions to try again.' });
      return;
    }
    const delay = Math.min(2000 * this.reconnectAttempts, 15000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }

  private resetStream(streamId: string | null): void {
    this.lastSeq = 0;
    this.output = [];
    this.outputBytes = 0;
    this.cachedRunner = null;
    this.cachedAgent = null;
    this.cachedCode = null;
    this.emit({ type: 'terminal_reset', ...(streamId ? { streamId } : {}) });
  }

  private observeStream(data: unknown, legacyFresh = false): void {
    if (!data || typeof data !== 'object') return;
    const runner = data as Record<string, unknown>;
    const value = runner.stream_id;
    // The bridge emits a UUID, while the Worker's preliminary attachment
    // notification can omit it. Absence is not evidence of a restart.
    const id = typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
      ? value.toLowerCase() : null;
    if (id) {
      if (id === this.streamId) return;
      const hadStream = this.streamId !== null || this.lastSeq > 0 || this.output.length > 0;
      this.streamId = id;
      if (hadStream) this.resetStream(id);
    } else if (legacyFresh && this.streamId === null && value === undefined && runner.reattached === false && this.lastSeq > 0) {
      // Legacy bridge sends this only on a live original attach. Never infer a
      // restart from the cached status payload or a preliminary Worker event.
      this.resetStream(null);
    }
  }

  private observeStatusStream(data: Record<string, unknown> | undefined): void {
    this.observeStream(data?.runner);
  }

  private handleControl(raw: string): void {
    const msg = parseControl(raw);
    if (!msg) return;
    const d = (msg.d || {}) as Record<string, unknown>;
    switch (msg.t) {
      case 'session.ready':
      case 'session.status':
      case 'session.created':
        this.observeStatusStream(d);
        this.emit({ type: 'status', phase: String(d.phase || 'pending'), data: d });
        if (d.phase === 'closed') {
          this.emit({ type: 'session_closed', reason: 'session closed' });
          this.close();
        }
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
        this.observeStream(d, true);
        // This capability is a separate verified tmux binding, not proof the
        // provider has started or authenticated. Missing/legacy metadata is off.
        this.emit({
          type: 'runner_connected',
          data: d,
          projectShell: d.project_shell === true && typeof d.stream_id === 'string'
            && d.stream_id.toLowerCase() === this.streamId,
        });
        this.flushResize();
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
        this.close();
        break;
      case 'session.error':
      case 'error':
        this.emit({ type: 'session_error', message: String(d.message || 'session error'), retryable: !!d.retryable });
        break;
      default:
        break;
    }
  }

  private handleBinary(buf: ArrayBuffer | Uint8Array): void {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (b.length < 5) return;
    const tag = b[0];
    if (tag !== 0x02 && tag !== 0x03) return;
    const seq = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(1) >>> 0;
    // Once the bridge generation is known, both live retransmits and replay
    // can overlap. Without an ID, retain legacy behavior for real live data
    // because a legacy bridge may have restarted its counter without notice.
    if ((this.streamId !== null || tag === 0x03) && seq <= this.lastSeq) return;
    this.lastSeq = seq;
    const text = new TextDecoder().decode(b.subarray(5));
    const event: OutputEvent = { type: 'terminal', text, seq };
    this.output.push({ event, bytes: b.byteLength - 5 });
    this.outputBytes += b.byteLength - 5;
    while (this.outputBytes > REPLAY_BUFFER_BYTES && this.output.length > 1) {
      this.outputBytes -= this.output.shift()!.bytes;
    }
    this.emit(event);
  }

  sendInput(text: string): boolean {
    if (!this.ready || !this.ws || this.ws.readyState !== 1) return false;
    try { this.ws.send(encodeTerminalInput(text)); return true; }
    catch { if (this.ws) this.retire(this.ws, true); return false; }
  }

  sendResize(cols: number, rows: number): void {
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 10 || rows < 4 || cols > 400 || rows > 200) return;
    this.pendingResize = { cols, rows };
    this.flushResize();
  }

  private flushResize(): void {
    if (this.pendingResize) this.sendControl('terminal.resize', this.pendingResize);
  }

  /** Generic control message (git.status request, git.push, auth.retry, …). */
  sendControl(t: EventType, d?: Record<string, unknown>): boolean {
    if (!this.ready || !this.ws || this.ws.readyState !== 1) return false;
    const m: ControlMessage = { v: PROTOCOL_VERSION, t, ts: Date.now() };
    if (d !== undefined) m.d = d;
    try { this.ws.send(JSON.stringify(m)); return true; }
    catch { if (this.ws) this.retire(this.ws, true); return false; }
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

  endSession(): boolean {
    // Request only: session.closed is the acknowledgement. An offline client
    // cannot truthfully claim that the remote session has stopped.
    return this.sendControl('session.end');
  }

  close(): void {
    this.closedByUser = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.clearSocketTimers();
    const ws = this.ws;
    this.ws = null;
    this.ready = false;
    if (ws) {
      try { ws.close(); } catch { /* already closed */ }
    }
    this.emit({ type: 'connection', state: 'closed' });
    this.output = [];
    this.outputBytes = 0;
    this.cachedStatus = null;
    this.cachedRunner = null;
    this.cachedAgent = null;
    this.cachedCode = null;
  }

  private emit(e: GatewayEvent): void {
    if (e.type === 'connection') {
      this.connectionState = e;
      if (e.state !== 'open') {
        // Await an authenticated current runner capability after reconnect.
        this.cachedRunner = null;
        this.cachedAgent = null;
      }
    }
    else if (e.type === 'status') {
      this.cachedStatus = e;
      if (typeof e.data?.runner_attached === 'boolean') {
        this.cachedRunner = null; // newest explicit status outranks old runner events
        if (!e.data.runner_attached) this.cachedAgent = null;
      } else if (e.phase === 'pending' || e.phase === 'closed') {
        this.cachedRunner = null;
        this.cachedAgent = null;
      }
    } else if (e.type === 'runner_connected' || e.type === 'runner_disconnected') {
      this.cachedRunner = e;
      if (e.type === 'runner_disconnected') this.cachedAgent = null;
    }
    else if (e.type === 'agent_started' || e.type === 'agent_exited') {
      this.cachedAgent = e;
      if (e.type === 'agent_exited' && this.cachedRunner?.type === 'runner_connected') {
        this.cachedRunner = { ...this.cachedRunner, projectShell: false };
      }
    }
    else if (e.type === 'device_code') this.cachedCode = e;
    else if (e.type === 'auth_completed' || e.type === 'auth_failed' || e.type === 'session_closed') this.cachedCode = null;
    for (const listener of this.listeners) {
      try { listener(e); } catch { /* listener error must not kill socket */ }
    }
  }
}
