import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ComposerEffort, ContextUsage, PreviewAttachment } from '../../preview/composer';
import { colors, mono, radii, spacing, typeSize } from '../../ui/theme';
import { composerCopy } from './copy';
import { SimulatedChip, UsageBar } from './parts';

export type ComposerBarProps = {
  model: string;
  effort: ComposerEffort;
  context: ContextUsage;
  onAttach: () => void;
  attaching?: boolean;
  onModelPress: () => void;
  onEffortPress: () => void;
  onContextPress: () => void;
  send: ReactNode;
};

export function ComposerBar({ model, effort, context, onAttach, attaching, onModelPress, onEffortPress,
  onContextPress, send }: ComposerBarProps) {
  const t = composerCopy();
  const percent = `${context.percent}%`;
  return (
    <View style={styles.strip}>
      <Control label={`${attaching ? t.attaching : t.attach} (${t.simulated})`} onPress={onAttach} disabled={attaching}>
        <Text style={styles.attach} accessibilityLiveRegion="polite">{attaching ? '…' : '📎'}</Text>
      </Control>
      <Control label={`${t.model}: ${model}`} onPress={onModelPress}>
        <Text style={styles.pill} numberOfLines={1}>{model}</Text>
      </Control>
      <Control label={`${t.effort}: ${t.efforts[effort]}`} onPress={onEffortPress}>
        <Text style={styles.pill}>{t.efforts[effort]}</Text>
      </Control>
      <Control label={`${t.context}: ${percent}`} onPress={onContextPress}>
        <View style={styles.context}>
          <Text style={[styles.label, styles.mono, styles.percent]}>{percent}</Text>
          <UsageBar percent={context.percent} />
        </View>
      </Control>
      <View style={styles.end}>
        <View style={styles.badge}><SimulatedChip /></View>
        {send}
      </View>
    </View>
  );
}

export type AttachmentTrayProps = { attachments: readonly PreviewAttachment[]; onRemove: (id: string) => void };

export function AttachmentTray({ attachments, onRemove }: AttachmentTrayProps) {
  if (!attachments.length) return null;
  const t = composerCopy();
  return (
    <View style={styles.tray}>
      <View style={styles.badge}><SimulatedChip /></View>
      {attachments.map(({ id, name }) => (
        <Control key={id} label={`${t.remove} ${name}`} onPress={() => onRemove(id)}>
          <View style={styles.file}>
            <Text style={[styles.label, styles.mono, styles.filename]} numberOfLines={1}>{name}</Text>
            <Text style={styles.label}>×</Text>
          </View>
        </Control>
      ))}
    </View>
  );
}

function Control({ label, onPress, disabled, children }: {
  label: string; onPress: () => void; disabled?: boolean; children: ReactNode;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.target, (pressed || disabled) && styles.dim]}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  end: { flexGrow: 1, marginLeft: 'auto', flexDirection: 'row', alignItems: 'center',
    justifyContent: 'flex-end', gap: spacing.sm, maxWidth: '100%' },
  badge: { alignItems: 'center', flexShrink: 1 },
  target: { minWidth: 44, minHeight: 44, maxWidth: '100%', flexShrink: 1, justifyContent: 'center', alignItems: 'center' },
  tray: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  dim: { opacity: 0.6 },
  pill: { color: colors.fg, fontSize: typeSize.caption, fontWeight: '600', backgroundColor: colors.surface,
    borderRadius: radii.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  attach: { fontSize: typeSize.title, color: colors.accent },
  label: { fontSize: typeSize.caption, color: colors.fg },
  mono: { fontFamily: mono },
  percent: { textAlign: 'center' },
  context: { alignSelf: 'stretch', gap: spacing.xs, paddingHorizontal: spacing.xs, alignItems: 'stretch' },
  file: { backgroundColor: colors.surface, paddingHorizontal: spacing.md, paddingVertical: spacing.xs,
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: radii.pill },
  filename: { flexShrink: 1 },
});
