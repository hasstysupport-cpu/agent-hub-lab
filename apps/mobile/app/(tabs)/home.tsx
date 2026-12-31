import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, RefreshControl, ScrollView, Text, View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Bot, ChevronRight, Database, FolderGit2, TerminalSquare, Zap } from 'lucide-react-native';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, SectionTitle, Button, Badge, Row, EmptyState, relativeTime } from '../../src/components/ui';
import { useI18n } from '../../src/i18n';
import { colors, spacing, radius, typeScale, theme } from '../../src/theme';
import { getUser, getPat, getIdentity, getIdentityState } from '../../src/services/secure-store';
import type { StoredUser, StoredIdentity, IdentityState } from '../../src/services/secure-store';
import { listRepos, listRuns, type Repo, type WorkflowRun } from '../../src/services/github';
import { useSessionStore, type SessionRecord } from '../../src/services/session-store';

function LogoMark() {
  return (
    <View style={styles.logoBox}>
      <Text style={styles.logoGlyph}>⌘</Text>
    </View>
  );
}

export default function Home() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, isRTL } = useI18n();
  const { sessions } = useSessionStore();
  const [me, setMe] = useState<StoredUser | null>(null);
  const [identity, setIdentity] = useState<StoredIdentity | null>(null);
  const [identityState, setIdentityState] = useState<IdentityState | null>(null);
  const [repos, setRepos] = useState<Repo[]>([]);
  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const pat = await getPat();
      const user = await getUser();
      setMe(user);
      setIdentity(await getIdentity());
      setIdentityState(await getIdentityState());
      // No account yet is a normal first-run state, not a load in progress.
      if (!pat) {
        setRepos([]);
        setRuns([]);
        return;
      }
      try {
        const page = await listRepos(pat, { page: 1 });
        setRepos(page.items.slice(0, 3));
        if (page.items[0]) {
          try {
            const rr = await listRuns(pat, page.items[0].full_name, { perPage: 3 });
            setRuns(rr);
          } catch {
            setRuns([]);
          }
        }
      } catch {
        setRepos([]);
        setRuns([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const activeCount = sessions.filter((s) => s.phase !== 'closed').length;
  const activeSessions = sessions.filter((s) => s.phase !== 'closed').slice(0, 3);
  const quickActions = [
    { title: isRTL ? 'المشاريع' : 'Projects', subtitle: isRTL ? 'GitHub والفروع' : 'GitHub and branches', icon: FolderGit2, path: '/(tabs)/projects' },
    { title: isRTL ? 'مكتبة الوكلاء' : 'Agent library', subtitle: isRTL ? 'CLI وIDE والبيئات' : 'CLI, IDE and environments', icon: Bot, path: '/catalog' },
    { title: isRTL ? 'جلسات البرمجة' : 'Sessions', subtitle: isRTL ? 'الطرفية والاستئناف' : 'Terminal and resume', icon: TerminalSquare, path: '/(tabs)/terminal' },
    { title: isRTL ? 'الذاكرة' : 'Memory', subtitle: isRTL ? 'السياق والمعرفة' : 'Context and knowledge', icon: Database, path: '/(tabs)/memory' },
  ] as const;
  const recentSessions = sessions.slice(0, 3);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: spacing.xxl }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load(true);
            setRefreshing(false);
          }}
          tintColor={colors.brand}
        />
      }
    >
      {/* header */}
      <View style={[styles.headerRow, { paddingHorizontal: spacing.lg }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <LogoMark />
          <View>
            <Text style={styles.brandName}>{t('app_name')}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
              <View style={[styles.statusDot, !me ? { backgroundColor: colors.textMuted } : null]} />
              <Text style={styles.statusText}>
                {me ? `@${me.login}` : loading ? t('loading') : t('cloud_signed_out')}
              </Text>
            </View>
          </View>
        </View>
        <Pressable
          onPress={() => router.push('/settings')}
          accessibilityRole="button"
          accessibilityLabel={t('nav_settings')}
          hitSlop={10}
        >
          {me?.avatar_url ? <Image source={{ uri: me.avatar_url }} style={styles.avatar} /> : <Text style={styles.statusText}>{t('nav_settings')}</Text>}
        </Pressable>
      </View>

      {!loading && !me ? (
        <View style={{ paddingHorizontal: spacing.lg, marginTop: spacing.lg }}>
          <Card style={styles.hero}>
            <Text style={[styles.heroTitle, { textAlign: isRTL ? 'right' : 'left' }]}>
              {isRTL ? 'مفيش حساب متصل لسه' : 'No account connected yet'}
            </Text>
            <Text style={[styles.mutedSmall, { marginTop: spacing.sm, textAlign: isRTL ? 'right' : 'left' }]}>
              {isRTL ? 'اربط حساب GitHub علشان تظهر مشاريعك وجلساتك.' : 'Connect GitHub to show your repositories and sessions.'}
            </Text>
            <Button
              title={t('welcome_connect')}
              onPress={() => router.push('/login')}
              style={{ marginTop: spacing.lg }}
            />
          </Card>
        </View>
      ) : null}

      {/* Workspace-first dashboard: real routes and local session state. */}
      {me ? (
        <View style={{ paddingHorizontal: spacing.lg, marginTop: spacing.xl }}>
          <Card style={styles.commandHero}>
            <View pointerEvents="none" style={styles.heroHighlight}><Svg width="100%" height={2}>
              <Defs><LinearGradient id="workspaceEdge" x1="0%" y1="0%" x2="100%" y2="0%"><Stop offset="0%" stopColor={colors.brand} stopOpacity={0}/><Stop offset="48%" stopColor={colors.accent} stopOpacity={0.68}/><Stop offset="100%" stopColor={colors.brand} stopOpacity={0}/></LinearGradient></Defs><Rect width="100%" height={2} fill="url(#workspaceEdge)"/>
            </Svg></View>
            <View style={styles.heroEyebrow}><View style={styles.heroIcon}><Zap size={18} color={colors.accent} /></View><Text style={styles.kicker}>WORKSPACE</Text></View>
            <Text style={[styles.heroTitle, { textAlign: isRTL ? 'right' : 'left', marginTop: spacing.md }]}>{isRTL ? 'مساحة العمل' : 'Workspace'}</Text>
            <Text style={[styles.heroSubtitle, { textAlign: isRTL ? 'right' : 'left' }]}>{isRTL ? 'المشاريع المتصلة وجلسات البرمجة' : 'Connected projects and coding sessions'}</Text>
            <View style={styles.heroStats}>
              <View style={styles.stat}><Text style={styles.statNumber}>{activeCount}</Text><Text style={styles.statLabel}>{isRTL ? 'جلسات غير مغلقة' : 'Open sessions'}</Text></View>
              <View style={styles.statDivider} />
              <View style={styles.stat}><Text style={styles.statNumber}>{loading ? '…' : repos.length}</Text><Text style={styles.statLabel}>{isRTL ? 'مشاريع معروضة' : 'Recent projects'}</Text></View>
            </View>
            <Button title={isRTL ? 'ابدأ جلسة جديدة' : 'Start a new session'} onPress={() => router.push('/repo-new')} icon={<Zap size={17} color={colors.bg} />} style={{ marginTop: spacing.lg }} />
            {activeSessions[0] ? <Button title={isRTL ? 'استأنف آخر جلسة' : 'Resume latest session'} variant="secondary" onPress={() => router.push(`/session-details/${activeSessions[0].sid}`)} style={{ marginTop: spacing.sm }} /> : null}
          </Card>
          <SectionTitle>{isRTL ? 'مركز الأدوات' : 'Workspace tools'}</SectionTitle>
          <View style={styles.quickGrid}>
            {quickActions.map((action) => {
              const Icon = action.icon;
              return <Pressable key={action.path} accessibilityRole="button" accessibilityLabel={action.title} onPress={() => router.push(action.path)} style={({ pressed }) => [styles.quickTile, pressed && styles.pressed]}>
                <View style={styles.quickTop}><View style={styles.quickIcon}><Icon size={20} color={colors.brand} /></View><ChevronRight size={15} color={colors.textMuted} /></View>
                <Text style={[styles.quickTitle, { textAlign: isRTL ? 'right' : 'left' }]}>{action.title}</Text>
                <Text style={[styles.quickSubtitle, { textAlign: isRTL ? 'right' : 'left' }]}>{action.subtitle}</Text>
              </Pressable>;
            })}
          </View>
        </View>
      ) : null}

      {/* cloud account: what the database actually knows about this user */}
      <View style={{ paddingHorizontal: spacing.lg, marginTop: spacing.xl }}>
        <SectionTitle>{t('home_cloud_account')}</SectionTitle>
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={styles.cloudTitle}>{me ? `@${me.login}` : t('cloud_signed_out')}</Text>
            <Badge
              text={!identityState ? t('cloud_pending') : identityState.ok ? t('cloud_provisioned') : t('cloud_unavailable')}
              tone={!identityState ? 'neutral' : identityState.ok ? 'success' : 'warning'}
            />
          </View>
          <Text style={styles.mutedSmall}>
            {!identityState
              ? t('cloud_pending_body')
              : identityState.ok
                ? t('cloud_provisioned_body')
                : identityState.detail}
          </Text>
          {identity ? (
            <Text style={styles.mutedSmall}>
              {`app user ${identity.userId.slice(0, 8)}… · token ${Math.max(0, Math.round((identity.expiresAt - Date.now()) / 60000))} min left`}
            </Text>
          ) : null}
        </Card>
      </View>

      <View style={{ paddingHorizontal: spacing.lg }}>
        <SectionTitle>{t('home_connected_repos')}</SectionTitle>
        <Card style={{ paddingVertical: spacing.xs }}>
          {loading ? (
            <ActivityIndicator color={colors.brand} style={{ marginVertical: spacing.lg }} />
          ) : repos.length === 0 ? (
            <Text style={styles.mutedCentered}>{t('home_empty_body')}</Text>
          ) : (
            repos.map((r) => (
              <Row
                key={r.id}
                title={r.full_name}
                subtitle={`${r.private ? t('projects_private') : t('projects_public')} · ${r.default_branch}${r.language ? ` · ${r.language}` : ''}`}
                right={<Badge text={relativeTime(r.updated_at)} />}
                onPress={() => router.push(`/repo/${encodeURIComponent(r.full_name)}`)}
              />
            ))
          )}
        </Card>

        <SectionTitle>{t('home_recent_sessions')}</SectionTitle>
        <Card style={{ paddingVertical: spacing.xs }}>
          {activeSessions.length + recentSessions.length === 0 ? (
            <EmptyState title={t('home_empty_title')} body={t('home_sessions_empty_body')} />
          ) : (
            (activeSessions.length > 0 ? activeSessions : recentSessions).map((s: SessionRecord) => (
              <Row
                key={s.sid}
                title={s.repo}
                subtitle={`${s.ref} · ${s.phase}`}
                right={<Badge tone={s.phase === 'active' ? 'success' : s.phase === 'closed' ? 'neutral' : 'warning'} text={s.phase} />}
                onPress={() => router.push(`/session-details/${s.sid}`)}
              />
            ))
          )}
        </Card>

        {runs.length > 0 ? (
          <>
            <SectionTitle>{t('home_latest_runs')}</SectionTitle>
            <Card style={{ paddingVertical: spacing.xs }}>
              {runs.map((r) => (
                <Row
                  key={r.id}
                  title={`${r.name} #${r.run_number}`}
                  subtitle={`${r.status}${r.conclusion ? ` · ${r.conclusion}` : ''} · ${relativeTime(r.created_at)}`}
                  right={<Badge tone={r.conclusion === 'success' ? 'success' : r.conclusion === 'failure' ? 'error' : 'warning'} text={r.status} />}
                  onPress={() => openRun(r.html_url)}
                />
              ))}
            </Card>
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

function openRun(url: string) {
  Linking.openURL(url).catch(() => undefined);
}

const styles = StyleSheet.create({
  commandHero: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.lg, overflow: 'hidden', shadowColor: colors.brand, shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  heroHighlight: { position: 'absolute', top: 0, left: 0, right: 0 },
  heroEyebrow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  heroIcon: { width: 34, height: 34, borderRadius: radius.md, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  kicker: { color: colors.accent, fontFamily: theme.fonts.monoMedium, fontSize: typeScale.micro, letterSpacing: 1 },
  heroSubtitle: { color: colors.textSecondary, fontFamily: theme.fonts.interface, fontSize: typeScale.caption, lineHeight: 20, marginTop: spacing.sm },
  heroStats: { flexDirection: 'row', borderRadius: radius.lg, backgroundColor: colors.bgSecondary, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginTop: spacing.md },
  stat: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  statDivider: { width: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
  statNumber: { color: colors.textPrimary, fontFamily: theme.fonts.monoMedium, fontSize: typeScale.h2 },
  statLabel: { color: colors.textSecondary, fontSize: typeScale.micro },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  quickTile: { flexBasis: '48%', flexGrow: 1, minHeight: 98, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  quickTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  quickIcon: { width: 39, height: 39, borderRadius: radius.md, backgroundColor: colors.surfaceElevated, alignItems: 'center', justifyContent: 'center' },
  quickTitle: { color: colors.textPrimary, fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.body },
  quickSubtitle: { color: colors.textSecondary, fontSize: typeScale.micro },
  pressed: { opacity: 0.8, borderColor: colors.brand },
  cloudTitle: { fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.body, color: colors.textPrimary },
  mutedSmall: { fontFamily: theme.fonts.interface, fontSize: typeScale.caption, color: colors.textSecondary, marginTop: 4, lineHeight: 17 },
  logoBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoGlyph: { color: colors.brand, fontFamily: theme.fonts.mono, fontSize: 18 },
  brandName: { color: colors.textPrimary, fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.h3 },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  statusText: { color: colors.textSecondary, fontFamily: theme.fonts.interface, fontSize: typeScale.micro },
  avatar: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.border },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  hero: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  heroTitle: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.interfaceBold,
    fontSize: typeScale.h2,
    lineHeight: 29,
  },
  mutedCentered: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    textAlign: 'center',
    marginVertical: spacing.lg,
  },
});
