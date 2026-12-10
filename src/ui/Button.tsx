import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { colors, font, radii, spacing, themedStyles, typeSize } from './theme';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type IconButtonVariant = 'send' | 'stop';

type ControlProps = {
  title: string;
  onPress: NonNullable<PressableProps['onPress']>;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};
export type ButtonProps = ControlProps & { variant?: ButtonVariant };
export type IconButtonProps = ControlProps & { variant: IconButtonVariant; icon: (color: string) => ReactNode };

const palette = {
  primary: { backgroundColor: colors.accent, ink: colors.onAccent },
  secondary: { backgroundColor: colors.surface, ink: colors.fg },
  ghost: { backgroundColor: 'transparent', ink: colors.muted },
  send: { backgroundColor: colors.wordmarkOsdy, ink: colors.bg },
  stop: { backgroundColor: colors.raised, ink: colors.fg },
} as const;

export function Button({ title, onPress, disabled = false, variant = 'secondary', style }: ButtonProps) {
  const { backgroundColor, ink } = palette[variant];
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.base, { backgroundColor }, style, disabled ? styles.disabled : pressed && styles.pressed]}>
      <Text style={[styles.label, { color: ink }]}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({ title, onPress, disabled = false, variant, icon, style }: IconButtonProps) {
  const { backgroundColor, ink } = palette[variant];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled }} disabled={disabled}
      onPress={onPress} style={({ pressed }) => [
        styles.base, styles.round, { backgroundColor }, variant === 'stop' && styles.stop,
        style, disabled ? styles.disabled : pressed && styles.pressed,
      ]}>
      {icon(ink)}
    </Pressable>
  );
}

const styles = themedStyles(() => ({
  base: {
    minWidth: 44, minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radii.card,
    alignItems: 'center', justifyContent: 'center',
  },
  round: { width: 44, height: 44, borderRadius: radii.pill, paddingHorizontal: 0, flexShrink: 0 },
  stop: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  label: { fontSize: typeSize.label, ...font.semibold, textAlign: 'center' },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
}));
