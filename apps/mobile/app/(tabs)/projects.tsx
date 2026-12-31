import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Button, EmptyState, Row } from '../../src/components/ui';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { listRepos, type Repo, type RepoPage } from '../../src/services/github';
import { explicitLaunchAgent, loginForLaunch, selectionParams } from '../../src/catalog/launch-intent';
import { mobileAgentName } from '../../src/catalog/mobile-launch';
import { getPat } from '../../src/services/secure-store';
import { relativeTime } from '../../src/components/ui';

export default function Projects() {
  const router = useRouter();
  const params = useLocalSearchParams<{ agentId?: string }>();
  const agentId = explicitLaunchAgent(params.agentId);
  const insets = useSafeAreaInsets();
  const { t, isRTL } = useI18n();
  const [repos, setRepos] = useState<Repo[]>([]);
  const [query, setQuery] = useState('');
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [needsAccount, setNeedsAccount] = useState(false);
  const requestTag=useRef(0);

  const load = useCallback(
    async (p: number, q: string, silent = false) => {
      const tag=++requestTag.current;
      if (!silent) setLoading(true);
      if(p===1)setNextPage(null);
      try {
        const pat = await getPat();
        if(tag!==requestTag.current)return;
        if (!pat) {
          // A cold first run lands here from the tab bar. Say what is missing and
          // offer the one action that fixes it, rather than bouncing silently.
          setNeedsAccount(true);setRepos([]);setError('');
          return;
        }
        setNeedsAccount(false);
        const result: RepoPage = await listRepos(pat, { page: p, query: q });
        if(tag!==requestTag.current)return;
        setRepos((prev) => (p === 1 ? result.items : [...prev, ...result.items]));
        setNextPage(result.nextPage);
        setError('');
      } catch (e) {
        if(tag===requestTag.current)setError(e instanceof Error ? e.message : 'Failed to load repositories');
      } finally {
        if(tag===requestTag.current){setLoading(false);setLoadingMore(false);}
      }
    },
    [],
  );

  useFocusEffect(useCallback(()=>{
    const timer=setTimeout(()=>void load(1,query),query?250:0);
    return ()=>{clearTimeout(timer);requestTag.current++;};
  },[load,query]));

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
          {agentId?<View style={styles.intent}><Text style={styles.intentText}>{isRTL?'ستبدأ إعداد':'Setting up'} {mobileAgentName(agentId)} · {isRTL?'اختار المستودع':'Choose repository'}</Text></View>:null}
          <View style={styles.searchBox}>
            <TextInput
              value={query}
              onChangeText={(v) => {
                setQuery(v);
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
            onPress={() => router.push({pathname: '/repo-new', params: selectionParams(agentId)})}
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
            action={<Button title={t('welcome_connect')} onPress={() => router.push(loginForLaunch(agentId))} />}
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
          onPress={() => router.push({pathname: '/repo/[repo]', params: {repo: encodeURIComponent(item.full_name), ...selectionParams(agentId)}})}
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
  intent:{padding:spacing.md,marginBottom:spacing.md,borderRadius:10,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface},
  intentText:{color:colors.brand,fontFamily:theme.fonts.interfaceSemiBold,fontSize:typeScale.caption},
  error: {
    color: colors.error,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    marginBottom: spacing.md,
  },
});
