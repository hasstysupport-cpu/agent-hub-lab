#!/usr/bin/env python3
"""Actual vendored xterm in Chromium, synthetic Android IME events, and real Linux PTY.
Run from checkout: python3 tests/terminal-ime-browser-pty.py
Requires Node 24, Python Playwright, Chromium. No gateway/account/network.
"""
import json
import os
import pathlib
import select
import subprocess
import termios
import time
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parents[1]
# Read the exact bundled strings instead of a replacement terminal implementation.
js = """
import {XTERM_JS} from './apps/mobile/assets/terminal/xterm.ts';
import {FIT_JS} from './apps/mobile/assets/terminal/fit.ts';
import {XTERM_CSS} from './apps/mobile/assets/terminal/xterm-css.ts';
import {TERMINAL_MOBILE_IME_JS} from './apps/mobile/assets/terminal/mobile-ime.ts';
import {TERMINAL_TOUCH_SELECTION_JS} from './apps/mobile/assets/terminal/touch-selection.ts';
import {TERMINAL_APP_JS} from './apps/mobile/assets/terminal/app.ts';
process.stdout.write(JSON.stringify({xterm:XTERM_JS,fit:FIT_JS,css:XTERM_CSS,ime:TERMINAL_MOBILE_IME_JS,touch:TERMINAL_TOUCH_SELECTION_JS,app:TERMINAL_APP_JS}));
"""
assets = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js], cwd=root))
html = (
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
    '<style>html,body{height:100%;margin:0}#terminal-wrap{height:100%;padding:4px;box-sizing:border-box;}'
    + assets["css"] + '</style><div id="terminal-wrap"><div id="terminal"></div></div>'
    + '<script>window.messages=[];window.ReactNativeWebView={postMessage:v=>messages.push(JSON.parse(v))};</script>'
    + ''.join('<script>' + assets[k].replace('</script', '<\\/script') + '</script>' for k in ["xterm", "fit", "ime", "touch", "app"])
)
master, slave = os.openpty()
attrs = termios.tcgetattr(slave)
# IUTF8 ensures canonical erase removes an Arabic codepoint, not a single byte.
attrs[0] |= getattr(termios, "IUTF8", 0x4000)
attrs[3] |= termios.ICANON | termios.ECHO | termios.ECHOE
attrs[6][termios.VERASE] = b'\x7f'
termios.tcsetattr(slave, termios.TCSANOW, attrs)
proc = subprocess.Popen(
    ["bash", "--noprofile", "--norc", "-c", 'IFS= read -r v; printf "\\nRESULT:%s\\n" "$v"'],
    stdin=slave, stdout=slave, stderr=slave, env={**os.environ, "LC_ALL": "C.UTF-8"},
)
os.close(slave)

def read_pty(timeout=0.25):
    raw = bytearray()
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        ready, _, _ = select.select([master], [], [], max(0, deadline-time.monotonic()))
        if not ready:
            break
        try:
            b = os.read(master, 4096)
            if not b:
                break
            raw.extend(b)
        except OSError:
            break
    return bytes(raw)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM") or ("/tmp/chromium" if pathlib.Path("/tmp/chromium").exists() else "/usr/bin/chromium"), headless=True, args=["--no-sandbox","--disable-dev-shm-usage"])
        ctx = browser.new_context(viewport={"width": 420, "height": 660},
            user_agent="Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36", has_touch=True)
        page = ctx.new_page()
        page.set_content(html, wait_until="load")
        page.wait_for_function("window.messages.some(m=>m.type==='ready')")
        page.evaluate("window.__ahFocus()")
        page.wait_for_function("document.activeElement.classList.contains('xterm-helper-textarea')")
        inputs = lambda: page.evaluate("messages.filter(m=>m.type==='input').map(m=>m.data)")
        replace = lambda value, kind, data=None: page.evaluate("""([v,kind,data])=>{
          const t=document.querySelector('.xterm-helper-textarea'); t.value=v; t.setSelectionRange(v.length,v.length);
          t.dispatchEvent(new InputEvent('input',{inputType:kind,data,bubbles:true,composed:true}));
        }""", [value, kind, data])
        comp = lambda kind, value, data: page.evaluate("""([kind,v,data])=>{
          const t=document.querySelector('.xterm-helper-textarea');
          if(v!==null){t.value=v;t.setSelectionRange(v.length,v.length);}
          t.dispatchEvent(new CompositionEvent(kind,{data,bubbles:true,composed:true}));
        }""", [kind, value, data])

        # Actual Chromium insert_text and replacement event, not a mock textarea.
        page.keyboard.insert_text("مرحبا")
        page.wait_for_function("messages.some(m=>m.type==='input')")
        assert inputs() == ["مرحبا"], inputs()
        # Input has not been fed back as a write yet: no fabricated local echo.
        assert "مرحبا" not in page.locator(".xterm-screen").inner_text()
        os.write(master, inputs()[-1].encode("utf-8"))
        echo = read_pty()
        assert "مرحبا" in echo.decode("utf-8", errors="ignore"), echo
        page.evaluate("s=>window.__ahWrite(s)", echo.decode("utf-8", errors="replace"))

        replace("مرحبه", "insertReplacementText", "ه")
        assert inputs()[-1] == "\x7fه", inputs()
        os.write(master, inputs()[-1].encode("utf-8"))
        before = inputs().copy()
        comp("compositionstart", None, "")
        comp("compositionupdate", "مرحبه ب", " ب")
        page.evaluate("""()=>{
          const t=document.querySelector('.xterm-helper-textarea');
          t.dispatchEvent(new InputEvent('input',{inputType:'insertCompositionText',data:' ب',isComposing:true,bubbles:true}));
          t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,keyCode:229,bubbles:true,cancelable:true}));
        }""")
        assert inputs() == before, inputs()
        assert page.locator(".composition-view").text_content() == " ب"
        comp("compositionupdate", "مرحبه بكم", " بكم")
        comp("compositionend", "مرحبه بكم", " بكم")
        replace("مرحبه بكم", "insertText", " بكم")
        page.wait_for_timeout(40)
        assert inputs() == before + [" بكم"], inputs()
        assert not page.locator(".composition-view").is_visible()
        os.write(master, inputs()[-1].encode("utf-8"))

        page.keyboard.press("Backspace")
        assert inputs()[-1] == "\x7f", inputs()
        os.write(master, inputs()[-1].encode("utf-8"))
        page.keyboard.press("Enter")
        assert inputs()[-1] == "\r", inputs()
        assert inputs().count("\r") == 1, inputs()
        os.write(master, inputs()[-1].encode("utf-8"))
        result = read_pty(1)
        assert "RESULT:مرحبه بك" in result.decode("utf-8",errors="ignore"), repr(result)
        assert proc.wait(timeout=3) == 0

        # Soft keyboard delete with no keydown; repeated beforeinput gestures
        # each send exactly one DEL, with duplicate input notification suppressed.
        page.evaluate("""()=>{
          const t=document.querySelector('.xterm-helper-textarea'); const fire=type=>t.dispatchEvent(
            new InputEvent(type,{inputType:'deleteContentBackward',bubbles:true,cancelable:true}));
          fire('beforeinput'); fire('input'); fire('beforeinput'); fire('input');
        }""")
        assert inputs()[-2:] == ["\x7f","\x7f"], inputs()
        prior = inputs().copy()
        page.evaluate("window.__ahInputEnabled(false)")
        replace("do not send", "insertText", "do not send")
        assert inputs() == prior, inputs()
        page.evaluate("window.__ahInputEnabled(true);window.__ahFocus()")
        page.keyboard.insert_text("نعم")
        assert inputs() == prior + ["نعم"], inputs()
        # Explicit toolbar Enter accepts a pending native composition, then late
        # Android final notifications must not resend that candidate.
        page.evaluate('window.__ahResetInput()')
        prior = inputs().copy()
        comp('compositionstart', None, '')
        comp('compositionupdate', 'ب', 'ب')
        page.evaluate("window.__ahSendKey('\\r')")
        comp('compositionend', 'ب', 'ب')
        replace('ب', 'insertText', 'ب')
        assert inputs() == prior + ['ب', '\r'], inputs()
        page.evaluate('window.__ahResetInput()')
        prior = inputs().copy()
        page.keyboard.type('abc')
        page.keyboard.press('Backspace')
        assert ''.join(inputs()[len(prior):]) == 'abc\x7f', inputs()
        # Ordinary hardware navigation is still stock xterm and has one event.
        page.keyboard.press("ArrowLeft")
        assert inputs()[-1] == "\x1b[D", inputs()
        browser.close()
        print("PASS real xterm Android-UA IME insertion/correction/composition/Enter/DEL, real PTY UTF-8 line, no fake echo")
finally:
    if proc.poll() is None:
        proc.terminate()
        proc.wait(timeout=3)
    os.close(master)
