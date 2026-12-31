/**
 * Conversation view — display mode B (master prompt §7).
 *
 * What it shows: the session's structured events, read from `session_events`.
 * What it does not show: ACP or app-server messages, because the runner does not
 * speak either yet. The runner streams the agent's PTY, so the app records the
 * events it actually sees (session start, agent start, sign-in, git, close) and
 * this screen reads them back as a timeline.
 *
 * The empty state says that in plain words rather than spinning: a session that
 * ran on another device, or before this build, has no rows here and no view.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Button, Card, EmptyState } from '../../src/components/ui';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { loadSessionEvents, type SessionEventRow } from '../../src/services/data';
import { toConversation, type ConversationItem } from '../../src/services/conversation';
import { friendlyError } from '../../src/services/friendly-error';
import { useSessionStore } from '../../src/services/session-store';

function clock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function tone(kind: ConversationItem['kind']): 'success' | 'warning' | 'error' | 'neutral' | 'brand' {
  if (kind === 'error') return 'error';
  if (kind === 'auth') return 'brand';
  if (kind === 'agent') return 'success';
  if (kind === 'git') return 'warning';
  return 'neutral';
}

export default function ConversationScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ sessionId?: string }>();
  const sid = String(params.sessionId || '');
  const { t } = useI18n();
  const { getSession } = useSessionStore();
  const record = getSession(sid);

  const [rows, setRows] = useState<SessionEventRow[] | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const events = await loadSessionEvents(sid);
      setRows(events);
    } catch (e) {
      setRows(null);
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [sid]);

  useEffect(() => {
    load();
  }, [load]);

  const items = rows ? toConversation(rows) : [];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: spacing.xxl, paddingHorizontal: spacing.lg }}
    >
      <Text style={styles.title}>{t('conversation_title')}</Text>
      <Text style={styles.mono}>{record ? `${record.repo} · ${record.ref}` : sid}</Text>
      <Text style={styles.note}>{t('conversation_note')}</Text>

      {loading ? (
        <Card style={{ marginTop: spacing.md }}>
          <ActivityIndicator color={colors.brand} />
        </Card>
      ) : error ? (
        <Card style={{ marginTop: spacing.md }}>
          <Text style={styles.note}>{error}</Text>
          <Button title={t('retry')} variant="ghost" onPress={load} style={{ marginTop: spacing.sm }} />
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          title={t('conversation_empty')}
          body={t('conversation_empty_note')}
          action={
            <Button
              title={t('mode_terminal')}
              variant="secondary"
              onPress={() => router.push(`/terminal/${sid}`)}
              style={{ marginTop: spacing.sm }}
            />
          }
        />
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: spacing.md }}>
            <Badge text={`${items.length} ${t('conversation_events')}`} tone="brand" />
          </View>
          {items.map((item) => (
            <Card key={item.key} style={{ marginTop: spacing.sm }}>
              <View style={styles.row}>
                <Text style={styles.time}>{clock(item.at)}</Text>
                <Text style={styles.label}>{t(item.labelKey)}</Text>
                {item.kind === 'other' ? <Badge text={item.rawType} tone={tone(item.kind)} /> : <Badge text={item.kind} tone={tone(item.kind)} />}
              </View>
              {item.detail ? <Text style={styles.detail}>{item.detail}</Text> : null}
            </Card>
          ))}
          <Button title={t('conversation_refresh')} variant="ghost" onPress={load} style={{ marginTop: spacing.md }} />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: theme.fonts.interfaceBold, fontSize: typeScale.h1, color: colors.textPrimary },
  mono: { fontFamily: theme.fonts.mono, fontSize: typeScale.caption, color: colors.textSecondary, marginTop: 4 },
  note: { fontFamily: theme.fonts.interface, fontSize: typeScale.caption, color: colors.textSecondary, marginTop: spacing.xs, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  time: { fontFamily: theme.fonts.mono, fontSize: typeScale.micro, color: colors.textMuted },
  label: { flex: 1, fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.body, color: colors.textPrimary },
  detail: { fontFamily: theme.fonts.mono, fontSize: typeScale.micro, color: colors.textSecondary, marginTop: 6 },
});
