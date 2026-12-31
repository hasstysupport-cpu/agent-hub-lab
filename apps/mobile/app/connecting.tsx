import React, { useEffect, useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Cloud, CheckCircle2 } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StepList, Button, type StepItem } from '../src/components/ui';
import { explicitLaunchAgent, projectSetupRoute, loginForLaunch } from '../src/catalog/launch-intent';
import { useI18n } from '../src/i18n';
import { colors, spacing, typeScale, theme } from '../src/theme';
import { listRepos, GithubError } from '../src/services/github';
import { getPat } from '../src/services/secure-store';
import { getSavedWorkspace, workspaceRoute, WorkspaceSetupError } from '../src/services/workspace-profile';

export default function Connecting() {
  const router = useRouter();
  const params = useLocalSearchParams<{ login?: string; agentId?:string }>();
  const agentId=explicitLaunchAgent(params.agentId);
  const { t, isRTL } = useI18n();
  const [steps, setSteps] = useState<StepItem[]>([
    { label: t('step_validate'), state: 'active' },
    { label: t('step_profile'), state: 'pending' },
    { label: t('step_repos'), state: 'pending' },
    { label: t('step_workspace'), state: 'pending' },
  ]);
  const [error, setError] = useState('');
  const [retrying, setRetrying] = useState(false);

  const runFlow = async () => {
    setError('');
    setSteps([
      { label: t('step_validate'), state: 'active' },
      { label: t('step_profile'), state: 'pending' },
      { label: t('step_repos'), state: 'pending' },
      { label: t('step_workspace'), state: 'pending' },
    ]);
    const pat = await getPat();
    if (!pat) {
      if(agentId)router.replace(loginForLaunch(agentId));else router.replace('/welcome');
      return;
    }
    const mark = (index: number, state: StepItem['state']) =>
      setSteps((prev) => prev.map((s, i) => (i === index ? { ...s, state } : s)));

    try {
      // 1. token already validated at login; re-validate quickly via repo listing
      //    (a single authenticated call covering both profile and access checks).
      await listRepos(pat, { page: 1 });
      mark(0, 'done');
      mark(1, 'done');
      mark(2, 'done');
      mark(3, 'active');
      // Explicit catalogue-to-project intent resumes selection after sign-in.
      // Do not divert into provisioning or silently choose a different repository.
      if(agentId){mark(3,'done');router.replace(projectSetupRoute(agentId));return;}
      // Resolve the account-scoped saved workspace, without creating anything.
      // First sign-in asks for visibility/name; subsequent sign-ins reuse it.
      const profile = await getSavedWorkspace(pat);
      mark(3, 'done');
      router.replace(workspaceRoute(profile));
    } catch (e) {
      if (e instanceof WorkspaceSetupError) { router.replace('/repo-new'); return; }
      mark(0, 'error');
      const msg =
        e instanceof GithubError
          ? e.code === 'rate_limited'
            ? t('connect_rate_limited')
            : e.message
          : 'Connection failed';
      setError(msg);
    }
  };

  useEffect(() => {
    runFlow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const retry = async () => {
    setRetrying(true);
    await runFlow();
    setRetrying(false);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <View style={styles.container}>
        <View style={styles.heroIcon}><Cloud size={28} color={colors.brand}/></View>
        <Text style={styles.kicker}>GITHUB / VERIFICATION</Text>
        <Text style={styles.title}>{t('connect_title')}</Text>
        <Text style={styles.login}>{params.login ? t('connect_done', { login: params.login }) : ''}</Text>
        <View style={styles.card}>
          <View style={styles.progressHead}><CheckCircle2 size={16} color={colors.accent}/><Text style={styles.progressLabel}>{isRTL ? 'خطوات مكتملة' : 'Verified steps'}</Text><Text style={styles.progressCount}>{steps.filter(s => s.state === 'done').length}/{steps.length}</Text></View>
          <View style={styles.progressTrack}><View style={[styles.progressFill,{width: `${steps.filter(s => s.state === 'done').length / steps.length * 100}%`}]}/></View>
          <StepList steps={steps} />
        </View>
        {error ? (
          <>
            <Text style={styles.error}>{error}</Text>
            <Button title={t('retry')} onPress={retry} loading={retrying} variant="secondary" style={{ marginTop: spacing.lg }} />
          </>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  heroIcon: { width: 58, height: 58, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceElevated, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.lg },
  kicker: { color: colors.textMuted, fontFamily: theme.fonts.mono, fontSize: typeScale.micro, marginBottom: spacing.sm },
  progressHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  progressLabel: { color: colors.textSecondary, flex: 1, fontSize: typeScale.caption },
  progressCount: { color: colors.textPrimary, fontFamily: theme.fonts.monoMedium, fontSize: typeScale.caption },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: colors.bg, overflow: 'hidden', marginVertical: spacing.md },
  progressFill: { height: 4, borderRadius: 2, backgroundColor: colors.brand },
  container: { flex: 1, padding: spacing.xl },
  title: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.interfaceSemiBold,
    fontSize: typeScale.h2,
    marginBottom: spacing.md,
  },
  login: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    marginBottom: spacing.xl,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  error: {
    color: colors.error,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    marginTop: spacing.lg,
  },
});
