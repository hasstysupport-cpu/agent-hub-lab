import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useRouter, usePathname } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { hasToken } from '../src/services/secure-store';
import { useI18n } from '../src/i18n';
import { colors, spacing, radius, typeScale, theme } from '../src/theme';

/**
 * Fallback for every unmatched route.
 *
 * Some Android launchers / ROMs open the app with a scheme-only URL such as
 * `agenthub:///` (empty path). Expo Router cannot match an empty path, so it
 * renders this screen. Instead of a dead-end we detect that case and land the
 * user on the correct entry screen (Welcome or Home), exactly like a normal
 * cold start. Any genuinely unknown deep link gets a friendly screen with a
 * way back instead of a raw error.
 */
function isRootish(p: string | undefined): boolean {
  if (!p) return true;
  const s = p.toLowerCase();
  return p === '/' || s === 'agenthub://' || s === 'agenthub:///' || s === 'index' || s === '/index';
}

export default function NotFound() {
  const router = useRouter();
  const pathname = usePathname();
  const { t, isRTL } = useI18n();
  const [decided, setDecided] = useState(false);
  const [rootish, setRootish] = useState(false);

  useEffect(() => {
    let mounted = true;
    const root = isRootish(pathname);
    setRootish(root);
    if (!root) {
      setDecided(true);
      return () => {
        mounted = false;
      };
    }
    (async () => {
      const authed = await hasToken();
      if (!mounted) return;
      setDecided(true);
      // Target real routes only; group paths like '/(tabs)' do not match.
      router.replace(authed ? '/home' : '/welcome');
    })();
    return () => {
      mounted = false;
    };
  }, [pathname, router]);

  if (rootish && !decided) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <View style={styles.container}>
        <Text style={[styles.title, { textAlign: isRTL ? 'right' : 'left' }]}>{t('notfound_title')}</Text>
        <Text style={[styles.body, { textAlign: isRTL ? 'right' : 'left' }]}>{t('notfound_body')}</Text>
        <Text style={[styles.route, { textAlign: isRTL ? 'right' : 'left' }]} numberOfLines={1}>
          {pathname || 'agenthub:///'}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('notfound_go_home')}
          style={styles.button}
          onPress={() => router.replace('/home')}
        >
          <Text style={styles.buttonText}>{t('notfound_go_home')}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  container: { flex: 1, padding: spacing.xl, justifyContent: 'center' },
  title: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.interfaceSemiBold,
    fontSize: typeScale.h2,
    marginBottom: spacing.md,
  },
  body: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.body,
    lineHeight: 22,
    marginBottom: spacing.md,
  },
  route: {
    color: colors.textMuted,
    fontFamily: theme.fonts.mono,
    fontSize: typeScale.caption,
    marginBottom: spacing.xl,
  },
  button: {
    backgroundColor: colors.brand,
    borderRadius: radius.lg,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    alignSelf: 'flex-start',
  },
  buttonText: {
    color: '#FFFFFF',
    fontFamily: theme.fonts.interfaceSemiBold,
    fontSize: typeScale.body,
  },
});
