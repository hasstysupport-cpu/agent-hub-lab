/**
 * Agent library and adapter tests (master prompt §6.2, §6.3, §6.4).
 *
 * These check the promises the app makes about an agent before a launch: that a
 * status was earned, that a capability is not claimed without evidence, that the
 * adapter builds the commands the records describe, that a secret cannot ride
 * out in captured output, and that nothing is offered that has not been run.
 *
 *   node tests/agent-library.test.mjs
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const mobileRequire = createRequire(join(root, 'apps/mobile/package.json'));
const ts = mobileRequire('typescript');

const SRC = join(root, 'packages/agent-registry/src');
const FILES = [
  'types.ts', 'os.ts', 'agents.ts', 'agents-more.ts', 'library.ts', 'redaction.ts',
  'adapters.ts', 'compatibility.ts', 'marks.ts', 'environments.ts', 'selection.ts', 'index.ts',
];
const outDir = mkdtempSync(join(tmpdir(), 'agent-hub-library-'));
for (const file of FILES) {
  const source = readFileSync(join(SRC, file), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
    fileName: file,
  });
  writeFileSync(join(outDir, file.replace(/\.ts$/, '.js')), outputText);
}
const r = createRequire(join(outDir, 'index.js'))('./index.js');

let passed = 0;
let failed = 0;
const test = (name, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (e) {
    failed += 1;
    console.log(`FAIL ${name}`);
    console.log(e && e.stack ? e.stack : String(e));
  }
};

const ids = r.AGENT_IDS;
const EARNED = ['installable', 'smoke-tested', 'interactive-tested', 'production-ready'];

test('the catalogue is wide and every entry has a library record', () => {
  assert.ok(ids.length >= 28, `expected a wide catalogue, got ${ids.length}`);
  for (const id of ids) {
    const lib = r.AGENT_LIBRARY[id];
    assert.ok(lib, `${id} has no library record`);
    assert.equal(lib.id, id, `${id} record carries the wrong id`);
    assert.ok(lib.lifecycleNote.length > 20, `${id} must explain its status`);
    assert.ok(lib.cost.sourceUrl.startsWith('https://'), `${id} needs a cost source`);
    assert.ok(lib.sources.length > 0, `${id} needs sources`);
    for (const source of lib.sources) assert.match(source, /^https:\/\//, `${id} source ${source}`);
  }
});

test('a status above documented is backed by a passing test log entry', () => {
  for (const id of ids) {
    const lib = r.AGENT_LIBRARY[id];
    if (!EARNED.includes(lib.lifecycle)) continue;
    const passing = lib.testLog.filter((entry) => entry.result === 'passed');
    assert.ok(passing.length > 0, `${id} claims ${lib.lifecycle} with no passing test log`);
    assert.ok(lib.lastVerifiedAt, `${id} claims ${lib.lifecycle} without a verification date`);
  }
});

test('a verified display mode is backed by a smoke or interactive entry', () => {
  for (const id of ids) {
    const lib = r.AGENT_LIBRARY[id];
    const verified = r.VERIFIED_MODES[id];
    if (!verified || verified.length === 0) continue;
    const real = lib.testLog.filter((entry) => entry.kind === 'smoke' || entry.kind === 'interactive');
    assert.ok(real.length > 0, `${id} marks ${verified.join(', ')} verified with no smoke or interactive log`);
  }
});

test('only documented-and-run agents may be offered', () => {
  const offers = (id) => r.lifecycleOffers(r.AGENT_LIBRARY[id].lifecycle).offers;
  assert.equal(offers('codex'), true, 'codex has run interactively');
  assert.equal(offers('opencode'), true, 'opencode was smoke-tested');
  assert.equal(offers('openhands'), false, 'OpenHands has only been documented');
  assert.equal(offers('tabby'), false, 'Tabby is unsupported');
  for(const id of ['goose','amp','cursor','junie']) { assert.equal(offers(id),true,id+' is an experimental native-start route'); assert.equal(r.AGENT_LIBRARY[id].lifecycle,'experimental'); }
  for (const id of ids) {
    const lib = r.AGENT_LIBRARY[id];
    if (lib.lifecycle === 'documented' || lib.lifecycle === 'candidate') {
      assert.equal(offers(id), false, `${id} is ${lib.lifecycle} and must not be offered`);
    }
  }
});

test('the wider catalogue separates actual pinned startup from documented-only records', () => {
  const newPinned = new Set(['amp','cursor','junie']);
  for (const id of r.MORE_AGENT_IDS) {
    const lib = r.AGENT_LIBRARY[id];
    if(newPinned.has(id)) {
      assert.equal(lib.lifecycle,'experimental'); assert.equal(lib.lastVerifiedAt,'2026-12-31');
      assert.ok(lib.testLog.some(x=>x.kind==='install'&&x.result==='passed'&&x.evidence.includes('52927095286')));
      assert.ok(lib.testLog.some(x=>x.kind==='smoke'&&x.result==='passed'&&x.evidence.includes('52927095286')));
      assert.ok(!r.VERIFIED_MODES[id].includes('terminal'), 'native setup is not authenticated terminal evidence');
    } else {
      assert.ok(['documented','candidate','unsupported'].includes(lib.lifecycle),id+' claims '+lib.lifecycle);
      assert.ok(lib.lastVerifiedAt==='2026-12-09'||lib.lastVerifiedAt===null);
      assert.ok(lib.testLog.every(x=>x.kind==='documentation-review'));
    }
  }
  const goose=r.AGENT_LIBRARY.goose;
  assert.equal(goose.lifecycle,'experimental'); assert.ok(goose.testLog.some(x=>x.kind==='smoke'&&x.evidence.includes('configure')));
});

test('OpenHands is recorded as a stack, not a single binary', () => {
  const lib = r.AGENT_LIBRARY.openhands;
  const manifest = r.AGENTS.openhands;
  const reqs = lib.requirements.linux.map((req) => req.kind);
  assert.ok(reqs.includes('python'), 'OpenHands needs Python');
  assert.ok(reqs.includes('uv'), 'OpenHands needs uv');
  assert.ok(reqs.includes('docker'), 'the Docker sandbox requirement is recorded');
  assert.ok(
    manifest.limitations.some((line) => /not a single binary/i.test(line)),
    'the manifest must say it is not a single binary',
  );
  assert.ok(
    manifest.limitations.some((line) => /Agent Canvas|agent server/i.test(line)),
    'the maintained route is recorded',
  );
  assert.match(r.adapterFor('openhands').installPlan('linux').steps[0].command, /^uv$/);
});

test('every adapter answers for every OS without throwing', () => {
  for (const id of ids) {
    const adapter = r.adapterFor(id);
    for (const os of ['linux', 'macos', 'windows']) {
      const install = adapter.installPlan(os);
      assert.equal(typeof install.available, 'boolean');
      if (!install.available) assert.ok(install.reason.length > 10, `${id}/${os} needs a reason`);
      const launch = adapter.launchPlan(os, 'terminal');
      assert.equal(typeof launch.available, 'boolean');
      assert.ok(Array.isArray(launch.args));
      assert.doesNotThrow(() => adapter.redact('hello'));
      assert.ok(Array.isArray(adapter.healthChecks(os)));
    }
  }
});

test('a mode the agent does not have is refused, not silently switched', () => {
  const codex = r.adapterFor('codex');
  const acp = codex.launchPlan('linux', 'acp');
  assert.equal(acp.available, false);
  assert.match(acp.reason, /no acp mode/i);
  assert.equal(acp.command, null);
  assert.equal(codex.modeSupport('terminal'), 'verified');
  assert.equal(codex.modeSupport('app_server'), 'unsupported');
});

test('a documented but unexercised mode is labelled as such', () => {
  const openhands = r.adapterFor('openhands');
  assert.equal(openhands.modeSupport('acp'), 'documented');
  assert.equal(openhands.modeSupport('web'), 'documented');
  const launch = openhands.launchPlan('linux', 'acp');
  assert.equal(launch.available, true);
  assert.deepEqual(launch.args, ['acp']);
  assert.match(launch.reason, /not yet exercised/i);
});

test('resume is offered only where it was documented', () => {
  const openhands = r.adapterFor('openhands');
  assert.deepEqual(openhands.resumePlan('linux'), { command: 'openhands', args: ['--resume'] });
  assert.deepEqual(openhands.resumePlan('linux', 'abc123'), { command: 'openhands', args: ['--resume', 'abc123'] });
  assert.equal(r.adapterFor('codex').resumePlan('linux', 'x'), null, 'codex resume is not claimed');
});

test('health is judged from the signal the check declares', () => {
  const codex = r.adapterFor('codex');
  const installed = codex.healthChecks('linux').find((check) => check.name === 'installed');
  assert.equal(codex.judgeHealth(installed, { exitCode: 0 }).state, 'ok');
  assert.equal(codex.judgeHealth(installed, { exitCode: 127 }).state, 'failed');
  assert.equal(codex.judgeHealth(installed, { exitCode: null }).state, 'unknown');

  const opencode = r.adapterFor('opencode');
  const reachable = opencode.healthChecks('linux').find((check) => check.name === 'reachable');
  assert.equal(opencode.judgeHealth(reachable, { exitCode: 0, stdout: '200' }).state, 'ok');
  assert.equal(opencode.judgeHealth(reachable, { exitCode: 0, stdout: '502' }).state, 'failed');
});

test('secrets do not survive redaction', () => {
  const adapter = r.adapterFor('codex');
  const cases = [
    ['key sk-' + 'x'.repeat(40), /\[redacted openai key\]/],
    ['token ghp_' + 'y'.repeat(40), /\[redacted github token\]/],
    ['aws AKIAIOSFODNN7EXAMPLE', /\[redacted aws key\]/],
    ['Authorization: Bearer abcdef0123456789abcdef', /Bearer \[redacted\]/],
    ['OPENAI_API_KEY=sk-livevalue', /OPENAI_API_KEY=\[redacted\]/],
    ['run --api-key hunter2 please', /--api-key \[redacted\]/],
  ];
  for (const [input, expected] of cases) {
    const out = adapter.redact(input);
    assert.match(out, expected, `not redacted: ${input}`);
    assert.ok(!out.includes('hunter2') && !out.includes('sk-livevalue'), `secret leaked: ${out}`);
  }
  assert.equal(adapter.redact('installed codex 1.2.3'), 'installed codex 1.2.3', 'plain output is untouched');
  assert.match(r.adapterFor('openhands').redact('OH_SECRET_KEY=abc123'), /OH_SECRET_KEY=\[redacted\]/, 'the OpenHands secret key is covered');
  assert.match(adapter.redact('CLIENT_SECRET_KEY=abc123'), /CLIENT_SECRET_KEY=\[redacted\]/, 'a compound secret name is covered');
});

test('eligibility needs both a runnable environment and an earned status', () => {
  const ubuntu = r.ENVIRONMENTS.find((env) => env.id === 'ubuntu-24.04');
  const mint = r.ENVIRONMENTS.find((env) => env.id === 'container-mint');
  assert.equal(r.launchEligibility('codex', 'linux', ubuntu).eligible, true);
  assert.equal(r.launchEligibility('openhands', 'linux', ubuntu).eligible, false);
  assert.match(r.launchEligibility('openhands', 'linux', ubuntu).reason, /nothing has been installed or run/i);
  assert.equal(r.launchEligibility('codex', 'linux', mint).eligible, false);
  assert.match(r.launchEligibility('codex', 'linux', mint).reason, /unavailable/i);
});

console.log(`\n${passed}/${passed + failed} passed`);
if (failed > 0) process.exit(1);
