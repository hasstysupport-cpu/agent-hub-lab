import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Cloud, TerminalSquare } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, StepList, type StepItem } from '../../src/components/ui';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { getPat } from '../../src/services/secure-store';
import { listRuns, listJobsForRun, getRun, type WorkflowRun, type Job } from '../../src/services/github';
import { ensureConnection, disposeConnection, removeConnectionListener } from '../../src/services/connection-manager';
import type { GatewayEvent } from '../../src/services/gateway';
import { mobileAgentName } from '../../src/catalog/mobile-launch';
import { useSessionStore } from '../../src/services/session-store';

type LaunchState = {
  steps: StepItem[];
  runId: number | null;
  runUrl: string | null;
  error: string;
  phase: string;
};

export default function Launch() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ sessionId?: string }>();
  const sid = params.sessionId || '';
  const { t, isRTL } = useI18n();
  const { getSession, updateSession } = useSessionStore();
  const record = getSession(sid);
  const repo = record?.repo || '';
  const agentName = mobileAgentName(record?.agentId ?? 'codex');
  const createdAt = record?.createdAt || Date.now();

  const [steps, setSteps] = useState<StepItem[]>([
    { label: t('launch_preparing'), state: 'active' },
    { label: t('launch_dispatched'), state: 'pending' },
    { label: t('launch_queued'), state: 'pending' },
    { label: t('launch_starting'), state: 'pending' },
    { label: t('launch_checkout'), state: 'pending' },
    { label: isRTL ? `تثبيت ${agentName}` : `Installing ${agentName}`, state: 'pending' },
    { label: t('launch_bridge'), state: 'pending' },
    { label: t('launch_ready'), state: 'pending' },
  ]);
  useEffect(() => { setSteps(prev => prev.map((step,i) => i === 5 ? {...step,label: isRTL ? `تثبيت ${agentName}` : `Installing ${agentName}`} : step)); }, [agentName,isRTL]);
  const [error, setError] = useState('');
  const [run, setRun] = useState<WorkflowRun | null>(null);
  const runRef = useRef<WorkflowRun | null>(null);
  const phaseRef = useRef('pending');
  const navigatedRef = useRef(false);

  const mark = (index: number, state: StepItem['state']) =>
    setSteps((prev) => prev.map((s, i) => (i === index ? { ...s, state } : s)));
  const markUpTo = (index: number, state: Exclude<StepItem['state'], 'error'>) =>
    setSteps((prev) => prev.map((s, i) => (i <= index && i > 0 ? { ...s, state: 'done' } : i === index ? { ...s, state } : s)));

  const setPhase = (p: string) => {
    phaseRef.current = p;
  };

  // ---- watch the gateway session (runner attach, auth, agent start) ----
  useEffect(() => {
    if (!sid || !repo) return;
    let disposed = false;
    const onEvent = (event: GatewayEvent) => {
      if (disposed) return;
      if (event.type === 'status') setPhase(event.phase);
      if (event.type === 'runner_connected') {
        mark(0, 'done'); mark(1, 'done'); markUpTo(3, 'done');
        // Go straight to the terminal. Each selected agent signs in inside its own UI, so there is no
        // auth screen to wait on here.
        if (!navigatedRef.current) {
          navigatedRef.current = true;
          updateSession(sid, { phase: 'active' });
          router.replace({ pathname: `/terminal/${sid}` });
        }
      }
      if (event.type === 'agent_started') {
        setPhase('active');
      }
      if (event.type === 'session_error') setError(event.message);
    };
    (async () => {
      try {
        const conn = await ensureConnection(sid, onEvent);
        conn.connect();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      disposed = true;
      removeConnectionListener(sid, onEvent);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid, repo]);

  // ---- poll GitHub Actions for the run + job steps ----
  useEffect(() => {
    if (!sid || !repo) return;
    let stopped = false;
    const patPromise = getPat();

    const findRun = async (pat: string): Promise<WorkflowRun | null> => {
      const runs = await listRuns(pat, repo, { perPage: 12 });
      const mine = runs.filter(
        (r) => r.event === 'workflow_dispatch' && r.name === 'Agent Hub Codex Session' && r.head_branch === record?.ref && new Date(r.created_at).getTime() >= createdAt - 60_000,
      );
      return mine.length > 0 ? mine[0] : null;
    };

    const tick = async () => {
      try {
        const pat = await patPromise;
        if (!pat) return;
        if (stopped) return;
        let current = runRef.current;
        if (!current) {
          current = await findRun(pat);
          if (current) {
            runRef.current = current;
            setRun(current);
            mark(0, 'done');
            mark(1, 'done');
          }
        } else {
          const fresh = await getRun(pat, repo, current.id);
          if (stopped) return;
          runRef.current = fresh;
          setRun(fresh);
          current = fresh;
        }
        if (current && current.status !== 'queued') {
          mark(2, 'done');
          const jobs: Job[] = await listJobsForRun(pat, repo, current.id);
          if (stopped) return;
          const job = jobs[0];
          if (job && job.steps) {
            const done = (name: string) => job.steps.some((s) => s.name.startsWith(name) && s.status === 'completed' && s.conclusion === 'success');
            if (done('Set up Node')) mark(3, 'done');
            if (done('Check out selected')) mark(4, 'done');
            const installStep = job.steps.find((s) => s.name.startsWith('Install Codex') || s.name.startsWith('Install selected'));
            if (installStep) mark(5, installStep.status === 'completed' ? (installStep.conclusion === 'success' ? 'done' : 'error') : installStep.status === 'in_progress' ? 'active' : 'pending');
            const bridgeStep = job.steps.find((s) => s.name.startsWith('Run Agent Hub bridge'));
            if (bridgeStep) mark(6, bridgeStep.status === 'completed' ? (bridgeStep.conclusion === 'success' ? 'done' : 'error') : bridgeStep.status === 'in_progress' ? 'active' : 'pending');
          }
        }
        if (phaseRef.current === 'active' && !navigatedRef.current) {
          navigatedRef.current = true;
          updateSession(sid, { phase: 'active', runId: current?.id });
          router.replace({ pathname: `/terminal/${sid}` });
        }
        if (current?.status === 'completed' && phaseRef.current !== 'active' && !navigatedRef.current) {
          const failed = current.conclusion && current.conclusion !== 'success' && current.conclusion !== 'cancelled';
          if (failed) {
            setError(`${t('launch_failed')} — ${current.conclusion}`);
            mark(6, 'error');
          }
        }
      } catch (e) {
        // transient polling errors are non-fatal
      }
    };

    tick();
    const timer = setInterval(tick, 5000);
    return () => {
      stopped = true;
      clearInterval(timer);
      void stopped;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid, repo, createdAt]);

  const openTerminal = () => {
    if (!navigatedRef.current) {
      navigatedRef.current = true;
      router.replace({ pathname: `/terminal/${sid}` });
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.md }]}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl }}>
        <View style={styles.heading}><View style={styles.heroIcon}><Cloud size={27} color={colors.brand}/></View><View style={{flex:1}}><Text style={styles.kicker}>WORKSPACE / INSTALL</Text><Text style={styles.title}>{t('launch_preparing')}</Text></View></View>
        <Text style={styles.sub}>
          {repo} · {record?.ref} · {agentName}
        </Text>

        <Card style={{ marginTop: spacing.lg, borderTopColor: colors.brandDeep }}>
          <View style={styles.progressHead}><Text style={styles.progressLabel}>{isRTL ? 'التجهيز الفعلي' : 'Setup progress'}</Text><Text style={styles.progressCount}>{steps.filter(s => s.state === 'done').length}/{steps.length}</Text></View>
          <View style={styles.progressTrack}><View style={[styles.progressFill,{width:`${steps.filter(s=>s.state==='done').length/steps.length*100}%`}]}/></View>
          <StepList steps={steps} />
        </Card>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {run ? (
          <Card style={{ marginTop: spacing.lg }}>
            <View style={styles.factRow}>
              <Text style={styles.factLabel}>{t('session_run')}</Text>
              <Text style={styles.mono}>#{run.run_number} · {run.status}</Text>
            </View>
          </Card>
        ) : (
          <ActivityIndicator color={colors.brand} style={{ marginTop: spacing.lg }} />
        )}

        <Button
          title={t('launch_open_terminal')}
          icon={<TerminalSquare size={18} color={colors.textPrimary}/>}
          variant="secondary"
          onPress={openTerminal}
          style={{ marginTop: spacing.xl }}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroIcon: { width: 52, height: 52, borderRadius: 14, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  kicker: { color: colors.textMuted, fontFamily: theme.fonts.mono, fontSize: typeScale.micro, marginBottom: 4 },
  progressHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  progressLabel: { color: colors.textSecondary, fontSize: typeScale.caption },
  progressCount: { color: colors.textPrimary, fontFamily: theme.fonts.monoMedium, fontSize: typeScale.caption },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: colors.bg, overflow: 'hidden', marginVertical: spacing.md },
  progressFill: { height: 4, backgroundColor: colors.brand },
  screen: { flex: 1, backgroundColor: colors.bg, paddingBottom: spacing.xxl },
  title: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.interfaceSemiBold,
    fontSize: typeScale.h2,
  },
  sub: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    marginTop: 4,
  },
  factRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  factLabel: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interfaceMedium,
    fontSize: typeScale.caption,
  },
  mono: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.mono,
    fontSize: typeScale.caption,
  },
  error: {
    color: colors.error,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    marginTop: spacing.lg,
    lineHeight: 18,
  },
});
