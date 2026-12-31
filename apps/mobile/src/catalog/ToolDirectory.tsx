import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Search, ChevronRight, TerminalSquare, BookOpen } from 'lucide-react-native';
import { AGENT_CATALOG } from '@agenthub/catalog';
import type { AgentCatalogItem } from '@agenthub/catalog';
import { CatalogMark, Pill, SURFACE_LABEL } from './ui';
import { TextField } from '../components/ui';
import { colors, fonts, radius, spacing, typeScale } from '../theme';
import { agentReadiness, filterTools, type EvidenceFilter, type Readiness, type ToolFilter } from './readiness';
import { startupEvidenceFor } from './mobile-launch';
import { officialWorkspaceFor } from './launch-guide';
import { costAccessFor, costLabel, type CostKind } from './cost-access';

export function readinessText(verdict: Readiness, rtl: boolean): { label: string; detail: string; tone: 'success' | 'warning' | 'neutral' | 'brand' } {
  switch (verdict.reason) {
    case 'codex': return { label: rtl ? 'متاح هنا' : 'Ready here', detail: rtl ? 'طرفية Codex مجرّبة على Linux؛ يحتاج تسجيل دخول ChatGPT.' : 'Interactive Codex terminal proven on Linux; ChatGPT sign-in required.', tone: 'success' };
    case 'connected-experimental': { const proof = startupEvidenceFor(verdict.mode); return { label: rtl ? 'بدء مجرّب · تجريبي' : 'Startup tested · experimental', detail: proof ? `${proof.version} · ${rtl ? proof.ar : proof.en}` : (rtl ? 'مسار طرفية تجريبي؛ لا تحقق من تسجيل الدخول.' : 'Experimental terminal; sign-in not verified.'), tone: 'warning' }; }
    case 'verified-unwired': return { label: rtl ? 'سطح مجرّب' : 'Proven surface', detail: rtl ? `المجرّب: ${verdict.provenModes.join(', ')} • لا يوجد زر تشغيل مرتبط بعد.` : `Proven: ${verdict.provenModes.join(', ')}. No launch route wired here yet.`, tone: 'brand' };
    case 'needs-testing': return { label: rtl ? 'تجريبي' : 'Experimental', detail: rtl ? 'أوامر في السجل، لم تُثبت جلسة تشغيل كاملة هنا.' : 'Registry commands exist; a complete launch here is not proven.', tone: 'warning' };
    case 'retired': return { label: rtl ? 'قديم / غير متاح' : 'Retired / unavailable', detail: rtl ? 'للمرجع فقط، وليس للتشغيل.' : 'Reference only; not offered for launch.', tone: 'neutral' };
    case 'catalog-only': return { label: rtl ? 'غير مدعوم هنا' : 'Not supported here', detail: rtl ? 'مدرج في الدليل فقط؛ لا مسار تشغيل مرتبط.' : 'Catalog entry only; no connected execution adapter.', tone: 'neutral' };
    default: return { label: rtl ? 'غير مدعوم هنا' : 'Not supported here', detail: rtl ? 'لا يوجد مسار تثبيت وتشغيل موثوق لهذه البيئة.' : 'No trusted install-and-launch route for this environment.', tone: 'neutral' };
  }
}

export function CostBadge({kind, isRTL}: {kind: CostKind; isRTL: boolean}) {
  const tone = kind === 'free' ? 'success' : kind === 'open-source' ? 'brand' : kind === 'paid' ? 'warning' : 'neutral';
  return <Pill text={costLabel(kind, isRTL)} tone={tone} />;
}

const TOOL_CHIPS: { id: ToolFilter; en: string; ar: string }[] = [
  { id: 'all', en: 'All tools', ar: 'كل الأدوات' }, { id: 'cli', en: 'CLI / TUI', ar: 'طرفية CLI' },
  { id: 'ide', en: 'IDE / Editors', ar: 'IDE / محررات' }, { id: 'cloud', en: 'Cloud', ar: 'سحابي' },
  { id: 'other', en: 'Review / Platforms', ar: 'مراجعة / منصات' }, { id: 'legacy', en: 'Legacy', ar: 'قديم' },
];
const EVIDENCE_CHIPS: { id: EvidenceFilter; en: string; ar: string }[] = [
  { id: 'all', en: 'Any status', ar: 'كل الحالات' }, { id: 'ready', en: 'Launchable', ar: 'يمكن تشغيله' },
  { id: 'proven', en: 'Proven', ar: 'مجرّب' }, { id: 'experimental', en: 'Experimental', ar: 'تجريبي' },
  { id: 'unsupported', en: 'Not supported', ar: 'غير مدعوم' },
];

function Chip({ text, selected, onPress }: { text: string; selected: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.chip, selected && styles.chipSelected]}>
    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{text}</Text>
  </Pressable>;
}

export function ToolDirectory({ isRTL, onDetails, onLaunch, initialEvidence = 'all', launchContext = 'review-task' }: {
  isRTL: boolean;
  onDetails: (item: AgentCatalogItem) => void;
  /** Only emitted for a verified, locally wired route. Directory alone never starts a job. */
  onLaunch?: (item: AgentCatalogItem) => void;
  initialEvidence?: EvidenceFilter;
  launchContext?: 'choose-project' | 'review-task';
}) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<ToolFilter>('all');
  const [evidence, setEvidence] = useState<EvidenceFilter>(initialEvidence);
  const [freeOnly, setFreeOnly] = useState(false);
  const items = useMemo(() => filterTools(AGENT_CATALOG, kind, evidence, query).filter(item => !freeOnly || costAccessFor(item.id).kind === 'free'), [kind, evidence, query, freeOnly]);
  const ready = useMemo(() => AGENT_CATALOG.filter(item => agentReadiness(item).reason === 'codex').length, []);
  const experimentalLaunches = useMemo(() => AGENT_CATALOG.filter(item => agentReadiness(item).reason === 'connected-experimental').length, []);
  return (
    <View style={styles.container}>
      <View style={[styles.summary, isRTL && styles.rowRTL]}>
        <View style={styles.summaryIcon}><TerminalSquare size={20} color={colors.accent} /></View>
        <View style={styles.summaryText}>
          <Text style={[styles.summaryTitle, isRTL && styles.alignRTL]}>{isRTL ? 'دليل الأدوات والبيئات' : 'Agent & IDE directory'}</Text>
          <Text style={[styles.summaryNote, isRTL && styles.alignRTL]}>{AGENT_CATALOG.length} {isRTL ? 'منتج في الدليل' : 'catalog entries'} · {ready} {isRTL ? 'مجرّب' : 'verified'} · {experimentalLaunches} {isRTL ? 'تشغيل تجريبي' : 'experimental launch'}</Text>
        </View>
      </View>
      <View style={[styles.search, isRTL && styles.rowRTL]}>
        <Search size={18} color={colors.textMuted} />
        <View style={{ flex: 1 }}><TextField placeholder={isRTL ? 'ابحث عن الاسم أو المزود أو النوع' : 'Search tool, vendor or surface'} value={query} onChangeText={setQuery} autoCorrect={false} style={{ textAlign: isRTL ? 'right' : 'left' }} /></View>
      </View>
      <Text style={[styles.filterLabel, isRTL && styles.alignRTL]}>{isRTL ? 'نوع الأداة' : 'Tool surface'}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chipRow, isRTL && styles.rowRTL]} keyboardShouldPersistTaps="handled">
        {TOOL_CHIPS.map(chip => <Chip key={chip.id} text={isRTL ? chip.ar : chip.en} selected={kind === chip.id} onPress={() => setKind(chip.id)} />)}
      </ScrollView>
      <Text style={[styles.filterLabel, isRTL && styles.alignRTL]}>{isRTL ? 'حالة التحقق' : 'Verification'}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chipRow, isRTL && styles.rowRTL]} keyboardShouldPersistTaps="handled">
        {EVIDENCE_CHIPS.map(chip => <Chip key={chip.id} text={isRTL ? chip.ar : chip.en} selected={evidence === chip.id} onPress={() => setEvidence(chip.id)} />)}
      </ScrollView>
      <View style={[styles.costFilterRow, isRTL && styles.rowRTL]}><Text style={[styles.costFilterCopy, isRTL && styles.alignRTL]}>{isRTL ? 'تكلفة النماذج مستقلة عن التشغيل' : 'Provider cost is separate from launch readiness'}</Text><Chip text={isRTL ? 'مجاني فقط' : 'Free tier only'} selected={freeOnly} onPress={() => setFreeOnly(value => !value)} /></View>
      <Text style={[styles.summaryNote, isRTL && styles.alignRTL]}>{items.length} {isRTL ? 'نتيجة • فتح التفاصيل لا يشغّل جلسة' : 'results · Opening details does not start a session'}</Text>
      {items.map(item => {
        const verdict = agentReadiness(item);
        const state = readinessText(verdict, isRTL);
        const cost = costAccessFor(item.id);
        const workspace = officialWorkspaceFor(item);
        const direct = verdict.launchHere && !!onLaunch;
        const launchLabel = launchContext === 'choose-project' ? (isRTL ? 'التثبيت والتشغيل' : 'Set up & launch') : (isRTL ? 'راجع وشغّل' : 'Review & launch');
        return <View key={item.id} style={[styles.card, verdict.launchHere && styles.cardReady]}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${item.name}, ${state.label}, ${isRTL ? 'التفاصيل' : 'details'}`} onPress={() => onDetails(item)} style={({ pressed }) => [styles.cardBody, pressed && styles.pressed]}>
            <View style={[styles.row, isRTL && styles.rowRTL]}>
              <CatalogMark logoId={item.logo.logoId} size={48} />
              <View style={styles.nameBlock}>
                <Text style={[styles.name, isRTL && styles.alignRTL]} numberOfLines={2}>{item.name}</Text>
                <Text style={[styles.vendor, isRTL && styles.alignRTL]}>{item.vendor}</Text>
              </View>
              <View style={styles.chevron}><ChevronRight size={19} color={colors.textMuted} style={isRTL ? { transform: [{ rotate: '180deg' }] } : undefined} /></View>
            </View>
            <View style={[styles.pills, isRTL && styles.rowRTL]}><Pill text={state.label} tone={state.tone} /><CostBadge kind={cost.kind} isRTL={isRTL}/></View>
            <View style={[styles.pills, isRTL && styles.rowRTL]}>{item.surfaces.slice(0, 3).map(surface => <Pill key={surface} text={SURFACE_LABEL[surface] ?? surface} />)}</View>
            <Text style={[styles.desc, isRTL && styles.alignRTL]} numberOfLines={2}>{item.shortDescription}</Text>
            <Text style={[styles.detail, isRTL && styles.alignRTL]}>{state.detail}</Text>
          </Pressable>
          {direct ? <Pressable accessibilityRole="button" accessibilityLabel={`${item.name}, ${launchLabel}`} onPress={() => onLaunch?.(item)} style={({ pressed }) => [styles.launchButton, isRTL && styles.rowRTL, pressed && styles.pressed]}>
            <TerminalSquare size={19} color={colors.bg} /><View style={{flex:1,minWidth:0}}><Text style={[styles.launchText,isRTL&&styles.alignRTL]}>{launchLabel}</Text><Text style={[styles.launchSub,isRTL&&styles.alignRTL]}>{launchContext==='choose-project'?(isRTL?'اختار المشروع والفرع':'Choose project and branch'):(isRTL?'راجع ملف التشغيل والمهمة':'Review workflow and task')}</Text></View><ChevronRight size={17} color={colors.bg} style={isRTL ? { transform: [{ rotate: '180deg' }] } : undefined}/>
          </Pressable> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={`${item.name}, ${isRTL ? 'دليل التثبيت والتشغيل' : 'install and launch guide'}`} onPress={() => onDetails(item)} style={({ pressed }) => [styles.guideButton, verdict.launchHere && !direct && styles.guideReady, isRTL && styles.rowRTL, pressed && styles.pressed]}>
            <BookOpen size={18} color={verdict.launchHere&&!direct ? colors.bg : colors.brand} />
            <Text style={[styles.guideText, verdict.launchHere&&!direct && styles.guideReadyText]}>{verdict.launchHere ? (isRTL ? 'دليل التثبيت والتشغيل' : 'Install & launch guide') : workspace ? (isRTL ? 'دليل مساحة العمل الخارجية' : 'External workspace guide') : (isRTL ? 'الإعداد والتعليمات الرسمية' : 'Setup & official guide')}</Text>
            <ChevronRight size={17} color={verdict.launchHere&&!direct ? colors.bg : colors.textMuted} style={isRTL ? { transform: [{ rotate: '180deg' }] } : undefined} />
          </Pressable>
        </View>;
      })}
      {items.length === 0 ? <View style={styles.empty}><Text style={styles.summaryTitle}>{isRTL ? 'لا توجد نتائج' : 'No matches'}</Text><Text style={styles.summaryNote}>{isRTL ? 'جرّب بحثاً أو مرشحاً آخر.' : 'Try a different search or filter.'}</Text><Pressable accessibilityRole="button" onPress={() => { setKind('all'); setEvidence('all'); setQuery(''); setFreeOnly(false); }} style={styles.chip}><Text style={styles.chipText}>{isRTL ? 'مسح الفلاتر' : 'Clear filters'}</Text></Pressable></View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, direction: 'ltr' },
  alignRTL: { textAlign: 'right' },
  rowRTL: { flexDirection: 'row-reverse' },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, backgroundColor: colors.bgSecondary, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg },
  summaryIcon: { height: 40, width: 40, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceElevated, borderRadius: radius.md },
  summaryText: { flex: 1, gap: spacing.xs },
  summaryTitle: { color: colors.textPrimary, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.body },
  summaryNote: { color: colors.textSecondary, fontFamily: fonts.interface, fontSize: typeScale.caption, lineHeight: 18 },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, backgroundColor: colors.bgSecondary, borderRadius: radius.md },
  filterLabel: { color: colors.textMuted, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.micro, textTransform: 'uppercase', letterSpacing: 0.6 },
  costFilterRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  costFilterCopy: { flex: 1, color: colors.textMuted, fontFamily: fonts.interface, fontSize: typeScale.micro, lineHeight: 16 },
  chipRow: { gap: spacing.sm, alignItems: 'center', paddingBottom: spacing.xs },
  chip: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipSelected: { borderColor: colors.brand, backgroundColor: colors.surfaceElevated },
  chipText: { color: colors.textSecondary, fontFamily: fonts.interfaceMedium, fontSize: typeScale.caption },
  chipTextSelected: { color: colors.brand },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  cardReady: { borderColor: colors.brandDeep, backgroundColor: colors.surfaceElevated },
  cardBody: { gap: spacing.sm, padding: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  nameBlock: { flex: 1, gap: 3 },
  name: { color: colors.textPrimary, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.body },
  vendor: { color: colors.textMuted, fontFamily: fonts.interface, fontSize: typeScale.micro },
  chevron: { width: 22, alignItems: 'center' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  desc: { color: colors.textSecondary, fontFamily: fonts.interface, fontSize: typeScale.caption, lineHeight: 19 },
  detail: { color: colors.textMuted, fontFamily: fonts.interface, fontSize: typeScale.micro, lineHeight: 16 },
  guideButton: { marginHorizontal: spacing.md, marginBottom: spacing.md, minHeight: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bgSecondary, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, gap: spacing.sm },
  guideReady: { backgroundColor: colors.brand, borderColor: colors.brand },
  guideText: { flex: 1, color: colors.brand, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.caption },
  guideReadyText: { color: colors.bg },
  launchButton: { marginHorizontal: spacing.md, marginBottom: spacing.md, backgroundColor: colors.brand, borderRadius: radius.md, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  launchText: { color: colors.bg, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.body },
  launchSub: { color: colors.bg, fontFamily: fonts.interface, fontSize: typeScale.micro, opacity: 0.85, marginTop: 2 },
  pressed: { opacity: 0.72 },
  empty: { padding: spacing.xl, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, alignItems: 'center', gap: spacing.sm },
});
