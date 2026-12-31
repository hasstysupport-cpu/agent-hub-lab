import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { setStringAsync } from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, TextField } from '../src/components/ui';
import { useI18n } from '../src/i18n';
import { colors, spacing, typeScale, theme } from '../src/theme';
import { createSession, GatewayError } from '../src/services/gateway';
import { dispatchWorkflow, AGENT_HUB_WORKFLOW_FILE } from '../src/services/github';
import { getPat, getGatewayUrl, saveSessionCredential } from '../src/services/secure-store';
import { useSessionStore } from '../src/services/session-store';
import { workspaceCheckpoints } from '../src/services/workspace-checkpoint';
import { buildReviewedResumePrompt } from '../src/services/workspace-checkpoint-core';

export default function TaskConfig() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ repo?: string; ref?: string; resumeSessionId?: string }>();
  const repo = decodeURIComponent(params.repo || '');
  // Private context is loaded from secure storage, never from a route payload.
  const resumeSessionId = typeof params.resumeSessionId === 'string' ? params.resumeSessionId : '';
  const ref = params.ref || 'main';
  const { t, isRTL } = useI18n();
  const { upsertSession, getSession } = useSessionStore();
  const [task, setTask] = useState('');
  const [resumeReady, setResumeReady] = useState(!resumeSessionId);
  const sourceSession = resumeSessionId ? getSession(resumeSessionId) : undefined;
  async function verifySource() {
    if (!resumeSessionId || !sourceSession) throw new Error('Saved session was not found on this device.');
    const ctx = await workspaceCheckpoints.verifyResume({ sessionId: resumeSessionId, repo: sourceSession.repo, ref: sourceSession.ref });
    if (!ctx || ctx.repo.toLowerCase() !== repo.toLowerCase() || ctx.ref !== ref)
      throw new Error('Checkpoint does not match the selected repository and branch.');
    return ctx;
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!resumeSessionId) return;
    let cancelled = false;
    setResumeReady(false);
    verifySource().then(ctx => {
      if (!cancelled) { setTask(buildReviewedResumePrompt(ctx)); setResumeReady(true); }
    }).catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, [resumeSessionId, sourceSession?.sid, sourceSession?.repo, sourceSession?.ref, repo, ref]);

  const launch = async () => {
    setBusy(true);
    setError('');
    try {
      const pat = await getPat();
      if (!pat) {
        router.replace('/login');
        return;
      }
      // The branch may have changed while the user reviewed the prompt.
      if (resumeSessionId) await verifySource();
      const gateway = await getGatewayUrl();

      // 1. Create the session at the gateway (PAT verified server-side).
      const session = await createSession(gateway, pat, repo, ref);
      await saveSessionCredential(session.session_id, session.client_token);

      // 2. Dispatch the Agent Hub runner workflow on the selected repo+ref.
      await dispatchWorkflow(pat, repo, AGENT_HUB_WORKFLOW_FILE, ref, {
        session_id: session.session_id,
        gateway_url: gateway,
        mode: 'codex',
      });

      // 3. Record it and move to the launch monitor.
      await upsertSession({
        sid: session.session_id,
        repo,
        ref,
        createdAt: Date.now(),
        phase: 'pending',
        // Resumed notes are prepared for explicit paste into the real terminal.
        // Do not auto-inject them into a provider login prompt or replay them.
        initialTask: resumeSessionId ? undefined : task.trim() || undefined,
      });
      router.replace({ pathname: `/launch/${session.session_id}` });
    } catch (e) {
      const msg =
        e instanceof GatewayError
          ? e.message
          : e instanceof Error && /Actions|dispatch|not found/i.test(e.message)
            ? t('launch_dispatch_error')
            : e instanceof Error
              ? e.message
              : String(e);
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.md }]}>
      <View style={{ paddingHorizontal: spacing.lg }}>
        <Text style={styles.title}>{t('task_title')}</Text>

        <Card>
          <View style={{ gap: 8 }}>
            <View style={styles.factRow}>
              <Text style={styles.factLabel}>{t('task_repository')}</Text>
              <Text style={styles.mono} numberOfLines={1}>
                {repo}
              </Text>
            </View>
            <View style={styles.factRow}>
              <Text style={styles.factLabel}>{t('task_branch')}</Text>
              <Text style={styles.mono}>{ref}</Text>
            </View>
            <View style={styles.factRow}>
              <Text style={styles.factLabel}>{t('task_agent')}</Text>
              <Text style={styles.mono}>Codex CLI</Text>
            </View>
            <View style={styles.factRow}>
              <Text style={styles.factLabel}>{t('task_environment')}</Text>
              <Text style={styles.muted}>{t('agent_env_value')}</Text>
            </View>
          </View>
        </Card>

        <View style={{ marginTop: spacing.lg }}>
          <TextField
            label={`${t('task_prompt_label')}`}
            value={task}
            onChangeText={setTask}
            placeholder={t('task_prompt_hint')}
            placeholderTextColor={colors.textMuted}
            multiline
            style={{ minHeight: 96, textAlignVertical: 'top' }}
          />
          <Text style={[styles.note, { textAlign: isRTL ? 'right' : 'left' }]}>{t('task_prompt_note')}</Text>
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {resumeSessionId ? <Text style={styles.note}>{isRTL
          ? 'راجع الملاحظة وانسخها ثم الصقها بنفسك بعد فتح الطرفية وتسجيل دخول الوكيل. تسجيل الدخول والعمليات القديمة لا تنتقل إلى المشغّل الجديد.'
          : 'Review and copy this context, then paste it yourself after opening the agent terminal and signing in. Old processes and provider sign-in do not transfer.'}</Text> : null}
        {resumeSessionId && resumeReady ? <Button title={isRTL ? 'نسخ السياق للاستكمال' : 'Copy reviewed continuation context'}
          variant="secondary" onPress={async () => {
            try {
              await verifySource();
              await setStringAsync(task);
              Alert.alert(isRTL ? 'تم النسخ' : 'Copied', isRTL ? 'الصق عند جاهزية الوكيل، وليس في شاشة تسجيل الدخول.' : 'Paste when the agent is ready, not in its sign-in prompt.');
            } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
          }} style={{ marginTop: spacing.sm }} /> : null}
        <Button title={t('task_launch')} onPress={launch} disabled={!resumeReady || busy} loading={busy} style={{ marginTop: spacing.xl }} />
        <Text style={styles.limitNote}>{t('task_limit_note')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingBottom: spacing.xxl },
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
  note: {
    color: colors.textMuted,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.micro,
    marginTop: spacing.sm,
    lineHeight: 15,
  },
  error: {
    color: colors.error,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    marginTop: spacing.lg,
    lineHeight: 18,
  },
  limitNote: {
    color: colors.textMuted,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.micro,
    textAlign: 'center',
    marginTop: spacing.md,
  },
});
