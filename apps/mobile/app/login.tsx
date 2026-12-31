import React, { useState } from 'react';
import { View, Text, Pressable, Linking, ScrollView, StyleSheet } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, GitBranch, ShieldCheck, KeyRound } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getStringAsync } from 'expo-clipboard';
import { Button, TextField, SectionTitle, Card } from '../src/components/ui';
import { LegalLinks } from '../src/components/LegalLinks';
import { connectingForLaunch, explicitLaunchAgent } from '../src/catalog/launch-intent';
import { mobileAgentName } from '../src/catalog/mobile-launch';
import { useI18n } from '../src/i18n';
import { colors, spacing, radius, typeScale, theme } from '../src/theme';
import { GithubError, errorMessage, getUser, type GithubUser } from '../src/services/github';
import { saveVerifiedAccount, getAccountScope, isAccountCurrent, saveIdentityState } from '../src/services/secure-store';
import { accessToken, provisionAppUser } from '../src/services/data';

const CREATE_TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new';

export default function Login() {
  const router = useRouter();
  const params = useLocalSearchParams<{agentId?:string}>();
  const agentId = explicitLaunchAgent(params.agentId);
  const { t, isRTL } = useI18n();
  const [token, setToken] = useState('');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const paste = async () => {
    const text = await getStringAsync();
    if (text) setToken(text.trim());
  };

  const connect = async () => {
    const pat = token.trim();
    if (!pat) return;
    setBusy(true);
    setError('');
    try {
      const user: GithubUser = await getUser(pat);
      await saveVerifiedAccount(pat, {
        login: user.login,
        id: user.id,
        name: user.name,
        avatar_url: user.avatar_url,
        html_url: user.html_url,
      });
      const scope = await getAccountScope();
      if (!scope || scope.id !== user.id || !isAccountCurrent(scope)) return;
      router.replace(connectingForLaunch(user.login,agentId));
      // The terminal needs only the PAT; the database needs an identity token.
      // A failure here is recorded and shown, never hidden behind a green badge.
      try {
        const token = await accessToken();
        const result = token ? await provisionAppUser() : 'unavailable';
        await saveIdentityState({
          ok: result !== 'unavailable',
          detail: result === 'unavailable' ? 'the gateway returned no identity token' : result,
          at: Date.now(),
        }, scope);
      } catch (e) {
        await saveIdentityState({ ok: false, detail: errorMessage(e), at: Date.now() }, scope);
      }
    } catch (e) {
      if (e instanceof GithubError) {
        if (e.code === 'rate_limited') setError(t('connect_rate_limited'));
        else if (e.code === 'invalid_token') setError(t('login_invalid'));
        else if (e.code === 'network') setError(t('login_network'));
        else setError(e.message);
      } else {
        setError(errorMessage(e));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Pressable accessibilityRole="button" accessibilityLabel={isRTL ? 'رجوع' : 'Back'} onPress={() => router.back()} style={styles.back}><ArrowLeft size={20} color={colors.textPrimary}/></Pressable>
        <View style={styles.heading}>
          <View style={styles.headerIcon}><GitBranch size={26} color={colors.brand}/></View>
          <View style={{ flex: 1 }}><Text style={styles.kicker}>GITHUB / ACCESS</Text><Text style={[styles.title, { textAlign: isRTL ? 'right' : 'left' }]}>{t('login_title')}</Text></View>
        </View>
        <Text style={[styles.subtitle, { textAlign: isRTL ? 'right' : 'left' }]}>{isRTL ? 'اربط المستودعات الخاصة بك باستخدام مفتاح الوصول، من غير مشاركة كلمة السر.' : 'Connect your repositories using a personal access token, without sharing your password.'}</Text>
        {agentId?<Text style={styles.subtitle}>{isRTL?'بعد الربط هنرجع لاختيار مشروع':'After sign-in, choose a project for'} {mobileAgentName(agentId)}</Text>:null}
        <Card style={styles.formCard}>
          <View style={styles.formHeader}><KeyRound size={17} color={colors.textSecondary}/><Text style={styles.formTitle}>{isRTL ? 'مفتاح الوصول' : 'Access token'}</Text></View>

        <TextField
          label={t('login_field')}
          accessibilityLabel={t('login_field')}
          value={token}
          onChangeText={setToken}
          placeholder="github_pat_… / ghp_…"
          placeholderTextColor={colors.textMuted}
          secureTextEntry={!reveal}
          mono
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          editable={!busy}
          right={
            <View style={{ flexDirection: 'row', gap: spacing.xs }}>
              <Pressable onPress={paste} accessibilityRole="button" accessibilityLabel={t('login_paste')} style={styles.miniBtn}>
                <Text style={styles.miniBtnText}>{t('login_paste')}</Text>
              </Pressable>
              <Pressable onPress={() => setReveal((r) => !r)} accessibilityRole="button" accessibilityLabel={reveal ? t('login_hide') : t('login_show')} style={styles.miniBtn}>
                <Text style={styles.miniBtnText}>{reveal ? t('login_hide') : t('login_show')}</Text>
              </Pressable>
            </View>
          }
        />

        <View style={styles.security}><ShieldCheck size={17} color={colors.accent}/><Text style={styles.securityText}>{isRTL ? 'يُحفظ في التخزين الآمن على الجهاز.' : 'Stored in the device’s secure keychain.'}</Text></View>
        <LegalLinks />
        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        <Button title={t('login_connect')} onPress={connect} loading={busy} disabled={!token.trim() || busy} style={{ marginTop: spacing.lg }}/>
        </Card>
        <SectionTitle>{t('login_permissions_title')}</SectionTitle>
        <View style={styles.perms}>
          <Text style={[styles.permsBody, { textAlign: isRTL ? 'right' : 'left' }]}>{t('login_permissions_body')}</Text>
        </View>

        <Pressable onPress={() => Linking.openURL(CREATE_TOKEN_URL)} accessibilityRole="link">
          <Text style={styles.link}>{t('login_create_token')} ↗</Text>
        </Pressable>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: spacing.lg, paddingBottom: spacing.xxl },
  back: { width: 44, height: 44, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xl },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headerIcon: { width: 52, height: 52, borderRadius: radius.lg, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  kicker: { color: colors.textMuted, fontFamily: theme.fonts.mono, fontSize: typeScale.micro, letterSpacing: 0.7, marginBottom: 4 },
  subtitle: { color: colors.textSecondary, fontFamily: theme.fonts.interface, fontSize: typeScale.caption, lineHeight: 20, marginVertical: spacing.lg },
  formCard: { borderColor: colors.border, backgroundColor: colors.surface, borderTopColor: colors.brandDeep, shadowColor: colors.brand, shadowOpacity: 0.10, shadowRadius: 12, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  formHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  formTitle: { color: colors.textPrimary, fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.body },
  security: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
  securityText: { color: colors.textSecondary, flex: 1, fontSize: typeScale.caption, lineHeight: 18 },
  title: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.interfaceSemiBold,
    fontSize: typeScale.h2,
    marginBottom: 0,
  },
  miniBtn: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    minHeight: 36,
    justifyContent: 'center',
  },
  miniBtnText: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interfaceMedium,
    fontSize: typeScale.micro,
  },
  perms: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  permsBody: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    lineHeight: 19,
  },
  link: {
    color: colors.brand,
    fontFamily: theme.fonts.interfaceMedium,
    fontSize: typeScale.caption,
    alignSelf: 'flex-start',
    paddingVertical: spacing.xs,
  },
  error: {
    color: colors.error,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    marginTop: spacing.lg,
    lineHeight: 18,
  },
});
