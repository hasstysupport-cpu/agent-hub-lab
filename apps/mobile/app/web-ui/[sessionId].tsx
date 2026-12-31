/**
 * Session-scoped embedded web workspace (display C).
 * A real agent web UI is carried by the existing authenticated gateway.
 * No external browser, arbitrary address field, public runner port, or token URL.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Maximize2, Minimize2, RotateCw, ChevronLeft, ShieldCheck, Monitor } from 'lucide-react-native';
import RnWebView from 'react-native-webview';
import { Button, Badge, Card } from '../../src/components/ui';
import { SessionViewportBar } from '../../src/components/SessionViewportBar';
import { useI18n } from '../../src/i18n';
import { colors, radius, spacing, typeScale, theme } from '../../src/theme';
import { useSessionStore } from '../../src/services/session-store';
import { getGatewayUrl, getSessionCredential } from '../../src/services/secure-store';
import { classifyEmbeddedHttp, embeddedDisplayTarget, permitsEmbeddedNavigation, type EmbeddedDisplayTarget } from '../../src/services/embedded-display';

const WebViewAny = RnWebView as unknown as React.ComponentType<any>;
type LoadState = 'preparing' | 'loading' | 'live' | 'failed';
type Failure = 'closed' | 'missing' | 'invalid' | 'authorization' | 'waiting' | 'timeout' | 'http' | 'network';
type WebSource = { sid: string; target: EmbeddedDisplayTarget; token: string };

export default function WebUiScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();
  const sid = String(sessionId || '');
  const { isRTL: ar, t } = useI18n();
  const { getSession } = useSessionStore();
  const record = getSession(sid);
  const closed = record?.phase === 'closed' || record?.phase === 'expired';
  const webRef = useRef<any>(null);
  const [source, setSource] = useState<WebSource | null>(null);
  const [state, setState] = useState<LoadState>('preparing');
  const [failure, setFailure] = useState<Failure | null>(null);
  const [httpStatus, setHttpStatus] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState(0);
  const [canBack, setCanBack] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const failedRef = useRef(false);
  const mainUrlRef = useRef('');

  const fail = (reason: Failure, status = 0) => {
    failedRef.current = true;
    setFailure(reason);
    setHttpStatus(status);
    setState('failed');
  };

  useEffect(() => {
    let active = true;
    failedRef.current = false;
    setState('preparing');
    setSource(null);
    setFailure(null);
    setHttpStatus(0);
    setCanBack(false);
    setProgress(0);
    setBlocked(false);
    mainUrlRef.current = '';
    if (closed) {
      fail('closed');
      return () => { active = false; };
    }
    (async () => {
      try {
        const [gateway, token] = await Promise.all([getGatewayUrl(), getSessionCredential(sid)]);
        if (!active) return;
        const target = embeddedDisplayTarget(gateway, sid);
        // Refuse arbitrary runner-published URLs. Only our own session's
        // HTTPS gateway document receives this session credential.
        if (!target) { fail('invalid'); return; }
        if (!token || !token.trim()) { fail('missing'); return; }
        mainUrlRef.current = target.url;
        setSource({ sid, target, token });
        setState('loading');
      } catch {
        if (active) fail('missing');
      }
    })();
    return () => { active = false; };
  }, [sid, attempt, closed]);

  const reason = failure === 'closed' ? (ar ? 'الجلسة انتهت أو انتهت صلاحيتها.' : 'This session is closed or expired.')
    : failure === 'missing' ? (ar ? 'بيانات دخول الجلسة غير موجودة على الجهاز.' : 'The session credential is unavailable on this device.')
    : failure === 'invalid' ? (ar ? 'عنوان البوابة أو رقم الجلسة غير صالح. مطلوب HTTPS للعرض المدمج.' : 'The gateway or session ID is invalid. Embedded display requires HTTPS.')
    : failure === 'authorization' ? (ar ? 'صلاحية الدخول للجلسة انتهت أو الجلسة غير مصرح بها.' : 'Session authorization expired or was denied.')
    : failure === 'waiting' ? (ar ? 'الـRunner مش متصل أو الوكيل مش مشغّل واجهة ويب دلوقتي.' : 'The runner is disconnected or this agent has no live web interface.')
    : failure === 'timeout' ? (ar ? 'الـRunner ما ردش في الوقت المحدد.' : 'The runner did not respond in time.')
    : failure === 'http' ? `HTTP ${httpStatus}`
    : (ar ? 'تعذر تحميل العرض المدمج. اتأكد من الاتصال.' : 'The embedded workspace could not be loaded. Check the connection.');

  const statusText = state === 'live' ? (ar ? 'تم تحميل العرض' : 'View loaded')
    : state === 'failed' ? (ar ? 'غير متصل' : 'Unavailable')
    : (ar ? 'جاري الاتصال' : 'Connecting');

  // Keep the native source stable across progress, toolbar and viewport updates.
  const nativeSource = useMemo(() => source?.sid === sid
    ? { uri: source.target.url, headers: { Authorization: `Bearer ${source.token}` } }
    : null, [source, sid]);

  const allowed = (url: string) => {
    const ok = !!source && source.sid === sid && permitsEmbeddedNavigation(source.target, url);
    if (!ok) setBlocked(true);
    return ok;
  };

  const retry = () => {
    setSource(null);
    setState('preparing');
    setAttempt((value) => value + 1);
  };
  const label = (arText: string, enText: string) => ar ? arText : enText;

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {!fullscreen && (
        <>
          <View style={styles.header}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('back')} onPress={() => router.canGoBack() ? router.back() : router.replace(`/session-details/${sid}`)}
              style={styles.iconButton}>
              <ArrowLeft size={21} color={colors.textPrimary} />
            </Pressable>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title}>{label('مساحة العرض', 'Embedded workspace')}</Text>
              <Text style={styles.meta} numberOfLines={1}>{record ? `${record.repo} · ${record.ref}` : sid.slice(0, 8)}</Text>
            </View>
            <Badge text={statusText} tone={state === 'live' ? 'success' : state === 'failed' ? 'error' : 'warning'} />
          </View>
          <SessionViewportBar sid={sid} selected="web" />
        </>
      )}
      <View style={styles.toolbar}>
        <Pressable accessibilityRole="button" accessibilityLabel={label('رجوع داخل العرض', 'Back within view')} accessibilityState={{ disabled: !canBack }}
          disabled={!canBack} onPress={() => webRef.current?.goBack()} style={[styles.smallButton, !canBack && { opacity: 0.4 }]}>
          <ChevronLeft size={20} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.address}>
          <ShieldCheck size={15} color={colors.accent} />
          <Text numberOfLines={1} style={styles.addressText}>{source ? label('عرض الجلسة الموثّق', 'Authenticated session view') : label('واجهة الويب', 'Web IDE')}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={label('إعادة التحميل', 'Reload view')} onPress={retry} style={styles.smallButton}>
          <RotateCw size={19} color={colors.textPrimary} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={fullscreen ? label('إظهار الأدوات', 'Exit full screen') : label('ملء الشاشة', 'Full screen')} onPress={() => setFullscreen(v => !v)}
          style={styles.smallButton}>
          {fullscreen ? <Minimize2 size={19} color={colors.textPrimary} /> : <Maximize2 size={19} color={colors.textPrimary} />}
        </Pressable>
      </View>
      {!fullscreen && (
        <Text style={styles.note}>{label('اللمس والماوس ولوحة المفاتيح داخل الواجهة زي ما الوكيل بيدعمهم.', 'Touch, mouse and keyboard are handled by the embedded web UI where the agent supports them.')}</Text>
      )}
      {blocked && <Text accessibilityLiveRegion="polite" style={styles.warning}>{label('تم منع فتح رابط خارج مساحة الجلسة.', 'Navigation outside this session was blocked.')}</Text>}
      <View style={styles.viewport}>
        {source && nativeSource && !closed && state !== 'failed' ? (
          <WebViewAny key={`${sid}:${attempt}`} ref={webRef}
            source={nativeSource}
            style={{ flex: 1, backgroundColor: colors.bg }}
            originWhitelist={['*']}
            onShouldStartLoadWithRequest={(e: { url: string }) => allowed(e.url)}
            onOpenWindow={() => setBlocked(true)}
            setSupportMultipleWindows={true}
            javaScriptCanOpenWindowsAutomatically={false}
            allowFileAccess={false}
            allowFileAccessFromFileURLs={false}
            allowUniversalAccessFromFileURLs={false}
            mixedContentMode="never"
            sharedCookiesEnabled={false}
            thirdPartyCookiesEnabled={false}
            javaScriptEnabled
            domStorageEnabled
            setBuiltInZoomControls={true}
            setDisplayZoomControls={false}
            allowsBackForwardNavigationGestures
            onLoadStart={(e: { nativeEvent?: { url?: string } }) => {
              const url = e.nativeEvent?.url;
              if (url && !permitsEmbeddedNavigation(source.target, url)) { setBlocked(true); webRef.current?.stopLoading(); return; }
              if (url) mainUrlRef.current = url;
              failedRef.current = false; setState('loading'); setProgress(0);
            }}
            onLoadProgress={(e: { nativeEvent: { progress: number } }) => setProgress(e.nativeEvent.progress)}
            onLoad={(e: { nativeEvent: { url: string } }) => {
              if (!failedRef.current && permitsEmbeddedNavigation(source.target, e.nativeEvent.url)) setState('live');
            }}
            onNavigationStateChange={(e: { url: string; canGoBack: boolean }) => {
              if (e.url === 'about:blank') return; // internal WebView startup, not an allowed navigation
              if (permitsEmbeddedNavigation(source.target, e.url)) setCanBack(e.canGoBack);
              else { setBlocked(true); webRef.current?.stopLoading(); }
            }}
            onHttpError={(e: { nativeEvent?: { statusCode?: number; url?: string } }) => {
              const status = e.nativeEvent?.statusCode || 0;
              const classification = classifyEmbeddedHttp(status);
              const errorUrl = e.nativeEvent?.url;
              // Subresource failure should not claim the main document failed.
              if (classification && (!errorUrl || (errorUrl === mainUrlRef.current || errorUrl === source.target.url))) fail(classification, status);
              else if (classification && errorUrl && !permitsEmbeddedNavigation(source.target, errorUrl)) setBlocked(true);
            }}
            onError={() => fail('network')}
          />
        ) : null}
        {state === 'preparing' || state === 'loading' ? (
          <View style={[styles.progress, state === 'loading' && { width: `${Math.max(4, Math.round(progress * 100))}%` }]}>
            {state === 'preparing' ? <ActivityIndicator color={colors.brand} /> : null}
          </View>
        ) : null}
        {state === 'failed' ? (
          <View style={styles.empty}>
            <Card>
              <View style={styles.emptyIcon}><Monitor size={28} color={colors.accent} /></View>
              <Text style={styles.emptyTitle}>{label('واجهة الويب مش متاحة', 'No live web view')}</Text>
              <Text style={styles.reason}>{reason}</Text>
              {failure === 'waiting' && <Text style={styles.reason}>{label('لو الوكيل شغّال في الطرفية، استخدم Terminal بدل الويب.', 'If this agent runs in a terminal, switch to Terminal instead.')}</Text>}
              <Button title={label('حاول تاني', 'Retry connection')} onPress={retry} style={{ marginTop: spacing.md }} />
              <Button title={label('اختار عرض تاني', 'Choose another view')} variant="secondary" onPress={() => router.replace(`/display-mode/${sid}`)} style={{ marginTop: spacing.sm }} />
            </Card>
          </View>
        ) : state === 'preparing' ? (
          <View style={styles.prepare}><ActivityIndicator color={colors.brand} /><Text style={styles.reason}>{label('جاري تجهيز عرض الجلسة...', 'Preparing session view…')}</Text></View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  title: { fontFamily: theme.fonts.interfaceBold, fontSize: typeScale.h3, color: colors.textPrimary },
  meta: { fontFamily: theme.fonts.mono, fontSize: typeScale.micro, color: colors.textSecondary, marginTop: 2 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.surface },
  toolbar: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm, gap: spacing.xs, backgroundColor: colors.bgSecondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  smallButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.surface },
  address: { flex: 1, minWidth: 0, flexDirection: 'row', gap: spacing.xs, alignItems: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, height: 44, paddingHorizontal: spacing.sm },
  addressText: { flex: 1, color: colors.textSecondary, fontFamily: theme.fonts.interfaceMedium, fontSize: typeScale.micro },
  note: { fontFamily: theme.fonts.interface, fontSize: typeScale.micro, color: colors.textSecondary, padding: spacing.sm, lineHeight: 17 },
  warning: { fontFamily: theme.fonts.interface, fontSize: typeScale.caption, color: colors.warning, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  viewport: { flex: 1, backgroundColor: colors.bgSecondary, position: 'relative', overflow: 'hidden' },
  progress: { position: 'absolute', top: 0, height: 3, backgroundColor: colors.accent, zIndex: 2 },
  empty: { flex: 1, justifyContent: 'center', padding: spacing.lg },
  prepare: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: spacing.sm },
  emptyIcon: { alignSelf: 'center', backgroundColor: colors.surfaceElevated, padding: spacing.md, borderRadius: radius.lg, marginBottom: spacing.sm },
  emptyTitle: { color: colors.textPrimary, fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.h3, textAlign: 'center' },
  reason: { color: colors.textSecondary, fontFamily: theme.fonts.interface, fontSize: typeScale.body, lineHeight: 21, marginTop: spacing.sm, textAlign: 'center' },
});

