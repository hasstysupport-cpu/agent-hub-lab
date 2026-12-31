/**
 * Runner monitor — display mode E, the headless view (master prompt §4.2, §7).
 *
 * What the runner is doing, without a terminal: the workflow run, each job, each
 * step, how long each took, and a link to the raw log on GitHub. The log stream
 * itself is a zip from the Actions API, which this app does not unpack, so the
 * screen says that plainly instead of showing a spinner that never ends.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Button, Card, Row, SectionTitle } from '../../src/components/ui';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { getPat } from '../../src/services/secure-store';
import { friendlyError } from '../../src/services/friendly-error';
import { getRun, listJobsForRun, type Job, type WorkflowRun } from '../../src/services/github';
import { useSessionStore } from '../../src/services/session-store';

function tone(status: string, conclusion: string | null): 'success' | 'warning' | 'error' | 'neutral' {
  if (conclusion === 'success') return 'success';
  if (conclusion === 'failure' || conclusion === 'cancelled' || conclusion === 'timed_out') return 'error';
  if (status === 'in_progress' || status === 'queued') return 'warning';
  return 'neutral';
}

export default function MonitorScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const params = useLocalSearchParams<{ sessionId?: string }>();
  const sid = String(params.sessionId || '');
  const { getSession } = useSessionStore();
  const record = getSession(sid);

  const [run, setRun] = useState<WorkflowRun | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const pat = await getPat();
      if (!pat) throw new Error('sign in first');
      if (!record?.repo || !record?.runId) throw new Error('This session has no workflow run yet.');
      const [r, j] = await Promise.all([
        getRun(pat, record.repo, record.runId),
        listJobsForRun(pat, record.repo, record.runId),
      ]);
      setRun(r);
      setJobs(j);
    } catch (e) {
      setError(friendlyError(e));
      setRun(null);
      setJobs([]);
    } finally {
      setLoading(false);
    }
  }, [record?.repo, record?.runId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: spacing.xxl, paddingHorizontal: spacing.lg }}
    >
      <Text style={styles.title}>{t('monitor_title')}</Text>
      <Text style={styles.mono}>{record ? `${record.repo} · ${record.ref}` : sid}</Text>

      {loading ? (
        <Card style={{ marginTop: spacing.md }}>
          <ActivityIndicator color={colors.brand} />
        </Card>
      ) : error ? (
        <Card style={{ marginTop: spacing.md }}>
          <Text style={styles.note}>{error}</Text>
        </Card>
      ) : run ? (
        <>
          <Card style={{ marginTop: spacing.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.cardTitle}>{`run #${run.id}`}</Text>
              <Badge text={run.conclusion || run.status} tone={tone(run.status, run.conclusion)} />
            </View>
            <Text style={styles.note}>
              {`${run.status} · ${run.event} · ${new Date(run.created_at).toLocaleString()}`}
            </Text>
          </Card>

          <SectionTitle>{t('monitor_jobs')}</SectionTitle>
          {jobs.map((job) => (
            <Card key={job.id} style={{ marginTop: spacing.sm }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={styles.cardTitle}>{job.name}</Text>
                <Badge text={job.conclusion || job.status} tone={tone(job.status, job.conclusion)} />
              </View>
              {job.steps.map((step) => (
                <View key={`${job.id}-${step.number}`} style={styles.stepRow}>
                  <Text style={styles.stepName} numberOfLines={1}>
                    {step.name}
                  </Text>
                  <Text style={styles.stepState}>{step.conclusion || step.status}</Text>
                </View>
              ))}
            </Card>
          ))}

          <Button
            title={t('monitor_open_logs')}
            onPress={() => Linking.openURL(run.html_url).catch(() => undefined)}
            style={{ marginTop: spacing.lg }}
          />
          <Text style={styles.note}>{t('monitor_logs_note')}</Text>
          <Button title={t('retry')} variant="ghost" onPress={load} style={{ marginTop: spacing.sm }} />
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: theme.fonts.interfaceBold, fontSize: typeScale.h1, color: colors.textPrimary },
  mono: { fontFamily: theme.fonts.mono, fontSize: typeScale.caption, color: colors.textSecondary, marginTop: 4 },
  note: { fontFamily: theme.fonts.interface, fontSize: typeScale.caption, color: colors.textSecondary, marginTop: spacing.xs, lineHeight: 18 },
  cardTitle: { fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.body, color: colors.textPrimary },
  stepRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm, marginTop: 6 },
  stepName: { flex: 1, fontFamily: theme.fonts.interface, fontSize: 11.5, color: colors.textSecondary },
  stepState: { fontFamily: theme.fonts.mono, fontSize: 11, color: colors.textMuted },
});
