import { useState, type ReactNode } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import type { Plan } from '../../protocol';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { Touch } from '../../ui/Touch';
import { composerCopy, effortName } from './copy';
import { ComposerSheet, UsageBar } from './parts';
import type { AttachSource } from './pickers';
import type { AttachmentChip } from './useAttachments';
import { AppModal } from '../../ui/AppModal';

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
  /** Opens the model sheet. */
  onModelPress: () => void;
  /** Opens the effort sheet. */
  onEffortPress: () => void;
};

type ContextUsage = { percent?: number; estimated?: boolean };

/** Controls for the expanded editor; the caller owns the input, the context meter and sheets. */
export type ComposerBarProps = AttachProps & ModelEffortProps & {
  /** Opens the usage sheet; without it the usage button is hidden. */
  onUsagePress?: () => void;
  /** The plan's most-used window, drawn inside the usage ring; without it the ring stays empty. */
  usagePercent?: number;
  /** Optional compact permission picker, without the header summary. */
  permission?: ReactNode;
  /** Caller-owned send, stop, or steer actions; omit when the caller places them beside the input. */
  send?: ReactNode;
};

export function ComposerBar({ model, effort, onAttach, attaching, attachDisabled, onModelPress, onEffortPress,
  onUsagePress, usagePercent, permission, send }: ComposerBarProps) {
  const t = composerCopy();
  return (
    <View testID="composer-bar" style={styles.strip}>
      {/* One line: the model name shrinks (ellipsis) before anything wraps. */}
      <View style={[styles.strip, styles.controls]}>
        <AttachControl onAttach={onAttach} attaching={attaching} attachDisabled={attachDisabled} />
        <ModelEffortControl model={model} effort={effort} onModelPress={onModelPress} onEffortPress={onEffortPress} />
        {onUsagePress && <Control label={usagePercent === undefined ? t.usage : `${t.usage}: ${usagePercent}%`}
          onPress={onUsagePress}>
          <Ring percent={usagePercent ?? 0} size={32}
            label={usagePercent === undefined ? undefined : `${usagePercent}%`} />
        </Control>}
        {permission}
      </View>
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

/** One pill, two buttons: the model name opens the model sheet, the effort its own sheet. */
function ModelEffortControl({ model, effort, onModelPress, onEffortPress }: ModelEffortProps) {
  const t = composerCopy();
  const effortLabel = model && effort ? effortName(effort) : undefined;
  return (
    <View style={styles.pillRow}>
      <Control label={model ? `${t.model}: ${model}` : t.model} onPress={onModelPress}>
        <View style={[styles.pill, effortLabel && styles.pillStart]}>
          <Text style={[styles.pillText, styles.modelName]} numberOfLines={1} ellipsizeMode="tail">{model ?? t.model}</Text>
        </View>
      </Control>
      {effortLabel && <Control label={`${t.effort}: ${effortLabel}`} onPress={onEffortPress} fixed>
        <View style={[styles.pill, styles.pillEnd]}>
          <Text style={styles.pillText} accessible={false}>·</Text>
          <Icon name="bolt" size={12} color={colors.muted} />
          <Text style={styles.pillText}>{effortLabel}</Text>
        </View>
      </Control>}
    </View>
  );
}

/** "26%", "~26%" for compaction's estimate, or "–" when the desktop doesn't know the percent. */
export function contextLabel({ percent, estimated }: ContextUsage) {
  return percent === undefined ? '–' : `${estimated ? '~' : ''}${percent}%`;
}

/** The most-used plan window's percent, or undefined without plan windows. */
export function planPercent(plan?: Plan) {
  return plan?.windows.length ? Math.max(...plan.windows.map(({ percent }) => percent)) : undefined;
}

/** A compact context meter for the chat status row: a ring and its percent; pressing it opens the context sheet. */
export function ContextMeter({ context, onPress }: { context?: ContextUsage; onPress: () => void }) {
  if (!context) return null;
  const t = composerCopy();
  const label = contextLabel(context);
  return (
    <Touch testID="context-meter" accessibilityRole="button" accessibilityLabel={`${t.context}: ${label}`}
      onPress={onPress} hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
      style={({ pressed }) => [styles.meter, pressed && styles.dim]}>
      <Ring percent={context.percent ?? 0} size={14} />
      <Text style={[styles.meterText, styles.percent]}>{label}</Text>
    </Touch>
  );
}

/** The arc stops at 100; an optional `label` sits centered inside. */
function Ring({ percent, size, label }: { percent: number; size: number; label?: string }) {
  const radius = 13;
  const circumference = 2 * Math.PI * radius;
  const used = Math.max(0, Math.min(100, percent));
  return (
    <View style={styles.ring}>
      <Svg width={size} height={size} viewBox="0 0 32 32" fill="none" accessible={false}>
        <Circle cx={16} cy={16} r={radius} stroke={colors.border} strokeWidth={2.5} />
        {used > 0 && <Circle cx={16} cy={16} r={radius} stroke={colors.accent} strokeWidth={2.5}
          strokeDasharray={`${circumference * used / 100} ${circumference}`} strokeLinecap="round"
          transform="rotate(-90 16 16)" />}
      </Svg>
      {label !== undefined && <Text style={styles.ringLabel} numberOfLines={1}>{label}</Text>}
    </View>
  );
}

const isImage = ({ kind, mimeType }: AttachmentChip) => kind === 'image' || !!mimeType?.startsWith('image/');
/** "PDF" for report.pdf; empty without an extension. */
export const fileExtension = (name: string) => /\.([^./\\]{1,5})$/.exec(name)?.[1].toUpperCase() ?? '';

export type AttachmentTrayProps = { chips: readonly AttachmentChip[]; notice?: string; onRemove: (key: number) => void };

/** One chip per picked file: a preview, upload progress, how the desktop will send it, or its error. */
export function AttachmentTray({ chips, notice, onRemove }: AttachmentTrayProps) {
  const [viewing, setViewing] = useState<number>();
  if (!chips.length && !notice) return null;
  const t = composerCopy();
  const shown = chips.find(({ key }) => key === viewing);
  return (
    <View style={styles.tray}>
      {chips.map((chip) => {
        const { key, name, size, received, status, kind, error, uri } = chip;
        const percent = size ? Math.floor(100 * received / size) : 100;
        const detail = status === 'uploading' ? t.uploading(percent) : status === 'failed' ? error : kind && t.kinds[kind];
        return (
          <View key={key} testID="attachment-chip" style={[styles.file, status === 'failed' && styles.failed]}>
            {isImage(chip) ? (
              <Touch accessibilityRole="imagebutton" accessibilityLabel={`${t.viewImage} ${name}`}
                onPress={() => setViewing(key)} hitSlop={6} style={({ pressed }) => [styles.preview, pressed && styles.dim]}>
                <Image testID="attachment-thumbnail" source={{ uri }} style={styles.thumbnail} accessible={false} />
              </Touch>
            ) : (
              <View testID="attachment-file-icon" style={styles.preview} accessible={false}>
                <Icon name="file" size={16} color={colors.muted} />
                {!!fileExtension(name) && <Text style={styles.extension} numberOfLines={1}>{fileExtension(name)}</Text>}
              </View>
            )}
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
      {shown && <ImageViewer uri={shown.uri} name={shown.name} onClose={() => setViewing(undefined)} />}
    </View>
  );
}

/** An attached image full screen; back or Close returns to the composer. */
function ImageViewer({ uri, name, onClose }: { uri: string; name: string; onClose: () => void }) {
  const t = composerCopy();
  return (
    <AppModal animationType="fade" supportedOrientations={['portrait', 'landscape']} onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={styles.viewer}>
          <View style={styles.viewerHeader}>
            <Text style={[styles.label, styles.viewerTitle]} numberOfLines={1}>{name}</Text>
            <Button title={t.close} variant="ghost" onPress={onClose} />
          </View>
          <Image testID="attachment-full-image" source={{ uri }} resizeMode="contain" style={styles.fullImage}
            accessibilityLabel={name} />
        </SafeAreaView>
      </SafeAreaProvider>
    </AppModal>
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

function Control({ label, onPress, disabled, fixed, children }: {
  label: string; onPress: () => void; disabled?: boolean;
  /** Never shrinks (the effort part of the model pill). */
  fixed?: boolean;
  children: ReactNode;
}) {
  return (
    <Touch accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled}
      onPress={onPress} style={({ pressed }) => [styles.target, fixed && styles.fixed, (pressed || disabled) && styles.dim]}>
      {children}
    </Touch>
  );
}

const styles = themedStyles(() => ({
  strip: { flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', columnGap: spacing.xs },
  controls: { flexShrink: 1, minWidth: 0 },
  end: { marginLeft: 'auto', flexShrink: 0 },
  target: { minWidth: 44, minHeight: 44, maxWidth: '100%', flexShrink: 1, justifyContent: 'center', alignItems: 'center' },
  tray: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  dim: { opacity: 0.6 },
  pill: { maxWidth: '100%', flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 2,
    borderRadius: radii.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  pillRow: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, minWidth: 0 },
  fixed: { flexShrink: 0 },
  // The model half drops its right edge and the effort half its left, so both read as one pill.
  pillStart: { borderTopRightRadius: 0, borderBottomRightRadius: 0, borderRightWidth: 0, paddingRight: 2 },
  pillEnd: { borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeftWidth: 0, paddingLeft: 0 },
  pillText: { color: colors.muted, fontSize: typeSize.caption, ...font.semibold, flexShrink: 0 },
  modelName: { flexShrink: 1, minWidth: 24 },
  label: { ...font.regular, fontSize: typeSize.caption, color: colors.fg },
  mono: { ...font.mono },
  meter: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 24 },
  meterText: { color: colors.muted, ...font.regular, fontSize: 11 },
  percent: { fontVariant: ['tabular-nums'] },
  ring: { alignItems: 'center', justifyContent: 'center' },
  ringLabel: { position: 'absolute', textAlign: 'center', color: colors.muted, ...font.regular, fontSize: 9,
    fontVariant: ['tabular-nums'] },
  file: { backgroundColor: colors.surface, paddingLeft: spacing.xs, paddingVertical: spacing.xs, maxWidth: '100%',
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: radii.pill },
  failed: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.danger },
  fileText: { flexShrink: 1, gap: 2 },
  detail: { ...font.regular, fontSize: typeSize.caption, color: colors.muted },
  error: { color: colors.danger },
  preview: { width: 36, height: 36, borderRadius: radii.island, overflow: 'hidden', backgroundColor: colors.raised,
    alignItems: 'center', justifyContent: 'center' },
  thumbnail: { width: '100%', height: '100%' },
  extension: { color: colors.muted, ...font.semibold, fontSize: 8 },
  viewer: { flex: 1, backgroundColor: '#000', padding: spacing.md, gap: spacing.md },
  viewerHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  viewerTitle: { flex: 1 },
  fullImage: { flex: 1, width: '100%' },
}));
