import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Button, Card, SectionTitle } from '../../src/components/ui';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { useSessionStore } from '../../src/services/session-store';
import {
  ensureConnection,
  getExistingConnection,
  removeConnectionListener,
} from '../../src/services/connection-manager';
import { sessionStatus, type GatewayEvent } from '../../src/services/gateway';
import { getGatewayUrl, getSessionCredential, getPat } from '../../src/services/secure-store';
import { getRepo } from '../../src/services/github';
import { workspaceCheckpoints } from '../../src/services/workspace-checkpoint';

interface GitStatus {
  branch: string;
  changed: number;
  files: string[];
  diff_stat?: string;
  diff?: string;
  review_id?: string | null;
  review_error?: string;
}

interface PushResult {
  ok: boolean;
  branch?: string;
  url?: string;
  changed?: number;
  commit_sha?: string;
  error?: string;
}

export default function Changes() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ sessionId?: string }>();
  const sid = params.sessionId || '';
  const { t, isRTL } = useI18n();
  const { getSession } = useSessionStore();
  const record = getSession(sid) ?? { repo: '', ref: '', createdAt: 0, phase: 'closed', sid };

  const [live, setLive] = useState(false);
  const [status, setStatus] = useState<GitStatus | null>(null);
  const [waitingStatus, setWaitingStatus] = useState(false);
  const [pushResult, setPushResult] = useState<PushResult | null>(null);
  const [pushing, setPushing] = useState(false);
  const [checkpointMessage, setCheckpointMessage] = useState('');
  // Only an acknowledgement of an explicit confirmation on this screen may
  // create an approved-push checkpoint. Replayed messages are not approvals.
  const approvedPush = useRef<{ sessionId: string; repo: string; ref: string } | null>(null);

  const requestStatus = useCallback(() => {
    const conn = getExistingConnection(sid);
    if (conn) {
      setWaitingStatus(true);
      conn.requestGitStatus();
      setTimeout(() => setWaitingStatus(false), 15_000);
    }
  }, [sid]);

  const onEvent = useCallback(
    (event: GatewayEvent) => {
      if (event.type === 'git_status') {
        setStatus(event.data as unknown as GitStatus);
        setWaitingStatus(false);
      }
      if (event.type === 'git_push_result') {
        const result = event.data as unknown as PushResult;
        setPushResult(result);
        setPushing(false);
        const reviewed = approvedPush.current;
        approvedPush.current = null;
        if (reviewed && result.ok) {
          workspaceCheckpoints.recordApprovedPush(reviewed, result).then(c => {
            setCheckpointMessage((isRTL ? 'حُفظ الاستكمال عند: ' : 'Verified resume checkpoint: ') + c.ref);
          }).catch(() => {
            setCheckpointMessage(isRTL
              ? 'الرفع تم، لكن لم نتحقق من نقطة الاستكمال. راجع GitHub.'
              : 'Push reported success, but the resume checkpoint was not verified. Check GitHub.');
          });
        }
        // refresh the workspace view after a push lands on the session branch
        setTimeout(requestStatus, 1200);
      }
      if (event.type === 'connection' && event.state === 'open') {
        setTimeout(requestStatus, 1200);
      }
    },
    [requestStatus, isRTL],
  );

  useEffect(() => {
    if (!sid) return;
    let disposed = false;
    (async () => {
      try {
        const gateway = await getGatewayUrl();
        const credential = await getSessionCredential(sid);
        if (!credential) return;
        const st = await sessionStatus(gateway, sid, credential);
        const phase = String((st as { phase?: string }).phase || '');
        if (disposed) return;
        if (phase && phase !== 'closed' && phase !== 'expired') {
          const conn = await ensureConnection(sid, onEvent);
          conn.connect();
          setLive(true);
          requestStatus();
        }
      } catch {
        // session expired / gateway unreachable → offline (artifact) mode
        if (!disposed) setLive(false);
      }
    })();
    return () => {
      disposed = true;
      removeConnectionListener(sid, onEvent);
    };
  }, [sid, onEvent, requestStatus]);

  const push = async () => {
    if (!record.repo || !status || !status.changed || !status.review_id || pushing) return;
    setCheckpointMessage('');
    // Managed checkpoint writes are private-only. Public repo choice is still
    // supported for launch/read, but this feature never publishes its workspace.
    // The runner independently enforces this boundary.
    try {
      const pat = await getPat();
      if (!pat) throw new Error('Sign in to GitHub first.');
      const repoInfo = await getRepo(pat, record.repo);
      if (repoInfo.private !== true || repoInfo.visibility !== 'private' ||
          repoInfo.full_name.toLowerCase() !== record.repo.toLowerCase()) {
        Alert.alert(isRTL ? 'المستودع عام' : 'Public repository', isRTL
          ? 'لن يحفظ التطبيق ملفات الجلسة في مستودع عام. يمكنك إدارة ملفاتك المنشورة بنفسك، أو اختيار مستودع خاص.'
          : 'Managed session checkpoints never publish workspace files to a public repository. Manage your published work yourself or choose a private repository.');
        return;
      }
    } catch {
      Alert.alert(isRTL ? 'تعذر التحقق' : 'Privacy not verified', isRTL
        ? 'لا يمكن التحقق من خصوصية المستودع، لن يُرسل شيء.'
        : 'Cannot verify repository privacy; nothing was sent.');
      return;
    }
    Alert.alert(t('changes_push_confirm_title'), isRTL
      ? 'راجع جميع الملفات والتغييرات أولاً. سيُرفع العمل إلى فرع جلسة مستقل داخل المستودع الخاص نفسه. لا تضمّن أسرارًا أو بيانات تسجيل الدخول.'
      : 'Review all changed files and the diff first. Work will be pushed to a dedicated session branch in this same private repository. Do not include secrets or sign-in data.', [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('changes_push'),
        style: 'default',
        onPress: () => {
          const conn = getExistingConnection(sid);
          if (!conn) return;
          approvedPush.current = { sessionId: sid, repo: record.repo, ref: record.ref };
          setPushing(true);
          conn.requestGitPush(undefined, status.review_id ?? undefined);
        },
      },
    ]);
  };

  const runUrl = record?.runId
    ? `https://github.com/${record.repo}/actions/runs/${record.runId}`
    : `https://github.com/${record.repo}/actions`;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + spacing.md, paddingHorizontal: spacing.lg },
      ]}
    >
      <Text style={styles.title}>{t('changes_title')}</Text>

      <Card>
        <View style={{ gap: 8 }}>
          <View style={styles.factRow}>
            <Text style={styles.factLabel}>{t('session_repo')}</Text>
            <Text style={styles.mono} numberOfLines={1}>
              {record?.repo || '—'}
            </Text>
          </View>
          <View style={styles.factRow}>
            <Text style={styles.factLabel}>{t('session_branch')}</Text>
            <Text style={styles.mono}>{record?.ref || '—'}</Text>
          </View>
          <View style={styles.factRow}>
            <Text style={styles.factLabel}>{t('session_phase')}</Text>
            {record ? <Badge tone={record.phase === 'active' ? 'success' : 'neutral'} text={record.phase} /> : null}
          </View>
        </View>
      </Card>

      {live ? (
        <>
          <SectionTitle>{t('changes_workspace')}</SectionTitle>
          <Card>
            <Text style={[styles.hint, { textAlign: isRTL ? 'right' : 'left' }]}>{t('changes_live_hint')}</Text>
            <View style={styles.actions}>
              <Button title={t('changes_refresh')} variant="secondary" onPress={requestStatus} disabled={waitingStatus} loading={waitingStatus} />
            </View>

            {status ? (
              status.changed > 0 ? (
                <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
                  <Text style={styles.factLabel}>
                    {t('changes_files')} · {status.branch}
                  </Text>
                  {status.files.map((f) => (
                    <Text key={f} selectable style={styles.fileLine}>
                      {f}
                    </Text>
                  ))}
                </View>
              ) : (
                <Text style={styles.none}>{t('changes_none')}</Text>
              )
            ) : waitingStatus ? (
              <Text style={styles.none}>{t('loading')}</Text>
            ) : (
              <Text style={styles.none}>{t('changes_runner_gone')}</Text>
            )}

            {status?.review_error ? <Text style={styles.hint}>{status.review_error}</Text> : null}
            {checkpointMessage ? <Text style={styles.hint}>{checkpointMessage}</Text> : null}
            {pushResult ? (
              <View style={styles.pushResult}>
                {pushResult.ok ? (
                  <>
                    <Badge tone="success" text={t('changes_push_ok', { branch: pushResult.branch || '' })} />
                    {pushResult.url ? (
                      <Button
                        title={t('open')}
                        variant="secondary"
                        onPress={() => Linking.openURL(pushResult.url!).catch(() => undefined)}
                        style={{ marginTop: spacing.sm }}
                      />
                    ) : null}
                  </>
                ) : (
                  <Text style={styles.pushError}>
                    {t('changes_push_failed')}: {pushResult.error || 'unknown error'}
                  </Text>
                )}
              </View>
            ) : null}

            <Button
              title={t('changes_push')}
              variant="primary"
              onPress={push}
              disabled={pushing || !status || status.changed === 0 || !status.review_id}
              loading={pushing}
              style={{ marginTop: spacing.md }}
            />
          </Card>

          {status && status.diff ? (
            <>
              <SectionTitle>{t('changes_diff')}</SectionTitle>
              <Card>
                {status.diff_stat ? (
                  <Text selectable style={styles.diffStat}>
                    {status.diff_stat}
                  </Text>
                ) : null}
                <Text selectable style={styles.diff}>
                  {status.diff}
                </Text>
              </Card>
            </>
          ) : null}
        </>
      ) : (
        <>
          <SectionTitle>{t('changes_title')}</SectionTitle>
          <Card>
            <Text style={[styles.hint, { textAlign: isRTL ? 'right' : 'left' }]}>{t('changes_note')}</Text>
            <Button
              title={t('changes_open_run')}
              variant="secondary"
              onPress={() => Linking.openURL(runUrl).catch(() => undefined)}
              style={{ marginTop: spacing.md }}
            />
          </Card>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: spacing.xxl },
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
  hint: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    lineHeight: 20,
  },
  actions: { marginTop: spacing.md },
  none: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    marginTop: spacing.md,
  },
  fileLine: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.mono,
    fontSize: typeScale.micro,
    lineHeight: 18,
  },
  diffStat: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.mono,
    fontSize: typeScale.micro,
    marginBottom: spacing.sm,
  },
  diff: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.mono,
    fontSize: typeScale.micro,
    lineHeight: 16,
  },
  pushResult: { marginTop: spacing.md },
  pushError: {
    color: colors.error,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    lineHeight: 18,
  },
});
