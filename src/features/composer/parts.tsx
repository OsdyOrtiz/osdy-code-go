import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Glass } from '../../ui/Glass';
import { colors, font, radii, spacing, typeSize } from '../../ui/theme';
import { useWideLayout } from '../../ui/useWideLayout';
import { composerCopy } from './copy';

export function SimulatedChip() {
  return <Chip label={composerCopy().simulated} tone="sub" />;
}

export function UsageBar({ percent }: { percent: number }) {
  return (
    <View style={styles.track} accessible={false}>
      <View style={[styles.fill, { width: `${Math.max(0, Math.min(100, percent))}%` }]} />
    </View>
  );
}

export function ComposerSheet({ title, onClose, closingDisabled, simulated, children }: {
  title: string; onClose: () => void; closingDisabled?: boolean; simulated?: boolean; children: ReactNode;
}) {
  const wide = useWideLayout();
  const close = composerCopy().close;
  return (
    <Modal transparent animationType="none" supportedOrientations={['portrait', 'landscape']}
      onRequestClose={closingDisabled ? () => {} : onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={[styles.overlay, wide && styles.wideOverlay]} pointerEvents="box-none">
          <Pressable accessible={false} importantForAccessibility="no" disabled={closingDisabled}
            style={StyleSheet.absoluteFill} onPress={onClose} />
          <Glass accessibilityViewIsModal style={[styles.sheet, wide && styles.wideSheet]}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={[styles.heading, styles.title]}>{title}</Text>
              <Button title={close} variant="ghost" disabled={closingDisabled} onPress={onClose} />
            </View>
            {simulated && <SimulatedChip />}
            <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
              {children}
            </ScrollView>
          </Glass>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

export const textStyles = StyleSheet.create({
  label: { color: colors.fg, fontSize: typeSize.label, ...font.semibold },
  meta: { color: colors.muted, ...font.regular, fontSize: typeSize.small },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
});

const styles = StyleSheet.create({
  track: { height: 4, backgroundColor: colors.raised, borderRadius: radii.pill, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.accent },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.44)' },
  wideOverlay: { alignItems: 'flex-end' },
  sheet: { backgroundColor: colors.popover, borderRadius: radii.island, borderColor: colors.border,
    padding: spacing.lg, gap: spacing.md, maxHeight: '90%' },
  wideSheet: { width: 360, margin: spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heading: { color: colors.fg, fontSize: typeSize.title, ...font.semibold },
  title: { flex: 1 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: spacing.md },
});
