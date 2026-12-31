/**
 * TerminalWebView — renders the remote terminal inside a WebView using
 * vendored xterm.js. Exposes an imperative handle to write chunks, resize
 * fonts and clear; reports size/ready/input back to React Native.
 */
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { View } from 'react-native';
import RnWebView, { type WebViewMessageEvent } from 'react-native-webview';
import { buildTerminalHtml } from './terminal-html';

export interface TerminalHandle {
  writeChunk: (text: string) => void;
  setFontSize: (px: number) => void;
  clear: () => void;
  copySelection: (mode?: 'selection' | 'visible' | 'auto') => void;
  setSelecting: (enabled: boolean) => void;
  focusTerminal: () => void;
  resetInput: () => void;
  sendKey: (data: string) => boolean;
  paste: (text: string) => boolean;
}

export interface TerminalWebViewProps {
  initialFontSize: number;
  onReady?: () => void;
  onSize?: (cols: number, rows: number) => void;
  onInput?: (data: string) => boolean | void;
  inputEnabled?: boolean;
  onSelection?: (text: string, kind: 'selection' | 'visible') => void;
  onSelectingChange?: (enabled: boolean) => void;
  onTouchPaste?: () => void;
}

const escapeForInject = (s: string): string => JSON.stringify(s).slice(1, -1);
// Loose typing: react-native-webview's forwardRef generics do not align with RN 0.88 types.
const WebViewAny = RnWebView as unknown as React.ComponentType<any>;

export const TerminalWebView = forwardRef<TerminalHandle, TerminalWebViewProps>(
  function TerminalWebView({ initialFontSize, onReady, onSize, onInput, inputEnabled = true, onSelection, onSelectingChange, onTouchPaste }, ref) {
    const webRef = useRef<RnWebView>(null);
    const [source] = useState(() => ({ html: buildTerminalHtml(initialFontSize), baseUrl: 'file:///android_asset/terminal/' }));
    const ready = useRef(false);
    const history = useRef<string[]>([]);
    const historyChars = useRef(0);
    const font = useRef(initialFontSize);
    const selecting = useRef(false);
    const enabled = useRef(inputEnabled);
    enabled.current = inputEnabled;

    const inject = useCallback((js: string) => {
      webRef.current?.injectJavaScript(`(function(){try{${js}}catch(e){}})();true;`);
    }, []);

    const write = useCallback((text: string) => {
      inject(`window.__ahWrite&&window.__ahWrite("${escapeForInject(text)}");`);
    }, [inject]);
    const refit = useCallback(() => {
      if (ready.current) inject('window.__ahRefit&&window.__ahRefit();');
    }, [inject]);
    const applyFont = useCallback(() => {
      inject(`window.__ahFontSize&&window.__ahFontSize(${Math.round(font.current)});`);
    }, [inject]);
    const applySelection = useCallback(() => {
      inject(`window.__ahSetSelecting&&window.__ahSetSelecting(${selecting.current});`);
    }, [inject]);

    const applyInputEnabled = useCallback(() => {
      inject(`window.__ahInputEnabled&&window.__ahInputEnabled(${enabled.current});`);
    }, [inject]);
    const resetInput = useCallback(() => {
      if (ready.current) inject('window.__ahResetInput&&window.__ahResetInput();');
    }, [inject]);
    useEffect(() => { if (ready.current) applyInputEnabled(); }, [inputEnabled, applyInputEnabled]);

    useImperativeHandle(
      ref,
      () => ({
        writeChunk: (text: string) => {
          // The gateway can replay before the local HTML sends ready. Keep a
          // bounded local history and replay it after initial load or WebView reload.
          history.current.push(text);
          historyChars.current += text.length;
          while (historyChars.current > 384 * 1024 && history.current.length > 1) {
            historyChars.current -= history.current.shift()!.length;
          }
          if (ready.current) write(text);
        },
        setFontSize: (px: number) => {
          font.current = px;
          if (ready.current) applyFont();
        },
        clear: () => {
          history.current = [];
          historyChars.current = 0;
          if (ready.current) inject('window.__ahClear&&window.__ahClear();');
        },
        copySelection: (mode = 'auto') => {
          if (!ready.current) {
            onSelection?.('', mode === 'visible' ? 'visible' : 'selection');
            return;
          }
          inject(`window.__ahGetSelection&&window.__ahGetSelection(${JSON.stringify(mode)});`);
        },
        setSelecting: (enabled) => {
          selecting.current = enabled;
          if (ready.current) applySelection();
        },
        focusTerminal: () => {
          if (ready.current && enabled.current) {
            webRef.current?.requestFocus();
            inject('window.__ahFocus&&window.__ahFocus();');
          }
        },
        resetInput,
        paste: (text: string) => {
          if (!ready.current || !enabled.current || !text) return false;
          applyInputEnabled();
          inject(`window.__ahPaste&&window.__ahPaste(${JSON.stringify(text)});`);
          return true;
        },
        sendKey: (data: string) => {
          if (!ready.current || !enabled.current || !data) return false;
          inject(`window.__ahSendKey&&window.__ahSendKey(${JSON.stringify(data)});`);
          return true;
        },
      }),
      [inject, write, applyFont, applySelection, applyInputEnabled, resetInput, onSelection],
    );

    const onMessage = (e: WebViewMessageEvent) => {
      try {
        const msg = JSON.parse(e.nativeEvent.data) as {
          type: string;
          data?: string;
          cols?: number;
          rows?: number;
          kind?: 'selection' | 'visible';
          enabled?: boolean;
          action?: string;
        };
        if (msg.type === 'ready' && !ready.current) {
          ready.current = true;
          applyFont();
          applySelection();
          applyInputEnabled();
          for (const text of history.current) write(text);
          refit();
          onReady?.();
        }
        if (msg.type === 'size' && onSize) onSize(msg.cols || 0, msg.rows || 0);
        if (msg.type === 'input' && typeof msg.data === 'string' && msg.data) {
          if (!enabled.current || !onInput || onInput(msg.data) === false) resetInput();
        }
        if (msg.type === 'selection_mode' && typeof msg.enabled === 'boolean') {
          selecting.current = msg.enabled;
          onSelectingChange?.(msg.enabled);
        }
        if (msg.type === 'touch_action' && msg.action === 'paste') onTouchPaste?.();
        if (msg.type === 'selection' && onSelection) onSelection(typeof msg.data === 'string' ? msg.data : '', msg.kind === 'visible' ? 'visible' : 'selection');
      } catch {
        /* malformed bridge message */
      }
    };

    return (
      <View onLayout={refit} style={{ flex: 1, minHeight: 0, minWidth: 0, backgroundColor: '#0A0E15' }}>
        <WebViewAny
          ref={webRef as never}
          source={source}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled={false}
          setSupportMultipleWindows={false}
          setGeolocationEnabled={false}
          allowFileAccess={false}
          allowUniversalAccessFromFileURLs={false}
          mixedContentMode="never"
          onMessage={onMessage}
          onLoadStart={() => { ready.current = false; }}
          onError={(e: { nativeEvent: { description?: string } }) => console.warn('[terminal] webview error', e.nativeEvent.description)}
          renderError={() => <View style={{ flex: 1, backgroundColor: '#0A0E15' }} />}
          style={{ flex: 1, minHeight: 0, minWidth: 0, backgroundColor: '#0A0E15' }}
          keyboardDisplayRequiresUserAction={false}
          hideKeyboardAccessoryView
        />
      </View>
    );
  },
);
