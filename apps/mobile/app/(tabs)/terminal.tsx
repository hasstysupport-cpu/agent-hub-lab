import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Card, Row, SectionTitle } from '../../src/components/ui';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { useSessionStore, type SessionRecord } from '../../src/services/session-store';
import { loadSessions, type SessionRow } from '../../src/services/data';
import { friendlyError } from '../../src/services/friendly-error';
import { elapsedSince } from '../../src/components/ui';

export default function TerminalTab() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { sessions } = useSessionStore();
  const [showHistory, setShowHistory] = useState(false);
  const [cloud, setCloud] = useState<SessionRow[] | null>(null);
  const [cloudError, setCloudError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        setCloud(await loadSessions());
        setCloudError('');
      } catch (e) {
        setCloud(null);
        setCloudError(friendlyError(e));
      }
    })();
  }, []);

  const live = sessions.filter((s) => s.phase !== 'closed' && s.phase !== 'expired');
  const closed = sessions.filter((s) => s.phase === 'closed' || s.phase === 'expired');

  const rows: SessionRecord[] = showHistory ? [...live, ...closed] : live;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.md }]}>
      <View style={{ paddingHorizontal: spacing.lg }}>
        <Text style={styles.title}>{t('nav_terminal')}</Text>
      </View>

      <View style={{ paddingHorizontal: spacing.lg }}>
        {rows.length === 0 ? (
          <Card style={{ marginTop: spacing.md }}>
            <Text style={styles.emptyBody}>{t('history_empty')}</Text>
          </Card>
        ) : (
          <Card style={{ paddingVertical: spacing.xs, marginTop: spacing.md }}>
            {rows.map((s) => (
              <Row
                key={s.sid}
                title={s.repo}
                subtitle={`${s.ref} · ${s.phase} · ${elapsedSince(s.createdAt)}`}
                right={
                  <Badge
                    tone={s.phase === 'active' ? 'success' : s.phase === 'closed' ? 'neutral' : 'warning'}
                    text={s.phase}
                  />
                }
                onPress={() => router.push(`/session-details/${s.sid}`)}
              />
            ))}
          </Card>
        )}

        <SectionTitle>{t('terminal_cloud_history')}</SectionTitle>
        <Card style={{ paddingVertical: spacing.xs }}>
          {cloud === null && cloudError ? (
            <Text style={styles.emptyBody}>{cloudError}</Text>
          ) : cloud === null ? (
            <Text style={styles.emptyBody}>{t('loading')}</Text>
          ) : cloud.length === 0 ? (
            <Text style={styles.emptyBody}>{t('terminal_cloud_empty')}</Text>
          ) : (
            cloud.slice(0, 20).map((r) => {
              const local = sessions.find((x) => x.sid === r.id);
              return (
                <Row
                  key={r.id}
                  title={`${r.agent_id} · ${r.branch}`}
                  subtitle={`${r.status} · ${new Date(r.created_at).toLocaleString()}`}
                  right={<Badge tone={r.status === 'running' ? 'success' : r.status === 'completed' ? 'neutral' : 'warning'} text={r.status} />}
                  onPress={local ? () => router.push(`/session-details/${r.id}`) : undefined}
                />
              );
            })
          )}
        </Card>

        <SectionTitle>{t('history_title')}</SectionTitle>
        <Card style={{ paddingVertical: spacing.xs }}>
          {closed.length === 0 ? (
            <Text style={styles.emptyBody}>{t('history_empty')}</Text>
          ) : (
            closed.slice(0, 10).map((s) => (
              <Row
                key={s.sid}
                title={s.repo}
                subtitle={`${s.ref} · ${s.phase}`}
                right={<Badge text={s.sid.slice(0, 6)} />}
                onPress={() => router.push(`/session-details/${s.sid}`)}
              />
            ))
          )}
        </Card>

        <SectionTitle>GitHub Actions</SectionTitle>
        <Card>
          <Text style={styles.emptyBody}>{t('changes_note')}</Text>
          <Text
            style={styles.link}
            onPress={() => Linking.openURL('https://github.com/hasstysupport-cpu/agent-hub-lab/actions').catch(() => undefined)}
          >
            agent-hub-lab runs ↗
          </Text>
        </Card>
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
  emptyBody: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    lineHeight: 19,
  },
  link: {
    color: colors.brand,
    fontFamily: theme.fonts.interfaceMedium,
    fontSize: typeScale.caption,
    marginTop: spacing.md,
  },
});
