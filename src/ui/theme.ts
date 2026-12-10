export const colors = {
  bg: '#15112b',
  fg: '#c0caf5',
  accent: '#bb9af7',
  brand: '#739bfd',
  amber: '#e0af68',
  teal: '#7dcfff',
  wordmarkOsdy: '#7aa2f7',
  ok: '#8ccf7e',
  warn: '#e5c07b',
  danger: '#e06c75',
  // Neon Console artboard color-mix(in srgb, ...), rounded to 8-bit channels.
  window: '#1a1731',
  panel: '#1d1834',
  screen: '#1e1a36',
  popover: '#201b38',
  surface: '#241f3d',
  raised: '#2e2849',
  hover: '#3a3358',
  well: '#18142f',
  border: '#373054',
  muted: '#9096bc',
  faint: '#6e7194',
  onAccent: '#221c3b',
  glass: 'rgba(21, 17, 43, 0.90)',
  glassBorder: 'rgba(192, 202, 245, 0.09)',
  sky: ['#0c0a22', '#1a1240', '#2a1a52', '#45206a', '#6a2a78'],
} as const;

export const radii = { xs: 6, well: 8, card: 12, pane: 16, island: 18, pill: 999 } as const;
export const spacing = { xs: 4, sm: 6, md: 8, lg: 12, xl: 16, xxl: 20 } as const;
export const typeSize = { caption: 12, small: 13, label: 14, body: 16, title: 18, heading: 26 } as const;
// Explicit families keep the chosen weights even when Android's system font is customized.
export const font = {
  regular: { fontFamily: 'Inter_400Regular' },
  medium: { fontFamily: 'Inter_500Medium' },
  semibold: { fontFamily: 'Inter_600SemiBold' },
  bold: { fontFamily: 'Inter_700Bold' },
  extrabold: { fontFamily: 'Inter_800ExtraBold' },
  italic: { fontFamily: 'Inter_400Regular_Italic' },
  extraboldItalic: { fontFamily: 'Inter_800ExtraBold_Italic' },
  mono: { fontFamily: 'JetBrainsMono_400Regular' },
  monoBold: { fontFamily: 'JetBrainsMono_700Bold' },
} as const;
