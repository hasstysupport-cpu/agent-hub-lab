/** Behavioral tests of actual mobile TerminalConnection over fake WebSockets.
 * No remote connection, credentials, or commands are used.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { setImmediate as nextTick, setTimeout as delay } from 'node:timers/promises';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const fs = require('node:fs');
const oldLoader = require.extensions['.ts'];
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText, file);
const { TerminalConnection } = require('../apps/mobile/src/services/gateway.ts');
const { encodeTerminalOutput } = require('../packages/protocol/src/index.ts');
if (oldLoader) require.extensions['.ts'] = oldLoader; else delete require.extensions['.ts'];

const A = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-cccc-cccccccccccc';
class MockSocket {
  static sockets = [];
  readyState = 0;
  sent = [];
  constructor() { MockSocket.sockets.push(this); }
  send(data) { this.sent.push(data); }
  open() { this.readyState = 1; this.onopen?.(); }
  close() { this.readyState = 3; }
  gone(code = 1000) { this.readyState = 3; this.onclose?.({ code }); }
  control(t, d) { this.onmessage?.({ data: JSON.stringify({ v: 1, t, d }) }); }
  out(seq, text, replay = false) { this.onmessage?.({ data: encodeTerminalOutput(seq, text, replay ? 3 : 2) }); }
  controls(t) { return this.sent.filter(s => typeof s === 'string').map(s => JSON.parse(s)).filter(s => s.t === t); }
  inputs() { return this.sent.filter(s => s instanceof Uint8Array).map(s => new TextDecoder().decode(s.subarray(1))); }
}
function setup(t) {
  const previous = globalThis.WebSocket;
  globalThis.WebSocket = MockSocket;
  MockSocket.sockets = [];
  const events = [];
  const c = new TerminalConnection('https://example.invalid', 'fake', 'fixture-only', e => events.push(e));
  t.after(() => { c.close(); globalThis.WebSocket = previous; });
  const open = async (streamId, extra = {}) => {
    c.connect();
    const ws = MockSocket.sockets.at(-1);
    ws.open();
    assert.equal(ws.controls('auth').length, 1);
    assert.equal(ws.controls('session.attach').length, 0);
    ws.control('session.ready', { phase: 'active', runner: { ...(streamId ? { stream_id: streamId } : {}), ...extra } });
    await nextTick();
    return ws;
  };
  const output = () => events.filter(e => e.type === 'terminal').map(e => e.text);
  const resets = () => events.filter(e => e.type === 'terminal_reset');
  return { c, open, events, output, resets };
}

test('same bridge reconnect keeps watermark, dedups live/replay, never retries input', async t => {
  const { c, open, output, resets } = setup(t);
  const first = await open(A);
  assert.deepEqual(first.controls('session.attach')[0].d, { last_seq: 0, stream_id: A });
  first.out(1, 'one');
  first.out(1, 'duplicate');
  first.out(2, 'اثنان');
  first.out(2, 'old replay', true);
  await nextTick();
  assert.deepEqual(output(), ['one', 'اثنان']);
  assert.equal(c.sendInput('echo example\r'), true);
  assert.deepEqual(first.inputs(), ['echo example\r']);
  c.sendResize(121, 38);
  first.gone(1006);
  assert.equal(c.sendInput('never queue this'), false);
  await delay(2050); // real reconnect timer, not a private method
  assert.equal(MockSocket.sockets.length, 2);
  const second = await open(A);
  assert.deepEqual(second.controls('session.attach')[0].d, { last_seq: 2, stream_id: A });
  assert.deepEqual(second.controls('terminal.resize').at(-1).d, { cols: 121, rows: 38 });
  assert.deepEqual(second.inputs(), []);
  first.out(99, 'stale old socket');
  second.out(1, 'old replay', true);
  second.out(2, 'old output');
  second.out(3, 'three', true);
  second.out(3, 'same live');
  await nextTick();
  assert.deepEqual(output(), ['one', 'اثنان', 'three']);
  assert.equal(resets().length, 0);
});

test('different bridge while disconnected clears history before attach and accepts seq1', async t => {
  const { c, open, output, resets } = setup(t);
  const first = await open(A);
  first.out(50, 'previous generation');
  first.control('auth.device_code', { code: 'fixture-code' });
  first.control('agent.started', { agent: 'fixture' });
  await nextTick();
  first.gone();
  const second = await open(B);
  assert.deepEqual(second.controls('session.attach')[0].d, { last_seq: 0, stream_id: B });
  assert.deepEqual(resets(), [{ type: 'terminal_reset', streamId: B }]);
  second.out(1, 'new replay', true);
  second.out(1, 'duplicate');
  second.out(2, 'new live');
  await nextTick();
  assert.deepEqual(output(), ['previous generation', 'new replay', 'new live']);
  const cached = [];
  c.subscribe(e => cached.push(e));
  assert.deepEqual(cached.filter(e => e.type === 'terminal').map(e => e.text), ['new replay', 'new live']);
  assert.equal(cached.some(e => e.type === 'device_code' || e.type === 'agent_started'), false);
  assert.deepEqual(second.inputs(), []);
});

test('preliminary runner event and same stream preserve; valid live or status generation changes clear', async t => {
  const { c, open, output, resets } = setup(t);
  const ws = await open(A);
  ws.out(5, 'old');
  ws.control('runner.connected', { repo: 'fixture' });
  ws.control('runner.connected', { stream_id: A, reattached: false });
  ws.control('runner.connected', { stream_id: 'invalid', reattached: false });
  await nextTick();
  assert.equal(resets().length, 0);
  ws.control('runner.connected', { stream_id: B, reattached: true });
  ws.out(1, 'new');
  await nextTick();
  assert.equal(resets().length, 1);
  ws.control('session.status', { phase: 'active', runner: { stream_id: C } });
  ws.out(1, 'status new stream', true);
  await nextTick();
  assert.deepEqual(resets().map(r => r.streamId), [B, C]);
  assert.deepEqual(output(), ['old', 'new', 'status new stream']);
  const cached = [];
  c.subscribe(e => cached.push(e));
  assert.deepEqual(cached.filter(e => e.type === 'terminal').map(e => e.text), ['status new stream']);
});

test('legacy gateway without stream metadata handles live reset, rejects invalid resize, never queues input', async t => {
  const { c, open, output, resets } = setup(t);
  const ws = await open(undefined, { reattached: false });
  assert.deepEqual(ws.controls('session.attach')[0].d, { last_seq: 0 });
  ws.out(100, 'old live');
  ws.out(1, 'legacy bridge reset');
  ws.out(1, 'overlap replay', true);
  await nextTick();
  assert.deepEqual(output(), ['old live', 'legacy bridge reset']);
  assert.equal(resets().length, 0);
  // Cached old ready/status metadata is not restart proof; live fresh legacy
  // bridge handshake is the only compatibility reset trigger.
  ws.control('session.status', { phase: 'active', runner: { reattached: false } });
  ws.control('runner.connected', { reattached: true });
  await nextTick();
  assert.equal(resets().length, 0);
  ws.control('runner.connected', { reattached: false });
  ws.out(1, 'new legacy process');
  await nextTick();
  assert.equal(resets().length, 1);
  assert.ok(output().includes('new legacy process'));
  c.sendResize(401, 100);
  c.sendResize(100, 201);
  assert.equal(ws.controls('terminal.resize').length, 0);
  c.sendResize(400, 200);
  assert.deepEqual(ws.controls('terminal.resize')[0].d, { cols: 400, rows: 200 });
});

test('project shell requires explicit authenticated runner stream announcement, separately from provider', async t => {
  const { c, open, events } = setup(t);
  const ws = await open(A);
  const latest = () => events.filter(e => e.type === 'runner_connected').at(-1);
  ws.control('runner.connected', { repo: 'fixture' });
  ws.control('runner.connected', { project_shell: true });
  await nextTick();
  assert.equal(latest().projectShell, false);
  ws.control('runner.connected', { stream_id: A, project_shell: 'true' });
  await nextTick();
  assert.equal(latest().projectShell, false);
  ws.control('runner.connected', { stream_id: A, project_shell: false });
  await nextTick();
  assert.equal(latest().projectShell, false);
  ws.control('runner.connected', { stream_id: A, project_shell: true });
  await nextTick();
  assert.equal(latest().projectShell, true);
  assert.equal(events.some(e => e.type === 'agent_started' || e.type === 'auth_completed'), false);
  ws.control('agent.started', { agent: 'fixture', provider_authenticated: false });
  await nextTick();
  assert.equal(events.filter(e => e.type === 'agent_started').at(-1).providerAuthenticated, false);
  ws.control('agent.exited', { exit_code: 0 });
  await nextTick();
  const beforeReconnect = [];
  c.subscribe(e => beforeReconnect.push(e));
  assert.equal(beforeReconnect.filter(e => e.type === 'runner_connected').at(-1).projectShell, false);
  ws.gone();
  const disconnected = [];
  c.subscribe(e => disconnected.push(e));
  assert.equal(disconnected.some(e => e.type === 'runner_connected' && e.projectShell), false);
  const second = await open(A);
  assert.equal(second.inputs().length, 0);
  second.control('runner.connected', { stream_id: A, project_shell: false });
  await nextTick();
  assert.equal(latest().projectShell, false);
  second.control('runner.connected', { stream_id: A, project_shell: true });
  await nextTick();
  assert.equal(latest().projectShell, true);
  second.control('runner.connected', { stream_id: B });
  await nextTick();
  assert.equal(latest().projectShell, false);
});
