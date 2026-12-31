import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Button, Card, Row, SectionTitle } from '../../src/components/ui';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { getRepo, listBranches, listWorkflows, AGENT_HUB_WORKFLOW_FILE, type Repo } from '../../src/services/github';
import { getPat } from '../../src/services/secure-store';
import { relativeTime } from '../../src/components/ui';

export default function RepoDetails() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ repo?: string; agentId?: string }>();
  const repoName = decodeURIComponent(params.repo || '');
  const { t } = useI18n();
  const [pat, setPatValue] = useState<string>('');

  const [repo, setRepo] = useState<Repo | null>(null);
  const [branches, setBranches] = useState<string[]>([]);
  const [branchQuery, setBranchQuery] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('');
  const [workflowInstalled, setWorkflowInstalled] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const token = pat || (await getPat());
        if (!token) {
          setError('GitHub token missing');
          return;
        }
        const r = await getRepo(token, repoName);
        setRepo(r);
        setSelectedBranch((prev) => prev || r.default_branch);
        const b = await listBranches(token, repoName, { page: 1 });
        setBranches(b.items.map((x) => x.name));
        try {
          const wf = await listWorkflows(token, repoName);
          setWorkflowInstalled(wf.some((w) => w.path.endsWith(AGENT_HUB_WORKFLOW_FILE)));
        } catch {
          setWorkflowInstalled(false);
        }
        setError('');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load repository');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [repoName, pat],
  );

  useEffect(() => {
    getPat().then((v) => {
      if (v) setPatValue(v);
      load();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repoName]);

  const visibleBranches = branchQuery
    ? branches.filter((b) => b.toLowerCase().includes(branchQuery.toLowerCase()))
    : branches;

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
      <Text style={styles.title}>{repoName}</Text>

      {loading ? <ActivityIndicator color={colors.brand} style={{ marginVertical: spacing.lg }} /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {repo ? (
        <>
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Badge tone={repo.private ? 'warning' : 'brand'} text={repo.private ? t('projects_private') : t('projects_public')} />
              {repo.language ? <Text style={styles.muted}>{repo.language}</Text> : null}
            </View>
            <View style={{ marginTop: spacing.md, gap: 6 }}>
              <View style={styles.factRow}>
                <Text style={styles.factLabel}>{t('repo_default_branch')}</Text>
                <Text style={styles.mono}>{repo.default_branch}</Text>
              </View>
              <View style={styles.factRow}>
                <Text style={styles.factLabel}>{t('repo_updated')}</Text>
                <Text style={styles.muted}>{relativeTime(repo.updated_at)}</Text>
              </View>
            </View>
          </Card>

          <SectionTitle>{t('repo_workflows_found')}</SectionTitle>
          <Card>
            {workflowInstalled === null ? (
              <ActivityIndicator color={colors.brand} />
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                <Badge tone={workflowInstalled ? 'success' : 'warning'} text={workflowInstalled ? '✓' : '!'} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.muted}>{workflowInstalled ? t('repo_workflows_found') : t('repo_workflows_missing')}</Text>
                  {!workflowInstalled ? (
                    <Text style={{ color: colors.textSecondary, fontFamily: theme.fonts.interface, fontSize: typeScale.micro, marginTop: 4, lineHeight: 14 }}>
                      {t('repo_install_hint')}
                    </Text>
                  ) : null}
                </View>
              </View>
            )}
          </Card>

          <SectionTitle>{t('repo_select_branch')}</SectionTitle>
          <View style={styles.searchBox}>
            <TextInput
              value={branchQuery}
              onChangeText={setBranchQuery}
              placeholder={t('search')}
              placeholderTextColor={colors.textMuted}
              style={styles.searchInput}
            />
          </View>
          <Card style={{ paddingVertical: spacing.xs }}>
            {visibleBranches.map((b) => (
              <Row
                key={b}
                title={b}
                right={<Badge tone={selectedBranch === b ? 'brand' : 'neutral'} text={selectedBranch === b ? '●' : ''} />}
                onPress={() => setSelectedBranch(b)}
              />
            ))}
            {visibleBranches.length === 0 ? <Text style={styles.mutedCenter}>{t('none')}</Text> : null}
          </Card>

          <Button
            title={t('repo_continue')}
            disabled={!selectedBranch}
            onPress={() =>
              router.push({
                pathname: '/agent-select',
                params: { repo: repoName, ref: selectedBranch, ...(typeof params.agentId === 'string' ? { agentId: params.agentId } : {}) },
              })
            }
            style={{ marginTop: spacing.xl }}
          />

          <Button
            title={t('files_title')}
            variant="ghost"
            onPress={() =>
              router.push({ pathname: '/files/[repo]', params: { repo: encodeURIComponent(repoName), ref: selectedBranch } })
            }
            style={{ marginTop: spacing.sm, backgroundColor: colors.surfaceElevated }}
          />

          <Button
            title={t('diff_title')}
            variant="ghost"
            onPress={() =>
              router.push({ pathname: '/diff/[repo]', params: { repo: encodeURIComponent(repoName), base: selectedBranch } })
            }
            style={{ marginTop: spacing.sm, backgroundColor: colors.surfaceElevated }}
          />

          <Button
            title={t('repo_open_github')}
            variant="ghost"
            onPress={() => Linking.openURL(repo.html_url).catch(() => undefined)}
            style={{ marginTop: spacing.sm, backgroundColor: colors.surfaceElevated }}
          />
        </>
      ) : null}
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
  factRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  factLabel: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interfaceMedium,
    fontSize: typeScale.caption,
  },
  muted: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
  },
  mono: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.mono,
    fontSize: typeScale.caption,
  },
  mutedCenter: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    textAlign: 'center',
    marginVertical: spacing.md,
  },
  searchBox: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  searchInput: { minHeight: 44, color: colors.textPrimary, fontFamily: theme.fonts.interface, fontSize: typeScale.body },
  error: {
    color: colors.error,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    marginBottom: spacing.md,
  },
});
