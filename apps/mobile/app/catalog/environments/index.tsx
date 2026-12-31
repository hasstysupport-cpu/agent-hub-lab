import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Check, ChevronDown } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ENVIRONMENT_CATALOG,
  ENVIRONMENT_CATEGORIES,
  dispatchableEnvironments,
} from '@agenthub/catalog';
import type { EnvironmentCatalogItem, EnvironmentCategory } from '@agenthub/catalog';
import {
  CatalogMark,
  Pill,
  RUNTIME_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  environmentAvailability,
} from '../../../src/catalog/ui';
import { TextField } from '../../../src/components/ui';
import { useI18n } from '../../../src/i18n';
import { colors, fonts, radius, spacing, typeScale } from '../../../src/theme';

type Filter = EnvironmentCategory | 'dispatchable';

function labelFor(filter: Filter): string {
  if (filter === 'dispatchable') return 'Can run now';
  return ENVIRONMENT_CATEGORIES.find((entry) => entry.id === filter)?.label ?? filter;
}

export default function CatalogEnvironmentsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isRTL } = useI18n();
  const [filter, setFilter] = useState<Filter>('dispatchable');
  const [query, setQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);

  const items = useMemo<EnvironmentCatalogItem[]>(() => {
    const base =
      filter === 'dispatchable'
        ? dispatchableEnvironments()
        : ENVIRONMENT_CATALOG.filter((item) => item.category === filter);
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.family.toLowerCase().includes(q) ||
        item.provider.toLowerCase().includes(q),
    );
  }, [filter, query]);

  const chips: Filter[] = ['dispatchable', ...ENVIRONMENT_CATEGORIES.map((entry) => entry.id)];

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Environments</Text>
        <Text style={styles.subtitle}>
          {ENVIRONMENT_CATALOG.length} environments · {dispatchableEnvironments().length} can run a job
          today
        </Text>
      </View>

      <TextField
        placeholder="Search environment or provider"
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        style={{ marginTop: spacing.sm }}
      />

      <View style={styles.filterRow}>
        <Pressable
          onPress={() => setPickerOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Filter: ${labelFor(filter)}. Opens the category list.`}
          style={styles.filterControl}
        >
          <Text style={styles.filterText} numberOfLines={1}>
            {labelFor(filter)}
          </Text>
          <ChevronDown size={15} color={colors.textSecondary} />
        </Pressable>
        <Text style={styles.filterCount}>
          {items.length} of {ENVIRONMENT_CATALOG.length}
        </Text>
      </View>

      <Modal
        visible={pickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setPickerOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            <Text style={styles.sheetTitle}>Show</Text>
            <ScrollView style={{ maxHeight: 420 }}>
              {chips.map((id) => (
                <Pressable
                  key={id}
                  onPress={() => {
                    setFilter(id);
                    setPickerOpen(false);
                  }}
                  style={styles.sheetRow}
                >
                  <Text style={[styles.sheetRowText, filter === id && styles.sheetRowTextOn]}>
                    {labelFor(id)}
                  </Text>
                  {filter === id ? <Check size={16} color={colors.brand} /> : null}
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        {items.map((item) => {
          const availability = environmentAvailability(item);
          return (
          <Pressable
            key={item.id}
            onPress={() => router.push(`/catalog/environments/${item.id}`)}
            style={styles.row}
          >
            <View style={[styles.rowTop, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
              <CatalogMark logoId={item.logo.logoId} />
              <View style={styles.rowTitle}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.provider} numberOfLines={1}>
                  {item.family} · {item.provider}
                </Text>
              </View>
              <Pill text={RUNTIME_LABEL[item.runtimeKind]} tone={item.available ? 'brand' : 'neutral'} />
            </View>
            <View style={[styles.rowFoot, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
              <Pill text={STATUS_LABEL[item.status]} tone={STATUS_TONE[item.status]} />
              <Text
                style={[
                  availability.tone === 'success' ? styles.hosted : styles.notHosted,
                  { flexShrink: 1 },
                ]}
              >
                {availability.text}
              </Text>
            </View>
          </Pressable>
          );
        })}
        {items.length === 0 ? (
          <Text style={styles.empty}>Nothing in this category matches that search.</Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: spacing.lg },
  header: { gap: 2 },
  title: { color: colors.textPrimary, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.h1 },
  subtitle: { color: colors.textMuted, fontSize: typeScale.micro },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  filterControl: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexShrink: 1,
  },
  filterText: { color: colors.textPrimary, fontSize: typeScale.micro, fontFamily: fonts.interfaceMedium },
  filterCount: { color: colors.textMuted, fontSize: typeScale.micro },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(4,7,12,0.66)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.sm,
  },
  sheetTitle: {
    color: colors.textPrimary,
    fontFamily: fonts.interfaceSemiBold,
    fontSize: typeScale.h3,
    marginBottom: spacing.xs,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  sheetRowText: { color: colors.textSecondary, fontSize: typeScale.body },
  sheetRowTextOn: { color: colors.brand, fontFamily: fonts.interfaceSemiBold },
  list: { gap: 10, paddingTop: spacing.md, paddingBottom: spacing.xxl },
  row: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 8,
  },
  rowTop: { alignItems: 'center', gap: 10 },
  rowTitle: { flex: 1, gap: 2 },
  name: { color: colors.textPrimary, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.caption },
  provider: { color: colors.textMuted, fontSize: typeScale.micro },
  rowFoot: { alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  hosted: { color: colors.success, fontSize: typeScale.micro },
  notHosted: { color: colors.textMuted, fontSize: typeScale.micro, flexShrink: 1, textAlign: 'right' },
  empty: { color: colors.textMuted, fontSize: typeScale.caption, padding: spacing.lg },
});
