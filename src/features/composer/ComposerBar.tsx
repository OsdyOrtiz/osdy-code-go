import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { colors, font, radii, spacing, typeSize } from '../../ui/theme';
import { composerCopy, effortName } from './copy';
import { ComposerSheet, UsageBar } from './parts';
import type { AttachSource } from './pickers';
import type { AttachmentChip } from './useAttachments';

type AttachProps = {
  onAttach: () => void;
  /** Disables the attach control while a picker is open or the desktop has no uploads. */
  attaching?: boolean;
  attachDisabled?: boolean;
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

export function ComposerBar({ model, effort, context, onAttach, attaching, attachDisabled, onModelPress,
  onContextPress, permission, send }: ComposerBarProps) {
  const t = composerCopy();
  return (
    <View testID="composer-bar" style={[styles.strip, styles.full]}>
      <View style={[styles.strip, styles.controls]}>
        <AttachControl onAttach={onAttach} attaching={attaching} attachDisabled={attachDisabled} />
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

function AttachControl({ onAttach, attaching, attachDisabled }: AttachProps) {
  const t = composerCopy();
  return (
    <Control label={attaching ? t.attaching : t.attach} onPress={onAttach} disabled={attaching || attachDisabled}>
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

export type AttachmentTrayProps = { chips: readonly AttachmentChip[]; notice?: string; onRemove: (key: number) => void };

/** One chip per picked file: upload progress, how the desktop will send it, or its error. */
export function AttachmentTray({ chips, notice, onRemove }: AttachmentTrayProps) {
  if (!chips.length && !notice) return null;
  const t = composerCopy();
  return (
    <View style={styles.tray}>
      {chips.map(({ key, name, size, received, status, kind, error }) => {
        const percent = size ? Math.floor(100 * received / size) : 100;
        const detail = status === 'uploading' ? t.uploading(percent) : status === 'failed' ? error : kind && t.kinds[kind];
        return (
          <View key={key} testID="attachment-chip" style={[styles.file, status === 'failed' && styles.failed]}>
            <View style={styles.fileText}>
              <Text style={[styles.label, styles.mono]} numberOfLines={1}>{name}</Text>
              {!!detail && <Text accessibilityLiveRegion="polite"
                style={[styles.detail, status === 'failed' && styles.error]}>{detail}</Text>}
              {status === 'uploading' && <UsageBar percent={percent} />}
            </View>
            <Control label={`${t.remove} ${name}`} onPress={() => onRemove(key)}>
              <Text style={styles.label}>×</Text>
            </Control>
          </View>
        );
      })}
      {notice && <Text accessibilityLiveRegion="polite" style={[styles.detail, styles.error]}>{notice}</Text>}
    </View>
  );
}

const sources: readonly AttachSource[] = ['library', 'camera', 'files'];

/** Where to attach from: photo library, camera or files. */
export function AttachSheet({ visible, onPick, onClose }: {
  visible: boolean; onPick: (source: AttachSource) => void; onClose: () => void;
}) {
  if (!visible) return null;
  const t = composerCopy();
  return (
    <ComposerSheet title={t.attachFrom} onClose={onClose}>
      {sources.map((source) => <Button key={source} title={t.sources[source]} onPress={() => onPick(source)} />)}
    </ComposerSheet>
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
  file: { backgroundColor: colors.surface, paddingLeft: spacing.md, paddingVertical: spacing.xs, maxWidth: '100%',
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: radii.pill },
  failed: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.danger },
  fileText: { flexShrink: 1, gap: 2 },
  detail: { ...font.regular, fontSize: typeSize.caption, color: colors.muted },
  error: { color: colors.danger },
});
