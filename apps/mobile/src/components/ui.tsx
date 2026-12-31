/**
 * Agent Hub UI kit — buttons, cards, badges, rows, empty states, step lists.
 * Everything consumes the shared design tokens.
 */
import React from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { theme, colors, spacing, radius, typeScale } from '../theme';
import { useI18n } from '../i18n';
import type { TranslationKey } from '../i18n/en';

// ---------- Button ----------
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  icon,
  style,
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const [pressed, setPressed] = React.useState(false);
  const bg =
    variant === 'primary'
      ? colors.brand
      : variant === 'secondary'
        ? colors.surfaceElevated
        : variant === 'danger'
          ? colors.error
          : 'transparent';
  const fg = variant === 'primary' || variant === 'danger' ? '#0B0F17' : colors.textPrimary;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={[
        {
          backgroundColor: bg,
          borderRadius: radius.md,
          minHeight: 48,
          paddingHorizontal: spacing.lg,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: spacing.sm,
          borderWidth: variant === 'secondary' ? 1 : 0,
          borderColor: colors.border,
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} size="small" /> : icon}
      <Text
        style={{
          color: fg,
          fontFamily: theme.fonts.interfaceSemiBold,
          fontSize: typeScale.body,
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}

// ---------- Card ----------
export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[
        {
          backgroundColor: colors.surface,
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor: colors.border,
          padding: spacing.lg,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

// ---------- Section header ----------
export function SectionTitle({ children }: { children: string }) {
  return (
    <Text
      style={{
        color: colors.textSecondary,
        fontFamily: theme.fonts.interfaceSemiBold,
        fontSize: typeScale.caption,
        letterSpacing: 0.4,
        marginTop: spacing.xl,
        marginBottom: spacing.sm,
      }}
    >
      {children}
    </Text>
  );
}

// ---------- Badge ----------
export function Badge({ text, tone = 'neutral' }: { text: string; tone?: 'neutral' | 'success' | 'warning' | 'error' | 'brand' }) {
  const color =
    tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : tone === 'error' ? colors.error : tone === 'brand' ? colors.brand : colors.textSecondary;
  return (
    <View
      style={{
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: color,
        paddingHorizontal: spacing.sm,
        paddingVertical: 2,
        alignSelf: 'flex-start',
      }}
    >
      <Text style={{ color, fontFamily: theme.fonts.interfaceMedium, fontSize: typeScale.micro }}>{text}</Text>
    </View>
  );
}

// ---------- Row ----------
export function Row({
  title,
  subtitle,
  right,
  left,
  onPress,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  left?: React.ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingVertical: spacing.md,
        paddingHorizontal: spacing.md,
        borderRadius: radius.md,
        backgroundColor: pressed ? colors.surfaceElevated : 'transparent',
      })}
    >
      {left}
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: colors.textPrimary, fontFamily: theme.fonts.interfaceMedium, fontSize: typeScale.body }}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} style={{ color: colors.textSecondary, fontFamily: theme.fonts.interface, fontSize: typeScale.caption, marginTop: 2 }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </Pressable>
  );
}

// ---------- EmptyState ----------
export function EmptyState({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: spacing.xxl, paddingHorizontal: spacing.xl }}>
      <View
        style={{
          width: 56,
          height: 56,
          borderRadius: radius.xl,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: spacing.lg,
        }}
      >
        <Text style={{ color: colors.brand, fontFamily: theme.fonts.mono, fontSize: 20 }}>{'{ }'}</Text>
      </View>
      <Text style={{ color: colors.textPrimary, fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.h3, textAlign: 'center' }}>
        {title}
      </Text>
      <Text style={{ color: colors.textSecondary, fontFamily: theme.fonts.interface, fontSize: typeScale.caption, textAlign: 'center', marginTop: spacing.sm, lineHeight: 19 }}>
        {body}
      </Text>
      {action ? <View style={{ marginTop: spacing.xl, alignSelf: 'stretch' }}>{action}</View> : null}
    </View>
  );
}

// ---------- StepList (connection/launch states) ----------
export interface StepItem {
  label: string;
  state: 'pending' | 'active' | 'done' | 'error';
}

export function StepList({ steps }: { steps: StepItem[] }) {
  return (
    <View style={{ gap: spacing.md }}>
      {steps.map((s, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
            {s.state === 'done' ? (
              <Text style={{ color: colors.success, fontFamily: theme.fonts.mono }}>✓</Text>
            ) : s.state === 'active' ? (
              <ActivityIndicator size="small" color={colors.brand} />
            ) : s.state === 'error' ? (
              <Text style={{ color: colors.error, fontFamily: theme.fonts.mono }}>✗</Text>
            ) : (
              <Text style={{ color: colors.textMuted, fontFamily: theme.fonts.mono }}>·</Text>
            )}
          </View>
          <Text
            style={{
              flex: 1,
              color: s.state === 'error' ? colors.error : s.state === 'pending' ? colors.textMuted : colors.textPrimary,
              fontFamily: theme.fonts.interface,
              fontSize: typeScale.body,
            }}
          >
            {s.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

// ---------- TextField ----------
export function TextField(props: TextInputProps & { label?: string; mono?: boolean; right?: React.ReactNode }) {
  const { label, mono, right, style, ...rest } = props;
  return (
    <View>
      {label ? (
        <Text style={{ color: colors.textSecondary, fontFamily: theme.fonts.interfaceMedium, fontSize: typeScale.caption, marginBottom: spacing.sm }}>
          {label}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <TextInput
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          {...rest}
          style={[
            {
              flex: 1,
              backgroundColor: colors.surfaceElevated,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: colors.border,
              paddingHorizontal: spacing.md,
              minHeight: 48,
              color: colors.textPrimary,
              fontFamily: mono ? theme.fonts.mono : theme.fonts.interface,
              fontSize: typeScale.body,
            },
            style,
          ]}
        />
        {right}
      </View>
    </View>
  );
}

// ---------- helpers ----------
export function relativeTime(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  const diff = Math.max(0, now - then);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function elapsedSince(ms: number, now = Date.now()): string {
  const diff = Math.max(0, now - ms);
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  if (h > 0) return `${h}h ${m.toString().padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${s.toString().padStart(2, '0')}s`;
  return `${s}s`;
}

export function useT(): (key: TranslationKey, params?: Record<string, string>) => string {
  return useI18n().t;
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
});
