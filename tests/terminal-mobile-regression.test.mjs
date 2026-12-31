/**
 * Regression tests for the mobile terminal's actual transport and embedded
 * xterm glue (native boundaries stubbed; no gateway/runner launch).
 * Run with Node 22.13+ (stripTypeScriptTypes); no external dependencies.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

const ROOT = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, ROOT), 'utf8');
const clean = (source) => stripTypeScriptTypes(
  source.replace(/^import\s+[\s\S]*?\sfrom\s+['"][^'"]+['"]\s*;\n/gm, '').replace(/^export\s+/gm, ''),
  { mode: 'transform' },
);
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const json = (v) => JSON.parse(JSON.stringify(v));
const tests = [];
function test(name, fn) { tests.push([name, fn]); }

function transport() {
  const sockets = [], timers = [];
  const set = (fn, delay, interval = false) => {
    const t = { fn, delay, interval, active: true }; timers.push(t); return t;
  };
  class WS {
    constructor(url) { this.url = url; this.readyState = 0; this.sent = []; sockets.push(this); }
    open() { this.readyState = 1; this.onopen?.(); }
    send(payload) { if (this.readyState !== 1) throw Error('not open'); this.sent.push(payload); }
    close() { this.readyState = 3; }
    message(data) { this.onmessage?.({ data }); }
    disconnect(code = 1006) { this.readyState = 3; this.onclose?.({ code }); }
  }
  const ctx = {
    WebSocket: WS, ArrayBuffer, Uint8Array, DataView, TextEncoder, TextDecoder,
    setTimeout: (fn, d) => set(fn, d), setInterval: (fn, d) => set(fn, d, true),
    clearTimeout: (t) => { if (t) t.active = false; }, clearInterval: (t) => { if (t) t.active = false; },
    PROTOCOL_VERSION: 1, HEARTBEAT_MS: 20000, REPLAY_BUFFER_BYTES: 384 * 1024,
    parseControl: (raw) => JSON.parse(raw),
    encodeTerminalInput: (text) => Uint8Array.from([1, ...new TextEncoder().encode(text)]),
  };
  vm.runInNewContext(clean(read('apps/mobile/src/services/gateway.ts')) + '\nthis.Client = TerminalConnection;', ctx);
  const event = (ws, t, d = {}) => ws.message(JSON.stringify({ v: 1, t, d }));
  const frame = (seq, text, tag = 2, offset = 0) => {
    const body = new TextEncoder().encode(text);
    const raw = new Uint8Array(offset + 5 + body.length);
    const view = raw.subarray(offset);
    view[0] = tag; new DataView(view.buffer, view.byteOffset).setUint32(1, seq); view.set(body, 5);
    return view;
  };
  const controls = (ws) => ws.sent.filter((x) => typeof x === 'string').map((x) => JSON.parse(x));
  const fire = (t) => { assert.ok(t?.active); if (!t.interval) t.active = false; t.fn(); };
  return { Client: ctx.Client, sockets, timers, controls, event, frame, fire };
}

test('one socket; attach and PTY bytes wait for authenticated session.ready', async () => {
  const h = transport(), events = [];
  const conn = new h.Client('https://gateway.example/', 'sample', 'dummy-token', (e) => events.push(e));
  conn.sendResize(70, 24);
  conn.connect(); conn.connect();
  assert.equal(h.sockets.length, 1);
  const ws = h.sockets[0]; ws.open(); conn.connect();
  assert.equal(h.sockets.length, 1);
  assert.equal(ws.url, 'wss://gateway.example/ws/client?sid=sample');
  assert.equal(ws.binaryType, 'arraybuffer');
  assert.deepEqual(h.controls(ws).map((x) => x.t), ['auth']);
  assert.equal(conn.sendInput('abc'), false);
  assert.equal(events.at(-1).state, 'connecting');
  h.event(ws, 'session.ready', { phase: 'active', runner_attached: true }); await settle();
  assert.deepEqual(h.controls(ws).map((x) => x.t), ['auth', 'session.attach', 'terminal.resize']);
  assert.deepEqual(h.controls(ws).at(-1).d, { cols: 70, rows: 24 });
  assert.ok(events.some((e) => e.type === 'connection' && e.state === 'open'));
  assert.equal(conn.sendInput('\x1b[A'), true);
  assert.deepEqual([...ws.sent.at(-1)], [1, 27, 91, 65]);
  const heartbeat = h.timers.find((t) => t.active && t.interval);
  h.fire(heartbeat);
  assert.equal(ws.sent.at(-1), '{"v":1,"t":"ping"}');
  conn.close();
  assert.equal(h.timers.filter((t) => t.active).length, 0);
});

test('new screens reuse local output; binary offset and replay overlap handled', async () => {
  const h = transport(), initial = [];
  const conn = new h.Client('https://gateway.example', 'sample', 'dummy', (e) => initial.push(e));
  conn.connect(); const ws = h.sockets[0]; ws.open();
  h.event(ws, 'session.ready', { phase: 'active' }); await settle();
  ws.message(h.frame(4, 'hello', 2, 3)); await settle();
  ws.message(h.frame(4, 'duplicate', 3)); await settle();
  const next = []; const cb = (e) => next.push(e);
  conn.subscribe(cb); conn.subscribe(cb); conn.connect();
  assert.equal(h.sockets.length, 1);
  assert.deepEqual(next.filter((e) => e.type === 'terminal').map((e) => e.text), ['hello']);
  // Genuine live output from a restarted bridge must not be discarded.
  ws.message(h.frame(1, 'new process', 2)); await settle();
  assert.deepEqual(next.filter((e) => e.type === 'terminal').map((e) => e.text), ['hello', 'new process']);
});

test('old socket callbacks cannot retire replacement; one bounded reconnect and heartbeat', async () => {
  const h = transport(), events = [];
  const conn = new h.Client('https://gateway.example', 'sample', 'dummy', (e) => events.push(e));
  conn.connect(); const old = h.sockets[0]; old.open();
  h.event(old, 'session.ready', { phase: 'active' }); await settle();
  old.message(h.frame(7, 'last frame')); await settle();
  old.disconnect(); old.onerror?.(); conn.connect();
  assert.equal(h.sockets.length, 1);
  const reconnect = h.timers.filter((t) => t.active && !t.interval);
  assert.equal(reconnect.length, 1); h.fire(reconnect[0]);
  const next = h.sockets[1]; next.open(); h.event(next, 'session.ready', { phase: 'active' }); await settle();
  old.onclose?.({ code: 1006 }); old.onerror?.();
  assert.equal(h.sockets.length, 2);
  assert.equal(h.controls(next).find((x) => x.t === 'session.attach').d.last_seq, 7);
  assert.equal(h.timers.filter((t) => t.active && t.interval).length, 1);
  assert.ok(conn.sendInput('ok'));
  assert.equal(events.filter((e) => e.type === 'connection').at(-1).state, 'open');
  next.disconnect(4000);
  assert.equal(h.timers.filter((t) => t.active).length, 0);
  assert.equal(conn.sendInput('not sent'), false);
});

test('auth failure or handshake timeout cannot show a fake Connected state', async () => {
  const h = transport(), events = [];
  const conn = new h.Client('https://gateway.example', 'sample', 'dummy', (e) => events.push(e));
  conn.connect(); const ws = h.sockets[0]; ws.open(); ws.disconnect(4001);
  assert.equal(h.timers.filter((t) => t.active).length, 0);
  assert.ok(!events.some((e) => e.state === 'open'));
  assert.equal(conn.endSession(), false);
  const second = new h.Client('https://gateway.example', 'other', 'dummy');
  second.connect();
  const handshake = h.timers.find((t) => t.active && !t.interval);
  h.fire(handshake);
  assert.equal(h.timers.filter((t) => t.active && !t.interval).length, 1);
});

test('end request is not acknowledgement; session.closed stops further connects', async () => {
  const h = transport(), events = [];
  const conn = new h.Client('https://gateway.example', 'sample', 'dummy', (e) => events.push(e));
  conn.connect(); const ws = h.sockets[0]; ws.open(); h.event(ws, 'session.ready', { phase: 'active' }); await settle();
  assert.ok(conn.endSession()); assert.equal(h.controls(ws).at(-1).t, 'session.end');
  assert.ok(!events.some((e) => e.type === 'session_closed'));
  h.event(ws, 'session.closed', { reason: 'ended' }); await settle();
  assert.ok(events.some((e) => e.type === 'session_closed'));
  conn.connect(); assert.equal(h.sockets.length, 1); assert.equal(conn.sendInput('no'), false);
});

test('connection-manager single-flight and dispose during credential lookup', async () => {
  let resolved; const gate = new Promise((r) => { resolved = r; });
  let gatewayReads = 0, created = 0;
  class Connection { constructor() { created++; } subscribe() {} unsubscribe() {} close() {} }
  const ctx = { TerminalConnection: Connection, getGatewayUrl: () => { gatewayReads++; return gate; }, getSessionCredential: async () => 'dummy' };
  vm.runInNewContext(clean(read('apps/mobile/src/services/connection-manager.ts')) + '\nthis.m = {ensureConnection, disposeConnection, getExistingConnection};', ctx);
  const a = ctx.m.ensureConnection('sample'); const b = ctx.m.ensureConnection('sample');
  assert.equal(gatewayReads, 1); resolved('https://gateway.example');
  assert.equal(await a, await b); assert.equal(created, 1);
  const c = ctx.m.ensureConnection('disposed');
  ctx.m.disposeConnection('disposed');
  await assert.rejects(c, /closed while connecting/);
  assert.equal(ctx.m.getExistingConnection('disposed'), undefined);
});

test('embedded xterm touch mode calculates buffer coordinates; explicit copy visible and input stay real', () => {
  const events = [], handlers = {}, windowHandlers = {}; let selection = '', ranges = [], onData;
  class Term {
    constructor() {
      this.cols = 10; this.rows = 5;
      this.buffer = { active: { viewportY: 3, getLine: (row) => ({ translateToString: () => 'line ' + row }) } };
    }
    loadAddon() {} open() {} blur() {} focus() {} write() {} reset() {}
    onData(cb) { onData = cb; }
    select(col, row, length) { ranges.push([col, row, length]); selection = 'selected'; }
    getSelection() { return selection; }
  }
  const wrap = { style: {}, setPointerCapture() {}, addEventListener: (name, fn) => { handlers[name] = fn; } };
  const grid = { querySelector: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 50 }) }) };
  const window = { Terminal: Term, FitAddon: { FitAddon: class { fit() {} } }, PointerEvent: function(){}, ReactNativeWebView: { postMessage: (v) => events.push(JSON.parse(v)) }, addEventListener: (n, f) => { windowHandlers[n] = f; } };
  const ctx = { window, document: { getElementById: (id) => id === 'terminal-wrap' ? wrap : grid } };
  vm.runInNewContext(clean(read('apps/mobile/assets/terminal/app.ts')) + '\nthis.app = TERMINAL_APP_JS;', ctx);
  vm.runInNewContext(ctx.app, ctx);
  const evt = (x, y) => ({ clientX: x, clientY: y, isPrimary: true, pointerId: 1, cancelable: true, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; } });
  const normal = evt(12, 15); handlers.pointerdown(normal); assert.ok(!normal.prevented);
  window.__ahSetSelecting(true); assert.equal(wrap.style.touchAction, 'none');
  const down = evt(12, 15); handlers.pointerdown(down); handlers.pointermove(evt(35, 25)); handlers.pointerup(evt(35, 25));
  assert.ok(down.prevented && down.stopped);
  assert.deepEqual(ranges.at(-1), [1, 4, 13]);
  window.__ahGetSelection('auto'); assert.deepEqual(events.at(-1), { type: 'selection', data: 'selected', kind: 'selection' });
  selection = ''; window.__ahGetSelection('selection'); assert.deepEqual(events.at(-1), { type: 'selection', data: '', kind: 'selection' });
  window.__ahGetSelection('auto'); assert.deepEqual(events.at(-1), { type: 'selection', data: 'line 3\nline 4\nline 5\nline 6\nline 7', kind: 'visible' });
  window.__ahSetSelecting(false); assert.equal(wrap.style.touchAction, '');
  const after = evt(20, 20); handlers.pointerdown(after); assert.ok(!after.prevented);
  onData('\x1b[B'); assert.deepEqual(events.at(-1), { type: 'input', data: '\x1b[B' });
  windowHandlers.resize(); windowHandlers.resize(); assert.equal(events.filter((e) => e.type === 'size').length, 1);
});

test('screen wires fixed copy/select controls and real multi-character IME composer, not invisible key-only input', () => {
  const source = read('apps/mobile/app/terminal/[sessionId].tsx');
  assert.ok(source.includes('onChangeText={setDraft}') && !source.includes('onChangeText={() => undefined}'));
  assert.ok(source.includes("copySelection('auto')") && source.includes("copySelection('visible')"));
  assert.ok(source.includes('setSelectionMode(!selecting)') && source.includes('onInput={readable || toolsVisible || selecting ? undefined : sendUserInput}'));
  assert.ok(source.includes('runner_attached') && source.includes("['runner_connected', 'authenticating', 'active'].includes"));
});

let passed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('PASS', name); passed++; }
  catch (e) { console.error('FAIL', name, e); process.exitCode = 1; }
}
console.log(passed + '/' + tests.length + ' mobile terminal regression tests passed');
