import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, font, radii, spacing, typeSize } from './theme';

const palette = {
  need: { dot: colors.warn, ink: colors.warn, fill: '#362d38' },
  work: { dot: colors.brand, ink: '#8aa9fb', fill: '#24274d' },
  sub: { dot: colors.accent, ink: colors.fg, fill: colors.surface },
  jobs: { dot: colors.amber, ink: colors.fg, fill: colors.surface },
  ok: { dot: colors.ok, ink: colors.ok, fill: '#262c37' },
  idle: { dot: colors.faint, ink: colors.fg, fill: colors.surface },
  danger: { dot: colors.danger, ink: colors.danger, fill: colors.surface },
} as const;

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
