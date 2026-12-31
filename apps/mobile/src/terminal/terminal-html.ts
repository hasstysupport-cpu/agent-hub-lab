/**
 * Assembles the complete terminal HTML document loaded into the WebView.
 * Everything (xterm.js, fit addon, fonts, app JS) is embedded inline —
 * the terminal works fully offline with no third-party CDN at runtime.
 */
import { XTERM_JS } from '../../assets/terminal/xterm';
import { XTERM_CSS } from '../../assets/terminal/xterm-css';
import { FIT_JS } from '../../assets/terminal/fit';
import { TERMINAL_MOBILE_IME_JS } from '../../assets/terminal/mobile-ime';
import { TERMINAL_TOUCH_SELECTION_JS } from '../../assets/terminal/touch-selection';
import { TERMINAL_RTL_JS } from '../../assets/terminal/rtl-renderer';
import { ARABIC_FONT_URL } from '../../assets/terminal/arabic-font';
import { TERMINAL_APP_JS } from '../../assets/terminal/app';
import * as FONTS from '../../assets/terminal/fonts';

const fontFaces = Object.values(FONTS)
  .map((f) => `@font-face{font-family:'IBM Plex Mono';font-style:normal;font-weight:${f.weight};src:url(${f.url}) format('woff2');unicode-range:${f.unicodeRange};}`)
  .join('\n');

export function buildTerminalHtml(fontSize: number): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>
${fontFaces}
@font-face {
  font-family: 'AH Arabic';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url(${ARABIC_FONT_URL}) format('woff2');
}
.ah-bidi-terminal .xterm-rows { direction: ltr; }
.ah-bidi-terminal .xterm-rows > div > span.ah-arabic-run {
  display: inline-block;
  direction: rtl;
  unicode-bidi: isolate;
  text-align: right;
  width: var(--ah-run-width);
  box-sizing: border-box;
  white-space: pre;
  letter-spacing: normal !important;
  font-family: 'AH Arabic', 'Noto Sans Arabic', sans-serif;
  vertical-align: top;
}
${XTERM_CSS}
html, body {
  margin: 0;
  padding: 0;
  background: #0A0E15;
  height: 100%;
  overscroll-behavior: contain;
  -webkit-tap-highlight-color: transparent;
}
#terminal-wrap {
  position: fixed;
  top: 0; left: 0; right: 0; bottom: 0;
  padding: 2px;
  box-sizing: border-box;
}
.xterm .xterm-viewport { background: #0A0E15 !important; }
/* FitAddon measures .xterm's immediate parent, not terminal-wrap.
 * Without this definite height, it measures the old rendered grid. */
#terminal {
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.ah-touch-menu {
  display:none; position:fixed; z-index:40; left:50%; transform:translateX(-50%);
  padding:4px; gap:4px; border:1px solid #344966; border-radius:11px;
  background:#142033; box-shadow:0 4px 16px #0009; white-space:nowrap;
  touch-action: manipulation;
}
.ah-touch-menu button {
  border:0; border-radius:7px; background:#20314b; color:#f5f7fb;
  font:600 12px/1.2 system-ui,sans-serif; min-height:40px; padding:7px 9px;
  cursor:pointer; -webkit-tap-highlight-color:transparent;
}
.ah-touch-menu button:disabled { opacity:.45; }
.ah-touch-handle {
  display:none; position:fixed; z-index:39; transform:translate(-50%, -1px);
  width:28px; height:28px; padding:0; margin:0; border:0;
  background:transparent; touch-action:none; cursor:ew-resize;
}
.ah-touch-handle::before {
  content:''; display:block; width:3px; height:8px; margin:0 auto;
  background:#5b8cff; border-radius:2px;
}
.ah-touch-handle::after {
  content:''; display:block; width:15px; height:15px; margin:-1px auto 0;
  background:#5b8cff; border:2px solid #e6edf6; border-radius:50%;
  box-sizing:border-box;
}
</style>
</head>
<body>
<div id="terminal-wrap"><div id="terminal"></div></div>
<script>window.__AH_FS = ${fontSize};</script>
<script>${XTERM_JS}</script>
<script>${FIT_JS}</script>
<script>${TERMINAL_MOBILE_IME_JS}</script>
<script>${TERMINAL_RTL_JS}</script>
<script>${TERMINAL_TOUCH_SELECTION_JS}</script>
<script>${TERMINAL_APP_JS}</script>
</body>
</html>`;
}
