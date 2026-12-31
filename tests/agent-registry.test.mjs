/**
 * Agent registry and compatibility tests.
 *
 * Transpiles the registry package to CommonJS in a temp dir and asserts the
 * invariants the app and the workflows rely on. No network, no accounts.
 *
 *   node tests/agent-registry.test.mjs
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';

const root = resolve(import.meta.dirname, '..');
const mobileRequire = createRequire(join(root, 'apps/mobile/package.json'));
const ts = mobileRequire('typescript');

const SRC = join(root, 'packages/agent-registry/src');
const FILES = ['types.ts', 'os.ts', 'agents.ts', 'agents-more.ts', 'library.ts', 'redaction.ts', 'adapters.ts', 'compatibility.ts', 'marks.ts', 'environments.ts', 'selection.ts', 'index.ts'];

const outDir = mkdtempSync(join(tmpdir(), 'agent-hub-registry-'));
for (const file of FILES) {
  const source = readFileSync(join(SRC, file), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: file,
  });
  const target = join(outDir, file.replace(/\.ts$/, '.js'));
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, outputText, 'utf8');
}

const registry = createRequire(join(outDir, 'index.js'))('./index.js');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('every documented agent is registered', () => {
  // The full catalogue: the core agents plus the wider field added on 2026-12-09.
  const expected = [
    'codex', 'claude', 'gemini', 'copilot', 'opencode', 'cline', 'aider', 'goose', 'pi', 'openhands',
    'continue-cli', 'qwen', 'crush', 'cursor', 'amp', 'droid', 'junie', 'amazon-q', 'kiro', 'auggie',
    'plandex', 'kilo', 'roo', 'qoder', 'codebuff', 'gpt-engineer', 'cody', 'tabby', 'warp', 'zed',
  ];
  assert.deepEqual([...registry.AGENT_IDS].sort(), expected.sort());
  for (const id of expected) {
    const agent = registry.AGENTS[id];
    assert.equal(agent.id, id);
    assert.ok(agent.name && agent.vendor && agent.description, `${id} has display fields`);
    assert.ok(agent.auth && agent.auth.label, `${id} declares an auth method`);
    const lifecycle = registry.AGENT_LIBRARY[id].lifecycle;
    if (lifecycle === 'unsupported') {
      assert.deepEqual(agent.displayModes, [], `${id} is unsupported, so it offers no display mode`);
    } else {
      assert.ok(Array.isArray(agent.displayModes) && agent.displayModes.length > 0, `${id} declares display modes`);
    }
    assert.deepEqual(Object.keys(agent.osSupport).sort(), ['linux', 'macos', 'windows'], `${id} covers all three OS keys`);
  }
});

test('an agent that claims an OS has a real install and launch for it', () => {
  for (const id of registry.AGENT_IDS) {
    const agent = registry.AGENTS[id];
    for (const os of ['linux', 'windows', 'macos']) {
      const support = agent.osSupport[os];
      if (support.status === 'coming_soon') {
        assert.ok(!agent.install[os], `${id}/${os} must not ship an install while coming_soon`);
        continue;
      }
      const install = agent.install[os];
      const launch = agent.launch[os];
      assert.ok(install && install.command && Array.isArray(install.args), `${id}/${os} has an install command`);
      assert.ok(launch && launch.command && Array.isArray(launch.args), `${id}/${os} has a launch command`);
      // The launch has to reach the declared binary: directly, or through a
      // documented wrapper such as wsl, which is how OpenHands runs on Windows.
      assert.ok(
        launch.command === agent.binary || launch.args.includes(agent.binary) ||
        (launch.command==='node' && launch.args.join(' ')===`agent-runtime.mjs launch ${id} --experimental`),
        `${id}/${os} launches the declared binary`,
      );
    }
  }
});

test('four pinned adapters support only Linux and preserve explicit experimental wrappers', () => {
  for (const id of ['goose','amp','cursor','junie']) {
    assert.equal(registry.compatibility(id,'linux').supported,true);
    assert.equal(registry.AGENTS[id].osSupport.linux.status,'experimental');
    assert.deepEqual(registry.AGENTS[id].install.linux.args,['agent-runtime.mjs','install',id,'--experimental']);
    assert.deepEqual(registry.AGENTS[id].launch.linux.args,['agent-runtime.mjs','launch',id,'--experimental']);
    assert.deepEqual(registry.adapterFor(id).versionCheck('linux'),{command:'node',args:['agent-runtime.mjs','check',id,'--experimental']});
    for (const os of ['macos','windows']) { assert.equal(registry.compatibility(id,os).supported,false); assert.equal(registry.AGENTS[id].osSupport[os].status,'coming_soon'); }
  }
});

test('runner labels are allowlisted and unique per family', () => {
  const labels = registry.allowedRunnerLabels();
  assert.deepEqual(labels, ['ubuntu-24.04', 'windows-2025', 'macos-15']);
  assert.equal(new Set(labels).size, labels.length);
  for (const os of ['linux', 'windows', 'macos']) {
    assert.ok(labels.includes(registry.RUNNER_PROFILES[os].label));
    assert.ok(registry.RUNNER_PROFILES[os].workflowFile.endsWith('.yml'));
  }
});

test('codex on linux is the only fully ready combination today', () => {
  const ready = registry.compatibilityMatrix().filter((c) => c.status === 'available');
  assert.equal(ready.length, 1);
  assert.equal(ready[0].agentId, 'codex');
  assert.equal(ready[0].os, 'linux');
});

test('compatibility filters the OS list per agent', () => {
  assert.deepEqual(registry.compatibleOsList('codex'), ['linux', 'windows', 'macos']);
  assert.deepEqual(registry.compatibleOsList('goose'), ['linux']);
  assert.equal(registry.compatibility('codex', 'linux').supported, true);
  assert.match(registry.compatibility('claude', 'linux').reason, /not been smoke-tested/);
});

test('dispatch validation accepts a good request and normalizes it', () => {
  const result = registry.validateDispatch({
    session_id: 'sess-12345678',
    gateway_url: 'wss://gateway.example.workers.dev',
    agent_id: 'codex',
    os: 'linux',
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.normalized, {
    session_id: 'sess-12345678',
    gateway_url: 'wss://gateway.example.workers.dev',
    agent_id: 'codex',
    os: 'linux',
    mode: 'codex',
  });
});

test('dispatch validation rejects anything outside the allowlists', () => {
  const base = {
    session_id: 'sess-12345678',
    gateway_url: 'wss://gateway.example.workers.dev',
    agent_id: 'codex',
    os: 'linux',
  };
  const cases = [
    [{ ...base, agent_id: 'not-an-agent' }, /agent_id must be one of/],
    [{ ...base, os: 'beos' }, /os must be one of/],
    [{ ...base, session_id: 'short' }, /session_id must be/],
    [{ ...base, gateway_url: 'https://evil.example' }, /gateway_url must be/],
    [{ ...base, mode: 'root' }, /mode must be/],
    [{ ...base, agent_id: 'tabby' }, /not supported on linux/],
  ];
  for (const [input, pattern] of cases) {
    const result = registry.validateDispatch(input);
    assert.equal(result.ok, false, `rejects ${JSON.stringify(input)}`);
    assert.ok(
      result.errors.some((e) => pattern.test(e)),
      `error matches ${pattern} for ${JSON.stringify(input)}: ${result.errors.join('; ')}`,
    );
  }
});

test('the matrix covers every agent and OS pair', () => {
  const matrix = registry.compatibilityMatrix();
  assert.equal(matrix.length, registry.AGENT_IDS.length * 3);
  for (const cell of matrix) {
    assert.ok(cell.runnerLabel.startsWith('ubuntu-') || cell.runnerLabel.startsWith('windows-') || cell.runnerLabel.startsWith('macos-'));
  }
});

let failed = 0;
for (const { name, fn } of tests) {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed += 1;
    console.log(`FAIL ${name}`);
    console.log(e && e.stack ? e.stack : String(e));
  }
}
// ---------------------------------------------------------------- marks
test('every agent has a mark slot, and every mark is bundled data', () => {
  for (const id of registry.AGENT_IDS) {
    assert.ok(id in registry.AGENT_MARKS, `missing mark slot for ${id}`);
    const mark = registry.AGENT_MARKS[id];
    if (!mark) continue;
    assert.ok(mark.path.length > 10, `${id} mark path looks empty`);
    assert.match(mark.path, /^[MmLlHhVvCcSsQqTtAaZz0-9.,\-\s]+$/, `${id} path is not path data`);
    assert.ok(mark.title.length > 0, `${id} mark needs its own title`);
    assert.match(mark.hex, /^#[0-9A-Fa-f]{6}$/, `${id} hex should be a colour`);
    assert.ok(mark.source.startsWith('https://'), `${id} mark needs a source to re-check`);
  }
});

test('a tool with no mark of its own falls back instead of borrowing one', () => {
  // OpenAI's mark was withdrawn from the icon set, Aider and Goose publish none,
  // and the only "Pi" in the set is a different company. Borrowing a near match
  // would tell the user they are looking at a different tool.
  for (const id of ['codex', 'aider', 'goose', 'pi']) {
    assert.equal(registry.AGENT_MARKS[id], null, `${id} should fall back, not borrow a mark`);
  }
  for (const id of ['claude', 'gemini', 'copilot', 'opencode', 'cline']) {
    assert.ok(registry.AGENT_MARKS[id], `${id} has a real mark and should use it`);
  }
});

test('the three environment marks exist, and Windows falls back', () => {
  assert.deepEqual([...registry.OS_IDS].sort(), ['linux', 'macos', 'windows']);
  for (const os of registry.OS_IDS) assert.ok(os in registry.ENVIRONMENT_MARKS, `missing environment mark for ${os}`);
  assert.ok(registry.ENVIRONMENT_MARKS.linux);
  assert.ok(registry.ENVIRONMENT_MARKS.macos);
  assert.equal(registry.ENVIRONMENT_MARKS.windows, null, 'no Windows mark exists in the set; do not borrow one');
});

test('the lookups refuse anything they do not know', () => {
  assert.equal(registry.agentMark('nope'), null);
  assert.equal(registry.environmentMark('beos'), null);
  assert.ok(registry.agentMark('claude'));
});

console.log(`\n${tests.length - failed}/${tests.length} passed`);
if (failed > 0) process.exit(1);
