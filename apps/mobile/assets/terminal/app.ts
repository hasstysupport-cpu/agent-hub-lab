/**
 * Terminal app JS that runs inside the WebView (string module).
 * Renders the remote PTY stream with xterm.js. All assets are vendored —
 * nothing is fetched from a CDN at runtime.
 */
export const TERMINAL_APP_JS = `
(function () {
  function post(o) {
    try { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch (e) {}
  }
  var el = document.getElementById('terminal');
  var term = new window.Terminal({
    fontFamily: '"IBM Plex Mono", monospace',
    fontSize: window.__AH_FS || 13,
    lineHeight: 1.22,
    letterSpacing: 0,
    cursorBlink: false,
    scrollback: 5000,
    allowProposedApi: true,
    theme: {
      background: '#0A0E15',
      foreground: '#E6EDF6',
      cursor: '#5B8CFF',
      cursorAccent: '#0A0E15',
      selectionBackground: '#263244',
      black: '#101722', red: '#F05252', green: '#22C55E', yellow: '#F5B942',
      blue: '#5B8CFF', magenta: '#C792EA', cyan: '#48D8D0', white: '#F5F7FB',
      brightBlack: '#6E7D92', brightRed: '#F05252', brightGreen: '#22C55E',
      brightYellow: '#F5B942', brightBlue: '#5B8CFF', brightMagenta: '#C792EA',
      brightCyan: '#48D8D0', brightWhite: '#FFFFFF'
    }
  });
  var fit = new window.FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open(el);
  fit.fit();

  term.onData(function (d) { post({ type: 'input', data: d }); });

  window.__ahWrite = function (s) { term.write(s); };
  window.__ahClear = function () { term.reset(); };
  window.__ahGetSelection = function () {
    var s = '';
    try { s = term.getSelection(); } catch (e) {}
    if (s) { post({ type: 'selection', data: s }); }
  };
  window.__ahFontSize = function (px) {
    try {
      term.options.fontSize = px;
      fit.fit();
      postSize();
    } catch (e) {}
  };

  function postSize() { post({ type: 'size', cols: term.cols, rows: term.rows }); }

  if (window.ResizeObserver) {
    new ResizeObserver(function () { fit.fit(); postSize(); }).observe(document.getElementById('terminal-wrap'));
  }
  window.addEventListener('resize', function () { fit.fit(); postSize(); });

  postSize();
  post({ type: 'ready' });
})();
`;
