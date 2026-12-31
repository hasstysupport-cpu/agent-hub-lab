import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Box } from 'lucide-react-native';
import type { CatalogStatus, RuntimeKind } from '@agenthub/catalog';
import type { EnvironmentCatalogItem } from '@agenthub/catalog';
import { catalogAssetSource, catalogLogo } from './logo-map';
import { colors, fonts, radius, typeScale } from '../theme';

export const STATUS_TONE: Record<CatalogStatus, 'success' | 'warning' | 'error' | 'neutral' | 'brand'> = {
  verified: 'success',
  candidate: 'brand',
  needs_auth: 'warning',
  needs_configuration: 'warning',
  experimental: 'warning',
  legacy: 'neutral',
  archived: 'neutral',
  unavailable: 'error',
  not_tested: 'neutral',
};

export const STATUS_LABEL: Record<CatalogStatus, string> = {
  verified: 'Verified',
  candidate: 'Candidate',
  needs_auth: 'Needs login',
  needs_configuration: 'Needs setup',
  experimental: 'Experimental',
  legacy: 'Legacy',
  archived: 'Archived',
  unavailable: 'Unavailable',
  not_tested: 'Not tested',
};

export const SURFACE_LABEL: Record<string, string> = {
  cli: 'CLI',
  tui: 'Terminal UI',
  'ide-extension': 'IDE extension',
  'desktop-app': 'Desktop app',
  'web-app': 'Web app',
  'cloud-agent': 'Cloud agent',
  api: 'API',
  sdk: 'SDK',
  'review-bot': 'Review bot',
  'agent-platform': 'Agent platform',
};

export const SOURCE_KIND_LABEL: Record<string, string> = {
  'simple-icons': 'Simple Icons',
  'official-repository-or-brand-site': "the project's own repository or site",
  'official-website-asset': "the project's own website",
  'official-brand-kit': "the brand's own asset kit",
  'simple-icons-or-official-asset': 'Simple Icons or the project\'s own site',
};

/** What a mark is sourced from, as a sentence a person can read. */
export function describeMarkSource(logoId: string | null): string {
  if (!logoId) return '';
  const asset = catalogAssetSource(logoId);
  if (!asset) return '';
  const kind = SOURCE_KIND_LABEL[asset.sourceKind] ?? asset.sourceKind;
  const version = asset.simpleIconsVersion ? ` (v${asset.simpleIconsVersion})` : '';
  return `${kind}${version} — ${asset.sourceUrl}`;
}

export function markUsageNote(logoId: string | null): string {
  if (!logoId) return '';
  return catalogAssetSource(logoId)?.usageNote ?? '';
}

/**
 * Whether a session can be started on this environment, said plainly. A runtime
 * like Docker is present inside a job; it is not somewhere a session starts, and
 * the card must not imply it is.
 */
export function environmentAvailability(item: EnvironmentCatalogItem): {
  text: string;
  tone: 'success' | 'warning' | 'neutral';
  headline: string;
} {
  const runsSessions = item.available && item.runnerLabels.length > 0;
  if (runsSessions) {
    return {
      text: 'Can start a session',
      tone: 'success',
      headline:
        item.runtimeKind === 'github-hosted-runner'
          ? `Can start a session here. GitHub hosts it as ${item.runnerLabels.join(', ')}.`
          : `Can start a session here. Runs as ${RUNTIME_LABEL[item.runtimeKind].toLowerCase()} on ${item.runnerLabels.join(', ')}.`,
    };
  }
  if (item.runtimeKind === 'catalog-only') {
    return {
      text: 'Not hosted here',
      tone: 'warning',
      headline:
        'Not hosted here. This entry is in the catalogue for reference; Agent Hub cannot start a session on it.',
    };
  }
  if (item.category === 'runtime') {
    return {
      text: 'Inside a job',
      tone: 'neutral',
      headline: `Available inside a job, not as a place a session starts. ${item.provider}.`,
    };
  }
  return {
    text: 'Not available here',
    tone: 'warning',
    headline: 'Not available here right now. See the official site for what it needs.',
  };
}

export const RUNTIME_LABEL: Record<RuntimeKind, string> = {
  'github-hosted-runner': 'GitHub runner',
  container: 'Container',
  vm: 'Virtual machine',
  emulator: 'Emulator',
  simulator: 'Simulator',
  wsl: 'WSL',
  'external-cloud': 'External cloud',
  'self-hosted': 'Self-hosted',
  'catalog-only': 'Not hosted',
};

/**
 * The mark slot. Every card and detail header uses this, so a product whose
 * brand asset could not be sourced shows a slot of exactly the same size that
 * says "no mark" instead of borrowing a generic icon. The tile is light on
 * purpose: brand marks that ship as near-black stay visible on the dark card.
 */
export function CatalogMark({ logoId, size = 44 }: { logoId: string | null; size?: number }) {
  const source = logoId ? catalogLogo(logoId) : null;
  if (!source) {
    return (
      <View accessibilityLabel="Generic tool icon; no verified brand mark" style={[styles.tile, styles.tileEmpty, { width: size, height: size }]}>
        <Box size={Math.max(16, size - 20)} color={colors.textMuted} strokeWidth={1.7}/>
      </View>
    );
  }
  return (
    <View style={[styles.tile, { width: size, height: size }]}>
      <Image source={source} style={{ width: size - 16, height: size - 16 }} resizeMode="contain" />
    </View>
  );
}

export const markStyles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.94)',
  },
  tileEmpty: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: 8,
    lineHeight: 10,
    textAlign: 'center',
    fontFamily: fonts.interfaceMedium,
  },
});

const styles = markStyles;

/** Small tone-coloured pill, matching the app's Badge look without pulling it in. */
export function Pill({
  text,
  tone = 'neutral',
}: {
  text: string;
  tone?: 'neutral' | 'success' | 'warning' | 'error' | 'brand';
}) {
  const tint =
    tone === 'success'
      ? colors.success
      : tone === 'warning'
        ? colors.warning
        : tone === 'error'
          ? colors.error
          : tone === 'brand'
            ? colors.brand
            : colors.textMuted;
  return (
    <View style={[pill.wrap, { borderColor: tint }]}>
      <Text style={[pill.text, { color: tint }]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

const pill = StyleSheet.create({
  wrap: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  text: { fontSize: typeScale.micro, fontFamily: fonts.interfaceMedium },
});
