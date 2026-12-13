import { useMinuteClock } from '../../ui/useMinuteClock';
import { Fragment, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View, type LayoutChangeEvent,
} from 'react-native';
import type { Composer, Model, Plan } from '../../protocol';
import { Button } from '../../ui/Button';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { Touch } from '../../ui/Touch';
import { contextLabel } from './ComposerBar';
import { composerCopy, untilReset } from './copy';
import { EffortSlider } from './EffortSlider';
import { ComposerSheet, UsageBar, inputColors, textStyles } from './parts';

export type ModelSheetProps = {
  visible: boolean;
  /** undefined while waiting for the snapshot; null when the desktop does not send composer state. */
  composer: Composer | null | undefined;
  /** Disables the model choices while a set_model request is in flight. */
  modelPending?: boolean;
  error?: string;
  onSelectModel: (model: Model) => void;
  onClose: () => void;
  /** Extra sections after the models, e.g. the real permission modes and the RDD toggle. */
  children?: ReactNode;
};

export function ModelSheet({ visible, ...props }: ModelSheetProps) {
  // Mounted per opening, so the search starts empty and the selected model is scrolled to again.
  return visible ? <ModelChoices {...props} /> : null;
}

/** Lowercase, without accents or surrounding spaces, for matching "Nandu" to "Ñandú". */
const searchable = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

function ModelChoices({ composer, modelPending, error, onSelectModel, onClose, children }: Omit<ModelSheetProps, 'visible'>) {
  const t = composerCopy();
  const [query, setQuery] = useState('');
  const { height } = useWindowDimensions();
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrolled = useRef(false);
  const models = composer?.models ?? [];
  const wanted = searchable(query);
  // Group before filtering so search doesn't reorder companies when their first model is hidden.
  const byCompany = new Map<string | undefined, Model[]>();
  for (const model of models) {
    const company = model.provider === 'openai-codex' ? 'openai' : model.provider;
    const group = byCompany.get(company);
    if (group) group.push(model);
    else byCompany.set(company, [model]);
  }
  const sections = Array.from(byCompany, ([company, group]) => {
    const title = company === 'openai' ? 'OpenAI' : company === 'anthropic' ? 'Anthropic' : company ?? t.otherModels;
    const shown = !wanted || searchable(title).includes(wanted) ? group : group.filter(({ name, provider }) =>
      searchable(name).includes(wanted) || (provider !== undefined && searchable(provider).includes(wanted)));
    return { company, title, shown };
  }).filter(({ shown }) => shown.length > 0);
  // Once per opening: bring the selected model into the box's view.
  const reveal = ({ nativeEvent }: LayoutChangeEvent) => {
    if (scrolled.current) return;
    scrolled.current = true;
    list.current?.scrollTo({ y: Math.max(0, nativeEvent.layout.y - spacing.md), animated: false });
  };
  return (
    <ComposerSheet title={t.model} onClose={onClose}>
      {composer === null && <Text style={textStyles.meta}>{t.unavailable}</Text>}
      {!!models.length && <>
        <View style={styles.search}>
          <TextInput accessibilityLabel={t.searchModels} placeholder={t.searchModels} placeholderTextColor={colors.muted}
            {...inputColors()}
            value={query} onChangeText={setQuery} autoCorrect={false} autoCapitalize="none" returnKeyType="search"
            style={styles.searchInput} />
          {!!query && <Touch accessibilityRole="button" accessibilityLabel={t.clearSearch} onPress={() => setQuery('')}
            style={({ pressed }) => [styles.clear, pressed && styles.pressed]}>
            <Text style={styles.metaLabel}>×</Text>
          </Touch>}
        </View>
        {/* The models scroll inside their own box so the sections after them stay close. */}
        <ScrollView ref={list} testID="model-list" nestedScrollEnabled keyboardShouldPersistTaps="handled"
          style={[styles.list, { maxHeight: Math.max(240, Math.round(height * 0.45)) }]} contentContainerStyle={styles.listContent}>
          {sections.map(({ company, title, shown }) => (
            // Keep rows direct scroll children so reveal gets the offset from the start of the list.
            <Fragment key={company === undefined ? 'missing' : `provider:${company}`}>
              <Text accessibilityRole="header" style={styles.modelHeading}>{title}</Text>
              {shown.map((model) => {
                const selected = model.id === composer?.model?.id && model.provider === composer?.model?.provider;
                return <Choice key={`${model.provider ?? ''}\u0000${model.id}`} label={model.name} meta={model.provider}
                  disabled={modelPending} selected={selected} onLayout={selected ? reveal : undefined}
                  onPress={() => { onSelectModel(model); }} />;
              })}
            </Fragment>
          ))}
          {!sections.length && <Text accessibilityLiveRegion="polite" style={textStyles.meta}>{t.noResults}</Text>}
        </ScrollView>
      </>}
      {error && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
      {children}
    </ComposerSheet>
  );
}

export type EffortSheetProps = {
  visible: boolean;
  /** The model's thinking levels; without them there is no effort to choose. */
  levels?: readonly string[];
  /** The level shown: the desktop's, or the one being requested. */
  level?: string;
  error?: string;
  /** Resolves true once the desktop accepted the level. */
  onSelectLevel: (level: string) => Promise<boolean>;
  onClose: () => void;
};

export function EffortSheet({ visible, levels, level, error, onSelectLevel, onClose }: EffortSheetProps) {
  if (!visible || !levels?.length) return null;
  return (
    <ComposerSheet title={composerCopy().effort} onClose={onClose}>
      <EffortSlider levels={levels} value={level ?? levels[0]} onChange={onSelectLevel} />
      {error && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
    </ComposerSheet>
  );
}

function Choice({ label, meta, selected, disabled, onLayout, onPress }: {
  label: string; meta?: string; selected: boolean; disabled?: boolean;
  onLayout?: (event: LayoutChangeEvent) => void; onPress: () => void;
}) {
  return (
    <Touch accessibilityRole="radio" accessibilityLabel={meta ? `${label} · ${meta}` : label}
      accessibilityState={{ checked: selected, disabled }} disabled={disabled} onLayout={onLayout}
      onPress={onPress} style={({ pressed }) => [styles.choice, selected && styles.selected, pressed && styles.pressed]}>
      <Text style={styles.choiceLabel}>{label}</Text>
      {meta && <Text style={styles.metaLabel}>{meta}</Text>}
      {selected && <Text style={textStyles.label}>✓</Text>}
    </Touch>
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
export function QuotaMeter({ plan, now: given }: QuotaMeterProps) {
  const t = composerCopy();
  const clock = useMinuteClock();
  const now = given ?? clock;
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

const styles = themedStyles(() => ({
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
  search: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingLeft: spacing.md,
    backgroundColor: colors.surface, borderRadius: radii.well, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, minHeight: 44, color: colors.fg, ...font.regular, fontSize: typeSize.label },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radii.well },
  list: { flexGrow: 0, backgroundColor: colors.well, borderRadius: radii.well,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  listContent: { gap: spacing.xs, padding: spacing.xs },
  modelHeading: { ...textStyles.label, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  quota: { padding: spacing.lg, gap: spacing.lg, borderRadius: radii.card, backgroundColor: colors.well },
}));
