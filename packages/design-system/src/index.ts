/**
 * Agent Hub design system tokens.
 * Dark-first premium developer workspace. Electric blue accents, restrained cyan.
 * These are the ONLY sanctioned color values — components must consume tokens,
 * never hardcode hex.
 */

export const palette = {
  // surfaces
  background: '#0B0F17',
  backgroundSecondary: '#101722',
  surface: '#151E2B',
  surfaceElevated: '#182231',
  // brand
  primaryBlue: '#5B8CFF',
  secondaryBlue: '#3478F6',
  accentCyan: '#48D8D0',
  // feedback
  success: '#22C55E',
  warning: '#F5B942',
  error: '#F05252',
  // text
  textPrimary: '#F5F7FB',
  textSecondary: '#9BA9BB',
  // lines
  border: '#263244',
} as const;

export type Palette = typeof palette;

export const theme = {
  colors: {
    bg: palette.background,
    bgSecondary: palette.backgroundSecondary,
    surface: palette.surface,
    surfaceElevated: palette.surfaceElevated,
    brand: palette.primaryBlue,
    brandDeep: palette.secondaryBlue,
    accent: palette.accentCyan,
    success: palette.success,
    warning: palette.warning,
    error: palette.error,
    textPrimary: palette.textPrimary,
    textSecondary: palette.textSecondary,
    textMuted: '#6E7D92',
    border: palette.border,
    // semantic
    statusActive: palette.success,
    statusPending: palette.warning,
    statusOffline: palette.error,
    terminalBg: '#0A0E15',
    terminalFg: '#E6EDF6',
    terminalCursor: palette.primaryBlue,
  },
  fonts: {
    interface: 'Inter_400Regular',
    interfaceMedium: 'Inter_500Medium',
    interfaceSemiBold: 'Inter_600SemiBold',
    interfaceBold: 'Inter_700Bold',
    mono: 'IBMPlexMono_400Regular',
    monoMedium: 'IBMPlexMono_500Medium',
    arabic: 'IBMPlexSansArabic_400Regular',
    arabicMedium: 'IBMPlexSansArabic_500Medium',
  },
  radius: {
    sm: 6,
    md: 10,
    lg: 14,
    xl: 20,
    pill: 999,
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
  },
  typeScale: {
    display: 30,
    h1: 26,
    h2: 21,
    h3: 17,
    body: 15,
    caption: 13,
    micro: 11,
  },
  motion: {
    fast: 120,
    base: 200,
    slow: 380,
  },
  touch: {
    minTarget: 44,
  },
  terminal: {
    defaultFontSize: 13,
    minFontSize: 9,
    maxFontSize: 20,
    lineHeightRatio: 1.22,
  },
} as const;

export type Theme = typeof theme;
export default theme;
