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
  if (window.__ahEnhanceBidi) window.__ahEnhanceBidi(term, el);
  fit.fit();

  // Mobile IME sends through xterm's standard onData path; only actual remote
  // bytes are written into the terminal. Older browser fallback stays stock.
  var mobileInput = typeof window.__ahInstallMobileIme === 'function'
    ? window.__ahInstallMobileIme(term, el, function (d) { term.input(d, true); }) : null;
  window.__ahResetInput = function () { if (mobileInput) mobileInput.reset(); };
  window.__ahInputEnabled = function (enabled) { if (mobileInput) mobileInput.setEnabled(enabled); };
  window.__ahSendKey = function (data) { if (mobileInput) mobileInput.externalKey(data); else term.input(data, true); };
  term.onData(function (d) { post({ type: 'input', data: d }); });

  window.__ahWrite = function (s) { term.write(s); };
  window.__ahClear = function () { term.reset(); };
  // Explicit touch selection mode. Native xterm pointer/mouse input remains
  // unchanged when this mode is off (including tmux and app mouse protocols).
  var wrap = document.getElementById('terminal-wrap');
  var selecting = false;
  var anchor = null;
  var pointerId = null;
  function block(e) { if (e.cancelable) e.preventDefault(); e.stopImmediatePropagation(); }
  function cell(x, y) {
    var screen = el.querySelector('.xterm-screen');
    if (!screen || !term.cols || !term.rows) return null;
    var r = screen.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    var col = Math.max(0, Math.min(term.cols - 1, Math.floor((x - r.left) / (r.width / term.cols))));
    var row = Math.max(0, Math.min(term.rows - 1, Math.floor((y - r.top) / (r.height / term.rows))));
    return (term.buffer.active.viewportY + row) * term.cols + col;
  }
  function extend(x, y) {
    var end = cell(x, y);
    if (anchor === null || end === null) return;
    var start = Math.min(anchor, end), last = Math.max(anchor, end);
    term.select(start % term.cols, Math.floor(start / term.cols), last - start + 1);
  }
  function begin(x, y) { anchor = cell(x, y); extend(x, y); }
  function finish(x, y) { extend(x, y); anchor = null; pointerId = null; }
  if (window.PointerEvent) {
    wrap.addEventListener('pointerdown', function (e) {
      if (!selecting || !e.isPrimary) return;
      block(e); pointerId = e.pointerId; begin(e.clientX, e.clientY);
      try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
    }, true);
    wrap.addEventListener('pointermove', function (e) {
      if (!selecting || e.pointerId !== pointerId) return;
      block(e); extend(e.clientX, e.clientY);
    }, true);
    wrap.addEventListener('pointerup', function (e) {
      if (!selecting || e.pointerId !== pointerId) return;
      block(e); finish(e.clientX, e.clientY);
    }, true);
    wrap.addEventListener('pointercancel', function () { anchor = null; pointerId = null; }, true);
  } else {
    wrap.addEventListener('touchstart', function (e) {
      if (!selecting || !e.touches.length) return;
      block(e); begin(e.touches[0].clientX, e.touches[0].clientY);
    }, { capture: true, passive: false });
    wrap.addEventListener('touchmove', function (e) {
      if (!selecting || !e.touches.length) return;
      block(e); extend(e.touches[0].clientX, e.touches[0].clientY);
    }, { capture: true, passive: false });
    wrap.addEventListener('touchend', function (e) {
      if (!selecting || !e.changedTouches.length) return;
      block(e); finish(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
    }, { capture: true, passive: false });
    wrap.addEventListener('touchcancel', function () { anchor = null; }, true);
  }
  ['mousedown', 'mouseup', 'mousemove', 'click', 'contextmenu'].forEach(function (name) {
    wrap.addEventListener(name, function (e) { if (selecting) block(e); }, true);
  });
  window.__ahSetSelecting = function (enabled) {
    selecting = !!enabled; anchor = null; pointerId = null;
    wrap.style.touchAction = selecting ? 'none' : '';
    if (selecting) { window.__ahResetInput(); term.blur(); }
  };
  window.__ahFocus = function () { term.focus(); };
  window.__ahGetSelection = function (mode) {
    var s = '', kind = 'selection';
    try {
      if (mode !== 'visible') s = term.getSelection();
      if (mode === 'visible' || (!s && mode === 'auto')) {
        kind = 'visible';
        var buffer = term.buffer.active, lines = [];
        for (var row = 0; row < term.rows; row++) {
          var line = buffer.getLine(buffer.viewportY + row);
          if (line) lines.push(line.translateToString(true));
        }
        s = lines.join('\\n').replace(/\\n+$/, '');
      }
    } catch (e) {}
    // Always report a user-requested copy, including empty selection. Never
    // write to a clipboard merely because a gesture changes the selection.
    post({ type: 'selection', data: s, kind: kind });
  };
  window.__ahFontSize = function (px) {
    try {
      term.options.fontSize = px;
      fit.fit();
      postSize();
    } catch (e) {}
  };

  var lastCols = 0, lastRows = 0;
  function postSize() {
    if (term.cols === lastCols && term.rows === lastRows) return;
    lastCols = term.cols; lastRows = term.rows;
    post({ type: 'size', cols: term.cols, rows: term.rows });
  }

  if (window.ResizeObserver) {
    new ResizeObserver(function () { fit.fit(); postSize(); }).observe(document.getElementById('terminal-wrap'));
  }
  window.addEventListener('resize', function () { fit.fit(); postSize(); });

  postSize();
  post({ type: 'ready' });
})();
`;
