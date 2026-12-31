import React, { useCallback, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { TerminalSquare, Monitor, List, Activity } from 'lucide-react-native';
import { colors, radius, spacing, typeScale, theme } from '../theme';
import { useI18n } from '../i18n';
import { useSessionStore } from '../services/session-store';
import { setDisplayMode } from '../services/data';
import { displayMode, sessionWebAccess, type DisplayMode } from '../services/display-modes';
import { validDisplaySessionId } from '../services/embedded-display';

const VIEWS = [
  { id: 'terminal', en: 'Terminal', ar: 'الطرفية', Icon: TerminalSquare },
  { id: 'web', en: 'Web IDE', ar: 'واجهة الويب', Icon: Monitor },
  { id: 'native', en: 'Timeline', ar: 'الأحداث', Icon: List },
  { id: 'headless', en: 'Monitor', ar: 'المراقبة', Icon: Activity },
] as const;

/** Switch among one session's actual in-app surfaces. No new runner launched. */
export function SessionViewportBar({ sid, selected, compact = false }: { sid: string; selected: DisplayMode; compact?: boolean }) {
  const { isRTL } = useI18n();
  const router = useRouter();
  const { updateSession, getSession } = useSessionStore();
  const record=getSession(sid);
  const phase = record?.phase;
  const webAccess=sessionWebAccess(record);
  const finished = phase === 'closed' || phase === 'expired';
  const switching = useRef(false);
  const choose = useCallback((id: DisplayMode) => {
    if (switching.current || id === selected || !validDisplaySessionId(sid) ||
      (finished && (id === 'web' || id === 'terminal')) || (id==='web'&&webAccess==='unavailable')) return;
    const route = displayMode(id).route;
    if (!route) return;
    switching.current = true;
    updateSession(sid, { displayMode: id }).catch(() => undefined);
    // Local selection remains valid if the optional cloud record is offline.
    setDisplayMode(sid, id).catch(() => undefined);
    // Replace the view, not the runner or the session. Avoid a stack of live PTYs.
    router.replace(route(sid));
  }, [finished, router, selected, sid, updateSession,webAccess]);

  return (
    <View style={styles.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.row, compact && styles.compactRow, isRTL && styles.rtl]}>
        {VIEWS.map(({id, Icon, en, ar}) => {
          const active = id === selected;
          const unavailableWeb=id==='web'&&webAccess==='unavailable';
          const label = unavailableWeb ? (isRTL?'ويب غير متاح':'Web unavailable') : isRTL ? ar : en;
          const disabled = !validDisplaySessionId(sid) || unavailableWeb || !!(finished && (id === 'terminal' || id === 'web'));
          return (
            <Pressable key={id} onPress={() => choose(id)} disabled={disabled} accessibilityRole="tab"
              accessibilityLabel={label} accessibilityState={{ selected: active, disabled }}
              style={({pressed}) => [styles.tab, compact && styles.compactTab, active && styles.active, disabled && styles.pressed, pressed && styles.pressed]}>
              <Icon size={15} color={active ? colors.accent : colors.textSecondary} />
              <Text style={[styles.label, active && styles.selected]}>{label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, backgroundColor: colors.bgSecondary },
  row: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.xs, flexDirection: 'row' },
  compactRow: { paddingHorizontal: spacing.xs, paddingVertical: 2, gap: 3 },
  compactTab: { paddingHorizontal: spacing.sm },
  rtl: { flexDirection: 'row-reverse' },
  tab: { minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', gap: spacing.xs, alignItems: 'center', justifyContent: 'center' },
  active: { borderColor: colors.accent, backgroundColor: colors.surfaceElevated },
  label: { fontFamily: theme.fonts.interfaceMedium, fontSize: typeScale.caption, color: colors.textSecondary },
  selected: { color: colors.textPrimary },
  pressed: { opacity: 0.75 },
});

