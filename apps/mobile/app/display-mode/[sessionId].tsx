/** Select a real in-app surface for the same session. */
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, TerminalSquare, Monitor, List, MonitorOff, Activity, ChevronRight, LayoutGrid } from 'lucide-react-native';
import { Badge, Button, Card } from '../../src/components/ui';
import { useI18n } from '../../src/i18n';
import { colors, radius, spacing, typeScale, theme } from '../../src/theme';
import { useSessionStore } from '../../src/services/session-store';
import { setDisplayMode } from '../../src/services/data';
import { DISPLAY_MODES, displayMode, type DisplayMode, type DisplayModeSpec } from '../../src/services/display-modes';
import { validDisplaySessionId } from '../../src/services/embedded-display';
import { getGatewayUrl, getSessionCredential } from '../../src/services/secure-store';
import { requestDesktopCapability } from '../../src/services/desktop-capability';

const ICONS = {
  terminal: TerminalSquare, native: List, web: Monitor, 'remote-desktop': MonitorOff, headless: Activity,
} as const;

export default function DisplayModeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ sessionId?: string }>();
  const sid = String(params.sessionId || '');
  const { t, isRTL: ar } = useI18n();
  const { getSession, updateSession } = useSessionStore();
  const record = getSession(sid);
  const validSid = validDisplaySessionId(sid);
  const finished = record?.phase === 'closed' || record?.phase === 'expired';
  const [busy, setBusy] = useState<DisplayMode | null>(null);
  const switching = useRef(false);
  const [desktopReady, setDesktopReady] = useState<{sid:string; expiresAt:number; platform:string}|null>(null);
  const current = displayMode(record?.displayMode === 'remote-desktop' && (!desktopReady || desktopReady.sid !== sid || desktopReady.expiresAt <= Date.now() || finished) ? 'terminal' : record?.displayMode);
  // Probe once per session/phase. Retain only non-secret metadata (never the
  // viewer token). A missing, unauthorized, expired or old schema capability
  // hides Desktop; the regular terminal/web/native views remain unaffected.
  useEffect(() => {
    let active=true;
    let expiryTimer: ReturnType<typeof setTimeout>|undefined;
    setDesktopReady(null);
    if (validSid && !finished) void (async () => {
      try {
        const [gateway, token] = await Promise.all([getGatewayUrl(),getSessionCredential(sid)]);
        if (!token || !active) return;
        const result = await requestDesktopCapability(gateway,sid,token);
        if (!active || result.status !== 'ready' || result.sessionId !== sid || result.expiresAt <= Date.now()) return;
        setDesktopReady({sid,expiresAt:result.expiresAt,platform:result.hostPlatform});
        expiryTimer=setTimeout(() => { if(active) setDesktopReady(null); }, result.expiresAt-Date.now());
      } catch { /* no trusted graphical capability; existing modes remain */ }
    })();
    return () => { active=false; if(expiryTimer) clearTimeout(expiryTimer); };
  }, [sid, validSid, finished, record?.phase]);

  const label = (arText: string, enText: string) => ar ? arText : enText;

  const available = (spec: DisplayModeSpec) =>
    validSid && !!spec.route && spec.status !== 'unsupported' &&
    (!finished || (spec.id !== 'terminal' && spec.id !== 'web'));

  const choose = (spec: DisplayModeSpec) => {
    if (!available(spec) || switching.current || !spec.route) return;
    switching.current = true;
    setBusy(spec.id);
    updateSession(sid, { displayMode: spec.id }).catch(() => undefined);
    // The session's database may be offline; keep the in-app view usable and
    // the user's local selection. Switching a display must not launch a second job.
    setDisplayMode(sid, spec.id).catch(() => undefined);
    router.replace(spec.route(sid));
  };

  const description = (spec: DisplayModeSpec) => {
    if (spec.id === 'terminal') return label('شاشة الوكيل الأصلية ببث الطرفية الحقيقي. اكتب، اختار، واستخدم أدوات التحكم.', 'The agent’s original TUI over the live PTY. Type, select and use terminal controls.');
    if (spec.id === 'web') return label('واجهة IDE أو التطبيق الموثّقة داخل WebView، لو الـRunner مشغّل واجهة ويب. اللمس والماوس حسب دعم الواجهة.', 'An authenticated IDE or app web interface in WebView when the runner exposes one. Touch and mouse follow the web UI’s support.');
    if (spec.id === 'native') return label('سجل أحداث الجلسة الحقيقي بشكل منظم، مش بديل وهمي لواجهة الوكيل.', 'A structured timeline of real session events, not a simulated agent interface.');
    if (spec.id === 'remote-desktop') return label('يتطلب بث سطح مكتب رسومي من الـRunner وبروتوكول إدخال آمن. لا يوجد هذا الدعم حاليًا.', 'Requires a graphical desktop stream and authenticated input transport. This runner does not provide them yet.');
    return label('تابع الوظائف والخطوات والوقت بدون طرفية تفاعلية.', 'Inspect jobs, steps and timing without using an interactive terminal.');
  };

  const status = (spec: DisplayModeSpec) => {
    if (!available(spec)) return { text: t('mode_status_unsupported'), tone: 'neutral' as const };
    if (spec.id === 'web') return { text: label('تحقق عند الفتح', 'Check on open'), tone: 'warning' as const };
    return { text: label('واجهة حقيقية', 'Real view'), tone: 'brand' as const };
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.xl, paddingHorizontal: spacing.lg }}>
      <View style={[styles.header, ar && styles.rtl]}>
        <Pressable style={styles.button} accessibilityRole="button" accessibilityLabel={t('back')} onPress={() => router.canGoBack() ? router.back() : router.replace(`/session-details/${sid}`)}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.title, ar && styles.textRight]}>{label('شاشات مساحة العمل', 'Workspace displays')}</Text>
          <Text numberOfLines={1} style={[styles.mono, ar && styles.textRight]}>{record ? `${record.repo} · ${record.ref}` : sid.slice(0, 8)}</Text>
        </View>
      </View>

      <Card style={styles.hero}>
        <View style={[styles.currentRow, ar && styles.rtl]}>
          <View style={styles.heroIcon}><LayoutGrid size={23} color={colors.accent} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.kicker, ar && styles.textRight]}>{label('الجلسة نفسها • داخل التطبيق', 'SAME SESSION · IN APP')}</Text>
            <Text style={[styles.current, ar && styles.textRight]}>{t(current.labelKey)}</Text>
          </View>
        </View>
        <Text style={[styles.reason, ar && styles.textRight]}>{label('بدّل العرض من غير ما تبدأ Runner جديد. اختار الشاشة المناسبة للوكيل اللي شغّلته.', 'Switch display without starting another runner. Choose the surface appropriate to your running agent.')}</Text>
      </Card>
      <Card style={styles.modeCard}>
        <View style={[styles.modeHead, ar && styles.rtl]}>
          <View style={styles.modeIcon}><Monitor size={22} color={colors.accent}/></View>
          <View style={{flex:1,minWidth:0}}>
            <Text style={[styles.modeTitle, ar && styles.textRight]}>{label('Desktop Peer · تجريبي','Desktop Peer · experimental')}</Text>
            <Text style={[styles.kicker, ar && styles.textRight]}>{label('جهاز مصرح به فقط','AUTHORIZED HOST ONLY')}</Text>
          </View>
        </View>
        <Text style={[styles.reason, ar && styles.textRight]}>{label('اتصل بنافذة وكيل على جهاز تملكه باستخدام WebRTC وكود مشاهدة مؤقت؛ لا يستخدم مشغّل هذه الجلسة أو GitHub Actions.','Pair with an agent application window on your own authorized host over WebRTC. This does not use this session runner or GitHub Actions.')}</Text>
        <Button title={label('اتصال مستقل','Independent connection')} variant="secondary" onPress={()=>router.push('/desktop-peer')} style={{marginTop:spacing.sm}}/>
      </Card>
      <Card style={styles.modeCard}>
        <View style={[styles.modeHead, ar && styles.rtl]}>
          <View style={styles.modeIcon}><Monitor size={22} color={colors.accent}/></View>
          <View style={{flex:1,minWidth:0}}>
            <Text style={[styles.modeTitle, ar && styles.textRight]}>{label('Web Peer · تجريبي','Web Peer · experimental')}</Text>
            <Text style={[styles.kicker, ar && styles.textRight]}>{label('مضيف مصرح به فقط','AUTHORIZED HOST ONLY')}</Text>
          </View>
        </View>
        <Text style={[styles.reason, ar && styles.textRight]}>{label('عرض صفحة OpenCode الأصلية من مضيف مستقل مصرح به، باستخدام كود مشاهدة مؤقت. لا يعمل تلقائياً مع هذه الجلسة.','View the original OpenCode page from a separate authorized host using a short-lived viewer ticket. It does not automatically connect to this session.')}</Text>
        <Button title={label('اتصال ويب مستقل','Independent web connection')} variant="secondary" onPress={()=>router.push('/web-peer')} style={{marginTop:spacing.sm}}/>
      </Card>
      {!validSid && <Text style={styles.reason}>{label('رقم الجلسة غير صالح.', 'Invalid session ID.')}</Text>}
      {finished && <Text style={styles.reason}>{label('الجلسة انتهت. سجل الأحداث والمراقبة متاحين عند وجود بيانات.', 'This session has ended. Timeline and monitor can still show saved records.')}</Text>}

      {DISPLAY_MODES.map((spec) => {
        const selected = spec.id === current.id;
        const disabled = !available(spec);
        const Icon = ICONS[spec.id];
        const badge = status(spec);
        // Only a fresh authenticated capability can make Desktop appear.
        // Opening the view obtains a new capability independently.
        if (spec.id === 'remote-desktop') {
          if (!desktopReady || desktopReady.sid!==sid || desktopReady.expiresAt<=Date.now() || finished) return null;
          return (
            <Card key={spec.id} style={styles.modeCard}>
              <View style={[styles.modeHead, ar && styles.rtl]}>
                <View style={styles.modeIcon}><Monitor size={22} color={colors.accent} /></View>
                <View style={{flex:1,minWidth:0}}>
                  <Text style={[styles.modeTitle, ar && styles.textRight]}>{label('سطح المكتب','Desktop')}</Text>
                  <Text style={[styles.kicker, ar && styles.textRight]}>{desktopReady.platform}</Text>
                </View>
                <Badge text={label('مضيف موثق','Verified host')} tone="brand" />
              </View>
              <Text style={[styles.reason, ar && styles.textRight]}>{label('عرض رسومي موثق من الجهاز المصرح به. يتم التحقق من جديد قبل الاتصال.', 'An authenticated graphical display from an enrolled host. Verified again before connecting.')}</Text>
              <Button title={label('افتح سطح المكتب','Open Desktop')} variant="secondary" disabled={!validSid || finished || !!busy}
                onPress={()=>router.push(`/desktop/${sid}`)} style={{marginTop:spacing.sm}}/>
            </Card>
          );
        }
        return (
          <Pressable key={spec.id} onPress={() => choose(spec)} disabled={disabled || !!busy}
            accessibilityRole="button" accessibilityState={{ disabled: disabled || !!busy, selected }}
            accessibilityLabel={t(spec.labelKey)}
            style={({pressed}) => [styles.modeCard, selected && styles.selected, disabled && styles.disabled, pressed && styles.pressed]}>
            <View style={[styles.modeHead, ar && styles.rtl]}>
              <View style={styles.modeIcon}><Icon size={22} color={selected ? colors.accent : colors.textSecondary} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.modeTitle, ar && styles.textRight]}>{t(spec.labelKey)}</Text>
                <Text style={[styles.kicker, ar && styles.textRight]}>{label('عرض', 'MODE')} {spec.letter}</Text>
              </View>
              <Badge text={badge.text} tone={badge.tone} />
            </View>
            <Text style={[styles.reason, ar && styles.textRight]}>{description(spec)}</Text>
            {!disabled && <View style={[styles.openRow, ar && styles.rtl]}>
              <Text style={styles.openText}>{busy === spec.id ? t('loading') : label('افتح داخل التطبيق', 'Open in app')}</Text>
              <ChevronRight size={17} color={colors.brand} />
            </View>}
          </Pressable>
        );
      })}
      <Button title={t('back')} variant="ghost" style={{ marginTop: spacing.sm }}
        onPress={() => router.canGoBack() ? router.back() : router.replace(`/session-details/${sid}`)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', marginBottom: spacing.md },
  rtl: { flexDirection: 'row-reverse' },
  textRight: { textAlign: 'right' },
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.surface },
  title: { color: colors.textPrimary, fontFamily: theme.fonts.interfaceBold, fontSize: typeScale.h2 },
  mono: { color: colors.textMuted, fontFamily: theme.fonts.mono, fontSize: typeScale.micro, marginTop: 3 },
  hero: { backgroundColor: colors.surfaceElevated, borderColor: colors.brandDeep, marginBottom: spacing.md },
  currentRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroIcon: { backgroundColor: colors.bg, borderRadius: radius.md, padding: spacing.sm },
  current: { color: colors.textPrimary, fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.h3, marginTop: 3 },
  kicker: { color: colors.textMuted, fontFamily: theme.fonts.monoMedium, fontSize: typeScale.micro },
  reason: { color: colors.textSecondary, fontFamily: theme.fonts.interface, fontSize: typeScale.caption, lineHeight: 19, marginTop: spacing.sm },
  modeCard: { borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: spacing.sm },
  modeHead: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  modeIcon: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center', borderRadius: radius.md, backgroundColor: colors.bgSecondary },
  modeTitle: { color: colors.textPrimary, fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.body },
  selected: { borderColor: colors.accent, backgroundColor: colors.surfaceElevated },
  disabled: { borderColor: colors.border, opacity: 0.75 },
  pressed: { opacity: 0.74 },
  openRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, marginTop: spacing.sm, paddingTop: spacing.sm, minHeight: 36 },
  openText: { color: colors.brand, fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.caption },
});

