/**
 * The readable view of the same terminal stream.
 *
 * The xterm grid cannot join Arabic letters or lay a line out right-to-left, so
 * a line of Arabic arrives there as disconnected, left-to-right glyphs. This
 * component renders the same bytes through React Native's text engine, which
 * shapes and bidi-orders Arabic properly on Android and in the browser. It reads
 * the stream; it does not change it, and the terminal keeps running underneath.
 */
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { arabicOnly, type ArabicLine } from './arabic';
import { colors, fonts, radius, spacing, typeScale } from '../theme';

export function ArabicOutput({
  buffer,
  sample,
  emptyNote = 'No Arabic text in this session yet. Lines appear here as the agent writes them.',
}: {
  /** Raw terminal buffer. Ignored when `sample` is given. */
  buffer?: string;
  /** Fixed lines, for the settings preview. */
  sample?: ArabicLine[];
  emptyNote?: string;
}) {
  const lines = useMemo<ArabicLine[]>(
    () => sample ?? arabicOnly(buffer ?? '', 400),
    [sample, buffer],
  );

  if (lines.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>{emptyNote}</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.wrap} contentContainerStyle={styles.body}>
      {lines.map((line, index) => (
        <Text
          key={`${index}-${line.text.slice(0, 12)}`}
          // Arabic lines read right to left; a mixed line still resolves through
          // the platform's bidi algorithm once the base direction is set.
          style={[styles.line, line.rtl ? styles.lineRtl : styles.lineLtr]}
          selectable
        >
          {line.text}
        </Text>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.terminalBg },
  body: { padding: spacing.md, gap: 6 },
  line: {
    fontSize: typeScale.caption,
    lineHeight: 24,
    color: colors.terminalFg,
  },
  lineRtl: {
    fontFamily: fonts.arabic,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  lineLtr: {
    fontFamily: fonts.mono,
    textAlign: 'left',
    writingDirection: 'ltr',
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: colors.terminalBg,
  },
  emptyText: { color: colors.textMuted, fontSize: typeScale.caption, textAlign: 'center', lineHeight: 20 },
  card: { borderRadius: radius.md },
});
