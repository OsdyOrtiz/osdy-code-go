import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { PreviewAttachment } from '../../preview/composer';
import { Icon } from '../../ui/Icon';
import { colors, font, radii, spacing, typeSize } from '../../ui/theme';
import { composerCopy, effortName } from './copy';
import { SimulatedChip } from './parts';

type AttachProps = {
  onAttach: () => void;
  /** Disables the attach control while an attachment is being added. */
  attaching?: boolean;
};
type ModelEffortProps = {
  /** The selected model's name; without it the button shows a neutral label. */
  model?: string;
  /** Only when the model thinks. */
  effort?: string;
  /** Opens the shared model and effort sheet. */
  onModelPress: () => void;
};

/** Controls for the expanded editor; the caller owns the input and sheets. */
export type ComposerBarProps = AttachProps & ModelEffortProps & {
  /** The context ring, only while the desktop shows it; `estimated` numbers get a `~`. */
  context?: { percent?: number; estimated?: boolean };
  onContextPress: () => void;
  /** Optional compact permission picker, without the header summary. */
  permission?: ReactNode;
  /** Caller-owned send, stop, or steer actions; omit when the caller places them beside the input. */
  send?: ReactNode;
};

export function ComposerBar({ model, effort, context, onAttach, attaching, onModelPress,
  onContextPress, permission, send }: ComposerBarProps) {
  const t = composerCopy();
  return (
    <View testID="composer-bar" style={[styles.strip, styles.full]}>
      <View style={[styles.strip, styles.controls]}>
        <AttachControl onAttach={onAttach} attaching={attaching} />
        <ModelEffortControl model={model} effort={effort} onModelPress={onModelPress} />
        {context && <Control label={`${t.context}: ${contextLabel(context)}`} onPress={onContextPress}>
          <ContextRing percent={context.percent ?? 0} label={contextLabel(context)} />
        </Control>}
        {permission}
      </View>
      {/* Move the actions together if the controls and actions cannot all fit on one line. */}
      {send !== undefined && <View style={styles.end}>{send}</View>}
    </View>
  );
}

function AttachControl({ onAttach, attaching }: AttachProps) {
  const t = composerCopy();
  return (
    <Control label={`${attaching ? t.attaching : t.attach} (${t.simulated})`} onPress={onAttach} disabled={attaching}>
      {attaching ? <Text style={styles.label} accessibilityLiveRegion="polite">…</Text> :
        <Icon name="clip" size={20} color={colors.muted} />}
    </Control>
  );
}

function ModelEffortControl({ model, effort, onModelPress }: ModelEffortProps) {
  const t = composerCopy();
  const effortLabel = model && effort ? effortName(effort) : undefined;
  return (
    <Control label={model ? [`${t.model}: ${model}`, effortLabel].filter(Boolean).join(' · ') : t.model}
      onPress={onModelPress}>
      <View style={styles.pill}>
        <Text style={styles.pillText}>{model ?? t.model}</Text>
        {effortLabel && <>
          <Text style={styles.pillText} accessible={false}>·</Text>
          <Icon name="bolt" size={12} color={colors.muted} />
          <Text style={styles.pillText}>{effortLabel}</Text>
        </>}
      </View>
    </Control>
  );
}

/** "26%", "~26%" for compaction's estimate, or "–" when the desktop doesn't know the percent. */
export function contextLabel({ percent, estimated }: { percent?: number; estimated?: boolean }) {
  return percent === undefined ? '–' : `${estimated ? '~' : ''}${percent}%`;
}

function ContextRing({ percent, label }: { percent: number; label: string }) {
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
      <Text style={styles.percent} numberOfLines={1}>{label}</Text>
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
  full: { flexWrap: 'wrap' },
  controls: { maxWidth: '100%' },
  end: { marginLeft: 'auto' },
  badge: { alignItems: 'center', flexShrink: 1 },
  target: { minWidth: 44, minHeight: 44, maxWidth: '100%', flexShrink: 1, justifyContent: 'center', alignItems: 'center' },
  tray: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  dim: { opacity: 0.6 },
  pill: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 2,
    borderRadius: radii.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  pillText: { color: colors.muted, fontSize: typeSize.caption, ...font.semibold, flexShrink: 0 },
  label: { ...font.regular, fontSize: typeSize.caption, color: colors.fg },
  mono: { ...font.mono },
  percent: { position: 'absolute', textAlign: 'center', color: colors.muted, ...font.regular, fontSize: 9, fontVariant: ['tabular-nums'] },
  context: { alignItems: 'center', justifyContent: 'center' },
  file: { backgroundColor: colors.surface, paddingHorizontal: spacing.md, paddingVertical: spacing.xs,
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: radii.pill },
  filename: { flexShrink: 1 },
});
