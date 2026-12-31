import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { getStringAsync, setStringAsync } from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, ChevronRight, ClipboardPaste, Copy, GitBranch, Info, Keyboard as KeyboardIcon, KeyRound, Languages, Maximize2, Minimize2, Settings2, Square, TerminalSquare, Trash2, X } from 'lucide-react-native';
import { useI18n } from '../../src/i18n';
import { colors, spacing, radius, typeScale, theme } from '../../src/theme';
import { ensureConnection, getExistingConnection, removeConnectionListener } from '../../src/services/connection-manager';
import type { GatewayEvent } from '../../src/services/gateway';
import { ensureSessionRow, saveCheckpoint } from '../../src/services/checkpoints';
import { recordSessionEvent, setSessionStatus } from '../../src/services/data';
import { useSessionStore } from '../../src/services/session-store';
import { TerminalWebView, type TerminalHandle } from '../../src/terminal/TerminalWebView';
import { ArabicOutput } from '../../src/terminal/ArabicOutput';

type ConnState = 'connecting' | 'open' | 'closed' | 'error';

const MIN_FS = 9;
const MAX_FS = 20;

export default function TerminalScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ sessionId?: string }>();
  const sid = params.sessionId || '';
  const { t, isRTL } = useI18n();
  const label = (en: string, ar: string) => isRTL ? ar : en;
  const { getSession, updateSession } = useSessionStore();
  const record = getSession(sid);

  const termRef = useRef<TerminalHandle>(null);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const connStateRef = useRef<ConnState>('connecting');
  const initialTaskSent = useRef(false);
  const [connState, setConnState] = useState<ConnState>('connecting');
  const [connLabel, setConnLabel] = useState(t('terminal_connecting'));
  const runnerOnlineRef = useRef<boolean | null>(null);
  const [runnerOnline, setRunnerOnline] = useState<boolean | null>(null);
  const lastSize = useRef<{ cols: number; rows: number } | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [composerVisible, setComposerVisible] = useState(false);
  const [draft, setDraft] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [toolsVisible, setToolsVisible] = useState(false);
  const [ctrlActive, setCtrlActive] = useState(false);
  const [fontSize, setFontSize] = useState(13);
  const [startedAt, setStartedAt] = useState<number>(record?.createdAt || Date.now());
  const [agentStarted, setAgentStarted] = useState(false);
  const [codeReady, setCodeReady] = useState(false);
  // Rolling tail of the stream: the only place a checkpoint summary can come from.
  const tailRef = useRef<string>('');
  // The readable (shaped, right-to-left) view reads the same bytes as the grid.
  const readableRef = useRef(false);
  const [readable, setReadable] = useState(false);
  const [readableText, setReadableText] = useState('');
  const streamRef = useRef<string>('');
  // The conversation view (mode B) reads these rows; one session start is enough.
  const startRecorded = useRef(false);

  // ---- output batching: coalesce chunks into webview writes ----
  const pending = useRef<string[]>([]);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(() => {
    if (pending.current.length === 0 || !termRef.current) return;
    const text = pending.current.join('');
    pending.current = [];
    termRef.current?.writeChunk(text);
    if (readableRef.current) setReadableText(streamRef.current);
  }, []);
  const pushOutput = useCallback(
    (text: string) => {
      tailRef.current = (tailRef.current + text).slice(-6000);
      streamRef.current = (streamRef.current + text).slice(-80_000);
      pending.current.push(text);
      if (pending.current.join('').length > 24_000) {
        flush();
      } else if (!flushTimer.current) {
        flushTimer.current = setTimeout(() => {
          flushTimer.current = null;
          flush();
        }, 40);
      }
    },
    [flush],
  );

  const handleEvent = useCallback(
    (event: GatewayEvent) => {
      switch (event.type) {
        case 'terminal':
          pushOutput(event.text);
          break;
        case 'connection':
          if (event.state === 'open' && !startRecorded.current) {
            startRecorded.current = true;
            recordSessionEvent(sid, 'session_started', { phase: 'open' }).catch(() => {});
          }
          connStateRef.current = event.state;
          if (event.state !== 'open') {
            runnerOnlineRef.current = null;
            setRunnerOnline(null);
          }
          setConnState(event.state);
          setConnLabel(
            event.message || (event.state === 'open'
              ? t('terminal_connected')
              : event.state === 'connecting'
                ? t('terminal_connecting')
                : event.state === 'error'
                  ? t('terminal_reconnecting')
                  : t('terminal_disconnected')),
          );
          break;
        case 'status': {
          // New gateway exposes actual socket presence; old gateways provide
          // only the coarse phase, so keep that conservative compatibility path.
          const explicit = event.data?.runner_attached;
          const available = typeof explicit === 'boolean' ? explicit
            : ['runner_connected', 'authenticating', 'active'].includes(event.phase);
          runnerOnlineRef.current = available;
          setRunnerOnline(available);
          if (!available) setAgentStarted(false);
          break;
        }
        case 'runner_connected':
          runnerOnlineRef.current = true;
          setRunnerOnline(true);
          break;
        case 'runner_disconnected':
          runnerOnlineRef.current = false;
          setRunnerOnline(false);
          setAgentStarted(false);
          break;
        case 'agent_exited':
          setAgentStarted(false);
          break;
        case 'agent_started':
          runnerOnlineRef.current = true;
          setRunnerOnline(true);
          setAgentStarted(true);
          setStartedAt(Date.now());
          recordSessionEvent(sid, 'agent_started', { agent: event.agent }).catch(() => {});
          break;
        case 'device_code':
          // The code is already visible in the terminal; surface the optional
          // login screen from the header instead of taking the session over.
          setCodeReady(true);
          break;
        case 'auth_completed':
          setCodeReady(false);
          setAgentStarted(true);
          recordSessionEvent(sid, 'auth_completed', {}).catch(() => {});
          break;
        case 'session_closed':
          recordSessionEvent(sid, 'session_closed', { reason: event.reason ?? 'closed' }).catch(() => {});
          updateSession(sid, { phase: 'closed', endedAt: Date.now() });
          saveCheckpoint({ sessionId: sid, kind: 'summary', summary: tailRef.current }).catch(() => {});
          setSessionStatus(sid, 'completed').catch(() => {});
          Alert.alert(t('app_name'), 'Session closed');
          router.replace('/(tabs)/terminal');
          break;
        case 'session_error':
          recordSessionEvent(sid, 'session_error', { message: event.message.slice(0, 160) }).catch(() => {});
          setConnLabel(event.message);
          if (event.retryable) break;
          saveCheckpoint({ sessionId: sid, kind: 'summary', summary: tailRef.current }).catch(() => {});
          setSessionStatus(sid, 'failed').catch(() => {});
          break;
        default:
          break;
      }
    },
    [pushOutput, router, sid, t, updateSession],
  );

  // ---- establish / reuse the session connection ----
  useEffect(() => {
    if (!sid) return;
    let disposed = false;
    let waitForAgent: ReturnType<typeof setInterval> | null = null;
    const listener = (event: GatewayEvent) => { if (!disposed) handleEvent(event); };
    (async () => {
      try {
        ensureSessionRow(sid, { branch: record?.ref }).catch(() => {});
        const conn = await ensureConnection(sid, listener);
        if (disposed) { removeConnectionListener(sid, listener); return; }
        // Geometry can arrive before asynchronous credential lookup finishes.
        const size = lastSize.current;
        if (size) conn.sendResize(size.cols, size.rows);
        conn.connect();
        // Existing initial-task behavior is retained; do not add a new automatic
        // command path until a durable per-session send marker exists.
        if (record?.initialTask) {
          waitForAgent = setInterval(() => {
            if (!disposed && !initialTaskSent.current && agentStarted && connStateRef.current === 'open') {
              initialTaskSent.current = true;
              conn.sendInput(`${record.initialTask}\r`);
            }
            if (disposed || initialTaskSent.current) {
              if (waitForAgent) clearInterval(waitForAgent);
              waitForAgent = null;
            }
          }, 1500);
        }
      } catch (e) {
        if (!disposed) setConnLabel(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      disposed = true;
      if (waitForAgent) clearInterval(waitForAgent);
      removeConnectionListener(sid, listener);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid, record?.initialTask]);

  // ---- Android back: leave fullscreen first, then confirm exit ----
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selecting) {
        termRef.current?.setSelecting(false);
        setSelecting(false);
        return true;
      }
      if (composerVisible) {
        setComposerVisible(false);
        Keyboard.dismiss();
        return true;
      }
      if (readableRef.current) {
        readableRef.current = false;
        setReadable(false);
        return true;
      }
      if (fullscreen) {
        setFullscreen(false);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [fullscreen, selecting, composerVisible]);

  // ---- terminal size → same remote PTY ----
  const onSize = useCallback((cols: number, rows: number) => {
    if (cols < 10 || rows < 4) return;
    lastSize.current = { cols, rows };
    getExistingConnection(sid)?.sendResize(cols, rows);
  }, [sid]);

  // ---- input helpers ----
  const sendInput = useCallback((text: string): boolean => {
    if (connStateRef.current !== 'open' || runnerOnlineRef.current === false || !text) return false;
    return getExistingConnection(sid)?.sendInput(text) ?? false;
  }, [sid]);

  const sendUserInput = useCallback((text: string): boolean => {
    if (ctrlActive && /^[a-z]$/i.test(text)) {
      const sent = sendInput(String.fromCharCode(text.toLowerCase().charCodeAt(0) - 96));
      if (sent) setCtrlActive(false);
      return sent;
    }
    return sendInput(text);
  }, [sendInput, ctrlActive]);

  const sendDraft = (enter = false) => {
    const payload = draft + (enter ? '\r' : '');
    if (payload && sendUserInput(payload)) setDraft('');
  };

  const setSelectionMode = (enabled: boolean) => {
    if (enabled) {
      Keyboard.dismiss();
      setComposerVisible(false);
    }
    termRef.current?.setSelecting(enabled);
    setSelecting(enabled);
    setCopyStatus('');
  };

  const pasteFromClipboard = async () => {
    if (connStateRef.current !== 'open' || runnerOnlineRef.current === false) return;
    try {
      const text = await getStringAsync();
      if (!text) return;
      const paste = () => {
        if (connStateRef.current !== 'open' || runnerOnlineRef.current === false) return;
        readableRef.current = false;
        setReadable(false);
        setSelectionMode(false);
        sendInput(text);
      };
      if (/[\r\n]/.test(text)) {
        Alert.alert(label('Paste multiple lines?', 'لصق عدة سطور؟'), label('Line breaks may execute commands in the remote terminal.', 'السطور الجديدة ممكن تنفذ أوامر في الطرفية البعيدة.'), [
          { text: t('cancel'), style: 'cancel' },
          { text: t('paste'), onPress: paste },
        ]);
      } else {
        paste();
      }
    } catch {
      Alert.alert(label('Clipboard unavailable', 'الحافظة غير متاحة'));
    }
  };

  const copySelection = (mode: 'selection' | 'visible' | 'auto' = 'auto') => {
    termRef.current?.copySelection(mode);
  };

  const handleSelection = async (text: string, kind: 'selection' | 'visible') => {
    if (!text) {
      setCopyStatus(label('No text selected. Tap Select then drag, or Copy visible.', 'مفيش نص محدد. اضغط تحديد واسحب، أو انسخ النص الظاهر.'));
      return;
    }
    try {
      await setStringAsync(text);
      setCopyStatus(kind === 'visible' ? label('Visible text copied', 'تم نسخ النص الظاهر') : label('Selection copied', 'تم نسخ النص المحدد'));
    } catch {
      setCopyStatus(label('Clipboard unavailable', 'الحافظة غير متاحة'));
    }
  };

  const endSession = () => {
    Alert.alert(t('terminal_end'), t('terminal_end_confirm'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('terminal_end'),
        style: 'destructive',
        onPress: () => {
          if (!getExistingConnection(sid)?.endSession()) {
            Alert.alert(label('Session not stopped', 'الجلسة لم تتوقف'), label('Connect to the session first. No stop request was sent.', 'اتصل بالجلسة الأول. لم يتم إرسال طلب الإيقاف.'));
            return;
          }
          setConnLabel(label('Stop requested — waiting for confirmation', 'تم طلب الإيقاف، مستني التأكيد'));
          // The remote session is marked closed only on session_closed.
        },
      },
    ]);
  };

  const toggleReadable = () => {
    const next = !readableRef.current;
    readableRef.current = next;
    setReadable(next);
    // Snapshot on open so the view is current the moment it appears.
    if (next) {
      setSelectionMode(false);
      setComposerVisible(false);
      setReadableText(streamRef.current);
      Keyboard.dismiss();
    }
  };

  const changeFont = (delta: number) => {
    const next = Math.max(MIN_FS, Math.min(MAX_FS, fontSize + delta));
    setFontSize(next);
    termRef.current?.setFontSize(next);
  };

  const KeyBtn = ({ label, onPress, wide, disabled = false }: { label: string; onPress: () => void; wide?: boolean; disabled?: boolean }) => (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityState={{ disabled }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.keyBtn,
        wide ? styles.keyBtnWide : null,
        disabled ? styles.disabled : null,
        pressed ? { backgroundColor: colors.surfaceElevated } : null,
      ]}
    >
      <Text style={styles.keyBtnText}>{label}</Text>
    </Pressable>
  );

  const connected = connState === 'open';
  const canControl = connected && runnerOnline !== false;
  const displayConnLabel = connected && runnerOnline === false
    ? label('Runner not attached', 'الـRunner غير متصل') : connLabel;
  const ptyLabel = connState === 'connecting' || connState === 'error' ? 'PTY / CONNECTING'
    : canControl ? 'PTY / LIVE' : connected ? 'PTY / WAITING' : 'PTY / OFFLINE';
  const repoName = record?.repo.split('/').pop() || sid.slice(0, 8) || label('Terminal', 'الطرفية');
  const statusColor = canControl ? colors.success : connState === 'closed' || connState === 'error' ? colors.error : colors.warning;
  const toolsTitle = label('Session tools', 'أدوات الجلسة');
  const openTools = () => { Keyboard.dismiss(); setToolsVisible(true); };
  const closeTools = () => setToolsVisible(false);
  const withTools = (action: () => void) => () => { closeTools(); action(); };
  const showKeyboard = () => {
    readableRef.current = false;
    setReadable(false);
    setSelectionMode(false);
    // Visible native composer preserves multi-character input, IME and Arabic.
    // Xterm itself still accepts touch/hardware keyboard in the live pane.
    setComposerVisible(true);
    setTimeout(() => inputRef.current?.focus(), 300);
  };
  const returnToSessions = () => {
    Keyboard.dismiss();
    // The shared connection belongs to the session, not this screen.
    // Only the explicit End Session action closes it.
    router.replace('/(tabs)/terminal');
  };
  const openSession = (path: 'auth' | 'session-details' | 'changes' | 'display-mode') => {
    if (!sid) return;
    Keyboard.dismiss();
    router.push({ pathname: `/${path}/${sid}` });
  };
  const clearDisplay = () => {
    const clear = () => {
      termRef.current?.clear();
      // Clear the local readable transcript only; preserve the checkpoint tail.
      streamRef.current = '';
      setReadableText('');
    };
    Alert.alert(label('Clear display?', 'مسح العرض؟'), label('Only the local terminal display is cleared. The remote session continues.', 'هيتم مسح عرض الطرفية على الجهاز فقط. الجلسة البعيدة هتفضل شغالة.'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('terminal_clear'), onPress: clear },
    ]);
  };

  return (
    <View style={[styles.screen, fullscreen ? { paddingTop: insets.top } : null]}>
      {/* Compact, two-level header: repository, branch, connection and tools. */}
      {!fullscreen ? (
        <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
          <View style={styles.headerMain}>
            <Pressable style={styles.iconButton} accessibilityRole="button" accessibilityLabel={label('Back to sessions', 'الرجوع للجلسات')} onPress={returnToSessions}>
              <ChevronLeft size={22} color={colors.textSecondary} />
            </Pressable>
            <View style={styles.terminalMark}><TerminalSquare size={20} color={colors.brand} /></View>
            <View style={styles.headerText}>
              <Text style={styles.headerTitle} numberOfLines={1}>{repoName}</Text>
              {record?.ref ? <View style={styles.branchLine}><GitBranch size={12} color={colors.textMuted} /><Text style={styles.branchLabel} numberOfLines={1}>{record.ref}</Text></View> : null}
            </View>
            {codeReady ? <Pressable onPress={() => openSession('auth')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={label('Optional device-code sign-in help', 'مساعدة اختيارية لتسجيل الدخول بكود الجهاز')}>
              <KeyRound size={19} color={colors.brand} />
              <View style={styles.noticeDot} />
            </Pressable> : null}
            <Pressable onPress={openTools} style={styles.toolTrigger} accessibilityRole="button" accessibilityLabel={toolsTitle}>
              <Settings2 size={17} color={colors.brand} /><Text style={styles.toolTriggerText}>{label('Tools', 'الأدوات')}</Text>
            </Pressable>
          </View>
          <View style={styles.headerMeta}>
            <View style={styles.statePill}><View style={[styles.stateDot, { backgroundColor: statusColor }]} /><Text style={styles.stateLabel} numberOfLines={1}>{displayConnLabel}</Text></View>
            {canControl && agentStarted ? <Text style={[styles.metaText, { color: colors.success }]}>{label('Agent live', 'الوكيل شغال')}</Text> : null}
            <Text style={styles.modeLabel}>{readable ? label('READABLE', 'قراءة') : ptyLabel}</Text>
          </View>
        </View>
      ) : null}

      {/* Keep xterm mounted while the readable overlay covers only this pane. */}
      <View style={styles.terminalBody}>
        <View style={styles.terminalGrid} accessibilityElementsHidden={readable} importantForAccessibility={readable ? 'no-hide-descendants' : 'auto'}>
          <TerminalWebView ref={termRef} initialFontSize={fontSize} onReady={flush} onSize={onSize} onInput={readable || toolsVisible || selecting ? undefined : sendUserInput} onSelection={handleSelection} />
        </View>
        {readable ? (
          <View style={styles.readableOverlay}>
            <View style={styles.readableNote}>
              <View style={{ flex: 1 }}>
                <Text style={styles.readableTitle}>{label('Arabic readable view', 'عرض عربي واضح')}</Text>
                <Text style={styles.readableNoteText}>{label('Read-only · the remote terminal stays live.', 'للقراءة فقط · الطرفية البعيدة بتفضل شغالة.')}</Text>
              </View>
              <Pressable onPress={toggleReadable} style={styles.readableReturn} accessibilityRole="button" accessibilityLabel={label('Back to terminal grid', 'الرجوع للطرفية')}>
                <TerminalSquare size={17} color={colors.brand} /><Text style={styles.toolTriggerText}>{label('Terminal', 'الطرفية')}</Text>
              </Pressable>
            </View>
            <ArabicOutput buffer={readableText} emptyNote={label('No Arabic lines yet. New output appears here.', 'لسه مفيش سطور عربية. المخرجات الجديدة هتظهر هنا.')} />
          </View>
        ) : null}
      </View>

      {/* Explicit mobile controls: copy/select/paste and navigation keys are
          fixed, never hidden at the end of the horizontal shortcut strip. */}
      <View style={[styles.toolbar, { paddingBottom: Math.max(insets.bottom, spacing.xs) }]}>
        {selecting && !readable ? <Text style={styles.controlHint}>{label('Drag over terminal text to select. Tap Copy, then leave Select mode.', 'اسحب فوق نص الطرفية للتحديد. اضغط نسخ، وبعدها اخرج من وضع التحديد.')}</Text> : null}
        {composerVisible && !readable ? (
          <View style={styles.composer}>
            <TextInput ref={inputRef} style={styles.composerInput} value={draft} onChangeText={setDraft} onSubmitEditing={() => sendDraft(true)} placeholder={label('Type text / command', 'اكتب نص أو أمر')} placeholderTextColor={colors.textMuted} autoCorrect={false} autoCapitalize="none" spellCheck={false} returnKeyType="send" editable={canControl} accessibilityLabel={label('Terminal input', 'إدخال الطرفية')} />
            <Pressable onPress={() => sendDraft(false)} disabled={!canControl || !draft} style={[styles.fixedAction, (!canControl || !draft) && styles.disabled]} accessibilityRole="button" accessibilityLabel={label('Send text without Enter', 'إرسال النص بدون Enter')}><Text style={styles.toolTriggerText}>{label('Send', 'إرسال')}</Text></Pressable>
            <Pressable onPress={() => { setComposerVisible(false); Keyboard.dismiss(); termRef.current?.focusTerminal(); }} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={label('Close text input', 'إغلاق الإدخال')}><X size={20} color={colors.textSecondary} /></Pressable>
          </View>
        ) : null}
        <View style={styles.toolbarTop}>
          <Pressable onPress={showKeyboard} disabled={!canControl} style={[styles.toolbarAction, !canControl && styles.disabled]} accessibilityRole="button" accessibilityLabel={label('Show keyboard', 'إظهار لوحة المفاتيح')}><KeyboardIcon size={18} color={colors.textSecondary} /><Text style={styles.toolbarActionText}>{label('Type', 'اكتب')}</Text></Pressable>
          <Pressable onPress={toggleReadable} style={[styles.toolbarAction, readable && styles.toolbarActionActive]} accessibilityRole="button" accessibilityState={{ selected: readable }} accessibilityLabel={label('Toggle Arabic readable view', 'تبديل العرض العربي')}><Languages size={18} color={readable ? colors.brand : colors.textSecondary} /><Text style={[styles.toolbarActionText, readable && { color: colors.brand }]}>{label('Arabic', 'عربي')}</Text></Pressable>
          <Pressable onPress={() => setFullscreen((v) => !v)} style={styles.toolbarAction} accessibilityRole="button" accessibilityLabel={fullscreen ? label('Exit fullscreen', 'خروج من ملء الشاشة') : t('terminal_fullscreen')}>{fullscreen ? <Minimize2 size={18} color={colors.textSecondary} /> : <Maximize2 size={18} color={colors.textSecondary} />}</Pressable>
          <Pressable onPress={openTools} style={styles.toolbarTool} accessibilityRole="button" accessibilityLabel={toolsTitle}><Settings2 size={18} color={colors.brand} /><Text style={styles.toolTriggerText}>{label('Tools', 'أدوات')}</Text></Pressable>
        </View>
        {!readable ? <>
          <View style={styles.fixedRow}>
            <Pressable onPress={() => setSelectionMode(!selecting)} style={[styles.fixedAction, selecting && styles.toolbarActionActive]} accessibilityRole="button" accessibilityState={{ selected: selecting }} accessibilityLabel={label('Select terminal text', 'تحديد نص الطرفية')}><Text style={styles.toolTriggerText}>{selecting ? label('Done', 'تم') : label('Select', 'تحديد')}</Text></Pressable>
            <Pressable onPress={() => copySelection('auto')} style={styles.fixedAction} accessibilityRole="button" accessibilityLabel={label('Copy selection or visible text', 'نسخ المحدد أو النص الظاهر')}><Copy size={16} color={colors.brand} /><Text style={styles.toolTriggerText}>{label('Copy', 'نسخ')}</Text></Pressable>
            <Pressable onPress={pasteFromClipboard} disabled={!canControl} style={[styles.fixedAction, !canControl && styles.disabled]} accessibilityRole="button" accessibilityLabel={t('paste')}><ClipboardPaste size={16} color={colors.brand} /><Text style={styles.toolTriggerText}>{label('Paste', 'لصق')}</Text></Pressable>
          </View>
          {!selecting ? <>
            <View style={styles.fixedRow}>
              <KeyBtn label="↑" onPress={() => sendInput('\x1b[A')} disabled={!canControl} />
              <KeyBtn label="↓" onPress={() => sendInput('\x1b[B')} disabled={!canControl} />
              <KeyBtn label="←" onPress={() => sendInput('\x1b[D')} disabled={!canControl} />
              <KeyBtn label="→" onPress={() => sendInput('\x1b[C')} disabled={!canControl} />
              <KeyBtn label="⏎" onPress={() => sendInput('\r')} disabled={!canControl} />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toolbarRow} keyboardShouldPersistTaps="always">
              <KeyBtn label="Esc" onPress={() => sendInput('\x1b')} disabled={!canControl} />
              <KeyBtn label="Tab" onPress={() => sendInput('\t')} disabled={!canControl} />
              <Pressable onPress={() => setCtrlActive((c) => !c)} disabled={!canControl} accessibilityRole="button" accessibilityLabel="Ctrl" accessibilityState={{ selected: ctrlActive, disabled: !canControl }} style={[styles.keyBtn, ctrlActive ? styles.keyBtnActive : null, !canControl && styles.disabled]}><Text style={[styles.keyBtnText, ctrlActive ? { color: colors.bg } : null]}>Ctrl</Text></Pressable>
              <KeyBtn label="C-c" onPress={() => sendInput('\x03')} disabled={!canControl} />
              <KeyBtn label="C-d" onPress={() => sendInput('\x04')} disabled={!canControl} />
              <KeyBtn label="PgUp" onPress={() => sendInput('\x1b[5~')} disabled={!canControl} />
              <KeyBtn label="PgDn" onPress={() => sendInput('\x1b[6~')} disabled={!canControl} />
              <KeyBtn label="Home" onPress={() => sendInput('\x1b[H')} disabled={!canControl} />
              <KeyBtn label="End" onPress={() => sendInput('\x1b[F')} disabled={!canControl} />
            </ScrollView>
          </> : null}
          {copyStatus ? <Text style={styles.controlHint} accessibilityLiveRegion="polite">{copyStatus}</Text> : null}
        </> : null}
        <View style={styles.toolbarMeta}><Text style={styles.metaText}>{t('terminal_font')} {fontSize}px</Text><View style={{ flex: 1 }} /><View style={[styles.stateDot, { backgroundColor: statusColor }]} /><Text style={styles.metaText} numberOfLines={1}>{readable ? label('Read-only', 'قراءة فقط') : displayConnLabel}</Text></View>
      </View>

      <Modal visible={toolsVisible} transparent animationType="slide" onRequestClose={closeTools} statusBarTranslucent>
        <View style={styles.sheetRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeTools} accessibilityLabel={label('Dismiss tools', 'إغلاق الأدوات')} accessibilityRole="button" />
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.md) }]} accessibilityViewIsModal>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <View style={styles.sheetTitleBox}><Text style={styles.sheetTitle}>{toolsTitle}</Text><Text style={styles.sheetSubtitle} numberOfLines={1}>{repoName} · {label('Local controls & workspace', 'تحكم محلي ومساحة العمل')}</Text></View>
              <Pressable onPress={closeTools} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={label('Close tools', 'إغلاق الأدوات')}><X size={22} color={colors.textSecondary} /></Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.sheetSection}>{label('WORKSPACE', 'مساحة العمل')}</Text>
              <View style={styles.toolList}>
                <ToolRow icon={<TerminalSquare size={20} color={colors.brand} />} title={label('Display mode', 'وضع العرض')} subtitle={label('Select terminal, conversation or an available IDE view', 'اختر الطرفية أو المحادثة أو واجهة IDE متاحة')} onPress={withTools(() => openSession('display-mode'))} disabled={!sid} />
                <ToolRow icon={<Info size={20} color={colors.brand} />} title={label('Session details', 'تفاصيل الجلسة')} subtitle={label('Repository, branch, run and session status', 'المستودع والفرع وحالة التشغيل')} onPress={withTools(() => openSession('session-details'))} disabled={!sid} />
                <ToolRow icon={<GitBranch size={20} color={colors.brand} />} title={label('Changes', 'التغييرات')} subtitle={label('Inspect files and the diff before publishing', 'راجع الملفات والفروق قبل النشر')} onPress={withTools(() => openSession('changes'))} disabled={!sid} />
                {codeReady ? <ToolRow icon={<KeyRound size={20} color={colors.brand} />} title={label('Optional device-code sign-in help', 'مساعدة اختيارية لتسجيل الدخول بكود الجهاز')} subtitle={label('Available only because Codex requested a device code', 'ظهر لأن Codex طلب كود تسجيل دخول')} onPress={withTools(() => openSession('auth'))} disabled={!sid} /> : null}
              </View>
              <Text style={styles.sheetSection}>{label('DISPLAY', 'العرض')}</Text>
              <View style={styles.toolList}>
                <View style={styles.fontRow}><View style={{ flex: 1 }}><Text style={styles.toolTitle}>{label('Terminal font', 'خط الطرفية')}</Text><Text style={styles.toolSubtitle}>{fontSize}px · {MIN_FS}–{MAX_FS}px</Text></View><Pressable onPress={() => changeFont(-1)} accessibilityRole="button" accessibilityLabel={label('Decrease font', 'تصغير الخط')} disabled={fontSize <= MIN_FS} style={[styles.fontButton, fontSize <= MIN_FS && styles.disabled]}><Text style={styles.fontText}>A−</Text></Pressable><Pressable onPress={() => changeFont(1)} accessibilityRole="button" accessibilityLabel={label('Increase font', 'تكبير الخط')} disabled={fontSize >= MAX_FS} style={[styles.fontButton, fontSize >= MAX_FS && styles.disabled]}><Text style={styles.fontText}>A+</Text></Pressable></View>
                <ToolRow icon={<Languages size={20} color={colors.brand} />} title={readable ? label('Back to terminal grid', 'الرجوع لعرض الطرفية') : label('Arabic readable view', 'عرض عربي واضح')} subtitle={label('Read Arabic while the session continues', 'قراءة العربي والجلسة مستمرة')} onPress={withTools(toggleReadable)} />
                <ToolRow icon={fullscreen ? <Minimize2 size={20} color={colors.brand} /> : <Maximize2 size={20} color={colors.brand} />} title={fullscreen ? label('Exit fullscreen', 'خروج من ملء الشاشة') : t('terminal_fullscreen')} subtitle={label('More room for terminal output', 'مساحة أكبر لعرض الطرفية')} onPress={withTools(() => setFullscreen((v) => !v))} />
              </View>
              <Text style={styles.sheetSection}>{label('INPUT & CLIPBOARD', 'الإدخال والحافظة')}</Text>
              <View style={styles.toolList}>
                <ToolRow icon={<KeyboardIcon size={20} color={colors.brand} />} title={label('Show keyboard', 'إظهار لوحة المفاتيح')} subtitle={label('Type complete text, including Arabic and IME', 'اكتب نص كامل بما فيه العربي')} onPress={withTools(showKeyboard)} disabled={!canControl} />
                <ToolRow icon={<Copy size={20} color={colors.brand} />} title={label('Copy selection', 'نسخ النص المحدد')} subtitle={label('Use Select mode, drag, then copy', 'اضغط تحديد واسحب وبعدها انسخ')} onPress={withTools(() => copySelection('selection'))} disabled={readable} />
                <ToolRow icon={<Copy size={20} color={colors.brand} />} title={label('Copy visible text', 'نسخ النص الظاهر')} subtitle={label('Copy the current viewport without selecting', 'انسخ الشاشة الحالية بدون تحديد')} onPress={withTools(() => copySelection('visible'))} disabled={readable} />
                <ToolRow icon={<ClipboardPaste size={20} color={colors.brand} />} title={t('paste')} subtitle={label('Paste into the connected terminal', 'لصق في الطرفية المتصلة')} onPress={withTools(pasteFromClipboard)} disabled={!canControl} />
                <ToolRow icon={<Trash2 size={20} color={colors.textSecondary} />} title={t('terminal_clear')} subtitle={label('Clear display without ending the session', 'مسح العرض بدون إنهاء الجلسة')} onPress={withTools(clearDisplay)} />
              </View>
              <Text style={styles.sheetSection}>{label('SESSION', 'الجلسة')}</Text>
              <View style={styles.toolList}><ToolRow icon={<Square size={17} color={colors.error} fill={colors.error} />} title={t('terminal_end')} subtitle={label('Stops the remote session after confirmation', 'إيقاف الجلسة بعد التأكيد')} onPress={withTools(endSession)} danger /></View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function ToolRow({ icon, title, subtitle, onPress, disabled = false, danger = false }: { icon: React.ReactNode; title: string; subtitle: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  return <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }} accessibilityLabel={title} accessibilityHint={subtitle} style={({ pressed }) => [styles.toolRow, pressed && styles.pressed, disabled && styles.disabled]}><View style={styles.toolIcon}>{icon}</View><View style={{ flex: 1 }}><Text style={[styles.toolTitle, danger && { color: colors.error }]}>{title}</Text><Text style={styles.toolSubtitle}>{subtitle}</Text></View><ChevronRight size={17} color={colors.textMuted} /></Pressable>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.terminalBg },
  terminalBody: { flex: 1, position: 'relative', backgroundColor: colors.terminalBg, overflow: 'hidden' },
  terminalGrid: { flex: 1 },
  readableOverlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.terminalBg, zIndex: 5 },
  readableNote: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  readableTitle: { color: colors.textPrimary, fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.caption },
  readableNoteText: { color: colors.textSecondary, fontSize: typeScale.micro, lineHeight: 16, marginTop: 3 },
  readableReturn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surfaceElevated },
  header: { paddingHorizontal: spacing.sm, paddingBottom: spacing.sm, backgroundColor: colors.bgSecondary, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerMain: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 52 },
  iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  terminalMark: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border },
  headerText: { flex: 1, minWidth: 0, paddingLeft: spacing.xs },
  headerTitle: { color: colors.textPrimary, fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.body },
  branchLine: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  branchLabel: { flex: 1, color: colors.textMuted, fontFamily: theme.fonts.mono, fontSize: typeScale.micro },
  toolTrigger: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md },
  toolTriggerText: { color: colors.brand, fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.micro },
  noticeDot: { position: 'absolute', top: 9, right: 9, width: 7, height: 7, borderRadius: 4, backgroundColor: colors.brand },
  headerMeta: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', paddingHorizontal: spacing.sm, marginTop: spacing.xs },
  statePill: { flex: 1, minWidth: 0, alignItems: 'center', flexDirection: 'row', gap: 6 },
  stateDot: { width: 7, height: 7, borderRadius: 4 },
  stateLabel: { color: colors.textSecondary, fontFamily: theme.fonts.interface, fontSize: typeScale.micro, flexShrink: 1 },
  modeLabel: { color: colors.textMuted, fontFamily: theme.fonts.mono, fontSize: typeScale.micro },
  composer: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingTop: spacing.xs },
  composerInput: { flex: 1, minWidth: 0, minHeight: 44, color: colors.textPrimary, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.sm, fontSize: typeScale.caption },
  fixedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs, paddingHorizontal: spacing.sm, marginBottom: spacing.xs },
  fixedAction: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, paddingHorizontal: spacing.xs, backgroundColor: colors.surfaceElevated, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  controlHint: { color: colors.textSecondary, fontSize: typeScale.micro, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, lineHeight: 16 },
  toolbar: {
    backgroundColor: colors.bgSecondary,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  toolbarTop: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingTop: spacing.xs, marginBottom: spacing.xs },
  toolbarAction: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: spacing.sm, borderRadius: radius.md },
  toolbarActionActive: { backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.brandDeep },
  toolbarActionText: { color: colors.textSecondary, fontSize: typeScale.micro, fontFamily: theme.fonts.interfaceMedium },
  toolbarTool: { minHeight: 44, minWidth: 44, flex: 1, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.xs, backgroundColor: colors.surfaceElevated, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  toolbarRow: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  keyBtn: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyBtnWide: { minWidth: 64 },
  keyBtnActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  keyBtnText: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.mono,
    fontSize: 12,
  },
  toolbarMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingBottom: 4,
  },
  sheetRoot: { flex: 1, backgroundColor: 'rgba(0,0,0,0.64)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '88%', paddingHorizontal: spacing.lg, backgroundColor: colors.bgSecondary, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderWidth: 1, borderColor: colors.border },
  sheetHandle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.textMuted, opacity: 0.6, alignSelf: 'center', marginTop: spacing.sm, marginBottom: spacing.xs },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.md },
  sheetTitleBox: { flex: 1, minWidth: 0 },
  sheetTitle: { fontSize: typeScale.h2, color: colors.textPrimary, fontFamily: theme.fonts.interfaceSemiBold },
  sheetSubtitle: { fontSize: typeScale.micro, color: colors.textMuted, marginTop: 4 },
  sheetSection: { color: colors.textMuted, fontSize: typeScale.micro, fontFamily: theme.fonts.interfaceSemiBold, marginBottom: spacing.sm, marginTop: spacing.lg, letterSpacing: 1 },
  toolList: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  toolRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  toolIcon: { width: 38, height: 38, borderRadius: radius.md, backgroundColor: colors.surfaceElevated, alignItems: 'center', justifyContent: 'center' },
  toolTitle: { color: colors.textPrimary, fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.caption },
  toolSubtitle: { color: colors.textSecondary, fontSize: typeScale.micro, lineHeight: 16, marginTop: 3 },
  pressed: { backgroundColor: colors.surfaceElevated },
  disabled: { opacity: 0.42 },
  fontRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', padding: spacing.md, gap: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  fontButton: { minWidth: 44, minHeight: 44, borderRadius: radius.md, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border, justifyContent: 'center', alignItems: 'center' },
  fontText: { color: colors.brand, fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.body },
  metaText: {
    color: colors.textMuted,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.micro,
  },
});
