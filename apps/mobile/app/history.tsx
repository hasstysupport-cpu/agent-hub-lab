import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Card, EmptyState, Row, SectionTitle } from '../src/components/ui';
import { useI18n } from '../src/i18n';
import { colors, spacing, typeScale, theme } from '../src/theme';
import { useSessionStore } from '../src/services/session-store';

export default function History() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { sessions } = useSessionStore();
  const params = useLocalSearchParams<{ sessionId?: string }>();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: spacing.xxl, paddingHorizontal: spacing.lg }}
    >
      <Text style={styles.title}>{t('history_title')}</Text>
      {sessions.length === 0 ? (
        <EmptyState title={t('history_empty')} body={t('home_empty_body')} />
      ) : (
        <Card style={{ paddingVertical: spacing.xs }}>
          {sessions.map((s) => (
            <Row
              key={s.sid}
              title={s.repo}
              subtitle={`${s.ref} · ${s.phase}`}
              right={<Badge tone={s.phase === 'active' ? 'success' : 'neutral'} text={s.sid.slice(0, 6)} />}
              onPress={() => router.push(`/session-details/${s.sid}`)}
            />
          ))}
        </Card>
      )}
      <View style={{ height: params.sessionId ? 0 : 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.interfaceSemiBold,
    fontSize: typeScale.h2,
    marginBottom: spacing.md,
  },
});
