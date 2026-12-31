// App-only display access tests. Synthetic records, no provider or gateway calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sessionWebAccess } from '../apps/mobile/src/services/display-modes.ts';

test('only known OpenCode can use its verified Web access path', () => {
  assert.equal(sessionWebAccess({agentId:'opencode'}),'opencode');
  for (const agentId of ['codex','claude','gemini','copilot','pi','cline','kilo','qwen','crush','amp','cursor','goose','junie','openhands','invented',null,'OpenCode']) {
    assert.equal(sessionWebAccess({agentId}),'unavailable',String(agentId));
  }
});
test('existing legacy records require trusted discovery; missing sessions cannot open Web', () => {
  assert.equal(sessionWebAccess({}),'legacy-discovery');
  assert.equal(sessionWebAccess(undefined),'unavailable');
  assert.equal(sessionWebAccess(null),'unavailable');
});
test('existing tab and route enforce exact policy before network or fallback', () => {
  const bar=readFileSync(new URL('../apps/mobile/src/components/SessionViewportBar.tsx',import.meta.url),'utf8');
  const selector=readFileSync(new URL('../apps/mobile/app/display-mode/[sessionId].tsx',import.meta.url),'utf8');
  const route=readFileSync(new URL('../apps/mobile/app/web-ui/[sessionId].tsx',import.meta.url),'utf8');
  assert.match(bar,/webAccess==='unavailable'/);
  assert.match(selector,/webAccess!=='unavailable'/);
  assert.match(route,/if\(webAccess==='unavailable'\)\{fail\('agent'\)/);
  assert.match(route,/direct.status==='absent'&&webAccess==='opencode'/);
});
