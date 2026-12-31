/** Tests the actual shared registry/catalog and mobile route gate, without network. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(process.argv[2] || join(fileURLToPath(new URL('.', import.meta.url)), '..'));
const tsc = process.env.TSC || join(root, 'node_modules/.bin/tsc');
const scratch = mkdtempSync(join(tmpdir(), 'agenthub-readiness-'));
const out = join(scratch, 'compiled');
try {
  const cfg = join(scratch, 'tsconfig.json');
  writeFileSync(cfg, JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'CommonJS', moduleResolution: 'Node', strict: true, skipLibCheck: true, baseUrl: root, rootDir: root, outDir: out, paths: { '@agenthub/catalog': ['packages/catalog/src/index.ts'], '@agenthub/agent-registry': ['packages/agent-registry/src/index.ts'] } }, files: [join(root, 'apps/mobile/src/catalog/readiness.ts'), join(root, 'apps/mobile/src/catalog/cost-access.ts'), join(root, 'apps/mobile/src/catalog/launch-guide.ts')] }));
  execFileSync(tsc, ['--project', cfg], { stdio: 'inherit' });
  for (const name of ['catalog', 'agent-registry']) {
    const alias = join(out, 'node_modules/@agenthub', name);
    mkdirSync(alias, { recursive: true });
    writeFileSync(join(alias, 'index.js'), `module.exports=require('../../../packages/${name}/src/index.js');\n`);
  }
  const require = createRequire(import.meta.url);
  const { AGENT_CATALOG } = require(join(out, 'packages/catalog/src/index.js'));
  const { agentReadiness, filterTools, taskRouteFor, launchableAgent } = require(join(out, 'apps/mobile/src/catalog/readiness.js'));
  const { MOBILE_AGENT_IDS, catalogIdForAgent, agentDispatchFields, readSelectedAgent, startupEvidenceFor } = require(join(out, 'apps/mobile/src/catalog/mobile-launch.js'));
  const expected = MOBILE_AGENT_IDS.map(catalogIdForAgent);
  const item = (id) => { const x = AGENT_CATALOG.find(x => x.id === id); assert.ok(x, id); return x; };
  let count = 0;
  const test = (label, run) => { run(); count++; console.log('PASS', label); };
  test('all real catalog entries get a recognized readiness type', () => {
    assert.ok(AGENT_CATALOG.length > 30);
    for (const x of AGENT_CATALOG) assert.ok(['proven', 'experimental', 'unsupported'].includes(agentReadiness(x).evidence));
  });
  test('exact 14 native routes; only Codex is fully proven', () => {
    assert.equal(MOBILE_AGENT_IDS.length,14);
    assert.deepEqual([...MOBILE_AGENT_IDS].sort(), ['codex','claude','gemini','copilot','opencode','pi','cline','kilo','qwen','crush','amp','cursor','goose','junie'].sort());
    assert.deepEqual(AGENT_CATALOG.filter(x => agentReadiness(x).launchHere).map(x => x.id).sort(), [...expected].sort());
    assert.equal(agentReadiness(item('codex-cli')).evidence, 'proven');
    for (const id of expected.slice(1)) {
      const verdict = agentReadiness(item(id));
      assert.equal(verdict.evidence, 'experimental', id);
      assert.equal(verdict.reason,'connected-experimental',id);
      assert.ok(startupEvidenceFor(verdict.mode)?.version,id);
    }
    assert.ok(agentReadiness(item('opencode')).provenModes.includes('web'));
  });
  test('real picker route preserves repository, branch and exact agent ID', () => {
    const repo = 'hasstysupport-cpu/agent-hub-lab', ref = 'resume-2026-12-30';
    for (const x of AGENT_CATALOG) {
      const route = taskRouteFor(x, repo, ref);
      if (expected.includes(x.id)) assert.deepEqual(route,{pathname:'/task-config',params:{repo,ref,agentId:x.registryAgentId}},x.id);
      else assert.equal(route,null,x.id);
    }
    assert.equal(taskRouteFor(item('codex-cli'), '', ref), null);
    assert.equal(taskRouteFor(item('codex-cli'), repo, '  '), null);
    for (const mode of MOBILE_AGENT_IDS) {
      assert.equal(launchableAgent(mode).registryAgentId, mode);
      assert.deepEqual(agentDispatchFields(mode,true),mode==='codex'?{mode}:{mode,enable_experimental:true});
      assert.deepEqual(agentDispatchFields(mode,false),mode==='codex'?{mode}:null);
    }
    for(const bad of ['aider','bash','invented','',null,['codex'],'__proto__']) {
      assert.equal(launchableAgent(bad),null);
      assert.equal(agentDispatchFields(bad,true),null);
    }
    assert.equal(readSelectedAgent(undefined),'codex');
    assert.equal(launchableAgent(undefined).registryAgentId,'codex');
  });
  test('forged registry alias and retired Codex cannot use the connected route', () => {
    const codex = item('codex-cli');
    assert.equal(taskRouteFor({ ...codex, id: 'a-made-up-extension' }, 'repo', 'main'), null);
    assert.equal(taskRouteFor({ ...codex, status: 'archived' }, 'repo', 'main'), null);
    assert.equal(taskRouteFor({ ...codex, registryAgentId: 'invented' }, 'repo', 'main'), null);
  });
  test('command-line and editor surfaces overlap instead of hiding dual-surface products', () => {
    const cli = filterTools(AGENT_CATALOG, 'cli', 'all', '').map(x => x.id);
    const ide = filterTools(AGENT_CATALOG, 'ide', 'all', '').map(x => x.id);
    assert.ok(cli.includes('cline') && ide.includes('cline'));
    assert.ok(cli.includes('kilo-code') && ide.includes('kilo-code'));
    assert.ok(cli.includes('codex-cli'));
    assert.ok(ide.length > 2);
    const catalogOnlyIde = filterTools(AGENT_CATALOG, 'ide', 'unsupported', '').filter(x => !x.registryAgentId);
    assert.ok(catalogOnlyIde.length > 0);
  });
  test('search and verification filters work together on real records', () => {
    assert.deepEqual(filterTools(AGENT_CATALOG, 'all', 'ready', '').map(x => x.id).sort(), [...expected].sort());
    assert.deepEqual(filterTools(AGENT_CATALOG, 'cli', 'experimental', '  ANTHROPIC   claude  ').map(x => x.id), ['claude-code']);
    assert.deepEqual(filterTools(AGENT_CATALOG, 'all', 'experimental', 'OpenCode').map(x => x.id), ['opencode']);
    assert.deepEqual(filterTools(AGENT_CATALOG, 'ide', 'ready', '').map(x=>x.id).sort(), ['cline','kilo-code','cursor-cli','goose','junie-cli'].sort());
    for(const id of ['cline','kilo-code']) assert.ok(!agentReadiness(item(id)).provenModes.includes('web')); // only terminal path, not IDE extension proof
    assert.equal(filterTools(AGENT_CATALOG, 'all', 'all', 'no-such-tool-test-987').length, 0);
  });
  const { costAccessFor, costLabel } = require(join(out, 'apps/mobile/src/catalog/cost-access.js'));
  test('free-tier claims require current sources and are not inferred from open source', () => {
    const free = AGENT_CATALOG.filter(x => costAccessFor(x.id).kind === 'free').map(x => x.id);
    assert.deepEqual([...free].sort(), ['codex-cli','antigravity-cli','copilot-cli','opencode','kilo-code','cursor-cli','windsurf','junie-cli','coderabbit'].sort());
    assert.equal(costAccessFor('amp').kind,'unknown'); assert.equal(costAccessFor('goose').kind,'open-source');
    assert.match(costAccessFor('cursor-cli').detail,/18\+/); assert.match(costAccessFor('junie-cli').detail,/guardian consent/);
    for(const x of AGENT_CATALOG){const cost=costAccessFor(x.id); if(cost.kind !== 'unknown'){assert.ok(cost.checkedAt);assert.ok(cost.sources.length);assert.ok(cost.sources.every(x=>x.startsWith('https://')));}}
    assert.equal(costAccessFor('claude-code').kind,'paid');
    assert.equal(costAccessFor('gemini-cli').kind,'unknown');
    assert.equal(costAccessFor('qwen-code').kind,'open-source');
    assert.equal(costAccessFor('cline').kind,'open-source');
    assert.equal(costAccessFor('zed').kind,'open-source');
    assert.equal(costAccessFor('aider').kind,'open-source');
    assert.equal(costAccessFor('unlisted-agent').kind,'unknown');
    assert.equal(costAccessFor('__proto__').kind,'unknown');
    assert.equal(costLabel('free',false),'Free tier');
    assert.equal(costLabel('free',true),'خطة مجانية محدودة');
  });
  const { agentGuide, officialWorkspaceFor } = require(join(out, 'apps/mobile/src/catalog/launch-guide.js'));
  test('guide is safe for every actual catalogue entry and preserves project context', () => {
    const repo = 'example/project', ref = 'feature/guide';
    for (const x of AGENT_CATALOG) {
      const plan = agentGuide(x, repo, ref);
      if (expected.includes(x.id)) {
        assert.equal(plan.action, 'review-task');
        assert.deepEqual(plan.route, { pathname: '/task-config', params: {repo, ref, agentId: x.registryAgentId} });
        assert.equal(agentGuide(x, repo, '').action, 'choose-project');
        assert.equal(agentGuide(x, '', ref).route, null);
      } else {
        assert.equal(plan.route, null, x.id);
        assert.ok(['external-only', 'reference-only'].includes(plan.action), x.id);
      }
      if (plan.docs) assert.ok(plan.docs.startsWith('https://'));
    }
    assert.equal(agentGuide(item('opencode'), repo, ref).action, 'review-task');
    assert.equal(agentGuide(item('roo-code'), repo, ref).action, 'reference-only');
    const forged = {...item('codex-cli'), id: 'unrelated', officialDocumentation: 'file:///secret', officialRepository: undefined, officialWebsite: 'javascript:void(0)'};
    assert.equal(agentGuide(forged, repo, ref).route, null);
    assert.equal(agentGuide(forged, repo, ref).docs, undefined);
  });
  test('review and legacy services never masquerade as native coding launch routes', () => {
    for (const id of ['aider','open-interpreter','swe-agent','cody-cli','coderabbit','qodo','greptile']) {
      assert.equal(agentReadiness(item(id)).launchHere,false,id);
      assert.equal(agentGuide(item(id),'example/repo','main').route,null,id);
    }
    assert.equal(agentGuide(item('cody-cli')).action,'reference-only');
    assert.match(item('cody-cli').limitations.join(' '),/January 31, 2027/);
    assert.match(item('qodo').limitations.join(' '),/age 18/);
    for (const id of ['coderabbit','greptile']) assert.ok(item(id).surfaces.includes('cli'));
    assert.match(item('opencode').limitations.join(' '),/free-quota error/);
    assert.match(costAccessFor('opencode').detail,/not an app installation issue/);
  });
  test('external workspaces are explicit fixed vendor links, never embedded or dispatched', () => {
    assert.deepEqual(AGENT_CATALOG.filter(x=>officialWorkspaceFor(x)).map(x=>x.id).sort(),['bolt-new','devin','lovable','replit','v0']);
    for(const x of AGENT_CATALOG.filter(x=>officialWorkspaceFor(x))) {
      const plan=agentGuide(x,'private/repository','secret-branch');
      assert.equal(plan.route,null);
      assert.ok(plan.workspace.url.startsWith('https://'));
      assert.ok(!plan.workspace.url.includes('private') && !plan.workspace.url.includes('secret-branch'));
    }
    assert.equal(agentGuide(item('jules')).action,'reference-only');
    assert.equal(officialWorkspaceFor(item('jules')),undefined);
  });
  test('real directory and selector expose guides and guide component only navigates to safe review', () => {
    const source = p => readFileSync(join(root, p), 'utf8');
    assert.ok(source('apps/mobile/src/catalog/ToolDirectory.tsx').includes('Install & launch guide'));
    assert.ok(source('apps/mobile/app/catalog/index.tsx').includes('catalogSetupRoute(item)'));
    assert.ok(source('apps/mobile/app/agent-select.tsx').includes('params: { id, repo, ref }'));
    const view = source('apps/mobile/src/catalog/LaunchGuide.tsx');
    assert.ok(view.includes('router.push(route)') && view.includes('No verified launch route'));
    assert.ok(!view.includes('dispatchWorkflow') && !view.includes('createSession'));
    assert.ok(source('apps/mobile/app/task-config.tsx').includes('agentDispatchFields(selectedMode, experimentalConsent)'));
    assert.ok(source('apps/mobile/app/task-config.tsx').includes('agentId: fields.mode'));
    assert.ok(!source('apps/mobile/app/terminal/[sessionId].tsx').includes('sendInput(\u0060${record.initialTask}'));
    assert.ok(source('apps/mobile/src/services/session-record-metadata.ts').includes('agentId: record.agentId'));
  });
  console.log(`${count}/${count} tests passed; ${AGENT_CATALOG.length} real catalogue entries.`);
} finally { rmSync(scratch, { recursive: true, force: true }); }
