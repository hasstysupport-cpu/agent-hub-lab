/**
 * Agents tab — the agent library, read from the database.
 *
 * The bundled registry is the fallback, not the source: when the identity bridge
 * cannot be reached the screen says so and labels what it is showing. A green
 * "available" badge only ever comes from a real row.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Button, Card, SectionTitle } from '../../src/components/ui';
import { useRouter } from 'expo-router';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { loadAgents, loadEnvironments, type AgentRow, type EnvironmentRow } from '../../src/services/data';
import { friendlyError } from '../../src/services/friendly-error';
import { AGENT_LIST } from '../../../../packages/agent-registry/src/index';

type Source = 'database' | 'registry';

export default function AgentsTab() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t, isRTL } = useI18n();
  const [agents, setAgents] = useState<AgentRow[]>([]);
  const [environments, setEnvironments] = useState<EnvironmentRow[]>([]);
  const [source, setSource] = useState<Source>('database');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [rows, envs] = await Promise.all([loadAgents(), loadEnvironments()]);
      setAgents(rows);
      setEnvironments(envs);
      setSource('database');
      setReason('');
    } catch (e) {
      // Fall back to what ships in the app, and say that is what happened.
      setAgents(AGENT_LIST.map((a) => ({ id: a.id, name: a.name, vendor: a.vendor })));
      setEnvironments([]);
      setSource('registry');
      // Keep the raw error for the curious but lead with something a person can act on.
      setReason(friendlyError(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: spacing.xxl, paddingHorizontal: spacing.lg }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            load(true);
          }}
          tintColor={colors.brand}
        />
      }
    >
      <Text style={[styles.title, { textAlign: isRTL ? 'right' : 'left' }]}>{t('nav_agents')}</Text>

      <View style={{ flexDirection: 'row', marginTop: spacing.xs }}>
        <Badge text={source === 'database' ? 'live from database' : 'bundled registry'} tone={source === 'database' ? 'success' : 'warning'} />
      </View>
      {source === 'registry' ? (
        <Text style={[styles.note, { textAlign: isRTL ? 'right' : 'left' }]}>
          This is the registry that ships with the app. {reason}
        </Text>
      ) : null}

      <SectionTitle>Catalogue</SectionTitle>
      <Card>
        <Text style={styles.note}>
          Every product and environment Agent Hub knows, with the brand's own mark, its official links, and
          what has actually been established about it.
        </Text>
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
          <Button title="Agents" variant="secondary" style={{ flex: 1 }} onPress={() => router.push('/catalog')} />
          <Button
            title="Environments"
            variant="secondary"
            style={{ flex: 1 }}
            onPress={() => router.push('/catalog/environments')}
          />
        </View>
      </Card>

      <SectionTitle>{t('agents_library')}</SectionTitle>
      {loading ? (
        <Card>
          <ActivityIndicator color={colors.brand} />
        </Card>
      ) : (
        agents.map((agent) => (
          <Card key={agent.id} style={{ marginBottom: spacing.sm }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.cardTitle}>{agent.name}</Text>
              <Badge text={agent.vendor} tone="neutral" />
            </View>
            <Text style={styles.cardId}>{agent.id}</Text>
          </Card>
        ))
      )}

      <SectionTitle>{t('agents_environments')}</SectionTitle>
      {environments.length === 0 ? (
        <Card>
          <Text style={styles.note}>
            No environment rows were returned. The registry knows three families, but the database is the only place an
            environment becomes selectable, so nothing is offered here.
          </Text>
        </Card>
      ) : (
        environments.map((env) => (
          <Card key={env.id} style={{ marginBottom: spacing.sm }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.cardTitle}>{env.name}</Text>
              <Badge text={env.family} tone="neutral" />
            </View>
            <Text style={styles.cardId}>{env.runtime_type}</Text>
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: theme.fonts.interfaceBold, fontSize: typeScale.h1, color: colors.textPrimary },
  note: { fontFamily: theme.fonts.interface, fontSize: typeScale.caption, color: colors.textSecondary, marginTop: spacing.xs, lineHeight: 18 },
  cardTitle: { fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.body, color: colors.textPrimary },
  cardId: { fontFamily: theme.fonts.mono, fontSize: typeScale.caption, color: colors.textSecondary, marginTop: 2 },
});
