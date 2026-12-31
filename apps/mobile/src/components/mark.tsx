import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { agentMark, environmentMark, type Mark } from '@agenthub/agent-registry';
import { colors } from '../theme';

/**
 * A tool's own mark, or the app's own glyph when there is no mark that is really
 * that tool's. The fallback is not a guess at a logo: it is a neutral terminal
 * glyph, so a row never wears another company's identity.
 *
 * Marks are trademarks of their owners, used here to name the tool a row is about.
 * Nothing in this app claims partnership or endorsement.
 */
function MarkGlyph({
  mark,
  size,
  tint,
  kind,
}: {
  mark: Mark | null;
  size: number;
  tint: string;
  kind: 'agent' | 'machine';
}) {
  if (!mark && kind === 'machine') {
    // No operating system here has a mark we can honestly draw, so a plain outline
    // says "a machine" without borrowing anyone's identity.
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel="environment">
        <Rect x="3" y="5" width="18" height="12" rx="2" stroke={tint} strokeWidth="1.6" fill="none" />
        <Rect x="9" y="19" width="6" height="1.8" rx="0.9" fill={tint} />
      </Svg>
    );
  }
  if (!mark) {
    return (
      <Text style={[styles.fallback, { fontSize: size * 0.5, lineHeight: size, color: tint }]} allowFontScaling={false}>
        {'>_'}
      </Text>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel={mark.title}>
      <Path d={mark.path} fill={tint} />
    </Svg>
  );
}

export function AgentMark({
  id,
  size = 22,
  tint = colors.textPrimary,
  boxed = false,
}: {
  id: string;
  size?: number;
  tint?: string;
  boxed?: boolean;
}) {
  const mark = agentMark(id);
  return (
    <View
      style={[
        styles.box,
        boxed && { width: size * 2, height: size * 2, borderRadius: 12, backgroundColor: colors.surfaceElevated },
      ]}
    >
      <MarkGlyph mark={mark} size={size} tint={tint} kind="agent" />
    </View>
  );
}

export function EnvironmentMark({ id, size = 20, tint = colors.textMuted }: { id: string; size?: number; tint?: string }) {
  return <MarkGlyph mark={environmentMark(id)} size={size} tint={tint} kind="machine" />;
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  fallback: { fontFamily: 'monospace', textAlign: 'center' },
});
