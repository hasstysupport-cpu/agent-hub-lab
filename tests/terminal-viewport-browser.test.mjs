/** Actual vendored xterm geometry: native layout changes must expand rows,
 * not merely stretch the old bitmap. Run with CHROMIUM_PATH. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const ts=require('typescript'), fs=require('node:fs');
const old=require.extensions['.ts'];
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{
 compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}
}).outputText,file);
const {buildTerminalHtml}=require('../apps/mobile/src/terminal/terminal-html.ts');
if(old)require.extensions['.ts']=old;else delete require.extensions['.ts'];
test('actual live xterm fits available height, keyboard and fullscreen; retains logical output', {skip:!process.env.CHROMIUM_PATH},async t=>{
 const {chromium}=await import('playwright-core');
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true,deviceScaleFactor:2});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.setContent(buildTerminalHtml(13).replace('<head>','<head><script>window.__messages=[];window.ReactNativeWebView={postMessage:s=>window.__messages.push(JSON.parse(s))}</script>'));
 await page.waitForFunction(()=>window.__messages.some(e=>e.type==='size'));
 await page.evaluate(()=>document.fonts.ready);
 await page.waitForTimeout(500);
 const dims=()=>page.evaluate(()=>{
   const s=window.__messages.filter(e=>e.type==='size').at(-1),p=document.querySelector('#terminal').getBoundingClientRect(),screen=document.querySelector('.xterm-screen').getBoundingClientRect();
   return {cols:s.cols,rows:s.rows,parentW:p.width,parentH:p.height,screenW:screen.width,screenH:screen.height};
 });
 await page.evaluate(()=>window.__ahWrite('Agent Hub live PTY\r\nمرحبا بالعالم\r\n$ '));
 await page.waitForFunction(()=>[...document.querySelectorAll('.xterm-rows > div')].some(el=>el.textContent.includes('مرحبا')));
 await page.evaluate(()=>window.__ahRefit());
 await page.waitForTimeout(400);
 const first=await dims();assert.ok(first.rows>32,JSON.stringify(first));
 console.log('portrait',first);
 assert.ok(first.parentH-first.screenH<first.screenH/first.rows+4,JSON.stringify(first));
 await page.setViewportSize({width:360,height:380});
 await page.waitForFunction(old=>window.__messages.filter(e=>e.type==='size').at(-1).rows<old,first.rows);
 const keyboard=await dims();console.log('keyboard',keyboard);assert.ok(Math.abs(keyboard.cols-first.cols)<=1);assert.ok(keyboard.rows<first.rows-15);
 assert.ok(keyboard.parentH-keyboard.screenH<keyboard.screenH/keyboard.rows+4);
 await page.setViewportSize({width:360,height:780});
 await page.waitForFunction(old=>window.__messages.filter(e=>e.type==='size').at(-1).rows>old,keyboard.rows);
 await page.waitForTimeout(250);
 const restored=await dims();console.log('keyboard dismissed',restored);
 await page.setViewportSize({width:360,height:870});
 await page.waitForFunction(old=>window.__messages.filter(e=>e.type==='size').at(-1).rows>old,restored.rows);
 await page.waitForTimeout(250);
 const full=await dims();console.log('fullscreen',full);assert.ok(full.rows>restored.rows);assert.ok(full.parentH-full.screenH<full.screenH/full.rows+4);
 if(process.env.AH_RESIZE_SCREENSHOT){
   await page.evaluate(rows=>{const esc=String.fromCharCode(27);window.__ahWrite(esc+'['+rows+';1H'+esc+'[32mViewport '+rows+' rows: bottom line'+esc+'[0m');},full.rows);
   await page.waitForFunction(()=>document.querySelector('.xterm-rows > div:last-child')?.textContent.includes('bottom line'));
   await page.screenshot({path:process.env.AH_RESIZE_SCREENSHOT});
   await page.evaluate(()=>window.__ahWrite(String.fromCharCode(27)+'[1;1H'));
 }
 await page.setViewportSize({width:790,height:420});
 await page.waitForFunction(old=>window.__messages.filter(e=>e.type==='size').at(-1).cols>old,first.cols);
 const landscape=await dims();console.log('landscape',landscape);
 assert.ok(landscape.cols>first.cols+30);assert.ok(landscape.rows<full.rows-15);
 await page.evaluate(()=>window.__ahFontSize(18));
 await page.waitForFunction(old=>window.__messages.filter(e=>e.type==='size').at(-1).cols<old,landscape.cols);
 const largerFont=await dims();console.log('larger font',largerFont);assert.ok(largerFont.rows<landscape.rows);
 await page.evaluate(()=>window.__ahGetSelection('visible'));
 const visible=await page.evaluate(()=>window.__messages.filter(e=>e.type==='selection').at(-1).data);assert.ok(visible.includes('مرحبا بالعالم'),JSON.stringify(visible));
 assert.deepEqual(errors,[]);
});
