import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Button, EmptyState, Row } from '../../src/components/ui';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { listRepos, type Repo, type RepoPage } from '../../src/services/github';
import { getPat } from '../../src/services/secure-store';
import { relativeTime } from '../../src/components/ui';

export default function Projects() {
  const router = useRouter();
  const { agentId } = useLocalSearchParams<{ agentId?: string }>();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const [repos, setRepos] = useState<Repo[]>([]);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [needsAccount, setNeedsAccount] = useState(false);

  const load = useCallback(
    async (p: number, q: string, silent = false) => {
      if (!silent) setLoading(true);
      try {
        const pat = await getPat();
        if (!pat) {
          // A cold first run lands here from the tab bar. Say what is missing and
          // offer the one action that fixes it, rather than bouncing silently.
          setNeedsAccount(true);
          return;
        }
        setNeedsAccount(false);
        const result: RepoPage = await listRepos(pat, { page: p, query: q });
        setRepos((prev) => (p === 1 ? result.items : [...prev, ...result.items]));
        setNextPage(result.nextPage);
        setPage(p);
        setError('');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load repositories');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [router],
  );

  useEffect(() => {
    load(1, '');
  }, [load]);

  const onEndReached = () => {
    if (nextPage && !loadingMore) {
      setLoadingMore(true);
      load(nextPage, query, true);
    }
  };

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: spacing.xxl, paddingHorizontal: spacing.lg }}
      data={repos}
      keyExtractor={(item) => String(item.id)}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load(1, query, true);
            setRefreshing(false);
          }}
          tintColor={colors.brand}
        />
      }
      onEndReached={onEndReached}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={
        <View>
          <Text style={styles.title}>{t('projects_title')}</Text>
          <View style={styles.searchBox}>
            <TextInput
              value={query}
              onChangeText={(v) => {
                setQuery(v);
                load(1, v, true);
              }}
              placeholder={t('projects_search')}
              placeholderTextColor={colors.textMuted}
              style={styles.searchInput}
              returnKeyType="search"
            />
          </View>
          <Button
            title={t('projects_new_repo')}
            variant="secondary"
            onPress={() => router.push({pathname: '/repo-new', params: typeof agentId === 'string' ? {agentId} : {}})}
            style={{ marginBottom: spacing.md }}
          />
          {loading ? <ActivityIndicator color={colors.brand} style={{ marginVertical: spacing.lg }} /> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </View>
      }
      ListEmptyComponent={
        loading ? undefined : needsAccount ? (
          <EmptyState
            title="No account connected yet"
            body="Your repositories come from GitHub. Connect an account and this list fills in."
            action={<Button title={t('welcome_connect')} onPress={() => router.push('/login')} />}
          />
        ) : (
          <EmptyState title={t('projects_empty')} body={t('home_empty_body')} />
        )
      }
      renderItem={({ item }) => (
        <Row
          title={item.full_name}
          subtitle={`${item.private ? t('projects_private') : t('projects_public')} · ${t('repo_default_branch')}: ${item.default_branch}${item.language ? ` · ${item.language}` : ''}`}
          right={<Badge text={relativeTime(item.updated_at)} />}
          onPress={() => router.push({pathname: '/repo/[repo]', params: {repo: encodeURIComponent(item.full_name), ...(typeof agentId === 'string' ? {agentId} : {})}})}
        />
      )}
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, opacity: 0.4 }} />}
    />
  );
}

const styles = StyleSheet.create({
  title: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.interfaceSemiBold,
    fontSize: typeScale.h2,
    marginBottom: spacing.md,
  },
  searchBox: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  searchInput: {
    minHeight: 44,
    color: colors.textPrimary,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.body,
  },
  error: {
    color: colors.error,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    marginBottom: spacing.md,
  },
});
