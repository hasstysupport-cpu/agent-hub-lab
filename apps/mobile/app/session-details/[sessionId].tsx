import React, { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { setStringAsync } from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Button, Card, Row, SectionTitle, TextField } from '../../src/components/ui';
import { workspaceCheckpoints } from '../../src/services/workspace-checkpoint';
import { buildReviewedResumePrompt, type WorkspaceCheckpoint } from '../../src/services/workspace-checkpoint-core';
import { displayMode } from '../../src/services/display-modes';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { useSessionStore } from '../../src/services/session-store';
import { elapsedSince } from '../../src/components/ui';
import { getPat } from '../../src/services/secure-store';
import { getRun, listJobsForRun } from '../../src/services/github';
import type { WorkflowRun } from '../../src/services/github';

export default function SessionDetails() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ sessionId?: string }>();
  const sid = params.sessionId || '';
  const { t, isRTL } = useI18n();
  const { getSession, updateSession } = useSessionStore();
  const record = getSession(sid);
  const [run, setRun] = useState<WorkflowRun | null>(null);
  const [now, setNow] = useState(Date.now());
  const [checkpoint, setCheckpoint] = useState<WorkspaceCheckpoint | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [checkpointError, setCheckpointError] = useState('');
  const scope = record ? { sessionId: sid, repo: record.repo, ref: record.ref } : null;

  useEffect(() => {
    let cancelled = false;
    setCheckpoint(null); setNote(''); setCheckpointError('');
    if (scope) workspaceCheckpoints.latest(scope).then(c => {
      if (!cancelled && c) { setCheckpoint(c); setNote(c.note); }
    }).catch(e => { if (!cancelled) setCheckpointError(String(e.message || e)); });
    return () => { cancelled = true; };
  }, [sid, record?.repo, record?.ref]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!record?.runId || !record) return;
    (async () => {
      const runId = record.runId;
      if (!runId) return;
      try {
        const pat = await getPat();
        if (!pat) return;
        const r = await getRun(pat, record.repo, runId);
        setRun(r);
        updateSession(sid, { phase: r.status === 'completed' ? 'closed' : 'active' });
      } catch {
        /* run may be gone */
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record?.runId, record?.repo]);

  if (!record) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + spacing.md }]}>
        <Text style={styles.muted}>{t('history_empty')}</Text>
      </View>
    );
  }

  const runUrl = run?.html_url || `https://github.com/${record.repo}/actions/runs/${record.runId || ''}`;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: spacing.xxl, paddingHorizontal: spacing.lg }}
    >
      <Text style={styles.title}>{t('session_details')}</Text>

      <Card>
        <View style={{ gap: 8 }}>
          <View style={styles.factRow}>
            <Text style={styles.factLabel}>{t('session_repo')}</Text>
            <Text style={styles.mono} numberOfLines={1}>
              {record.repo}
            </Text>
          </View>
          <View style={styles.factRow}>
            <Text style={styles.factLabel}>{t('session_branch')}</Text>
            <Text style={styles.mono}>{record.ref}</Text>
          </View>
          {record.runId ? (
            <View style={styles.factRow}>
              <Text style={styles.factLabel}>{t('session_run')}</Text>
              <Text style={styles.mono}>#{record.runId}</Text>
            </View>
          ) : null}
          <View style={styles.factRow}>
            <Text style={styles.factLabel}>{t('session_phase')}</Text>
            <Badge tone={record.phase === 'active' ? 'success' : record.phase === 'closed' ? 'neutral' : 'warning'} text={record.phase} />
          </View>
          <View style={styles.factRow}>
            <Text style={styles.factLabel}>{t('session_elapsed')}</Text>
            <Text style={styles.mono}>{elapsedSince(record.createdAt, now)}</Text>
          </View>
          <View style={styles.factRow}>
            <Text style={styles.factLabel}>{t('display_mode')}</Text>
            <Text style={styles.mono}>{`${displayMode(record.displayMode).letter} · ${t(displayMode(record.displayMode).labelKey)}`}</Text>
          </View>
        </View>
      </Card>

      <Button
        title={t('mode_select_title')}
        variant="secondary"
        onPress={() => router.push(`/display-mode/${sid}`)}
        style={{ marginTop: spacing.sm }}
      />

      <Button
        title={t('monitor_title')}
        variant="ghost"
        onPress={() => router.push(`/monitor/${sid}`)}
        style={{ marginTop: spacing.sm, backgroundColor: colors.surfaceElevated }}
      />

      <SectionTitle>{isRTL ? 'حفظ واستكمال مساحة العمل' : 'Workspace checkpoint'}</SectionTitle>
      <Card>
        <Text style={styles.muted}>{isRTL
          ? 'احفظ ملاحظة راجعتها بنفسك في التخزين الآمن الخاص بالجهاز. لا تُحفظ بيانات الطرفية أو تسجيل الدخول. الملفات غير المرفوعة لن تنتقل تلقائيًا.'
          : 'Save a reviewed context note in this device’s secure storage. Terminal output and sign-in data are never saved here. Unpushed files do not transfer automatically.'}</Text>
        {checkpoint ? (
          <>
            <Badge tone="success" text={isRTL ? 'تم التحقق من الفرع' : 'Verified branch checkpoint'} />
            <Text selectable style={styles.mono}>{checkpoint.ref}</Text>
            <Text selectable style={styles.mono}>{checkpoint.commitSha.slice(0, 12)}</Text>
            <Text style={styles.muted}>{new Date(checkpoint.savedAt).toLocaleString()}</Text>
          </>
        ) : null}
        <TextField
          label={isRTL ? 'ملاحظة خاصة راجعتها' : 'Private, reviewed context'}
          value={note}
          onChangeText={setNote}
          multiline
          style={{ minHeight: 90, textAlignVertical: 'top' }}
          placeholder={isRTL ? 'ما الذي تم؟ وما الخطوة التالية؟ بدون مفاتيح أو أكواد.' : 'What was done? What is next? No keys or access codes.'}
        />
        {checkpointError ? <Text style={styles.muted}>{checkpointError}</Text> : null}
        <Button
          title={isRTL ? 'حفظ الملاحظة والفرع الحالي' : 'Save reviewed context'}
          style={{ marginTop: spacing.sm }}
          loading={saving}
          disabled={!scope || saving}
          onPress={async () => {
            if (!scope) return;
            setSaving(true); setCheckpointError('');
            try { setCheckpoint(await workspaceCheckpoints.saveReviewedNote(scope, note)); }
            catch (e) { setCheckpointError(e instanceof Error ? e.message : String(e)); }
            finally { setSaving(false); }
          }}
        />
        {checkpoint && scope ? <Button
          title={isRTL ? 'نسخ السياق للاستكمال' : 'Copy verified continuation context'}
          variant="ghost" onPress={async () => {
            setCheckpointError('');
            try {
              const ctx = await workspaceCheckpoints.verifyResume(scope);
              if (!ctx) throw new Error('No verified checkpoint.');
              await setStringAsync(buildReviewedResumePrompt(ctx));
              Alert.alert(isRTL ? 'تم النسخ' : 'Copied', isRTL ? 'الصق عندما يصبح الوكيل جاهزًا.' : 'Paste only after the agent is ready.');
            } catch (e) { setCheckpointError(e instanceof Error ? e.message : String(e)); }
          }} /> : null}
        <Button
          title={t('resume_action')}
          style={{ marginTop: spacing.sm }}
          variant="secondary"
          disabled={saving || !scope || !checkpoint}
          onPress={async () => {
            if (!scope) return;
            setSaving(true); setCheckpointError('');
            try {
              const ctx = await workspaceCheckpoints.verifyResume(scope);
              if (!ctx) { Alert.alert(t('resume_title'), t('resume_none')); return; }
              // The note itself is never put in route params / deep-link state.
              router.push({ pathname: '/task-config', params: { repo: ctx.repo, ref: ctx.ref, resumeSessionId: sid, ...(record?.agentId ? { agentId: record.agentId } : {}) } });
            } catch (e) { setCheckpointError(e instanceof Error ? e.message : String(e)); }
            finally { setSaving(false); }
          }}
        />
      </Card>

      <SectionTitle>{t('terminal_title')}</SectionTitle>
      {record.phase === 'active' || record.phase === 'authenticating' ? (
        <Button title={t('launch_open_terminal')} onPress={() => router.push(`/terminal/${sid}`)} />
      ) : (
        <Text style={styles.muted}>{t('history_empty')}</Text>
      )}

      <SectionTitle>{t('session_view_run')}</SectionTitle>
      <Card>
        <Row
          title={run ? `${run.name} #${run.run_number}` : 'GitHub Actions run'}
          subtitle={run ? `${run.status}${run.conclusion ? ` · ${run.conclusion}` : ''}` : ''}
          right={<Badge text="↗" />}
          onPress={() => Linking.openURL(runUrl).catch(() => undefined)}
        />
      </Card>

      <SectionTitle>{t('session_view_changes')}</SectionTitle>
      <Button
        title={t('session_view_changes')}
        variant="secondary"
        onPress={() => router.push(`/changes/${sid}`)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: spacing.lg },
  title: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.interfaceSemiBold,
    fontSize: typeScale.h2,
    marginBottom: spacing.md,
  },
  factRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  factLabel: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interfaceMedium,
    fontSize: typeScale.caption,
  },
  mono: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.mono,
    fontSize: typeScale.caption,
    flexShrink: 1,
  },
  muted: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
  },
});
