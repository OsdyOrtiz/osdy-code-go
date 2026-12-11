import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { mix } from './palette';
import { colors, currentTheme, DEFAULT_THEME, font, radii, spacing, themed, typeSize } from './theme';

// The Neon Console artboard's tints; other themes mix the tone into their surface.
const tint = (artboard: string, tone: string) =>
  currentTheme().name === DEFAULT_THEME ? artboard : mix(colors.surface, tone, 0.16);

const palette = themed(() => ({
  need: { dot: colors.warn, ink: colors.warn, fill: tint('#362d38', colors.warn) },
  work: { dot: colors.brand, ink: currentTheme().name === DEFAULT_THEME ? '#8aa9fb' : colors.brand, fill: tint('#24274d', colors.brand) },
  sub: { dot: colors.accent, ink: colors.fg, fill: colors.surface },
  jobs: { dot: colors.amber, ink: colors.fg, fill: colors.surface },
  ok: { dot: colors.ok, ink: colors.ok, fill: tint('#262c37', colors.ok) },
  idle: { dot: colors.faint, ink: colors.fg, fill: colors.surface },
  danger: { dot: colors.danger, ink: colors.danger, fill: colors.surface },
}));

export type ChipTone = keyof typeof palette;
export type ChipProps = { label: string; tone: ChipTone; style?: StyleProp<ViewStyle> };

export function Chip({ label, tone, style }: ChipProps) {
  const { dot, ink, fill } = palette[tone];
  return (
    <View style={[styles.chip, { backgroundColor: fill }, style]}>
      <View accessible={false} style={[styles.dot, { backgroundColor: dot }]} />
      <Text style={[styles.label, { color: ink }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    minHeight: 22, paddingHorizontal: spacing.md, paddingVertical: 2, borderRadius: radii.pill,
  },
  dot: { width: 7, height: 7, borderRadius: radii.pill, flexShrink: 0 },
  label: { fontSize: typeSize.caption, ...font.semibold, flexShrink: 1 },
});
