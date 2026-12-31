/**
 * Arabic shaping for the vendored xterm 6.0 DOM renderer, not a second terminal.
 * xterm still owns the logical buffer, escape sequences, cursor, input and copy.
 * Join same-style Arabic phrases into render runs then isolate each run as RTL
 * within its original fixed-width grid cells. English/code stays LTR.
 *
 * The xterm renderer deliberately splits joins at cursor/partial selection and
 * ANSI attribute changes; don't override those safeguards.
 */
export const TERMINAL_RTL_JS = String.raw`
(function () {
  var arabic = /[\u0600-\u06ff\u0750-\u077f\u0870-\u08ff\ufb50-\ufdff\ufe70-\ufefc]/;
  var arabicRun = /[\u0600-\u06ff\u0750-\u077f\u0870-\u08ff\ufb50-\ufdff\ufe70-\ufefc](?:[\u0600-\u06ff\u0750-\u077f\u0870-\u08ff\ufb50-\ufdff\ufe70-\ufefc\u200c\u200d ]*[\u0600-\u06ff\u0750-\u077f\u0870-\u08ff\ufb50-\ufdff\ufe70-\ufefc])?/g;
  var pureArabic = /^[\u0600-\u06ff\u0750-\u077f\u0870-\u08ff\ufb50-\ufdff\ufe70-\ufefc\u200c\u200d ]+$/;
  // xterm's joiner callback uses UTF-16 string offsets, not visual positions.
  function joins(text) {
    if (!arabic.test(text)) return [];
    var ranges = [], m;
    arabicRun.lastIndex = 0;
    while ((m = arabicRun.exec(text))) {
      // Joining a single base letter does not improve shaping.
      if (Array.from(m[0]).length > 1) ranges.push([m.index, m.index + m[0].length]);
    }
    return ranges;
  }
  // Arabic letters are one terminal cell; combining marks and join controls
  // are zero width. Latin/code and wide emoji are never part of these runs.
  function arabicCellCount(text) {
    return Array.from(text).filter(function (char) {
      return !/\p{Mark}/u.test(char) && char !== '\u200c' && char !== '\u200d';
    }).length;
  }
  window.__ahEnhanceBidi = function (term, root) {
    if (!term || typeof term.registerCharacterJoiner !== 'function') return;
    var rows = root.querySelector('.xterm-rows');
    var screen = root.querySelector('.xterm-screen');
    if (!rows || !screen) return;
    root.classList.add('ah-bidi-terminal');
    function shapeRow(row) {
      var cellWidth = screen.getBoundingClientRect().width / term.cols;
      if (!cellWidth || !isFinite(cellWidth)) return;
      Array.from(row.children).forEach(function (span) {
        var value = span.textContent || '';
        if (!value || !arabic.test(value) || !pureArabic.test(value)) return;
        var width = arabicCellCount(value) * cellWidth;
        if (width <= 0) return;
        span.classList.add('ah-arabic-run');
        span.style.setProperty('--ah-run-width', width + 'px');
      });
    }
    // Observe only xterm's replaced row children, never its input textarea or
    // output bytes. Mutation callbacks run before browser painting.
    var observer = new MutationObserver(function (mutations) {
      var changed = new Set();
      mutations.forEach(function (mutation) {
        var row = mutation.target;
        if (row.parentNode === rows) changed.add(row);
        else if (row === rows) Array.from(rows.children).forEach(function (r) { changed.add(r); });
        else if (row.parentNode && row.parentNode.parentNode === rows) changed.add(row.parentNode);
      });
      changed.forEach(shapeRow);
    });
    observer.observe(rows, { childList: true, subtree: true, characterData: true });
    function refreshVisible() { Array.from(rows.children).forEach(shapeRow); }
    term.registerCharacterJoiner(joins);
    term.onResize(refreshVisible);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refreshVisible);
    refreshVisible();
  };
})();
`;
