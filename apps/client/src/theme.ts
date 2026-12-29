import { Platform } from 'react-native';

/**
 * ChaosHQ Design System Tokens (iOS HIG + Android Material 3)
 * - Light mode default: #F8F9FF ground, #FFFFFF cards, #EFF4FF secondary panels
 * - Primary: Cobalt (#0037B0 / #1D4ED8) for primary creation, active nav, sign-in
 * - Secondary: Calm Teal (#006A63 / #99EFE5) for claimed/covered roles
 * - Tertiary: Magenta-Rose (#8E004B / #B90064) for prep metadata & creative accents
 * - Warning: Warm Amber (#8C5A00 / #FFDEA8 / #4D2F00) strictly for unclaimed roles
 */
export const COLORS = {
  // Surfaces & Canvas (Light default)
  canvas: '#F8F9FF',
  surface: '#FFFFFF',
  surfaceLow: '#EFF4FF',
  subtle: '#E5EEFF',
  surfaceHigh: '#DCE9FF',
  mutedBg: '#D3E4FE',

  // Ink & Outlines
  inkPrimary: '#0B1C30',
  inkSecondary: '#434655',
  inkMuted: '#747686',
  borderSubtle: '#DCE3F4',
  borderStrong: '#C4C5D7',

  // Primary: Cobalt (#0037B0)
  primary: '#0037B0',
  onPrimary: '#FFFFFF',
  primaryContainer: '#1D4ED8',
  onPrimaryContainer: '#CAD3FF',

  // Secondary: Calm Teal (#006A63) — claimed / covered roles
  sage: '#006A63',
  sageBg: '#E6FAF7',
  sageContainer: '#99EFE5',
  onSageContainer: '#00504A',
  sageBorder: '#99EFE5',

  // Primary / Flow Blue (used for info banners, guides, school)
  slate: '#0037B0',
  slateBg: '#EFF4FF',
  slateBorder: '#C4C5D7',

  // Tertiary: Magenta-Rose (#8E004B) — prep metadata & creative accents
  triage: '#8E004B',
  triageBg: '#FFF0F5',
  triageContainer: '#B90064',
  triageBorder: '#FFD9E2',

  // Warning: Warm Amber (#8C5A00 / #FFDEA8) — strictly unclaimed roles
  amber: '#8C5A00',
  amberBg: '#FFDEA8',
  amberInk: '#4D2F00',
  amberBorder: '#E9BD72',

  // Error
  error: '#BA1A1A',
  errorBg: '#FFDAD6',
  onErrorContainer: '#93000A',

  // Raw brand gradient stops (squiggle -> checkmark)
  brandMagenta: '#B90064',
  brandViolet: '#4F46E5',
  brandBlue: '#1D4ED8',
  brandTeal: '#006A63',
  brandNavy: '#0B1C30',
} as const;

export const DARK_COLORS = {
  background: '#031427',
  onBackground: '#D3E4FE',
  surface: '#031427',
  surfaceLowest: '#000F21',
  surfaceLow: '#0B1C30',
  surfaceContainer: '#102034',
  surfaceHigh: '#1B2B3F',
  surfaceHighest: '#26364A',
  onSurface: '#D3E4FE',
  onSurfaceVariant: '#C4C5D7',
  outline: '#8E90A0',
  outlineVariant: '#434655',
  primary: '#B7C4FF',
  onPrimary: '#002682',
  primaryContainer: '#1D4ED8',
  onPrimaryContainer: '#CAD3FF',
  secondary: '#80D5CB',
  onSecondary: '#003733',
  secondaryContainer: '#007068',
  onSecondaryContainer: '#9AF0E5',
  tertiary: '#FFB0C8',
  onTertiary: '#650034',
  tertiaryContainer: '#8A0049',
  onTertiaryContainer: '#FF90B6',
  warningContainer: '#FFDEA8',
  onWarningContainer: '#4D2F00',
  error: '#FFB4AB',
  errorContainer: '#93000A',
} as const;

export const FONTS = {
  display: Platform.select({
    web: "'Afacad Flux', 'Instrument Sans', -apple-system, BlinkMacSystemFont, sans-serif",
    default: 'System',
  }),
  body: Platform.select({
    web: "'Instrument Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    default: 'System',
  }),
  mono: Platform.select({
    web: "'Spline Sans Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
    default: 'Courier',
  }),
} as const;

export const RADII = {
  sm: 8,
  control: 10,
  card: 16,
  lg: 20,
  xl: 24,
  full: 9999,
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  section: 40,
} as const;
