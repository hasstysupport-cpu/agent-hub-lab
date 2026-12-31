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
  assert.ok(conn.sendInput('\x02c')); assert.deepEqual([...ws.sent.at(-1)], [1, 2, 99]);
  assert.ok(conn.sendInput('\x02p')); assert.deepEqual([...ws.sent.at(-1)], [1, 2, 112]);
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
  let resolved; let gate = new Promise((r) => { resolved = r; });
  let gatewayReads = 0, created = 0;
  class Connection { constructor() { created++; } subscribe() {} unsubscribe() {} close() {} }
  const ctx = { TerminalConnection: Connection, getGatewayUrl: () => { gatewayReads++; return gate; }, getSessionCredential: async () => 'dummy', getAccountScope: async()=>({id:1,epoch:1,login:'fixture'}), isAccountCurrent:()=>true, subscribeAccountScope:()=>()=>{} };
  vm.runInNewContext(clean(read('apps/mobile/src/services/connection-manager.ts')) + '\nthis.m = {ensureConnection, disposeConnection, getExistingConnection};', ctx);
  const a = ctx.m.ensureConnection('sample'); const b = ctx.m.ensureConnection('sample');
  await settle(); assert.equal(gatewayReads, 1); resolved('https://gateway.example');
  assert.equal(await a, await b); assert.equal(created, 1);
  gate = new Promise((r)=>{resolved=r;});
  const c = ctx.m.ensureConnection('disposed');
  await settle(); assert.equal(gatewayReads,2); ctx.m.disposeConnection('disposed');
  resolved('https://gateway.example');
  await assert.rejects(c, /closed while connecting/);
  assert.equal(ctx.m.getExistingConnection('disposed'), undefined);
});

test('embedded app delegates to touch helper, copies logical/visible text and pastes through xterm', () => {
  const events = [], windowHandlers = {}, selectionModes = [], pasted = []; let selection = '', onData, hooks;
  class Term {
    constructor() {
      this.cols = 10; this.rows = 5;
      this.buffer = { active: { viewportY: 3, getLine: (row) => ({ translateToString: () => 'line ' + row }) } };
    }
    loadAddon() {} open() {} blur() {} focus() {} write() {} reset() {}
    onData(cb) { onData = cb; }
    getSelection() { return selection; }
    paste(text) { pasted.push(text); }
  }
  const wrap = { style: {} };
  const grid = {};
  const window = {
    Terminal: Term, FitAddon: { FitAddon: class { fit() {} } },
    ReactNativeWebView: { postMessage: (v) => events.push(JSON.parse(v)) },
    addEventListener: (n, f) => { windowHandlers[n] = f; },
    __ahInstallTouchSelection: (term, root, container, callbacks) => {
      assert.ok(term instanceof Term); assert.equal(root, grid); assert.equal(container, wrap);
      hooks = callbacks;
      return { setEnabled(enabled, notify) { selectionModes.push([enabled, notify]); if (notify) hooks.mode(enabled); } };
    },
  };
  const ctx = { window, document: { getElementById: (id) => id === 'terminal-wrap' ? wrap : grid } };
  vm.runInNewContext(clean(read('apps/mobile/assets/terminal/app.ts')) + '\nthis.app = TERMINAL_APP_JS;', ctx);
  vm.runInNewContext(ctx.app, ctx);
  window.__ahSetSelecting(true); assert.deepEqual(selectionModes.at(-1), [true, false]);
  hooks.mode(true); assert.deepEqual(events.at(-1), { type: 'selection_mode', enabled: true });
  selection = 'selected'; hooks.copy(); assert.deepEqual(events.at(-1), { type: 'selection', data: 'selected', kind: 'selection' });
  selection = ''; window.__ahGetSelection('selection'); assert.deepEqual(events.at(-1), { type: 'selection', data: '', kind: 'selection' });
  window.__ahGetSelection('auto'); assert.deepEqual(events.at(-1), { type: 'selection', data: 'line 3\nline 4\nline 5\nline 6\nline 7', kind: 'visible' });
  hooks.paste(); assert.deepEqual(events.at(-1), { type: 'touch_action', action: 'paste' });
  assert.deepEqual(pasted, []); // actual clipboard still requires native authorization/gate
  window.__ahPaste('مرحبا'); assert.deepEqual(pasted, ['مرحبا']);
  assert.deepEqual(selectionModes.at(-1), [false, true]);
  window.__ahSetSelecting(false); assert.deepEqual(selectionModes.at(-1), [false, false]);
  onData('\x1b[B'); assert.deepEqual(events.at(-1), { type: 'input', data: '\x1b[B' });
  windowHandlers.resize(); windowHandlers.resize(); assert.equal(events.filter((e) => e.type === 'size').length, 1);
});

test('screen wires direct PTY keyboard, fixed controls and explicit optional composer', () => {
  const source = read('apps/mobile/app/terminal/[sessionId].tsx');
  assert.ok(source.includes('onChangeText={changeDraft}') && source.includes('termRef.current?.focusTerminal()'));
  assert.ok(source.includes("copySelection('auto')") && source.includes("copySelection('visible')"));
  assert.ok(source.includes('setSelectionMode(!selecting)') && source.includes('onInput={sendUserInput} inputEnabled={canControl && !readable && !toolsVisible && !selecting && !composerVisible}'));
  assert.ok(source.includes('termRef.current?.resetInput()') && source.includes('sendKey('));
  const runnerConnected = source.split("case 'runner_connected':")[1].split("case 'runner_disconnected':")[0];
  const agentStarted = source.split("case 'agent_started':")[1].split("case 'device_code':")[0];
  assert.ok(runnerConnected.includes('projectShell === true') && source.includes('canControl && projectShellReady'));
  assert.ok(!agentStarted.includes('publishProjectShell'));
  assert.ok(source.includes("sendKey('\\x02c')") && source.includes("sendKey('\\x02p')"));
  assert.ok(source.includes('runner_attached') && source.includes("['runner_connected', 'authenticating', 'active'].includes"));
});

test('native touch selection delegates to explicit clipboard actions and guards paste epoch', () => {
  const wrapper = read('apps/mobile/src/terminal/TerminalWebView.tsx');
  const screen = read('apps/mobile/app/terminal/[sessionId].tsx');
  assert.match(wrapper, /msg\.type === 'selection_mode' && typeof msg\.enabled === 'boolean'/);
  assert.match(wrapper, /selecting\.current = msg\.enabled;\s+onSelectingChange\?\.\(msg\.enabled\)/);
  assert.ok(wrapper.includes("msg.type === 'touch_action' && msg.action === 'paste'"));
  assert.ok(wrapper.includes('if (!ready.current || !enabled.current || !text) return false;'));
  assert.ok(wrapper.includes('window.__ahPaste&&window.__ahPaste(${JSON.stringify(text)})'));
  assert.ok(screen.includes('onSelectingChange={setSelecting} onTouchPaste={pasteFromClipboard}'));
  const paste = screen.split('const pasteFromClipboard = async () => {')[1].split('const copySelection')[0];
  assert.ok(paste.includes('const epoch = ++clipboardEpoch.current;'));
  assert.ok(paste.includes('epoch !== clipboardEpoch.current') && paste.includes("connStateRef.current !== 'open'"));
  assert.ok(paste.includes('termRef.current?.paste(text)') && paste.includes('Paste multiple lines?'));
  assert.ok(!paste.includes('sendKey(text)'));
});

let passed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('PASS', name); passed++; }
  catch (e) { console.error('FAIL', name, e); process.exitCode = 1; }
}
console.log(passed + '/' + tests.length + ' mobile terminal regression tests passed');
