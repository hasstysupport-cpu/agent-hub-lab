import React, { useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { KeyRound, ShieldCheck } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setStringAsync } from 'expo-clipboard';
import { Badge, Button, Card } from '../../src/components/ui';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { ensureConnection, getExistingConnection, removeConnectionListener } from '../../src/services/connection-manager';
import type { GatewayEvent } from '../../src/services/gateway';
import { useSessionStore } from '../../src/services/session-store';

export default function CodexAuth() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ sessionId?: string }>();
  const sid = params.sessionId || '';
  const { t, isRTL } = useI18n();
  const { updateSession, getSession } = useSessionStore();
  const record = getSession(sid);
  const nativeOnly = !!record?.agentId && record.agentId !== 'codex';
  const [code, setCode] = useState('');
  const [url, setUrl] = useState('');
  const [state, setState] = useState<'waiting_code' | 'waiting_approval' | 'success' | 'failed'>('waiting_code');
  const [failMessage, setFailMessage] = useState('');
  const navigated = useRef(false);

  useEffect(() => {
    if (!sid) return;
    if (nativeOnly) { router.replace({ pathname: `/terminal/${sid}` }); return; }
    let disposed = false;
    const onEvent = (event: GatewayEvent) => {
      if (disposed) return;
      if (event.type === 'device_code') {
        setCode(event.code);
        setUrl(event.url);
        setState('waiting_approval');
      }
      if (event.type === 'status' && event.phase === 'authenticating') {
        setState('waiting_code');
        setFailMessage('');
      }
      if (event.type === 'auth_completed') {
        setState('success');
        updateSession(sid, { phase: 'active' });
        setTimeout(() => {
          if (!navigated.current) {
            navigated.current = true;
            router.replace({ pathname: `/terminal/${sid}` });
          }
        }, 800);
      }
      if (event.type === 'auth_failed') {
        setFailMessage(event.message);
        setState('failed');
      }
    };
    (async () => {
      try {
        const conn = await ensureConnection(sid, onEvent);
        conn.connect();
      } catch (e) {
        setFailMessage(e instanceof Error ? e.message : String(e));
        setState('failed');
      }
    })();
    return () => {
      disposed = true;
      removeConnectionListener(sid, onEvent);
    };
  }, [sid, router, updateSession, nativeOnly]);

  /** The bridge re-runs `codex login --device-auth` and relays a fresh code. */
  const retry = () => {
    if (nativeOnly) return;
    const conn = getExistingConnection(sid);
    if (!conn) return;
    conn.retryAuth();
    setState('waiting_code');
    setFailMessage('');
  };

  if (nativeOnly) return null;
  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.md }]}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl }}>
        <View style={styles.heading}><View style={styles.heroIcon}><KeyRound size={27} color={colors.brand}/></View><View style={{ flex: 1 }}><Text style={styles.kicker}>CODEX / DEVICE AUTH</Text><Text style={styles.title}>{t('auth_title')}</Text></View></View>
        <View style={styles.secureLine}><ShieldCheck size={16} color={colors.accent}/><Text style={styles.secureText}>{isRTL ? 'الموافقة تتم على موقع المزود نفسه.' : 'Approve the sign-in on the provider’s own page.'}</Text></View>

        <Card>
          <Text style={[styles.instructions, { textAlign: isRTL ? 'right' : 'left' }]}>{t('auth_instructions')}</Text>

          {state === 'waiting_code' ? (
            <Text style={styles.waiting}>{t('launch_auth')}…</Text>
          ) : null}

          {state !== 'waiting_code' && code ? (
            <View style={styles.codeBox}>
              <Text style={styles.codeLabel}>{t('auth_code')}</Text>
              <Text selectable style={styles.codeValue}>
                {code}
              </Text>
              <Button
                title={t('copy')}
                variant="secondary"
                onPress={() => setStringAsync(code).catch(() => undefined)}
                style={{ marginTop: spacing.md }}
              />
            </View>
          ) : null}

          {url ? (
            <Button
              title={t('auth_open_page')}
              onPress={() => Linking.openURL(url).catch(() => undefined)}
              style={{ marginTop: spacing.lg }}
            />
          ) : null}

          {state === 'waiting_approval' ? <Text style={styles.waiting}>{t('auth_waiting')}</Text> : null}
          {state === 'success' ? <Badge tone="success" text={t('auth_success')} /> : null}

          {state === 'failed' ? (
            <View>
              <Text style={styles.error}>{t('auth_failed')}: {failMessage}</Text>
              <Text style={styles.betaNote}>{t('auth_beta_note')}</Text>
              <Button title={t('auth_retry')} variant="secondary" onPress={retry} style={{ marginTop: spacing.md }} />
              <Text style={styles.betaNote}>{t('auth_retry_hint')}</Text>
            </View>
          ) : null}
        </Card>

        {state === 'success' ? (
          <Button
            title={t('launch_open_terminal')}
            onPress={() => {
              if (!navigated.current) {
                navigated.current = true;
                router.replace({ pathname: `/terminal/${sid}` });
              }
            }}
            style={{ marginTop: spacing.xl }}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  heroIcon: { width: 52, height: 52, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceElevated, alignItems: 'center', justifyContent: 'center' },
  kicker: { color: colors.textMuted, fontFamily: theme.fonts.mono, fontSize: typeScale.micro, marginBottom: 4 },
  secureLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, backgroundColor: colors.bgSecondary, borderRadius: 10, marginBottom: spacing.md },
  secureText: { color: colors.textSecondary, fontSize: typeScale.caption, flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bg, paddingBottom: spacing.xxl },
  title: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.interfaceSemiBold,
    fontSize: typeScale.h2,
    marginBottom: 0,
  },
  instructions: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    lineHeight: 20,
  },
  codeBox: {
    marginTop: spacing.lg,
    backgroundColor: colors.bgSecondary,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    alignItems: 'center',
  },
  codeLabel: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interfaceMedium,
    fontSize: typeScale.micro,
    marginBottom: spacing.sm,
  },
  codeValue: {
    color: colors.accent,
    fontFamily: theme.fonts.mono,
    fontSize: 24,
    letterSpacing: 2,
  },
  waiting: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    marginTop: spacing.lg,
    textAlign: 'center',
  },
  error: {
    color: colors.error,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    marginTop: spacing.md,
    lineHeight: 18,
  },
  betaNote: {
    color: colors.textMuted,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.micro,
    marginTop: spacing.sm,
    lineHeight: 15,
  },
});
