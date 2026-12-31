/**
 * Session-scoped embedded web workspace (display C).
 * OpenCode's original Web UI uses a trusted native grant or an independently authenticated legacy preview.
 * No external browser, arbitrary address field, public runner port, or token URL.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Maximize2, Minimize2, RotateCw, ShieldCheck, Monitor } from 'lucide-react-native';
import {IsolatedPreview,nativePreviewSupported,requestIsolatedPreview,type NativeSource} from '../../src/services/isolated-web-preview';
import { Button, Badge, Card } from '../../src/components/ui';
import { SessionViewportBar } from '../../src/components/SessionViewportBar';
import { useI18n } from '../../src/i18n';
import { colors, radius, spacing, typeScale, theme } from '../../src/theme';
import { useSessionStore } from '../../src/services/session-store';
import { getGatewayUrl, getSessionCredential, getAccountScope, isAccountCurrent, subscribeAccountScope } from '../../src/services/secure-store';
import {requestNativeOpenCode} from '../../src/services/native-open-code-capability';
import {connectDisplay} from '../../src/services/display-connect-retry';
import { sessionWebAccess } from '../../src/services/display-modes';
import { classifyEmbeddedHttp } from '../../src/services/embedded-display';

type LoadState = 'preparing' | 'loading' | 'live' | 'failed';
type Failure = 'agent' | 'unsupported' | 'closed' | 'missing' | 'invalid' | 'response' | 'clock' | 'authorization' | 'waiting' | 'timeout' | 'http' | 'network';
type WebSource = NativeSource & {expiresAt:number;bootstrapExpiresAt?:number};

export default function WebUiScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();
  const sid = String(sessionId || '');
  const { isRTL: ar, t } = useI18n();
  const { getSession,hydrated } = useSessionStore();
  const record = getSession(sid);
  const webAccess=sessionWebAccess(record);
  const closed = record?.phase === 'closed' || record?.phase === 'expired';
  const [source, setSource] = useState<WebSource | null>(null);
  const [state, setState] = useState<LoadState>('preparing');
  const [failure, setFailure] = useState<Failure | null>(null);
  const [httpStatus, setHttpStatus] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const failedRef = useRef(false);

  const fail = (reason: Failure, status = 0) => {
    failedRef.current = true;
    setSource(null);
    setFailure(reason);
    setHttpStatus(status);
    setState('failed');
  };

  useEffect(() => {
    let active = true;
    const abort=new AbortController();
    let unsubscribe: (()=>void)|undefined;
    let expiryTimer:ReturnType<typeof setTimeout>|undefined;
    failedRef.current = false;
    setState('preparing');
    setSource(null);
    setFailure(null);
    setHttpStatus(0);
    setProgress(0);
    setBlocked(false);
    if(!hydrated)return ()=>{active=false;abort.abort();};
    if (closed) {
      fail('closed');
      return () => { active = false; };
    }
    if(webAccess==='unavailable'){fail('agent');return ()=>{active=false;abort.abort();};}
    (async () => {
      try {
        const scope=await getAccountScope();
        if(!active)return;
        if(!scope){fail('missing');return;}
        unsubscribe=subscribeAccountScope(next=>{if(!next||next.epoch!==scope.epoch||next.id!==scope.id){abort.abort();setSource(null);fail('authorization')}});
        const [gateway, token] = await Promise.all([getGatewayUrl(), getSessionCredential(sid)]);
        if (!active) return;
        if (!nativePreviewSupported() || !IsolatedPreview) { fail('unsupported'); return; }
        if (!token || !token.trim()) { fail('missing'); return; }
        const current={signal:abort.signal,isCurrent:()=>active&&isAccountCurrent(scope)};
        // Existing Web button, no extra screen. For OpenCode, the gateway is
        // the trusted enrollment issuer. Unknown legacy agent IDs can ask too;
        // the server must identify a real native OpenCode session.
        const direct=await connectDisplay({request:()=>requestNativeOpenCode(gateway,sid,scope.id,token,current),transient:new Set(['waiting','network','timeout']),...current});
        if(!direct||!current.isCurrent()||abort.signal.aborted)return;
        const result=direct.status==='absent'&&webAccess==='opencode'
          ? await connectDisplay({request:()=>requestIsolatedPreview(gateway,sid,token),transient:new Set(['waiting','network','timeout']),...current})
          : direct;
        if(!active||!result||!isAccountCurrent(scope))return;
        if(result.status!=='ready'){fail(result.status==='absent'?'waiting':result.status);return;}
        setSource({...result.source,expiresAt:result.expiresAt,...('bootstrapExpiresAt' in result?{bootstrapExpiresAt:result.bootstrapExpiresAt}:{})});
        expiryTimer=setTimeout(()=>{if(active)fail('authorization')},Math.max(0,result.expiresAt-Date.now()));
        setState('loading');
      } catch {
        if (active&&!abort.signal.aborted) fail('missing');
      }
    })();
    return () => { active = false;abort.abort();unsubscribe?.();if(expiryTimer)clearTimeout(expiryTimer); };
  }, [sid, attempt, closed, hydrated,webAccess]);

  // A pairing code is valid only for its short bootstrap, but after successful
  // authenticating it must not expire an otherwise authorized session lease.
  useEffect(()=>{
    if(!source?.bootstrapExpiresAt||state==='live'||state==='failed')return;
    const timer=setTimeout(()=>fail('authorization'),Math.max(0,source.bootstrapExpiresAt-Date.now()));
    return ()=>clearTimeout(timer);
  },[source,state]);

  const reason = failure === 'agent' ? (ar ? 'لا يوجد مسار ويب موثّق للوكيل المحدد في هذه الجلسة. استخدم الطرفية.' : 'This session’s selected agent has no verified Web route. Use Terminal.')
    : failure === 'closed' ? (ar ? 'الجلسة انتهت أو انتهت صلاحيتها.' : 'This session is closed or expired.')
    : failure === 'unsupported' ? (ar ? 'إصدار Android WebView لا يدعم عزل بيانات كل جلسة. الطرفية متاحة.' : 'This Android WebView does not support isolated session profiles. Terminal is available.')
    : failure === 'missing' ? (ar ? 'بيانات دخول الجلسة غير موجودة على الجهاز.' : 'The session credential is unavailable on this device.')
    : failure === 'invalid' ? (ar ? 'عنوان البوابة أو رقم الجلسة غير صالح. مطلوب HTTPS للعرض المدمج (W01).' : 'The gateway or session ID is invalid. Embedded display requires HTTPS (W01).')
    : failure === 'response' ? (ar ? 'رد بوابة الويب غير مطابق للإصدار المتوقع (W02). حدّث التطبيق أو أعد المحاولة.' : 'Unexpected web gateway response (W02). Update the app or try again.')
    : failure === 'clock' ? (ar ? 'تعذر تحديد صلاحية العرض (W03). تأكد من ضبط التاريخ والوقت تلقائيًا ثم حاول تاني.' : 'Could not determine preview expiry (W03). Enable automatic date and time and retry.')
    : failure === 'authorization' ? (ar ? 'صلاحية الدخول للجلسة انتهت أو الجلسة غير مصرح بها.' : 'Session authorization expired or was denied.')
    : failure === 'waiting' ? (webAccess==='legacy-discovery' ? (ar?'تعذر التحقق من أن هذه الجلسة القديمة تستخدم OpenCode لدى مضيف مصرح به. لا يمكن فتح رابط عشوائي.':'An authorized host could not verify this legacy session as OpenCode. No arbitrary link can be opened.') : (ar ? 'واجهة OpenCode Web غير متاحة لهذه الجلسة. الاتصال بالطرفية وحده لا يشغّل خادم الويب.' : 'OpenCode Web is unavailable for this session. A connected terminal alone does not start a web server.'))
    : failure === 'timeout' ? (ar ? 'الـRunner ما ردش في الوقت المحدد.' : 'The runner did not respond in time.')
    : failure === 'http' ? `HTTP ${httpStatus}`
    : (ar ? 'تعذر تحميل العرض المدمج. اتأكد من الاتصال.' : 'The embedded workspace could not be loaded. Check the connection.');

  const statusText = state === 'live' ? (ar ? 'تم تحميل العرض' : 'View loaded')
    : state === 'failed' ? (ar ? 'غير متصل' : 'Unavailable')
    : (ar ? 'جاري الاتصال' : 'Connecting');

  // Keep the native source stable across progress, toolbar and viewport updates.
  const nativeSource = useMemo(() => {
    if(source?.sid!==sid||source.expiresAt<=Date.now())return null;
    const {expiresAt,bootstrapExpiresAt,...native}=source;return native;
  },[source,sid]);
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
          <SessionViewportBar sid={sid} selected="web" compact />
        </>
      )}
      <View style={styles.toolbar}>
        <View style={styles.address}>
          <ShieldCheck size={15} color={colors.accent} />
          <Text numberOfLines={1} style={styles.addressText}>{source?.kind==='opencode-native' ? label('واجهة OpenCode الأصلية', 'Original OpenCode interface') : source ? label('عرض الجلسة الموثّق', 'Authenticated session view') : label('واجهة الويب', 'Web IDE')}</Text>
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
          IsolatedPreview ? <IsolatedPreview key={`${sid}:${attempt}`} source={nativeSource}
            style={StyleSheet.absoluteFill}
            onPreviewState={e=>{
              const v=e.nativeEvent;
              if(v.state==='blocked'){setBlocked(true);return;}
              if(v.state==='unsupported'){fail('unsupported');return;}
              if(v.state==='denied'){fail('authorization');return;}
              if(v.state==='networkError'){fail('network');return;}
              if(v.state==='httpError'){fail(classifyEmbeddedHttp(v.status)||'http',v.status);return;}
              if(v.state==='loading'&&!failedRef.current){setState(old=>old==='live'?'live':'loading');setProgress(v.progress/100);}
              if(v.state==='loaded'&&!failedRef.current)setState('live');
            }}/> : null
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
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: 3 },
  title: { fontFamily: theme.fonts.interfaceBold, fontSize: typeScale.h3, color: colors.textPrimary },
  meta: { fontFamily: theme.fonts.mono, fontSize: typeScale.micro, color: colors.textSecondary, marginTop: 2 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.surface },
  toolbar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, paddingVertical: 2, gap: spacing.xs, backgroundColor: colors.bgSecondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  smallButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.surface },
  address: { flex: 1, minWidth: 0, flexDirection: 'row', gap: spacing.xs, alignItems: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, height: 44, paddingHorizontal: spacing.sm },
  addressText: { flex: 1, color: colors.textSecondary, fontFamily: theme.fonts.interfaceMedium, fontSize: typeScale.micro },
  note: { fontFamily: theme.fonts.interface, fontSize: typeScale.micro, color: colors.textSecondary, paddingHorizontal: spacing.sm, paddingVertical: 2, lineHeight: 15 },
  warning: { fontFamily: theme.fonts.interface, fontSize: typeScale.caption, color: colors.warning, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  viewport: { flex: 1, minHeight: 0, minWidth: 0, backgroundColor: colors.bgSecondary, position: 'relative', overflow: 'hidden' },
  progress: { position: 'absolute', top: 0, height: 3, backgroundColor: colors.accent, zIndex: 2 },
  empty: { flex: 1, justifyContent: 'center', padding: spacing.lg },
  prepare: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: spacing.sm },
  emptyIcon: { alignSelf: 'center', backgroundColor: colors.surfaceElevated, padding: spacing.md, borderRadius: radius.lg, marginBottom: spacing.sm },
  emptyTitle: { color: colors.textPrimary, fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.h3, textAlign: 'center' },
  reason: { color: colors.textSecondary, fontFamily: theme.fonts.interface, fontSize: typeScale.body, lineHeight: 21, marginTop: spacing.sm, textAlign: 'center' },
});



