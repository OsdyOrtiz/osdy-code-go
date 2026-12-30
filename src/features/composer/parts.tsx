import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../ui/Button';
import { Glass } from '../../ui/Glass';
import { alpha } from '../../ui/palette';
import { colors, currentTheme, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { useWideLayout } from '../../ui/useWideLayout';
import { composerCopy } from './copy';
import { AppModal } from '../../ui/AppModal';

export function UsageBar({ percent }: { percent: number }) {
  return (
    <View style={styles.track} accessible={false}>
      <View style={[styles.fill, { width: `${Math.max(0, Math.min(100, percent))}%` }]} />
    </View>
  );
}

export function ComposerSheet({ title, onClose, closingDisabled, actions, centered, children }: {
  title: string; onClose: () => void; closingDisabled?: boolean;
  /** Show as a dialog in the middle of the screen instead of a bottom sheet. */
  centered?: boolean;
  /** Header buttons before Close. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const wide = useWideLayout();
  const close = composerCopy().close;
  return (
    <AppModal transparent animationType="none" supportedOrientations={['portrait', 'landscape']}
      onRequestClose={closingDisabled ? () => {} : onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={[styles.overlay, wide && styles.wideOverlay, centered && styles.centeredOverlay]} pointerEvents="box-none">
          <Pressable accessible={false} importantForAccessibility="no" disabled={closingDisabled}
            style={StyleSheet.absoluteFill} onPress={onClose} />
          <Glass accessibilityViewIsModal style={[styles.sheet, wide && styles.wideSheet, centered && styles.centeredSheet]}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={[styles.heading, styles.title]}>{title}</Text>
              {actions}
              <Button title={close} variant="ghost" disabled={closingDisabled} onPress={onClose} />
            </View>
            <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
          </Glass>
        </SafeAreaView>
      </SafeAreaProvider>
    </AppModal>
  );
}

/** Caret, selection and keyboard colors for a TextInput, read from the active theme at render time. */
export const inputColors = () => ({
  cursorColor: colors.accent,
  selectionHandleColor: colors.accent,
  // Translucent so selected text stays readable on Android, where this fills the selection box.
  selectionColor: alpha(colors.accent, 0.4),
  keyboardAppearance: currentTheme().light ? 'light' : 'dark',
} as const);

export const textStyles = themedStyles(() => ({
  label: { color: colors.fg, fontSize: typeSize.label, ...font.semibold },
  meta: { color: colors.muted, ...font.regular, fontSize: typeSize.small },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
}));

const styles = themedStyles(() => ({
  track: { height: 4, backgroundColor: colors.raised, borderRadius: radii.pill, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.accent },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.44)' },
  wideOverlay: { alignItems: 'flex-end' },
  centeredOverlay: { justifyContent: 'center', alignItems: 'center', padding: spacing.lg },
  centeredSheet: { width: '100%', maxWidth: 360, margin: 0 },
  sheet: { backgroundColor: colors.popover, borderRadius: radii.island, borderColor: colors.border,
    padding: spacing.lg, gap: spacing.md, maxHeight: '90%' },
  wideSheet: { width: 360, margin: spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heading: { color: colors.fg, fontSize: typeSize.title, ...font.semibold },
  title: { flex: 1 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: spacing.md },
}));
