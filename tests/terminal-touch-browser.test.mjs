/** Actual bundled terminal touch tests. Requires playwright-core + CHROMIUM_PATH. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const fs = require('node:fs');
const oldLoader = require.extensions['.ts'];
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText, file);
const { buildTerminalHtml } = require('../apps/mobile/src/terminal/terminal-html.ts');
if (oldLoader) require.extensions['.ts'] = oldLoader; else delete require.extensions['.ts'];
const html = buildTerminalHtml(14);
test('terminal includes local gesture helper, contextual actions and native xterm paste', () => {
  assert.match(html, /__ahInstallTouchSelection\(term/);
  assert.match(html, /type: 'selection_mode'/);
  assert.match(html, /action: 'paste'/);
  assert.match(html, /term\.paste\(text\)/);
});

test('Android-style actual touch events: long hold, range adjustment, copy, paste, short TUI tap', {
  skip: !process.env.CHROMIUM_PATH && 'Set CHROMIUM_PATH to opt in to Chromium QA',
}, async t => {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 390, height: 730 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 6a) AppleWebKit/537.36 Chrome/141.0.0.0 Mobile Safari/537.36',
  });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.setContent(html.replace('<head>', '<head><script>window.__messages=[];window.ReactNativeWebView={postMessage:s=>window.__messages.push(JSON.parse(s))};</script>'));
  await page.waitForFunction(() => typeof window.__ahWrite === 'function');
  await page.evaluate(() => window.__ahWrite('Agent Hub: alpha bravo charlie\r\nمرحبا بالعالم\r\n$ git status\r\n\x1b[?1000h\x1b[?1006h'));
  await page.waitForFunction(() => document.querySelector('.xterm-rows>div')?.textContent?.includes('alpha'));
  const cdp = await page.context().newCDPSession(page);
  const geom = await page.evaluate(() => {
    const r = document.querySelector('.xterm-screen').getBoundingClientRect();
    const size = window.__messages.filter(m => m.type === 'size').at(-1);
    return { x:r.left, y:r.top, cw:r.width/size.cols, ch:r.height/size.rows };
  });
  const point = (col,row) => ({ x: geom.x + (col+.5)*geom.cw, y: geom.y+(row+.5)*geom.ch });
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ ...p, id: 1 }] : [] });
  const tap = async p => { await touch('touchStart', p); await page.waitForTimeout(60); await touch('touchEnd'); };
  const messages = (type) => page.evaluate(type => window.__messages.filter(m => m.type === type), type);
  await tap(point(2,2));
  await page.waitForFunction(() => window.__messages.some(m => m.type==='input' && /\x1b\[<0;/.test(m.data)));
  const beforeHold = (await messages('input')).length;
  await touch('touchStart', point(13,0));
  await page.waitForTimeout(620);
  await page.waitForFunction(() => document.querySelector('.ah-touch-menu').style.display === 'flex');
  await touch('touchEnd');
  assert.equal((await messages('input')).length, beforeHold, 'long press must not send remote mouse/typing bytes');
  assert.equal((await messages('selection_mode')).at(-1).enabled, true);
  await page.getByRole('button',{name:'Copy selection'}).tap();
  await page.waitForFunction(() => window.__messages.some(m=>m.type==='selection' && m.data==='alpha'));
  const end = await page.getByRole('button',{name:'Adjust selection end'}).boundingBox();
  assert.ok(end && end.width > 0);
  const center = { x:end.x+end.width/2, y:end.y+end.height/2 };
  await touch('touchStart', center);
  await touch('touchMove', { x:center.x+6*geom.cw, y:center.y });
  await touch('touchEnd');
  await page.getByRole('button',{name:'Copy selection'}).tap();
  await page.waitForFunction(() => window.__messages.filter(m=>m.type==='selection').at(-1)?.data==='alpha bravo');
  assert.equal((await messages('input')).length, beforeHold, 'adjust/copy must not send remote bytes');
  if(process.env.AH_TOUCH_SCREENSHOT) {
    await mkdir(dirname(resolve(process.env.AH_TOUCH_SCREENSHOT)),{recursive:true});
    await page.screenshot({path:process.env.AH_TOUCH_SCREENSHOT});
  }
  await page.getByRole('button',{name:'Paste clipboard'}).tap();
  assert.equal((await messages('touch_action')).at(-1).action,'paste');
  assert.equal((await messages('input')).length, beforeHold, 'clipboard requires native action');
  await page.evaluate(() => window.__ahWrite('\x1b[?2004h'));
  await page.waitForTimeout(100);
  await page.evaluate(() => window.__ahPaste('مرحبا'));
  await page.waitForFunction(() => window.__messages.some(m => m.type==='input' && m.data==='\x1b[200~مرحبا\x1b[201~'));
  assert.equal((await messages('selection_mode')).at(-1).enabled, false);
  assert.equal(await page.locator('.ah-touch-menu').isVisible(), false);
  // Swipe does not select or dispatch a remote click.
  const afterPaste = (await messages('input')).length;
  await touch('touchStart', point(5,1));
  await touch('touchMove', { x:point(5,1).x, y:point(5,1).y+70 });
  await page.waitForTimeout(600);
  await touch('touchEnd');
  assert.equal(await page.locator('.ah-touch-menu').isVisible(), false);
  assert.equal((await messages('input')).length, afterPaste);
  // A long touch on the visually rightmost Arabic word must copy its
  // original logical Unicode, not a reversed glyph string.
  const arabic = await page.locator('.ah-arabic-run').filter({hasText:'مرحبا بالعالم'}).boundingBox();
  assert.ok(arabic);
  await touch('touchStart', { x:arabic.x+arabic.width-8, y:arabic.y+arabic.height/2 });
  await page.waitForTimeout(620);
  await touch('touchEnd');
  await page.getByRole('button',{name:'Copy selection'}).tap();
  await page.waitForTimeout(100);
  assert.equal((await messages('selection')).at(-1).data, 'مرحبا');
  if (process.env.AH_TOUCH_ARABIC_SCREENSHOT) {
    await mkdir(dirname(resolve(process.env.AH_TOUCH_ARABIC_SCREENSHOT)),{recursive:true});
    await page.screenshot({path:process.env.AH_TOUCH_ARABIC_SCREENSHOT});
  }
  await page.getByRole('button',{name:'Done selecting'}).tap();
  assert.equal(await page.locator('.ah-touch-menu').isVisible(), false);
  assert.deepEqual(errors,[]);
});
