import { StyleSheet } from 'react-native';
import { mix } from '../../ui/palette';
import { colors, currentTheme, font, radii, spacing, themedStyles, themes } from '../../ui/theme';
import type { Tone } from './specs';

/** A tone's color role (desktop `ui::chip` tones). */
export function toneColor(tone: Tone): string {
  switch (tone) {
    case 'success': return colors.ok;
    case 'danger': return colors.danger;
    case 'warning': return colors.warn;
    case 'info': return colors.brand;
    default: return colors.muted;
  }
}

/** Series colors in order, from the theme's roles. */
export const seriesColors = () => [colors.brand, colors.teal, colors.amber, colors.magenta, colors.ok, colors.accent,
  colors.danger, colors.warn];

/** The desktop's SVG exports use its light palette: on a dark theme they sit on a light theme's surface. */
export const svgBackground = () => currentTheme().light ? colors.surface :
  themes.find((theme) => theme.light)?.palette.surface ?? colors.fg;

/** A chip's fill in its color. */
export const chipFill = (color: string) => mix(colors.surface, color, 0.16);

export const look = themedStyles(() => ({
  muted: { color: colors.muted, ...font.regular, fontSize: 12, lineHeight: 17 },
  faint: { color: colors.faint, ...font.regular, fontSize: 12 },
  body: { color: colors.fg, ...font.regular, fontSize: 13, lineHeight: 19 },
  strong: { color: colors.fg, ...font.semibold, fontSize: 13 },
  label: { color: colors.muted, ...font.medium, fontSize: 12 },
  mono: { color: colors.fg, ...font.mono, fontSize: 12, lineHeight: 18 },
  chip: { alignSelf: 'flex-start', ...font.medium, fontSize: 11, borderRadius: radii.pill, overflow: 'hidden',
    paddingHorizontal: spacing.md, paddingVertical: 1 },
  well: { backgroundColor: colors.well, borderRadius: radii.well, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  gap: { gap: spacing.sm },
}));
