/**
 * Assembles the complete terminal HTML document loaded into the WebView.
 * Everything (xterm.js, fit addon, fonts, app JS) is embedded inline —
 * the terminal works fully offline with no third-party CDN at runtime.
 */
import { XTERM_JS } from '../../assets/terminal/xterm';
import { XTERM_CSS } from '../../assets/terminal/xterm-css';
import { FIT_JS } from '../../assets/terminal/fit';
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
  padding: 6px 2px;
  box-sizing: border-box;
}
.xterm .xterm-viewport { background: #0A0E15 !important; }
.xterm .xterm-screen { height: auto !important; }
</style>
</head>
<body>
<div id="terminal-wrap"><div id="terminal"></div></div>
<script>window.__AH_FS = ${fontSize};</script>
<script>${XTERM_JS}</script>
<script>${FIT_JS}</script>
<script>${TERMINAL_APP_JS}</script>
</body>
</html>`;
}
