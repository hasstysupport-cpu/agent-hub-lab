import React from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ENVIRONMENT_CATALOG } from '@agenthub/catalog';
import {
  CatalogMark,
  Pill,
  RUNTIME_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  describeMarkSource,
  environmentAvailability,
  markUsageNote,
} from '../../../src/catalog/ui';
import { SectionTitle } from '../../../src/components/ui';
import { colors, fonts, radius, spacing, typeScale } from '../../../src/theme';

export default function CatalogEnvironmentDetail() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const item = ENVIRONMENT_CATALOG.find((entry) => entry.id === String(id ?? ''));
  const availability = item
    ? environmentAvailability(item)
    : { text: '', tone: 'neutral' as const, headline: '' };

  if (!item) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + spacing.lg }]}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.back}>Back</Text>
        </Pressable>
        <Text style={styles.missing}>No catalogue entry with that id.</Text>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.sm }]}>
      <Pressable onPress={() => router.back()} style={styles.backRow}>
        <Text style={styles.back}>Back</Text>
      </Pressable>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.head}>
          <CatalogMark logoId={item.logo.logoId} size={72} />
          <View style={styles.headText}>
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.provider}>
              {item.family}
              {item.version ? ` · ${item.version}` : ''}
            </Text>
            <View style={styles.pillRow}>
              <Pill text={STATUS_LABEL[item.status]} tone={STATUS_TONE[item.status]} />
              <Pill text={RUNTIME_LABEL[item.runtimeKind]} tone={item.available ? 'brand' : 'neutral'} />
            </View>
          </View>
        </View>

        <Text style={availability.tone === 'success' ? styles.hostedNote : styles.notHostedNote}>
          {availability.headline}
        </Text>

        <SectionTitle>Architectures</SectionTitle>
        <View style={styles.pillRow}>
          {item.architectures.map((arch) => (
            <Pill key={arch} text={arch} />
          ))}
        </View>

        {item.runnerLabels.length ? (
          <>
            <SectionTitle>Runner labels</SectionTitle>
            <View style={styles.pillRow}>
              {item.runnerLabels.map((label) => (
                <Pill key={label} text={label} />
              ))}
            </View>
          </>
        ) : null}

        {item.baseImage ? (
          <>
            <SectionTitle>Base image</SectionTitle>
            <Text style={styles.mono}>{item.baseImage}</Text>
          </>
        ) : null}

        <SectionTitle>Official site</SectionTitle>
        <Pressable
          onPress={() => Linking.openURL(item.officialWebsite).catch(() => {})}
          style={styles.linkRow}
          accessibilityRole="link"
        >
          <Text style={styles.linkUrl} numberOfLines={1}>
            {item.officialWebsite}
          </Text>
        </Pressable>

        {item.costNote ? (
          <>
            <SectionTitle>Cost</SectionTitle>
            <Text style={styles.listItem}>{item.costNote}</Text>
          </>
        ) : null}

        {item.limitations.length ? (
          <>
            <SectionTitle>Limits</SectionTitle>
            <View style={styles.list}>
              {item.limitations.map((line) => (
                <Text key={line} style={styles.listItem}>
                  · {line}
                </Text>
              ))}
            </View>
          </>
        ) : null}

        <SectionTitle>Mark source</SectionTitle>
        <Text style={styles.listItem}>
          {item.logo.logoId
            ? describeMarkSource(item.logo.logoId) || `${item.logo.sourceKind} — ${item.logo.sourceUrl}`
            : item.logo.usageNote ||
              'No brand asset could be sourced under the brand\'s own terms, so this card carries no logo.'}
        </Text>
        {item.logo.logoId && markUsageNote(item.logo.logoId) ? (
          <Text style={styles.usageNote}>{markUsageNote(item.logo.logoId)}</Text>
        ) : null}

        <SectionTitle>Sources</SectionTitle>
        <View style={styles.list}>
          {item.sources.map((source) => (
            <Text key={source} style={styles.sourceLine}>
              {source}
            </Text>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: spacing.lg },
  backRow: { paddingVertical: spacing.xs },
  back: { color: colors.brand, fontSize: typeScale.caption, fontFamily: fonts.interfaceMedium },
  body: { paddingBottom: spacing.xxl },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  headText: { flex: 1, gap: 4 },
  name: { color: colors.textPrimary, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.h2 },
  provider: { color: colors.textMuted, fontSize: typeScale.micro },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: spacing.sm },
  hostedNote: { color: colors.success, fontSize: typeScale.caption, lineHeight: 19, marginBottom: spacing.md },
  notHostedNote: { color: colors.warning, fontSize: typeScale.caption, lineHeight: 19, marginBottom: spacing.md },
  mono: {
    color: colors.textSecondary,
    fontSize: typeScale.micro,
    fontFamily: fonts.mono,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  linkRow: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  linkUrl: { color: colors.brand, fontSize: typeScale.caption },
  list: { gap: 6, marginBottom: spacing.sm },
  listItem: { color: colors.textSecondary, fontSize: typeScale.caption, lineHeight: 19 },
  sourceLine: { color: colors.textMuted, fontSize: typeScale.micro, lineHeight: 15 },
  usageNote: { color: colors.textMuted, fontSize: typeScale.micro, lineHeight: 16, marginTop: spacing.xs },
  missing: { color: colors.textMuted, fontSize: typeScale.body, marginTop: spacing.lg },
});
