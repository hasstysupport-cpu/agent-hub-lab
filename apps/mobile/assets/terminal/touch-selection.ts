/** Real xterm touch selection: no separate text overlay or local terminal buffer. */
export const TERMINAL_TOUCH_SELECTION_JS = String.raw`
(function () {
  window.__ahInstallTouchSelection = function (term, root, wrap, hooks) {
    var HOLD_MS = 500, MOVE_PX = 10;
    var selecting = false, contextual = false, pending = null, drag = null;
    var holdTimer = null, range = null, suppressUntil = 0, synthetic = false;
    var menu = document.createElement('div');
    menu.className = 'ah-touch-menu';
    menu.setAttribute('data-ah-touch', 'menu');
    menu.setAttribute('role', 'toolbar');
    menu.setAttribute('aria-label', 'Terminal selection');
    function button(name, label, action) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = label; b.setAttribute('aria-label', name);
      var touchId = null, touchActionAt = 0;
      // Context buttons use the touch release itself. Android may suppress a
      // compatibility click after a handle drag or a preceding long press.
      b.addEventListener('pointerdown', function (e) {
        if (e.pointerType !== 'touch') return;
        e.preventDefault(); e.stopPropagation(); touchId = e.pointerId;
        try { b.setPointerCapture(e.pointerId); } catch (err) {}
      });
      b.addEventListener('pointerup', function (e) {
        if (e.pointerId !== touchId) return;
        e.preventDefault(); e.stopPropagation(); touchId = null;
        touchActionAt = Date.now();
        var r = b.getBoundingClientRect();
        if (!b.disabled && e.clientX >= r.left && e.clientX <= r.right &&
          e.clientY >= r.top && e.clientY <= r.bottom) action();
      });
      b.addEventListener('pointercancel', function () { touchId = null; });
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        if (Date.now() - touchActionAt > 800 && !b.disabled) action();
      });
      menu.appendChild(b);
      return b;
    }
    var copy = button('Copy selection', 'Copy / نسخ', function () { hooks.copy(); });
    button('Paste clipboard', 'Paste / لصق', function () { hooks.paste(); });
    button('Done selecting', 'Done / تم', function () { setEnabled(false, true); });
    wrap.appendChild(menu);
    function handle(name) {
      var h = document.createElement('button');
      h.type = 'button'; h.className = 'ah-touch-handle';
      h.setAttribute('data-ah-touch', name);
      h.setAttribute('aria-label', name === 'start' ? 'Adjust selection start' : 'Adjust selection end');
      wrap.appendChild(h);
      return h;
    }
    var startHandle = handle('start'), endHandle = handle('end');
    function block(e) { if (e.cancelable) e.preventDefault(); e.stopImmediatePropagation(); }
    function localTarget(e) { return e.target && e.target.closest && e.target.closest('[data-ah-touch]'); }
    function cancelHold() { if (holdTimer !== null) clearTimeout(holdTimer); holdTimer = null; }
    function geometry() {
      var screen = root.querySelector('.xterm-screen');
      if (!screen || !term.cols || !term.rows) return null;
      var r = screen.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return { rect: r, cw: r.width / term.cols, ch: r.height / term.rows, screen: screen };
    }
    function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
    function cell(x, y) {
      var g = geometry();
      if (!g) return null;
      var col = clamp(Math.floor((x - g.rect.left) / g.cw), 0, term.cols - 1);
      var row = clamp(Math.floor((y - g.rect.top) / g.ch), 0, term.rows - 1);
      // xterm's DOM row spans retain logical text. For Arabic runs, hit
      // actual browser-shaped glyph boxes rather than reversing the string
      // or trusting caretRangeFromPoint (user-select:none can disable caret).
      var rowsElement = root.querySelector('.xterm-rows');
      var rowElement = rowsElement && rowsElement.children[row];
      if (rowElement) {
        var runs = rowElement.querySelectorAll('.ah-arabic-run');
        for (var i = 0; i < runs.length; i++) {
          var span = runs[i], sr = span.getBoundingClientRect();
          if (x < sr.left || x > sr.right || !span.firstChild || span.firstChild.nodeType !== 3) continue;
          var text = span.textContent || '', offset = 0, logical = 0;
          var hit = 0, best = Infinity, glyph = document.createRange();
          Array.from(text).forEach(function (char) {
            var next = offset + char.length;
            if (!/\p{Mark}/u.test(char) && char !== '\u200c' && char !== '\u200d') {
              try {
                glyph.setStart(span.firstChild, offset); glyph.setEnd(span.firstChild, next);
                var bounds = glyph.getBoundingClientRect();
                var distance = x >= bounds.left && x <= bounds.right
                  ? 0 : Math.min(Math.abs(x - bounds.left), Math.abs(x - bounds.right));
                if (bounds.width > 0 && distance < best) { best = distance; hit = logical; }
              } catch (err) {}
              logical++;
            }
            offset = next;
          });
          if (best < Infinity) col = clamp(Math.round((sr.left - g.rect.left) / g.cw) + hit, 0, term.cols - 1);
          break;
        }
      }
      return (term.buffer.active.viewportY + row) * term.cols + col;
    }
    function charAt(line, col) {
      var c = line && line.getCell(col);
      return c ? { text: c.getChars(), width: c.getWidth() } : { text: '', width: 1 };
    }
    function wordAt(index) {
      var row = Math.floor(index / term.cols), col = index % term.cols;
      var line = term.buffer.active.getLine(row);
      if (!line) return { start: index, end: index + 1 };
      while (col > 0 && charAt(line, col).width === 0) col--;
      var start = col, end = col + Math.max(1, charAt(line, col).width);
      function part(at) {
        var c = charAt(line, at);
        return c.width === 0 || (!!c.text && !/\s/u.test(c.text));
      }
      if (part(col)) {
        while (start > 0 && part(start - 1)) start--;
        while (end < term.cols && part(end)) end++;
      }
      return { start: row * term.cols + start, end: row * term.cols + Math.min(term.cols, end) };
    }
    function hide() {
      menu.style.display = 'none'; startHandle.style.display = 'none'; endHandle.style.display = 'none';
    }
    function placeHandle(h, index, isEnd, g) {
      var row = Math.floor(index / term.cols), col = index % term.cols;
      if (isEnd && col === 0 && index > 0) { row--; col = term.cols; }
      row -= term.buffer.active.viewportY;
      if (row < 0 || row >= term.rows) { h.style.display = 'none'; return; }
      h.style.display = 'block';
      h.style.left = clamp(g.rect.left + col * g.cw, 14, window.innerWidth - 14) + 'px';
      h.style.top = clamp(g.rect.top + (row + 1) * g.ch, 12, window.innerHeight - 18) + 'px';
    }
    function place() {
      if (!selecting || !contextual || !range) { hide(); return; }
      var g = geometry();
      if (!g) return;
      copy.disabled = !term.getSelection();
      menu.style.display = 'flex';
      var startRow = Math.floor(range.start / term.cols) - term.buffer.active.viewportY;
      var y = g.rect.top + startRow * g.ch;
      var height = menu.getBoundingClientRect().height;
      menu.style.top = clamp(y > height + 12 ? y - height - 8 : y + 2 * g.ch + 12,
        4, Math.max(4, window.innerHeight - height - 4)) + 'px';
      placeHandle(startHandle, range.start, false, g);
      placeHandle(endHandle, range.end, true, g);
    }
    function setRange(start, end) {
      var cap = term.buffer.active.length * term.cols;
      start = clamp(start, 0, Math.max(0, cap - 1));
      end = clamp(end, start + 1, cap);
      range = { start: start, end: end };
      term.select(start % term.cols, Math.floor(start / term.cols), end - start);
      requestAnimationFrame(place);
    }
    function setEnabled(enabled, notify) {
      enabled = !!enabled;
      var changed = enabled !== selecting;
      selecting = enabled;
      cancelHold(); pending = null; drag = null;
      wrap.style.touchAction = selecting ? 'none' : '';
      if (selecting) { hooks.resetInput(); term.blur(); }
      else { contextual = false; range = null; hide(); term.clearSelection(); }
      if (changed && notify) hooks.mode(selecting);
    }
    function beginDrag(id, target, x, y, context) {
      var at = cell(x, y); if (at === null) return false;
      var words = wordAt(at);
      if ((target === 'start' || target === 'end') && range) {
        var g = geometry();
        var edgeIndex = target === 'start' ? range.start : range.end - 1;
        var edgeRow = Math.floor(edgeIndex / term.cols) - term.buffer.active.viewportY;
        var edgeCol = edgeIndex % term.cols;
        drag = { id: id, edge: target, fixed: target === 'start' ? range.end : range.start,
          dx: x - (g.rect.left + (edgeCol + 0.5) * g.cw),
          dy: y - (g.rect.top + (edgeRow + 0.5) * g.ch) };
      } else {
        drag = { id: id, start: context ? words.start : at, end: context ? words.end : at + 1 };
        setRange(drag.start, drag.end);
      }
      drag.lastX = x; drag.lastY = y;
      contextual = true;
      try { wrap.setPointerCapture(id); } catch (e) {}
      requestAnimationFrame(place);
      return true;
    }
    function updateDrag(x, y) {
      if (!drag || Math.hypot(x - drag.lastX, y - drag.lastY) < 1) return;
      drag.lastX = x; drag.lastY = y;
      var at = cell(x - (drag.dx || 0), y - (drag.dy || 0)); if (at === null) return;
      if (drag.edge === 'start') setRange(Math.min(at, drag.fixed - 1), drag.fixed);
      else if (drag.edge === 'end') setRange(drag.fixed, Math.max(at + 1, drag.fixed + 1));
      else setRange(Math.min(drag.start, at), Math.max(drag.end, at + 1));
    }
    function activateHold() {
      var p = pending; holdTimer = null;
      if (!p || p.moved || selecting) return;
      setEnabled(true, true);
      contextual = true;
      beginDrag(p.id, '', p.x, p.y, true);
      // The whole held gesture belongs to selection, including compatibility
      // mouse events that Android might emit after releasing the finger.
      suppressUntil = Date.now() + 900;
    }
    function forwardTap(x, y, target) {
      // Pointer-down preventDefault prevented a compatibility mouse sequence;
      // synthesize exactly one normal short tap for xterm's own mouse emulation.
      // This runs only on an actual short touch user gesture.
      if (!target || !root.contains(target)) target = root.querySelector('.xterm-screen') || root;
      synthetic = true;
      try {
        ['mousedown', 'mouseup', 'click'].forEach(function (type) {
          target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window,
            clientX: x, clientY: y, button: 0, buttons: type === 'mousedown' ? 1 : 0 }));
        });
        term.focus();
      } finally { synthetic = false; }
    }
    if (window.PointerEvent) {
      wrap.addEventListener('pointerdown', function (e) {
        var local = localTarget(e);
        if (local === menu) return;
        if (local && local.closest('.ah-touch-menu')) return;
        if (!e.isPrimary) { cancelHold(); pending = null; return; }
        if (selecting) {
          block(e);
          beginDrag(e.pointerId, local ? local.getAttribute('data-ah-touch') : '', e.clientX, e.clientY, false);
          return;
        }
        if (e.pointerType !== 'touch' || local || !root.contains(e.target)) return;
        // Do not stop pointer/touch propagation or scroll gestures. Suppress
        // only compatibility mouse dispatch until the short-vs-hold decision.
        if (e.cancelable) e.preventDefault();
        cancelHold();
        pending = { id: e.pointerId, x: e.clientX, y: e.clientY, target: e.target, moved: false };
        holdTimer = setTimeout(activateHold, HOLD_MS);
      }, true);
      wrap.addEventListener('pointermove', function (e) {
        if (drag && drag.id === e.pointerId) { block(e); updateDrag(e.clientX, e.clientY); return; }
        if (pending && pending.id === e.pointerId && Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > MOVE_PX) {
          pending.moved = true; cancelHold();
        }
      }, true);
      wrap.addEventListener('pointerup', function (e) {
        if (drag && drag.id === e.pointerId) {
          block(e); updateDrag(e.clientX, e.clientY); drag = null; suppressUntil = Date.now() + 900;
          try { wrap.releasePointerCapture(e.pointerId); } catch (err) {}
          return;
        }
        if (!pending || pending.id !== e.pointerId) return;
        var p = pending; pending = null; cancelHold(); suppressUntil = Date.now() + 900;
        // A moved finger is scroll, not a remote click. A short stationary
        // touch still focuses xterm and enters its normal real mouse path.
        if (!p.moved) { block(e); forwardTap(e.clientX, e.clientY, p.target); }
      }, true);
      wrap.addEventListener('pointercancel', function (e) {
        if (pending && pending.id === e.pointerId) { pending = null; cancelHold(); }
        if (drag && drag.id === e.pointerId) { drag = null; suppressUntil = Date.now() + 900; }
      }, true);
    }
    // Native touch panning may otherwise cancel an already active held drag.
    ['touchmove', 'touchend'].forEach(function (name) {
      wrap.addEventListener(name, function (e) {
        if (selecting && drag && !localTarget(e)) block(e);
      }, { capture: true, passive: false });
    });
    ['mousedown', 'mouseup', 'mousemove', 'click', 'contextmenu'].forEach(function (name) {
      wrap.addEventListener(name, function (e) {
        if (synthetic || localTarget(e)) return;
        var touchMouse = e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents;
        if (selecting || (name === 'contextmenu' && pending) || (touchMouse && Date.now() < suppressUntil)) block(e);
      }, true);
    });
    // On old browsers without Pointer Events retain explicit manual touch
    // selection. Modern Android WebView uses the long-press path above.
    if (!window.PointerEvent) {
      wrap.addEventListener('touchstart', function (e) {
        if (!selecting || localTarget(e) || !e.touches.length) return;
        block(e); beginDrag(-1, '', e.touches[0].clientX, e.touches[0].clientY, false);
      }, { capture: true, passive: false });
      wrap.addEventListener('touchmove', function (e) {
        if (!selecting || !drag || !e.touches.length) return;
        block(e); updateDrag(e.touches[0].clientX, e.touches[0].clientY);
      }, { capture: true, passive: false });
      wrap.addEventListener('touchend', function () { drag = null; }, true);
    }
    term.onResize(function () { if (selecting) setEnabled(false, true); });
    term.onScroll(function () { if (selecting) requestAnimationFrame(place); });
    hide();
    return { setEnabled: setEnabled };
  };
})();
`;
