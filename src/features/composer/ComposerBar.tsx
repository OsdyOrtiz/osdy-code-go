import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { ComposerEffort, ContextUsage, PreviewAttachment } from '../../preview/composer';
import { Icon } from '../../ui/Icon';
import { colors, font, radii, spacing, typeSize } from '../../ui/theme';
import { composerCopy } from './copy';
import { SimulatedChip } from './parts';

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
        {attaching ? <Text style={styles.label} accessibilityLiveRegion="polite">…</Text> :
          <Icon name="clip" size={20} color={colors.muted} />}
      </Control>
      <Control label={`${t.model}: ${model}`} onPress={onModelPress}>
        <View style={styles.pill}>
          <Text style={styles.pillText} numberOfLines={1}>{model}</Text>
          <Icon name="down" size={12} color={colors.muted} />
        </View>
      </Control>
      <Control label={`${t.effort}: ${t.efforts[effort]}`} onPress={onEffortPress}>
        <View style={styles.pill}>
          <Icon name="bolt" size={12} color={colors.muted} />
          <Text style={styles.pillText} numberOfLines={1}>{t.efforts[effort]}</Text>
        </View>
      </Control>
      <Control label={`${t.context}: ${percent}`} onPress={onContextPress}>
        <ContextRing percent={context.percent} />
      </Control>
      {/* The sheets and the attach label already say the preview is simulated; a chip here crowds the narrow cover screen. */}
      <View style={styles.end}>{send}</View>
    </View>
  );
}

function ContextRing({ percent }: { percent: number }) {
  const radius = 13;
  const circumference = 2 * Math.PI * radius;
  const used = Math.max(0, Math.min(100, percent));
  return (
    <View style={styles.context}>
      <Svg width={32} height={32} viewBox="0 0 32 32" fill="none" accessible={false}>
        <Circle cx={16} cy={16} r={radius} stroke={colors.border} strokeWidth={2.5} />
        {used > 0 && <Circle cx={16} cy={16} r={radius} stroke={colors.accent} strokeWidth={2.5}
          strokeDasharray={`${circumference * used / 100} ${circumference}`} strokeLinecap="round"
          transform="rotate(-90 16 16)" />}
      </Svg>
      <Text style={styles.percent} numberOfLines={1}>{percent}%</Text>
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
  strip: { flexDirection: 'row', alignItems: 'center', columnGap: spacing.xs },
  end: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center',
    justifyContent: 'flex-end', gap: spacing.xs, flexShrink: 1 },
  badge: { alignItems: 'center', flexShrink: 1 },
  target: { minWidth: 44, minHeight: 44, maxWidth: '100%', flexShrink: 1, justifyContent: 'center', alignItems: 'center' },
  tray: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  dim: { opacity: 0.6 },
  pill: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    borderRadius: radii.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  pillText: { color: colors.muted, fontSize: typeSize.caption, ...font.semibold, flexShrink: 1 },
  label: { ...font.regular, fontSize: typeSize.caption, color: colors.fg },
  mono: { ...font.mono },
  percent: { position: 'absolute', textAlign: 'center', color: colors.muted, ...font.regular, fontSize: 9, fontVariant: ['tabular-nums'] },
  context: { alignItems: 'center', justifyContent: 'center' },
  file: { backgroundColor: colors.surface, paddingHorizontal: spacing.md, paddingVertical: spacing.xs,
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: radii.pill },
  filename: { flexShrink: 1 },
});
