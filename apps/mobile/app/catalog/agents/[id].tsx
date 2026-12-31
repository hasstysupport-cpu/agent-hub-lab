import React from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AGENT_CATALOG } from '@agenthub/catalog';
import {
  CatalogMark,
  Pill,
  RUNTIME_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  SURFACE_LABEL,
  describeMarkSource,
  markUsageNote,
} from '../../../src/catalog/ui';
import { SectionTitle } from '../../../src/components/ui';
import { useI18n } from '../../../src/i18n';
import { agentReadiness } from '../../../src/catalog/readiness';
import { readinessText, CostBadge } from '../../../src/catalog/ToolDirectory';
import { costAccessFor } from '../../../src/catalog/cost-access';
import { colors, fonts, radius, spacing, typeScale } from '../../../src/theme';

function LinkRow({ label, url }: { label: string; url?: string }) {
  if (!url) return null;
  return (
    <Pressable
      onPress={() => Linking.openURL(url).catch(() => {})}
      style={styles.linkRow}
      accessibilityRole="link"
    >
      <Text style={styles.linkLabel}>{label}</Text>
      <Text style={styles.linkUrl} numberOfLines={1}>
        {url.replace(/^https?:\/\//, '').replace(/\/$/, '')}
      </Text>
    </Pressable>
  );
}

export default function CatalogAgentDetail() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isRTL } = useI18n();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const item = AGENT_CATALOG.find((entry) => entry.id === String(id ?? ''));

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

  const verdict = agentReadiness(item);
  const readiness = readinessText(verdict, isRTL);
  const cost = costAccessFor(item.id);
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
            <Text style={styles.vendor}>{item.vendor}</Text>
            <View style={styles.pillRow}>
              <Pill text={STATUS_LABEL[item.status]} tone={STATUS_TONE[item.status]} />
              <Pill text={item.category} />
            </View>
          </View>
        </View>

        <View style={styles.executionBox}>
          <Text style={styles.executionLabel}>{isRTL ? 'حالة التشغيل في Agent Hub' : 'Execution in Agent Hub'}</Text>
          <Pill text={readiness.label} tone={readiness.tone} />
          <Text style={styles.executionDetail}>{readiness.detail}</Text>
          {verdict.launchHere ? <Text style={styles.executionDetail}>{isRTL ? 'ابدأ من مشروع وفرع في شاشة اختيار الوكيل.' : 'Choose a repository and branch in the agent selector to continue with Codex.'}</Text> : null}
        </View>
        <View style={styles.executionBox}>
          <Text style={styles.executionLabel}>{isRTL ? 'الوصول والتكلفة' : 'Access & cost'}</Text>
          <CostBadge kind={cost.kind} isRTL={isRTL} />
          <Text style={styles.executionDetail}>{isRTL ? cost.detailAr : cost.detail}</Text>
          <Text style={styles.usageNote}>{isRTL ? 'سعر المزوّد ليس ضماناً للتشغيل في Agent Hub؛ الحصص والأهلية ورسوم GitHub قد تختلف.' : 'Provider pricing does not establish Agent Hub support. Quotas, account eligibility and GitHub compute costs may vary.'}</Text>
          {cost.checkedAt ? <Text style={styles.usageNote}>{isRTL ? 'آخر مراجعة:' : 'Checked:'} {cost.checkedAt}</Text> : null}
          {cost.sources.map((url, index) => <LinkRow key={url} label={`${isRTL ? 'المصدر الرسمي' : 'Official source'} ${index + 1}`} url={url} />)}
        </View>
        <Text style={styles.desc}>{item.shortDescription}</Text>

        <SectionTitle>Surfaces</SectionTitle>
        <View style={styles.pillRow}>
          {item.surfaces.map((surface) => (
            <Pill key={surface} text={SURFACE_LABEL[surface] ?? surface} />
          ))}
        </View>

        <SectionTitle>Runs on</SectionTitle>
        <View style={styles.pillRow}>
          {item.runtimes.map((runtime) => (
            <Pill key={runtime} text={RUNTIME_LABEL[runtime] ?? runtime} />
          ))}
        </View>

        <SectionTitle>Official links</SectionTitle>
        <View style={styles.linkBox}>
          <LinkRow label="Website" url={item.officialWebsite} />
          <LinkRow label="Docs" url={item.officialDocumentation} />
          <LinkRow label="Repository" url={item.officialRepository} />
        </View>

        {item.requiresAccount ? (
          <Text style={styles.note}>
            Vendor authentication may be required. Listing it here does not mean it can be launched.
          </Text>
        ) : null}

        {item.limitations.length > 0 ? (
          <>
            <SectionTitle>What it does not do</SectionTitle>
            <View style={styles.list}>
              {item.limitations.map((line) => (
                <Text key={line} style={styles.listItem}>
                  · {line}
                </Text>
              ))}
            </View>
          </>
        ) : null}

        {item.licensingNote ? (
          <>
            <SectionTitle>Licence</SectionTitle>
            <Text style={styles.listItem}>{item.licensingNote}</Text>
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
  executionBox: { backgroundColor: colors.surfaceElevated, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm, marginBottom: spacing.md },
  executionLabel: { color: colors.textPrimary, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.caption },
  executionDetail: { color: colors.textSecondary, fontSize: typeScale.caption, lineHeight: 19 },
  backRow: { paddingVertical: spacing.xs },
  back: { color: colors.brand, fontSize: typeScale.caption, fontFamily: fonts.interfaceMedium },
  body: { paddingBottom: spacing.xxl, gap: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  headText: { flex: 1, gap: 4 },
  name: { color: colors.textPrimary, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.h2 },
  vendor: { color: colors.textMuted, fontSize: typeScale.micro },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: spacing.sm },
  desc: { color: colors.textSecondary, fontSize: typeScale.body, lineHeight: 21, marginBottom: spacing.md },
  linkBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
  },
  linkRow: {
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 2,
  },
  linkLabel: { color: colors.textMuted, fontSize: typeScale.micro },
  linkUrl: { color: colors.brand, fontSize: typeScale.caption },
  note: { color: colors.warning, fontSize: typeScale.micro, marginTop: spacing.sm, lineHeight: 16 },
  list: { gap: 6, marginBottom: spacing.sm },
  listItem: { color: colors.textSecondary, fontSize: typeScale.caption, lineHeight: 19 },
  sourceLine: { color: colors.textMuted, fontSize: typeScale.micro, lineHeight: 15 },
  usageNote: { color: colors.textMuted, fontSize: typeScale.micro, lineHeight: 16, marginTop: spacing.xs },
  missing: { color: colors.textMuted, fontSize: typeScale.body, marginTop: spacing.lg },
});
