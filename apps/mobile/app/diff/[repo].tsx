/**
 * Diff review — what a branch changes against its base (master prompt §4.2).
 *
 * Uses GitHub's own comparison, the same one a pull request shows, so the lines
 * on screen are the lines that would merge. A file whose patch GitHub truncates
 * says so rather than pretending the change is that small.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Button, Card, Row, SectionTitle } from '../../src/components/ui';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { getPat } from '../../src/services/secure-store';
import { compareBranches, listBranches, type Comparison } from '../../src/services/github';
import { friendlyError } from '../../src/services/friendly-error';

export default function DiffScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const params = useLocalSearchParams<{ repo?: string; base?: string; head?: string }>();
  const repo = decodeURIComponent(params.repo || '');
  const [base, setBase] = useState(params.base || 'main');
  const [head, setHead] = useState(params.head || '');
  const [branches, setBranches] = useState<string[]>([]);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const pat = await getPat();
        if (!pat) throw new Error('Sign in first.');
        const page = await listBranches(pat, repo);
        const names = page.items.map((b) => b.name);
        setBranches(names);
        // Default to the most recently interesting branch that is not the base.
        if (!head) {
          const other = names.find((n) => n !== base);
          setHead(other || base);
        }
      } catch (e) {
        setError(friendlyError(e));
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo]);

  const load = useCallback(async () => {
    if (!repo || !head) return;
    setLoading(true);
    setError('');
    try {
      const pat = await getPat();
      if (!pat) throw new Error('Sign in first.');
      setComparison(await compareBranches(pat, repo, base, head));
    } catch (e) {
      setComparison(null);
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [repo, base, head]);

  useEffect(() => {
    load();
  }, [load]);

  const totalAdd = comparison?.files.reduce((n, f) => n + f.additions, 0) ?? 0;
  const totalDel = comparison?.files.reduce((n, f) => n + f.deletions, 0) ?? 0;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: spacing.xxl, paddingHorizontal: spacing.lg }}
    >
      <Text style={styles.title}>{t('diff_title')}</Text>
      <Text style={styles.mono}>{`${base} → ${head || '…'}`}</Text>

      <SectionTitle>{t('diff_branch')}</SectionTitle>
      <Card style={{ paddingVertical: spacing.xs }}>
        {branches.map((b) => (
          <Row
            key={b}
            title={b}
            right={<Badge tone={head === b ? 'brand' : 'neutral'} text={head === b ? '●' : b === base ? 'base' : ''} />}
            onPress={() => setHead(b)}
          />
        ))}
      </Card>

      {loading ? (
        <Card style={{ marginTop: spacing.md }}>
          <ActivityIndicator color={colors.brand} />
        </Card>
      ) : error ? (
        <Card style={{ marginTop: spacing.md }}>
          <Text style={styles.note}>{error}</Text>
        </Card>
      ) : comparison ? (
        <>
          <View style={{ flexDirection: 'row', gap: spacing.xs, marginTop: spacing.md }}>
            <Badge text={`${comparison.files.length} ${t('diff_files')}`} tone="neutral" />
            <Badge text={`+${totalAdd}`} tone="success" />
            <Badge text={`-${totalDel}`} tone="error" />
          </View>

          {comparison.files.length === 0 ? (
            <Card style={{ marginTop: spacing.sm }}>
              <Text style={styles.note}>{t('diff_empty')}</Text>
            </Card>
          ) : (
            comparison.files.map((f) => (
              <Card key={f.filename} style={{ marginTop: spacing.sm }}>
                <Row
                  title={f.filename}
                  subtitle={`${f.status} · +${f.additions} -${f.deletions}`}
                  right={<Badge text={open === f.filename ? '−' : '+'} tone="neutral" />}
                  onPress={() => setOpen(open === f.filename ? null : f.filename)}
                />
                {open === f.filename ? (
                  f.patch ? (
                    <Text style={styles.diff}>{f.patch}</Text>
                  ) : (
                    <Text style={styles.note}>{t('diff_no_patch')}</Text>
                  )
                ) : null}
              </Card>
            ))
          )}

          <Button title={t('retry')} variant="ghost" onPress={load} style={{ marginTop: spacing.lg }} />
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: theme.fonts.interfaceBold, fontSize: typeScale.h1, color: colors.textPrimary },
  mono: { fontFamily: theme.fonts.mono, fontSize: typeScale.caption, color: colors.textSecondary, marginTop: 4 },
  note: { fontFamily: theme.fonts.interface, fontSize: typeScale.caption, color: colors.textSecondary, marginTop: spacing.xs, lineHeight: 18 },
  diff: { fontFamily: theme.fonts.mono, fontSize: 10.5, color: colors.textPrimary, lineHeight: 15, marginTop: spacing.sm },
});
