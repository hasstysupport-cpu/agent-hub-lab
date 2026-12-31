import React, { useEffect, useState } from 'react';
import { Alert, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, Row, SectionTitle, Badge, Button, TextField } from '../src/components/ui';
import { LegalLinks } from '../src/components/LegalLinks';
import { ArabicOutput } from '../src/terminal/ArabicOutput';
import { arabicLines } from '../src/terminal/arabic';
import { useI18n } from '../src/i18n';
import { colors, radius, spacing, typeScale, theme } from '../src/theme';
import { getUser, clearPat, getGatewayUrl, setGatewayUrl } from '../src/services/secure-store';
import type { StoredUser } from '../src/services/secure-store';

const ARABIC_SAMPLE = arabicLines(
  [
    '> npm run build',
    '\u001b[32m✔\u001b[0m Compiled successfully in 3.4s',
    'تم بناء المشروع بنجاح، ولا توجد أخطاء في الأنواع.',
    'الملفات التي تغيّرت: 12 ملفاً، وأُضيف اختبار واحد.',
    '> git status --short',
    'M  src/app/page.tsx',
    'أضفت وصفاً عربياً إلى الصفحة الرئيسية.',
  ].join('\n'),
  20,
);

export default function Settings() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, lang, setLang } = useI18n();
  const [me, setMe] = useState<StoredUser | null>(null);
  const [gateway, setGateway] = useState('');
  const [saved, setSaved] = useState(false);
  const [gatewayError, setGatewayError] = useState('');

  useEffect(() => {
    getUser().then(setMe);
    getGatewayUrl().then(setGateway);
  }, []);

  const disconnect = () => {
    Alert.alert(t('app_name'), t('settings_disconnect_confirm'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('settings_disconnect'),
        style: 'destructive',
        onPress: async () => {
          try { await clearPat(); }
          catch { Alert.alert(t('app_name'), lang === 'ar' ? 'تم قفل الجلسات محليًا، لكن تعذّر مسح بيانات الدخول من تخزين الجهاز. حاول تسجيل الخروج مرة أخرى.' : 'Local sessions are locked, but the device could not clear sign-in storage. Try signing out again.'); }
          finally { router.replace('/welcome'); }
        },
      },
    ]);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.md }]}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + spacing.xxl }} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{t('settings_title')}</Text>

        <SectionTitle>{lang === 'ar' ? 'الشروط والخصوصية' : 'Terms & privacy'}</SectionTitle>
        <Card><LegalLinks caption={false} /></Card>

        <SectionTitle>{t('settings_account')}</SectionTitle>
        <Card style={{ paddingVertical: spacing.xs }}>
          {me ? (
            <Row
              title={me.name || me.login}
              subtitle={`@${me.login}`}
              left={me.avatar_url ? <Image source={{ uri: me.avatar_url }} style={styles.avatar} /> : undefined}
              right={<Badge tone="success" text={t('terminal_connected')} />}
            />
          ) : (
            <Row
              title="No account connected"
              subtitle="Connect GitHub to list repositories and start sessions"
              right={<Badge tone="warning" text={t('cloud_signed_out')} />}
            />
          )}
          <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.md, paddingTop: spacing.sm }}>
            {me ? (
              <Button title={t('settings_disconnect')} variant="secondary" onPress={disconnect} />
            ) : (
              <Button title={t('welcome_connect')} variant="secondary" onPress={() => router.push('/login')} />
            )}
          </View>
        </Card>

        <SectionTitle>{t('settings_gateway')}</SectionTitle>
        <Card>
          <TextField
            label={t('settings_gateway_hint')}
            value={gateway}
            onChangeText={(v) => {
              setGateway(v);
              setSaved(false);
            }}
            autoCapitalize="none"
            placeholder="https://…"
            mono
          />
          {gatewayError ? (
            <Text style={styles.gatewayError}>{gatewayError}</Text>
          ) : (
            <Text style={styles.gatewayHint}>
              The address of the Agent Hub gateway the app talks to. It must be reachable from this
              phone; a wrong address shows up as a connection error when you start a session.
            </Text>
          )}
          <Button
            title={saved ? t('copied') + ' ✓' : t('save')}
            variant="secondary"
            style={{ marginTop: spacing.md }}
            onPress={async () => {
              const raw = gateway.trim();
              if (!raw) {
                // Empty means "use the built-in default", which is a real choice.
                await setGatewayUrl('');
                setGatewayError('');
                setSaved(true);
                return;
              }
              let parsed: URL | null = null;
              try {
                parsed = new URL(raw);
              } catch {
                parsed = null;
              }
              if (!parsed || !/^https?:$/.test(parsed.protocol) || !parsed.hostname) {
                setSaved(false);
                setGatewayError(
                  'That is not a URL the app can use. It needs to start with https:// (or http:// on a local network) and include a host name.',
                );
                return;
              }
              await setGatewayUrl(raw);
              setGatewayError('');
              setSaved(true);
            }}
          />
        </Card>

        <SectionTitle>{t('settings_language')}</SectionTitle>
        <Card style={{ paddingVertical: spacing.xs }}>
          <Row
            title="English"
            subtitle="LTR"
            right={lang === 'en' ? <Badge tone="brand" text="●" /> : undefined}
            onPress={() => setLang('en')}
          />
          <Row
            title="العربية"
            subtitle="RTL"
            right={lang === 'ar' ? <Badge tone="brand" text="●" /> : undefined}
            onPress={() => setLang('ar')}
          />
        </Card>

        <SectionTitle>Terminal text</SectionTitle>
        <Card>
          <Text style={styles.muted}>
            The terminal is a fixed grid, so it cannot join Arabic letters or lay a line out right to
            left. The terminal screen has a readable view that renders the same output through the
            phone's own text engine. This is how it looks:
          </Text>
          <View style={{ marginTop: spacing.md, borderRadius: radius.md, overflow: 'hidden' }}>
            <ArabicOutput sample={ARABIC_SAMPLE} />
          </View>
        </Card>

        <SectionTitle>{t('settings_theme')}</SectionTitle>
        <Card>
          <Text style={styles.muted}>{t('settings_theme_dark')}</Text>
        </Card>

        <SectionTitle>{t('settings_about')}</SectionTitle>
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={styles.muted}>{t('settings_version')}</Text>
            <Text style={styles.mono}>1.0.0 (V1)</Text>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.md }}>
            <Text style={styles.muted}>Agent</Text>
            <Text style={styles.mono}>Codex CLI</Text>
          </View>
        </Card>

        <View style={{ height: spacing.xxl }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  gatewayError: {
    color: colors.error,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    lineHeight: 18,
    marginTop: spacing.sm,
  },
  gatewayHint: {
    color: colors.textMuted,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.micro,
    lineHeight: 16,
    marginTop: spacing.sm,
  },
  screen: { flex: 1, backgroundColor: colors.bg, paddingBottom: spacing.xxl },
  title: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.interfaceSemiBold,
    fontSize: typeScale.h2,
    marginBottom: spacing.md,
  },
  avatar: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.border },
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
});
