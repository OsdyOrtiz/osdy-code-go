import type { ReactNode } from 'react';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ComposerEffort, ComposerModel, ComposerSelection, ContextUsage, QuotaUsage } from '../../preview/composer';
import { Button } from '../../ui/Button';
import { colors, font, radii, spacing } from '../../ui/theme';
import { composerCopy } from './copy';
import { ComposerSheet, SimulatedChip, UsageBar, textStyles } from './parts';

export type ModelEffortSheetProps = {
  visible: boolean;
  models: readonly ComposerModel[];
  efforts: readonly ComposerEffort[];
  selection: ComposerSelection;
  onChange: (selection: ComposerSelection) => void;
  onClose: () => void;
  /** Extra sections after effort, e.g. the real permission modes and the RDD toggle. */
  children?: ReactNode;
};

export function ModelEffortSheet({ visible, models, efforts, selection, onChange, onClose, children }: ModelEffortSheetProps) {
  if (!visible) return null;
  const t = composerCopy();
  return (
    <ComposerSheet title={t.modelEffort} onClose={onClose} simulated>
      <Text accessibilityRole="header" style={textStyles.label}>{t.model}</Text>
      {models.map(({ id, label }) => (
        <Choice key={id} label={`${label} · ${t.simulated}`} selected={id === selection.model}
          onPress={() => onChange({ ...selection, model: id })} />
      ))}
      <Text accessibilityRole="header" style={textStyles.label}>{t.effort}</Text>
      <View style={styles.actions}>
        {efforts.map((effort) => (
          <Choice key={effort} label={t.efforts[effort]} selected={effort === selection.effort}
            onPress={() => onChange({ ...selection, effort })} />
        ))}
      </View>
      {children}
    </ComposerSheet>
  );
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: selected }}
      onPress={onPress} style={({ pressed }) => [styles.choice, selected && styles.selected, pressed && styles.pressed]}>
      <Text style={styles.choiceLabel}>{label}</Text>
      {selected && <Text style={textStyles.label}>✓</Text>}
    </Pressable>
  );
}

export type ContextSheetProps = {
  visible: boolean;
  context: ContextUsage;
  quota: QuotaUsage;
  onCompact: () => Promise<void>;
  onClose: () => void;
};

export function ContextSheet({ visible, ...props }: ContextSheetProps) {
  return visible ? <ContextDetails {...props} /> : null;
}

function ContextDetails({ context, quota, onCompact, onClose }: Omit<ContextSheetProps, 'visible'>) {
  const [phase, setPhase] = useState<'idle' | 'confirm' | 'working' | 'done'>('idle');
  const t = composerCopy();
  const number = new Intl.NumberFormat(t.locale);

  async function confirm() {
    setPhase('working');
    await onCompact();
    setPhase('done');
  }

  return (
    <ComposerSheet title={t.contextUsage} onClose={onClose} closingDisabled={phase === 'working'} simulated>
      <Text style={styles.metric}>{`${context.percent}%`}</Text>
      <UsageBar percent={context.percent} />
      {[
        { label: t.used, tokens: context.usedTokens },
        { label: t.remaining, tokens: context.limitTokens - context.usedTokens },
        { label: t.limit, tokens: context.limitTokens },
      ].map(({ label, tokens }) => (
        <View key={label} style={textStyles.row}>
          <Text style={styles.metaLabel}>{label}</Text>
          <Text style={styles.metric}>{number.format(tokens)}</Text>
        </View>
      ))}
      {phase === 'confirm' ? (
        <View style={styles.group}>
          <Text style={textStyles.label}>{t.confirmation}</Text>
          <View style={styles.actions}>
            <Button title={t.cancel} onPress={() => setPhase('idle')} variant="ghost" />
            <Button title={t.confirm} onPress={confirm} variant="primary" />
          </View>
        </View>
      ) : phase === 'working' ? (
        <Text style={textStyles.label} accessibilityLiveRegion="polite">{t.compacting}</Text>
      ) : (
        <>
          {phase === 'done' && <Text style={textStyles.label} accessibilityLiveRegion="polite">{t.compacted}</Text>}
          <Button title={t.compact} onPress={() => setPhase('confirm')} />
        </>
      )}
      <QuotaMeter quota={quota} />
    </ComposerSheet>
  );
}

export type QuotaMeterProps = { quota: QuotaUsage };

export function QuotaMeter({ quota }: QuotaMeterProps) {
  const t = composerCopy();
  const date = new Intl.DateTimeFormat(t.locale, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return (
    <View style={styles.quota}>
      <View style={[textStyles.row, styles.actions]}>
        <Text accessibilityRole="header" style={textStyles.label}>{t.quota}</Text>
        <SimulatedChip />
      </View>
      {[
        { label: t.fiveHour, ...quota.fiveHour },
        { label: t.weekly, ...quota.weekly },
      ].map(({ label, percent, resetsAt }) => (
        <View key={label} style={styles.group}>
          <View style={textStyles.row}>
            <Text style={styles.metaLabel}>{label}</Text>
            <Text style={styles.metric}>{`${percent}%`}</Text>
          </View>
          <UsageBar percent={percent} />
          <Text style={textStyles.meta}>{`${t.reset} ${date.format(new Date(resetsAt))}`}</Text>
        </View>
      ))}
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
  group: { gap: spacing.xs },
  quota: { padding: spacing.lg, gap: spacing.lg, borderRadius: radii.card, backgroundColor: colors.well },
});
