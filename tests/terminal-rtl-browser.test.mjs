/** Exercise the exact HTML builder, vendored xterm and bridge JS in Chromium.
 * Run: CHROMIUM_PATH=/path/to/chromium node --test tests/terminal-rtl-browser.test.mjs
 * Requires Playwright Core in the test environment; no runtime test dependency.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const fs = require('node:fs');
const oldLoader = require.extensions['.ts'];
require.extensions['.ts'] = (module, file) => {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  });
  module._compile(code.outputText, file);
};
const { buildTerminalHtml } = require('../apps/mobile/src/terminal/terminal-html.ts');
if (oldLoader) require.extensions['.ts'] = oldLoader; else delete require.extensions['.ts'];

const lines = [
  '$ git status',
  '\x1b[32mمرحبا بالعالم\x1b[0m',
  'Grok: \x1b[36mأهلا وسهلا\x1b[0m | src/main.ts',
  'OpenCode: \x1b[33mتم حفظ الملف\x1b[0m | npm test',
  '12345: حَرَكَةٌ عربية',
];
const fixture = lines.join('\r\n') + '\r\n$ ';
const expected = lines.map(line => line.replace(/\x1b\[[0-9;]*m/g, '')).join('\n') + '\n$';
const html = buildTerminalHtml(14);
if (process.env.AH_TERMINAL_HTML_OUT) {
  await mkdir(dirname(resolve(process.env.AH_TERMINAL_HTML_OUT)), { recursive: true });
  await writeFile(process.env.AH_TERMINAL_HTML_OUT, html);
}

test('production HTML includes embedded native xterm, Arabic font and RTL run helper', () => {
  assert.match(html, /data:font\/woff2;base64,/);
  assert.match(html, /registerCharacterJoiner\(joins\)/);
  assert.match(html, /unicode-bidi: isolate/);
  assert.match(html, /term\.onData/);
});

test('actual mobile viewport shaping, ANSI, logical copy, cursor, code columns', { skip: !process.env.CHROMIUM_PATH && 'Set CHROMIUM_PATH to opt in to Chromium QA' }, async t => {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 730 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(() => {
    window.__messages = [];
    window.ReactNativeWebView = { postMessage: s => { window.__messages.push(JSON.parse(s)); } };
  });
  // setContent doesn't trigger page.addInitScript; install bridge before scripts
  await page.setContent(html.replace('<head>', '<head><script>window.__messages=[];window.ReactNativeWebView={postMessage:s=>window.__messages.push(JSON.parse(s))};</script>'));
  await page.waitForFunction(() => typeof window.__ahWrite === 'function');
  await page.evaluate(s => window.__ahWrite(s), fixture);
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.ah-arabic-run')).some(s => s.textContent === 'مرحبا بالعالم'));
  await page.evaluate(() => document.fonts.ready);
  const rendered = await page.evaluate(() => {
    const messages = window.__messages;
    const cols = messages.filter(m => m.type === 'size').at(-1).cols;
    const screen = document.querySelector('.xterm-screen').getBoundingClientRect();
    const spans = Array.from(document.querySelectorAll('.ah-arabic-run')).map(s => ({
      text: s.textContent, left: s.getBoundingClientRect().left, width: s.getBoundingClientRect().width,
      direction: getComputedStyle(s).direction, bidi: getComputedStyle(s).unicodeBidi,
      family: getComputedStyle(s).fontFamily, color: getComputedStyle(s).color, font: document.fonts.check('14px AH Arabic', 'مرحبا')
    }));
    const rows = Array.from(document.querySelectorAll('.xterm-rows>div')).map(row => ({ text: row.textContent, spans: Array.from(row.children).map(s=>({text:s.textContent,left:s.getBoundingClientRect().left,width:s.getBoundingClientRect().width})) }));
    return { cols, cell: screen.width / cols, spans, rows };
  });
  assert.ok(rendered.cols > 20);
  const hello = rendered.spans.find(s => s.text === 'مرحبا بالعالم');
  assert.ok(hello, JSON.stringify(rendered.spans));
  assert.equal(hello.direction, 'rtl');
  assert.equal(hello.bidi, 'isolate');
  assert.match(hello.family, /AH Arabic/);
  assert.equal(hello.font, true);
  assert.ok(Math.abs(hello.width - 13 * rendered.cell) < 1.5, JSON.stringify({hello, cell: rendered.cell}));
  assert.equal(hello.color, 'rgb(34, 197, 94)');
  const mixed = rendered.rows.find(r => r.text.startsWith('Grok:'));
  const mixedArabic = mixed.spans.find(s => s.text === 'أهلا وسهلا');
  const code = mixed.spans.find(s => s.text.includes('src/main.ts'));
  assert.ok(mixedArabic && code && code.left >= mixedArabic.left + mixedArabic.width - 1, JSON.stringify(mixed));
  await page.evaluate(() => window.__ahGetSelection('visible'));
  let selection = await page.evaluate(() => window.__messages.filter(m => m.type === 'selection').at(-1));
  assert.equal(selection.data.trimEnd(), expected);
  const screenshot = process.env.AH_RTL_SCREENSHOT;
  if (screenshot) {
    await mkdir(dirname(resolve(screenshot)), { recursive: true });
    await page.screenshot({ path: screenshot });
  }
  // ANSI cursor writes must still target logical cells, with no transformed bytes.
  await page.evaluate(() => window.__ahWrite('\x1b[1;3HXYZ\x1b[6;3H'));
  await page.waitForFunction(() => document.querySelector('.xterm-rows>div').textContent.startsWith('$ XYZ'));
  await page.evaluate(() => window.__ahGetSelection('visible'));
  selection = await page.evaluate(() => window.__messages.filter(m => m.type === 'selection').at(-1));
  assert.ok(selection.data.startsWith('$ XYZ status'));
  assert.ok(selection.data.includes('مرحبا بالعالم'));
  // Partial selection remains xterm-owned and copies logical characters.
  const arabicLine = await page.locator('.xterm-rows>div').nth(1).boundingBox();
  const left = arabicLine.x + rendered.cell * 1.5;
  const right = arabicLine.x + rendered.cell * 3.5;
  await page.evaluate(() => window.__ahSetSelecting(true));
  await page.mouse.move(left, arabicLine.y + arabicLine.height / 2);
  await page.mouse.down();
  await page.mouse.move(right, arabicLine.y + arabicLine.height / 2);
  await page.mouse.up();
  await page.evaluate(() => window.__ahGetSelection('selection'));
  selection = await page.evaluate(() => window.__messages.filter(m => m.type === 'selection').at(-1));
  assert.ok(selection.data && 'مرحبا بالعالم'.includes(selection.data), JSON.stringify(selection));
  await page.evaluate(() => window.__ahSetSelecting(false));
  // Narrow/widen and verify xterm still emits real geometry and preserves data.
  await page.setViewportSize({ width: 460, height: 650 });
  await page.waitForFunction(old => window.__messages.filter(m => m.type === 'size').at(-1).cols > old, rendered.cols);
  await page.evaluate(() => window.__ahGetSelection('visible'));
  selection = await page.evaluate(() => window.__messages.filter(m => m.type === 'selection').at(-1));
  assert.ok(selection.data.includes('مرحبا بالعالم'));
  assert.deepEqual(errors, []);
});
