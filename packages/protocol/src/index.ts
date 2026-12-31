/**
 * Agent Hub streaming protocol — v1.
 *
 * Shared by: apps/mobile (client), apps/gateway (relay), runner/bridge (runner).
 * Pure TypeScript, no runtime dependencies, safe in React Native (Hermes) and
 * Cloudflare Workers.
 *
 * Transport rules
 * ----------------
 * - Control messages: WebSocket TEXT frames, UTF-8 JSON: { v, t, seq?, d? }.
 * - Terminal data:     WebSocket BINARY frames with a 1-byte tag:
 *     0x01  terminal.input   (client -> runner)   [tag][utf8 bytes]
 *     0x02  terminal.output  (runner -> client)   [tag][seq u32 BE][utf8 bytes]
 *     0x03  terminal.replay  (runner -> gateway -> client) [tag][seq u32 BE][utf8 bytes]
 * - Sequence numbers are per bridge stream generation, monotonically increasing,
 *   assigned by the runner. runner.connected carries a stream_id (new bridge
 *   process = new UUID). session.ready/status expose runner.stream_id and
 *   session.attach acknowledges that stream_id with its last_seq watermark.
 *   Reconnecting the same bridge keeps the sequence; a different process has
 *   a new stream and replay starts at zero. Older peers may omit stream_id.
 */

export const PROTOCOL_VERSION = 1;

export const BINARY_TAG = {
  INPUT: 0x01,
  OUTPUT: 0x02,
  REPLAY: 0x03,
} as const;

/** Hard cap for any single WebSocket frame (control or binary). */
export const MAX_FRAME_SIZE = 256 * 1024;

/** Bounded scrollback the gateway keeps for late/reconnecting clients. */
export const REPLAY_BUFFER_BYTES = 384 * 1024;

/** Heartbeat interval; app-level ping since WS protocol pings are not usable on all clients. */
export const HEARTBEAT_MS = 20_000;

export type BinaryTagValue = (typeof BINARY_TAG)[keyof typeof BINARY_TAG];

export type SessionPhase =
  | 'pending'      // created, waiting for runner to connect
  | 'runner_connected'
  | 'authenticating' // codex device-code flow in progress
  | 'active'       // terminal streaming
  | 'closed'
  | 'expired';

export type ConnectionRole = 'client' | 'runner';

export type EventType =
  // session lifecycle
  | 'session.created'
  | 'session.ready'
  | 'session.status'
  | 'session.attach'
  | 'session.error'
  | 'session.closed'
  | 'session.end'
  | 'auth' // first-message client authentication (WebSocket session credential)
  // terminal
  | 'terminal.resize'
  | 'terminal.clear'
  | 'terminal.backlog' // gateway -> client: replay notification
  // codex authentication (relayed device-code flow)
  | 'auth.device_code'
  | 'auth.completed'
  | 'auth.failed'
  | 'auth.status'
  | 'auth.retry' // client -> runner: re-run the device-code flow after the user enabled the beta
  // runner / agent
  | 'runner.connected'
  | 'runner.disconnected'
  | 'agent.started'
  | 'agent.exited'
  // git / files
  | 'git.status'
  | 'git.push' // client -> runner: explicit user-approved push of a session branch
  | 'git.push_result' // runner -> client: outcome of the approved push
  | 'file.changed'
  // the agent's own web UI, relayed over the session socket
  | 'web.http' // client -> runner: one HTTP request for the agent's web UI
  | 'web.http_result' // runner -> client: its response, when it has no body
  | 'web.http_head' // runner -> client: status and headers of a body that follows
  | 'web.http_chunk' // runner -> client: one base64 slice of that body
  | 'web.http_end' // runner -> client: the last slice has been sent
  | 'web.ws.open' // client -> runner: open the agent's own socket for this id
  | 'web.ws.opened' // runner -> client: the agent's socket is up
  | 'web.ws.frame' // both ways: one frame, base64, binary or text
  | 'web.ws.close' // both ways: close this pair
  | 'web.ws.failed' // runner -> client: the agent refused the socket
  // transport
  | 'ping'
  | 'pong'
  | 'error';

export interface ControlMessage {
  v: number;
  t: EventType;
  /** Sequence number of the last terminal.output frame covered by this control event, if any. */
  seq?: number;
  ts?: number;
  d?: Record<string, unknown>;
}

// ---------- payload shapes ----------

export interface SessionStatusPayload {
  phase: SessionPhase;
  repo?: string;
  ref?: string;
  run_id?: number;
  agent?: string;
  runner?: RunnerConnectedPayload;
  client_attached: boolean;
  created_at?: number;
  expires_at?: number;
  last_seq?: number;
}

export interface RunnerConnectedPayload {
  repo: string;
  run_id: number;
  workflow?: string;
  mode: 'codex' | 'bash' | 'claude' | 'gemini' | 'copilot' | 'opencode' | 'pi' | 'cline' | 'kilo' | 'qwen' | 'crush' | 'amp' | 'cursor' | 'goose' | 'junie';
  agent: string;
  runner_name?: string;
  /** Omitted by older bridges and preliminary transport notifications. */
  stream_id?: string;
  reattached?: boolean;
  /** Explicit true only after runner installed its same-PTY tmux shell binding. */
  project_shell?: boolean;
  cols?: number;
  rows?: number;
}

export interface SessionAttachPayload {
  last_seq: number;
  /** Watermark applies only to this bridge generation; omitted by legacy clients. */
  stream_id?: string;
}

export interface DeviceCodePayload {
  url: string;
  code?: string;
  /** Raw line(s) captured from the codex login process, shown only inside the authenticated session. */
  raw?: string;
  expires_at?: number;
}

export interface ResizePayload {
  cols: number;
  rows: number;
}

export interface TerminalResizePayload extends ResizePayload {}

export interface GitStatusPayload {
  branch: string;
  changed: number;
  files: string[];
  diff_stat?: string;
  diff?: string;
  review_id?: string;
  reason?: string;
}

export interface GitPushRequestPayload {
  branch?: string;
  review_id: string;
}

export interface GitPushResultPayload {
  ok: boolean;
  branch?: string;
  url?: string;
  changed?: number;
  commit_sha?: string;
  error?: string;
}

/**
 * One HTTP exchange with the agent's own web UI.
 *
 * The runner serves the UI on loopback only; nothing listens on a public port.
 * The gateway asks the runner for one path at a time over the session socket and
 * hands the answer back to the app, so the UI never becomes reachable from the
 * internet and no token ever appears in a URL.
 */
export interface WebHttpRequestPayload {
  id: string;
  method: 'GET' | 'HEAD' | 'POST';
  /** Path and query relative to the web UI root, always starting with '/'. */
  path: string;
  /** Request headers worth forwarding. The runner drops anything else. */
  headers?: Record<string, string>;
  /** Request body, base64. Absent for GET and HEAD. */
  body_b64?: string;
}

export interface WebHttpResponsePayload {
  id: string;
  status: number;
  headers?: Record<string, string>;
  /** Response body, base64. Absent for HEAD and for empty bodies. */
  body_b64?: string;
  /** Set instead of a status when the runner could not answer at all. */
  error?: string;
}

/** A single relayed body is capped well under MAX_FRAME_SIZE so one asset cannot stall a session. */
export const WEB_BODY_LIMIT = 512 * 1024;

/** Methods the relay will carry. Anything else is refused on both sides. */
export const WEB_METHODS = ['GET', 'HEAD', 'POST'] as const;

export interface ErrorPayload {
  code: string;
  message: string;
  detail?: string;
  retryable?: boolean;
}

// ---------- control helpers ----------

export function encodeControl(t: EventType, d?: Record<string, unknown>, seq?: number): string {
  const msg: ControlMessage = { v: PROTOCOL_VERSION, t, ts: Date.now() };
  if (seq !== undefined) msg.seq = seq;
  if (d !== undefined) msg.d = d;
  return JSON.stringify(msg);
}

export function parseControl(raw: string): ControlMessage | null {
  try {
    const m = JSON.parse(raw) as ControlMessage;
    if (m && m.v === PROTOCOL_VERSION && typeof m.t === 'string') return m;
    return null;
  } catch {
    return null;
  }
}

// ---------- binary frame helpers ----------

const te = /* safe in Hermes >= 0.73 and Workers */ new TextEncoder();
const td = new TextDecoder();

export function encodeTerminalInput(data: string): Uint8Array {
  const body = te.encode(data);
  const frame = new Uint8Array(1 + body.length);
  frame[0] = BINARY_TAG.INPUT;
  frame.set(body, 1);
  return frame;
}

export function encodeTerminalOutput(seq: number, data: string | Uint8Array, tag: BinaryTagValue = BINARY_TAG.OUTPUT): Uint8Array {
  const body = typeof data === 'string' ? te.encode(data) : data;
  const frame = new Uint8Array(5 + body.length);
  frame[0] = tag;
  new DataView(frame.buffer).setUint32(1, seq >>> 0);
  frame.set(body, 5);
  return frame;
}

export interface DecodedBinaryFrame {
  tag: BinaryTagValue;
  seq?: number;
  body: Uint8Array;
  text: string;
}

export function decodeBinaryFrame(data: ArrayBuffer): DecodedBinaryFrame {
  const b = new Uint8Array(data);
  if (b.byteLength < 1) throw new Error('empty frame');
  const tag = b[0] as number;
  if (tag !== BINARY_TAG.INPUT && tag !== BINARY_TAG.OUTPUT && tag !== BINARY_TAG.REPLAY) {
    throw new Error(`unknown binary tag 0x${tag.toString(16)}`);
  }
  if (tag === BINARY_TAG.INPUT) {
    const body = b.subarray(1);
    return { tag, body, text: td.decode(body) };
  }
  if (b.byteLength < 5) throw new Error('short frame');
  const seq = new DataView(b.buffer, b.byteOffset).getUint32(1) >>> 0;
  const body = b.subarray(5);
  return { tag, seq, body, text: td.decode(body) };
}

/** Client -> gateway: announce last received seq, ask gateway for replay of the gap. */
export function encodeBacklogRequest(lastSeq: number): string {
  return encodeControl('terminal.backlog', { last_seq: lastSeq });
}

export const PROTOCOL_DOC = 'See docs/architecture.md — Agent Hub streaming protocol v1.';
