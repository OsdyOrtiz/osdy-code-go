import type { ReactNode } from 'react';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Composer, Model, Plan } from '../../protocol';
import { Button } from '../../ui/Button';
import { colors, font, radii, spacing } from '../../ui/theme';
import { contextLabel } from './ComposerBar';
import { composerCopy, untilReset } from './copy';
import { EffortSlider } from './EffortSlider';
import { ComposerSheet, UsageBar, textStyles } from './parts';

export type ModelEffortSheetProps = {
  visible: boolean;
  /** undefined while waiting for the snapshot; null when the desktop does not send composer state. */
  composer: Composer | null | undefined;
  /** The level shown: the desktop's, or the one being requested. */
  level?: string;
  /** Disables the model choices while a set_model request is in flight. */
  modelPending?: boolean;
  error?: string;
  onSelectModel: (model: Model) => void;
  /** Resolves true once the desktop accepted the level. */
  onSelectLevel: (level: string) => Promise<boolean>;
  onClose: () => void;
  /** Extra sections after effort, e.g. the real permission modes and the RDD toggle. */
  children?: ReactNode;
};

export function ModelEffortSheet({
  visible, composer, level, modelPending, error, onSelectModel, onSelectLevel, onClose, children,
}: ModelEffortSheetProps) {
  if (!visible) return null;
  const t = composerCopy();
  const levels = composer?.thinkingLevels;
  return (
    <ComposerSheet title={t.modelEffort} onClose={onClose}>
      {composer === null && <Text style={textStyles.meta}>{t.unavailable}</Text>}
      {!!composer?.models.length && <Text accessibilityRole="header" style={textStyles.label}>{t.model}</Text>}
      {composer?.models.map((model) => (
        <Choice key={`${model.provider ?? ''}\u0000${model.id}`} label={model.name} meta={model.provider}
          disabled={modelPending}
          selected={model.id === composer.model?.id && model.provider === composer.model?.provider}
          onPress={() => { onSelectModel(model); }} />
      ))}
      {!!levels?.length && <>
        <Text accessibilityRole="header" style={textStyles.label}>{t.effort}</Text>
        <EffortSlider levels={levels} value={level ?? levels[0]} onChange={onSelectLevel} />
      </>}
      {error && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
      {children}
    </ComposerSheet>
  );
}

function Choice({ label, meta, selected, disabled, onPress }: {
  label: string; meta?: string; selected: boolean; disabled?: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={meta ? `${label} · ${meta}` : label}
      accessibilityState={{ checked: selected, disabled }} disabled={disabled}
      onPress={onPress} style={({ pressed }) => [styles.choice, selected && styles.selected, pressed && styles.pressed]}>
      <Text style={styles.choiceLabel}>{label}</Text>
      {meta && <Text style={styles.metaLabel}>{meta}</Text>}
      {selected && <Text style={textStyles.label}>✓</Text>}
    </Pressable>
  );
}

export type ContextSheetProps = {
  visible: boolean;
  composer: Composer;
  /** A compaction runs on the desktop or the compact request is in flight. */
  compacting: boolean;
  error?: string;
  onCompact: () => void;
  onClose: () => void;
};

export function ContextSheet({ visible, ...props }: ContextSheetProps) {
  return visible ? <ContextDetails {...props} /> : null;
}

function ContextDetails({ composer, compacting, error, onCompact, onClose }: Omit<ContextSheetProps, 'visible'>) {
  const [confirming, setConfirming] = useState(false);
  const t = composerCopy();
  const number = new Intl.NumberFormat(t.locale);
  const context = composer.context;
  const approx = context?.estimated ? '~' : '';
  const { tokens, window } = context ?? {};
  const rows = [
    { label: t.used, tokens },
    { label: t.remaining, tokens: tokens !== undefined && window !== undefined ? Math.max(0, window - tokens) : undefined },
    { label: t.limit, tokens: window },
  ].filter((row): row is { label: string; tokens: number } => row.tokens !== undefined);

  return (
    <ComposerSheet title={t.contextUsage} onClose={onClose}>
      {context && <>
        <Text style={styles.metric}>{contextLabel(context)}</Text>
        {context.percent !== undefined && <UsageBar percent={context.percent} />}
      </>}
      {rows.map(({ label, tokens: value }) => (
        <View key={label} style={textStyles.row}>
          <Text style={styles.metaLabel}>{label}</Text>
          <Text style={styles.metric}>{`${approx}${number.format(value)}`}</Text>
        </View>
      ))}
      {compacting ? (
        <Button title={t.compacting} onPress={() => {}} disabled />
      ) : confirming ? (
        <View style={styles.group}>
          <Text style={textStyles.label}>{t.confirmation}</Text>
          <View style={styles.actions}>
            <Button title={t.cancel} onPress={() => setConfirming(false)} variant="ghost" />
            <Button title={t.confirm} variant="primary" onPress={() => {
              setConfirming(false);
              onCompact();
            }} />
          </View>
        </View>
      ) : (
        <Button title={t.compact} onPress={() => setConfirming(true)} />
      )}
      {error && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
      {composer.plan && <QuotaMeter plan={composer.plan} />}
    </ComposerSheet>
  );
}

export type QuotaMeterProps = { plan: Plan; now?: number };

/** The desktop's plan-limits windows, each with its percent and the time left until it resets. */
export function QuotaMeter({ plan, now = Date.now() }: QuotaMeterProps) {
  const t = composerCopy();
  return (
    <View style={styles.quota}>
      <View style={[textStyles.row, styles.actions]}>
        <Text accessibilityRole="header" style={textStyles.label}>{t.quota}</Text>
        {plan.name && <Text style={textStyles.meta}>{plan.name}</Text>}
      </View>
      {plan.windows.map(({ label, percent, resetsAt }, index) => {
        const left = resetsAt === undefined ? undefined : untilReset(resetsAt, now);
        return (
          <View key={`${index}:${label}`} style={styles.group}>
            <View style={textStyles.row}>
              <Text style={styles.metaLabel}>{label}</Text>
              <Text style={styles.metric}>{`${percent}%`}</Text>
            </View>
            <UsageBar percent={percent} />
            {left !== undefined && <Text style={textStyles.meta}>{left ? t.resetsIn(left) : t.resetsSoon}</Text>}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choice: { minWidth: 44, minHeight: 44, maxWidth: '100%', paddingHorizontal: spacing.md, paddingVertical: spacing.xs,
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surface,
    borderRadius: radii.well, borderWidth: 1, borderColor: colors.border },
  selected: { borderColor: colors.accent, backgroundColor: colors.raised },
  pressed: { backgroundColor: colors.hover },
  choiceLabel: { ...textStyles.label, flexShrink: 1 },
  metaLabel: { ...textStyles.meta, flexShrink: 1 },
  metric: { ...textStyles.label, ...font.monoBold },
  error: { ...textStyles.meta, color: colors.danger },
  group: { gap: spacing.xs },
  quota: { padding: spacing.lg, gap: spacing.lg, borderRadius: radii.card, backgroundColor: colors.well },
});
