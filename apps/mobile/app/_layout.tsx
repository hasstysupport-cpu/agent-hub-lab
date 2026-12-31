import '../src/i18n';
import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, StatusBar } from 'react-native';
import { Stack, useRouter, usePathname } from 'expo-router';
import { useFonts } from 'expo-font';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import {
  IBMPlexMono_400Regular,
  IBMPlexMono_500Medium,
} from '@expo-google-fonts/ibm-plex-mono';
import {
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
} from '@expo-google-fonts/ibm-plex-sans-arabic';
import * as SplashScreen from 'expo-splash-screen';
import { LanguageProvider } from '../src/i18n';
import { SessionStoreProvider } from '../src/services/session-store';
import { hasToken } from '../src/services/secure-store';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    IBMPlexMono_400Regular,
    IBMPlexMono_500Medium,
    IBMPlexSansArabic_400Regular,
    IBMPlexSansArabic_500Medium,
  });

  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: '#0B0F17', alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color="#5B8CFF" />
      </View>
    );
  }

  return (
    <LanguageProvider>
      <SessionStoreProvider>
        <StatusBar barStyle="light-content" />
        <RootNavigator />
      </SessionStoreProvider>
    </LanguageProvider>
  );
}

function RootNavigator() {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      // A keychain that refuses to answer must not leave the app on a spinner
      // forever: treat it as "no account" and let the welcome screen explain.
      let token = false;
      try {
        token = await hasToken();
      } catch {
        token = false;
      }
      if (mounted) {
        setAuthed(!!token);
        setReady(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    // Some Android launchers cold-start the app with a scheme-only URL
    // (`agenthub:///`, empty path). Treat every root-ish pathname as the entry
    // point and land on a real route; group paths (e.g. '/(tabs)') do not match
    // on this expo-router version. +not-found.tsx covers the same case when the
    // router cannot match the URL at all.
    const p = (pathname || '').toLowerCase();
    const rootish =
      !pathname || pathname === '/' || p === 'agenthub://' || p === 'agenthub:///' || p === '/index';
    if (rootish) { router.replace(authed ? '/home' : '/welcome'); return; }
    // Locked local account cannot revisit a previous session through a saved
    // navigation stack or deep link. Login/welcome remain available.
    if (!authed && !['/welcome','/login','/legal/terms','/legal/privacy'].includes(p)) router.replace('/welcome');
  }, [ready, authed, pathname, router]);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#0B0F17' },
        animation: 'fade',
      }}
    >
      <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
      <Stack.Screen name="welcome" options={{ animation: 'fade' }} />
      <Stack.Screen name="login" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="legal/[document]" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="connecting" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="catalog/index" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="catalog/agents/[id]" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="catalog/environments/index" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="catalog/environments/[id]" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="agent-select" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="task-config" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="history" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="repo-new" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="repo/[repo]" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="launch/[sessionId]" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="auth/[sessionId]" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="desktop-peer" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="web-peer" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="files/[sessionId]" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="terminal/[sessionId]" options={{ animation: 'none' }} />
      <Stack.Screen name="session-details/[sessionId]" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="changes/[sessionId]" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="+not-found" options={{ animation: 'fade' }} />
    </Stack>
  );
}
