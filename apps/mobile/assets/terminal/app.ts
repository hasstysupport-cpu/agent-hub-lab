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

  // Mobile IME sends through xterm's standard onData path; only actual remote
  // bytes are written into the terminal. Older browser fallback stays stock.
  var mobileInput = typeof window.__ahInstallMobileIme === 'function'
    ? window.__ahInstallMobileIme(term, el, function (d) { term.input(d, true); }) : null;
  window.__ahResetInput = function () { if (mobileInput) mobileInput.reset(); };
  window.__ahInputEnabled = function (enabled) { if (mobileInput) mobileInput.setEnabled(enabled); };
  window.__ahSendKey = function (data) { if (mobileInput) mobileInput.externalKey(data); else term.input(data, true); };
  term.onData(function (d) { post({ type: 'input', data: d }); });

  window.__ahWrite = function (s) { term.write(s); };
  window.__ahClear = function () { if (touchSelection) touchSelection.setEnabled(false, true); term.reset(); };
  // Long-press/handle selection remains on xterm's live buffer, never an
  // alternate text pane. Short touch taps continue through xterm mouse IO.
  var wrap = document.getElementById('terminal-wrap');
  var touchSelection = window.__ahInstallTouchSelection(term, el, wrap, {
    resetInput: window.__ahResetInput,
    mode: function (enabled) { post({ type: 'selection_mode', enabled: enabled }); },
    copy: function () { window.__ahGetSelection('selection'); },
    paste: function () { post({ type: 'touch_action', action: 'paste' }); }
  });
  window.__ahSetSelecting = function (enabled) { touchSelection.setEnabled(enabled, false); };
  window.__ahPaste = function (text) {
    if (typeof text !== 'string' || !text) return;
    touchSelection.setEnabled(false, true);
    window.__ahResetInput();
    term.paste(text);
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
      scheduleFit();
    } catch (e) {}
  };

  var lastCols = 0, lastRows = 0;
  function postSize() {
    if (term.cols === lastCols && term.rows === lastRows) return;
    lastCols = term.cols; lastRows = term.rows;
    post({ type: 'size', cols: term.cols, rows: term.rows });
  }

  // Use a definite container size, then publish the *actual* xterm geometry
  // to the authenticated PTY. Ignore zero/transient layouts while mounting,
  // moving the keyboard or switching fullscreen (never collapse the buffer).
  var fitQueued = false;
  function refit() {
    fitQueued = false;
    try {
      var beforeCols = term.cols, beforeRows = term.rows;
      var dims = typeof fit.proposeDimensions === 'function' ? fit.proposeDimensions() : null;
      if (typeof fit.proposeDimensions === 'function') {
        if (!dims || !Number.isFinite(dims.cols) || !Number.isFinite(dims.rows) || dims.cols < 10 || dims.rows < 4) return;
        var cols = Math.min(400, dims.cols), rows = Math.min(200, dims.rows);
        if (cols !== dims.cols || rows !== dims.rows) term.resize(cols, rows);
        else fit.fit();
      } else fit.fit();
      postSize();
      // A resize can change renderer/font metrics. Refit one frame later
      // until dimensions settle, then stop; no stale 24-row grid.
      if (beforeCols !== term.cols || beforeRows !== term.rows) scheduleFit();
    } catch (_) {}
  }
  function scheduleFit() {
    if (fitQueued) return;
    fitQueued = true;
    if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(refit);
    else refit();
  }
  window.__ahRefit = scheduleFit;
  if (window.ResizeObserver) {
    var observer = new window.ResizeObserver(scheduleFit);
    observer.observe(el);
    observer.observe(wrap);
  }
  window.addEventListener('resize', scheduleFit);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', scheduleFit);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(scheduleFit);
    if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', scheduleFit);
  }

  // Perform the initial synchronous fit before ready, then catch deferred
  // font/native layout changes on the following animation frame.
  refit();
  scheduleFit();
  post({ type: 'ready' });
})();
`;

