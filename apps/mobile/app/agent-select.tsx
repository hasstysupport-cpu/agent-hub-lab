import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, FolderGit2, TerminalSquare, BookOpen } from 'lucide-react-native';
import { Button } from '../src/components/ui';
import { EnvironmentMark } from '../src/components/mark';
import { ToolDirectory } from '../src/catalog/ToolDirectory';
import { launchableAgent, taskRouteFor } from '../src/catalog/readiness';
import { explicitLaunchAgent, projectSetupRoute } from '../src/catalog/launch-intent';
import { useI18n } from '../src/i18n';
import { colors, fonts, radius, spacing, typeScale } from '../src/theme';

function readRepo(value?: string) {
  if (typeof value !== 'string') return '';
  try { return decodeURIComponent(value || ''); } catch { return value || ''; }
}

export default function AgentSelect() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ repo?: string; ref?: string; agentId?: string }>();
  const repo = readRepo(params.repo);
  const ref = typeof params.ref === 'string' ? params.ref : '';
  const { t, isRTL } = useI18n();
  const launchableProject = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) && Boolean(ref.trim());
  const preferredId = explicitLaunchAgent(params.agentId);
  const preferred = preferredId ? launchableAgent(preferredId) : null;
  const route = preferred ? taskRouteFor(preferred, repo, ref) : null;
  const guideFor = (id: string) => router.push({ pathname: '/catalog/agents/[id]', params: { id, repo, ref } });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.body, { paddingTop: insets.top + spacing.sm, paddingBottom: Math.max(insets.bottom, spacing.xxl) }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={[styles.header, isRTL && styles.reverse]}>
        <Pressable onPress={() => router.back()} style={styles.back} accessibilityRole="button" accessibilityLabel={isRTL ? 'رجوع' : 'Back'}>
          <ChevronLeft size={23} color={colors.textPrimary} style={isRTL ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={[styles.eyebrow, isRTL && styles.rtl]}>{isRTL ? 'إعداد جلسة العمل' : 'WORKSPACE SETUP'}</Text>
          <Text style={[styles.title, isRTL && styles.rtl]}>{t('agent_title')}</Text>
        </View>
        <View style={styles.step}><Text style={styles.stepText}>02 / 03</Text></View>
      </View>
      <View style={styles.hero}>
        <View style={[styles.heroHeading, isRTL && styles.reverse]}>
          <View style={styles.heroIcon}><FolderGit2 size={25} color={colors.accent} /></View>
          <View style={styles.headerCopy}>
            <Text style={[styles.eyebrow, isRTL && styles.rtl]}>{isRTL ? 'المشروع المختار' : 'SELECTED PROJECT'}</Text>
            <Text style={[styles.repo, isRTL && styles.rtl]} numberOfLines={2}>{repo || (isRTL ? 'لم يتم اختيار مشروع' : 'No project selected')}</Text>
          </View>
        </View>
        {launchableProject ? <>
          <View style={[styles.detailRow, isRTL && styles.reverse]}><Text style={styles.label}>{t('task_branch')}</Text><Text style={styles.value}>{ref}</Text></View>
          <View style={[styles.detailRow, isRTL && styles.reverse]}><View style={styles.envLabel}><EnvironmentMark id="linux" /><Text style={styles.label}>{t('agent_env')}</Text></View><Text style={styles.value}>{t('agent_env_value')}</Text></View>
        </> : <Button title={isRTL ? 'اختر المشروع والفرع' : 'Choose project & branch'} onPress={() => router.push(projectSetupRoute(preferredId))} />}
        {launchableProject ? <Button title={isRTL ? 'غيّر المشروع والفرع' : 'Change project & branch'} variant="secondary" onPress={()=>router.push(projectSetupRoute(preferredId))}/> : null}
        {route ? <Button title={isRTL ? `متابعة باستخدام ${preferred?.name}` : `Continue with ${preferred?.name}`} onPress={() => router.push(route)} icon={<TerminalSquare size={18} color={colors.bg} />} /> : null}
        {preferred ? <Button title={isRTL ? 'دليل التثبيت والتشغيل' : 'Install & launch guide'} variant="secondary" onPress={() => guideFor(preferred.id)} icon={<BookOpen size={18} color={colors.brand}/>}/> : null}
        <View style={[styles.notice, isRTL && styles.reverse]}>
          <TerminalSquare size={17} color={colors.brand} />
          <Text style={[styles.noticeText, isRTL && styles.rtl]}>{isRTL ? 'اختر وكيلاً من المسارات المتصلة. التشغيل التجريبي يتطلب موافقتك، وتسجيل الدخول يتم داخل واجهة الوكيل.' : 'Choose a connected agent. Experimental launch requires your opt-in, and sign-in stays inside the original agent interface.'}</Text>
        </View>
      </View>
      <ToolDirectory isRTL={isRTL} onDetails={item => guideFor(item.id)} onLaunch={launchableProject ? item => { const selected = taskRouteFor(item, repo, ref); if (selected) router.push(selected); } : undefined} initialEvidence="all" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { direction: 'ltr', flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  rtl: { textAlign: 'right' },
  reverse: { flexDirection: 'row-reverse' },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  back: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.textPrimary, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.h1 },
  headerCopy: { flex: 1, minWidth: 0, gap: spacing.xs },
  eyebrow: { color: colors.accent, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.micro, letterSpacing: 0.7 },
  step: { backgroundColor: colors.surfaceElevated, borderColor: colors.border, borderWidth: 1, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.pill },
  stepText: { color: colors.textSecondary, fontFamily: fonts.mono, fontSize: typeScale.micro },
  hero: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.lg, borderColor: colors.brandDeep, borderWidth: 1, gap: spacing.md },
  heroHeading: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  heroIcon: { width: 49, height: 49, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgSecondary },
  repo: { color: colors.textPrimary, fontFamily: fonts.monoMedium, fontSize: typeScale.body, flexShrink: 1 },
  detailRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingTop: spacing.sm, borderTopColor: colors.border, borderTopWidth: 1 },
  envLabel: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexShrink: 1 },
  label: { color: colors.textMuted, fontFamily: fonts.interfaceMedium, fontSize: typeScale.caption },
  value: { color: colors.textSecondary, fontFamily: fonts.mono, fontSize: typeScale.caption, flexShrink: 1, textAlign: 'right' },
  notice: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, backgroundColor: colors.bgSecondary, borderRadius: radius.md, alignItems: 'flex-start' },
  noticeText: { color: colors.textSecondary, fontFamily: fonts.interface, fontSize: typeScale.caption, lineHeight: 18, flex: 1 },
});
