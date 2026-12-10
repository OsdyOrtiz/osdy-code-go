import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { ComposerEffort, ContextUsage, PreviewAttachment } from '../../preview/composer';
import { Icon } from '../../ui/Icon';
import { colors, font, radii, spacing, typeSize } from '../../ui/theme';
import { composerCopy } from './copy';
import { SimulatedChip } from './parts';

type AttachProps = {
  onAttach: () => void;
  /** Disables the attach control while an attachment is being added. */
  attaching?: boolean;
};
type ModelEffortProps = {
  model: string;
  effort: ComposerEffort;
  /** Opens the shared model and effort sheet. */
  onModelPress: () => void;
};

/** Controls for the expanded editor; the caller owns the input and sheets. */
export type ComposerBarProps = AttachProps & ModelEffortProps & {
  context: ContextUsage;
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
        <Control label={`${t.context}: ${context.percent}%`} onPress={onContextPress}>
          <ContextRing percent={context.percent} />
        </Control>
        {permission}
      </View>
      {/* Move the actions together if the controls and actions cannot all fit on one line. */}
      {send !== undefined && <View style={styles.end}>{send}</View>}
    </View>
  );
}

/** Collapsed editor for narrow screens; the caller owns expansion and input focus. */
export type ComposerCapsuleProps = AttachProps & ModelEffortProps & {
  /** Visible placeholder and accessible name for the expand action. */
  placeholder: string;
  onExpand: () => void;
  /** Caller-owned send/stop action, kept at the right edge. */
  send?: ReactNode;
};

export function ComposerCapsule({ model, effort, onAttach, attaching, onModelPress,
  placeholder, onExpand, send }: ComposerCapsuleProps) {
  return (
    <View testID="composer-capsule" style={[styles.strip, styles.capsule]}>
      <AttachControl onAttach={onAttach} attaching={attaching} />
      <ModelEffortControl model={model} effort={effort} onModelPress={onModelPress} />
      <Pressable accessibilityRole="button" accessibilityLabel={placeholder} onPress={onExpand}
        style={({ pressed }) => [styles.expand, pressed && styles.dim]}>
        <Text style={styles.placeholder} numberOfLines={1}>{placeholder}</Text>
      </Pressable>
      {send}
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
  const effortLabel = t.efforts[effort];
  return (
    <Control label={`${t.model}: ${model} · ${effortLabel}`} onPress={onModelPress}>
      <View style={styles.pill}>
        <Text style={styles.pillText}>{model}</Text>
        <Text style={styles.pillText} accessible={false}>·</Text>
        <Icon name="bolt" size={12} color={colors.muted} />
        <Text style={styles.pillText}>{effortLabel}</Text>
      </View>
    </Control>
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
  full: { flexWrap: 'wrap' },
  controls: { maxWidth: '100%' },
  end: { marginLeft: 'auto' },
  capsule: { paddingRight: spacing.sm, backgroundColor: colors.popover,
    borderRadius: radii.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  expand: { flex: 1, minWidth: 44, minHeight: 44, justifyContent: 'center' },
  placeholder: { color: colors.muted, ...font.regular, fontSize: typeSize.label },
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
