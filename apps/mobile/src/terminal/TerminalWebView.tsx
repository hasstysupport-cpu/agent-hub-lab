/**
 * TerminalWebView — renders the remote terminal inside a WebView using
 * vendored xterm.js. Exposes an imperative handle to write chunks, resize
 * fonts and clear; reports size/ready/input back to React Native.
 */
import React, { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import { View } from 'react-native';
import RnWebView, { type WebViewMessageEvent } from 'react-native-webview';
import { buildTerminalHtml } from './terminal-html';

export interface TerminalHandle {
  writeChunk: (text: string) => void;
  setFontSize: (px: number) => void;
  clear: () => void;
  copySelection: () => void;
}

export interface TerminalWebViewProps {
  initialFontSize: number;
  onReady?: () => void;
  onSize?: (cols: number, rows: number) => void;
  onInput?: (data: string) => void;
  onSelection?: (text: string) => void;
}

const escapeForInject = (s: string): string => JSON.stringify(s).slice(1, -1);
// Loose typing: react-native-webview's forwardRef generics do not align with RN 0.88 types.
const WebViewAny = RnWebView as unknown as React.ComponentType<any>;

export const TerminalWebView = forwardRef<TerminalHandle, TerminalWebViewProps>(
  function TerminalWebView({ initialFontSize, onReady, onSize, onInput, onSelection }, ref) {
    const webRef = useRef<RnWebView>(null);
    const [html] = useState(() => buildTerminalHtml(initialFontSize));

    const inject = useCallback((js: string) => {
      webRef.current?.injectJavaScript(`(function(){try{${js}}catch(e){}})();true;`);
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        writeChunk: (text: string) => {
          inject(`window.__ahWrite&&window.__ahWrite("${escapeForInject(text)}");`);
        },
        setFontSize: (px: number) => {
          inject(`window.__ahFontSize&&window.__ahFontSize(${Math.round(px)});`);
        },
        clear: () => {
          inject(`window.__ahClear&&window.__ahClear();`);
        },
        copySelection: () => {
          inject(`window.__ahGetSelection&&window.__ahGetSelection();`);
        },
      }),
      [inject],
    );

    const onMessage = (e: WebViewMessageEvent) => {
      try {
        const msg = JSON.parse(e.nativeEvent.data) as {
          type: string;
          data?: string;
          cols?: number;
          rows?: number;
        };
        if (msg.type === 'ready' && onReady) onReady();
        if (msg.type === 'size' && onSize) onSize(msg.cols || 0, msg.rows || 0);
        if (msg.type === 'input' && onInput && msg.data) onInput(msg.data);
        if (msg.type === 'selection' && onSelection) onSelection(msg.data || '');
      } catch {
        /* malformed bridge message */
      }
    };

    return (
      <View style={{ flex: 1, backgroundColor: '#0A0E15' }}>
        <WebViewAny
          ref={webRef as never}
          source={{ html, baseUrl: 'file:///android_asset/terminal/' }}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled={false}
          setSupportMultipleWindows={false}
          setGeolocationEnabled={false}
          allowFileAccess={false}
          allowUniversalAccessFromFileURLs={false}
          mixedContentMode="never"
          onMessage={onMessage}
          onError={(e: { nativeEvent: { description?: string } }) => console.warn('[terminal] webview error', e.nativeEvent.description)}
          renderError={() => <View style={{ flex: 1, backgroundColor: '#0A0E15' }} />}
          style={{ flex: 1, backgroundColor: '#0A0E15' }}
          keyboardDisplayRequiresUserAction
          hideKeyboardAccessoryView
        />
      </View>
    );
  },
);
