import { useState, type ReactNode } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import type { ConnectionStatus, Connection } from '../../connection';
import type { Profile, ProfileEdit, ProfileMode, Profiles, ServiceTier } from '../../protocol';
import { strings } from '../../strings';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { composerCopy } from '../composer/copy';
import { ComposerSheet, textStyles } from '../composer/parts';
import { profilesCopy } from './copy';
import { pickProfileText, shareProfileExport } from './files';
import { ALL, ORCHESTRATOR, commonValue, draftOf, effortLevels, modelOf, offersTier, type Draft } from './routes';
import { useProfiles, type ProfileAction } from './useProfiles';

export type ProfilesSectionProps = { agentId?: string; status: ConnectionStatus; connection: Connection };

/** What waits for the user: a name to type, the phone's own delete question, or a desktop confirmation. */
type Pending =
  | { kind: 'name'; op: 'create' | 'duplicate' | 'rename'; profile?: string; name: string }
  | { kind: 'delete'; profile: string }
  | { kind: 'desktop'; text: string; token: string };

type Picker = { kind: 'model' | 'effort'; row: string };

/** The desktop's Profiles screen (`/gentle:profiles`) for the agent's tab: every operation it offers. */
export function ProfilesSection({ agentId, status, connection }: ProfilesSectionProps) {
  const t = profilesCopy();
  const { state, problem, busy, load, act } = useProfiles({ agentId, status, connection });
  const [open, setOpen] = useState<string>();
  const [edits, setEdits] = useState<ProfileEdit[]>([]);
  const [pending, setPending] = useState<Pending>();
  const [outcome, setOutcome] = useState<{ message?: string; error?: string }>({});

  function show(name: string | undefined) {
    setOpen(name);
    setEdits([]);
  }

  async function run(action: ProfileAction) {
    setPending(undefined);
    setOutcome({});
    const result = await act(action);
    if (result === 'outdated') return;
    if (!('state' in result)) {
      setOutcome({ error: result.text });
      return;
    }
    setOutcome({ message: result.message });
    if (result.confirm) setPending({ kind: 'desktop', ...result.confirm });
    if (action.op === 'save') setEdits([]);
    const names = result.state.profiles.map(({ name }) => name);
    const shown = result.state.shown ?? undefined;
    // New, duplicated, renamed or imported: the desktop shows that profile; a deleted one is gone.
    if (['create', 'duplicate', 'rename', 'import', 'confirm'].includes(action.op) && shown && names.includes(shown)) {
      if (shown !== open) show(shown);
    } else if (open !== undefined && !names.includes(open)) show(undefined);
    if (result.export) {
      try {
        await shareProfileExport(result.export);
      } catch {
        setOutcome({ message: result.message, error: t.exportFailed });
      }
    }
  }

  async function importProfile() {
    setOutcome({});
    let text: string | null;
    try {
      text = await pickProfileText();
    } catch {
      setOutcome({ error: t.importFailed });
      return;
    }
    if (text !== null) await run({ op: 'import', text });
  }

  const notice = agentId === undefined ? t.noAgent : status !== 'connected' ? strings.status[status] :
    problem === 'outdated' ? t.outdated : problem ? problem.text : state === undefined ? t.loading :
    state.profiles.length ? undefined : t.empty;
  const profile = open === undefined ? undefined : state?.profiles.find(({ name }) => name === open);
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.label}>{t.title}</Text>
      {notice && <Text accessibilityLiveRegion="polite" style={styles.note}>{notice}</Text>}
      {problem && problem !== 'outdated' && !state && <Button title={t.retry} onPress={() => void load()} />}
      {state && problem !== 'outdated' && <>
        {pending && <PendingCard pending={pending} busy={busy} onChange={setPending} onCancel={() => setPending(undefined)}
          onConfirm={() => {
            if (pending.kind === 'desktop') void run({ op: 'confirm', token: pending.token });
            else if (pending.kind === 'delete') void run({ op: 'delete', profile: pending.profile });
            else {
              const name = pending.name.trim();
              if (pending.op === 'create') void run({ op: 'create', name });
              else if (pending.op === 'rename') void run({ op: 'rename', profile: pending.profile!, name });
              else void run({ op: 'duplicate', profile: pending.profile!, ...(name && { name }) });
            }
          }} />}
        {outcome.message && <Text accessibilityLiveRegion="polite" style={styles.note}>{outcome.message}</Text>}
        {outcome.error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite"
          style={[styles.note, styles.error]}>{outcome.error}</Text>}
        {profile
          ? <ProfileDetail state={state} profile={profile} edits={edits} busy={busy}
            onBack={() => { show(undefined); setPending(undefined); }}
            onEdit={(edit) => setEdits((current) => [...current, edit])} onDiscard={() => setEdits([])}
            onRun={(action) => void run(action)} onAsk={setPending} />
          : <ProfileList state={state} busy={busy} onOpen={(name) => { show(name); setOutcome({}); }}
            onCreate={() => setPending({ kind: 'name', op: 'create', name: '' })}
            onImport={() => void importProfile()} onUnlink={() => void run({ op: 'unlink' })} />}
      </>}
    </View>
  );
}

function PendingCard({ pending, busy, onChange, onCancel, onConfirm }: {
  pending: Pending; busy: boolean; onChange: (pending: Pending) => void; onCancel: () => void; onConfirm: () => void;
}) {
  const t = profilesCopy();
  const naming = pending.kind === 'name';
  const blank = naming && !pending.name.trim() && pending.op !== 'duplicate';
  return (
    <View style={[styles.card, styles.pending]}>
      {pending.kind === 'desktop' && <Text accessibilityLiveRegion="polite" style={styles.body}>{pending.text}</Text>}
      {pending.kind === 'delete' && <Text accessibilityLiveRegion="polite" style={styles.body}>
        {t.deleteQuestion(pending.profile)}</Text>}
      {naming && <>
        <Text style={styles.label}>{`${t.actions[pending.op]}${pending.profile ? `: ${pending.profile}` : ''}`}</Text>
        <TextInput accessibilityLabel={t.name} placeholder={t.name} placeholderTextColor={colors.muted}
          value={pending.name} onChangeText={(name) => onChange({ ...pending, name })} autoCorrect={false}
          autoCapitalize="none" autoFocus style={styles.input} />
        {pending.op === 'duplicate' && <Text style={styles.note}>{t.duplicateHint}</Text>}
      </>}
      <View style={styles.row}>
        <Button title={t.cancel} variant="ghost" onPress={onCancel} />
        <Button title={naming ? t.accept : t.confirm} variant="primary" disabled={busy || blank} onPress={onConfirm} />
      </View>
    </View>
  );
}

function ProfileList({ state, busy, onOpen, onCreate, onImport, onUnlink }: {
  state: Profiles; busy: boolean; onOpen: (name: string) => void; onCreate: () => void; onImport: () => void;
  onUnlink: () => void;
}) {
  const t = profilesCopy();
  return (
    <>
      <View style={styles.row}>
        <Button title={t.actions.create} disabled={busy} onPress={onCreate} />
        <Button title={t.actions.import} disabled={busy} onPress={onImport} />
      </View>
      <Text style={styles.note}>{t.globalDefault(state.default)}</Text>
      <Text style={styles.note}>{t.repository(state.pin)}</Text>
      {state.session !== null && <View style={styles.row}>
        <Text style={[styles.note, styles.grow]}>{t.sessionLine(state.session)}</Text>
        <Button title={t.actions.unlink} variant="ghost" disabled={busy} onPress={onUnlink} />
      </View>}
      {state.notices.map((notice, index) => <Text key={`${index}:${notice}`} style={styles.note}>{notice}</Text>)}
      {state.profiles.map((profile) => (
        <Pressable key={profile.name} accessibilityRole="button" accessibilityLabel={t.open(profile.name)}
          onPress={() => onOpen(profile.name)} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
          <View style={styles.row}>
            <Text style={[styles.label, styles.grow]}>{profile.name}</Text>
            <Text style={styles.note}>{t.roles(profile.roles)}</Text>
          </View>
          <Badges profile={profile} />
        </Pressable>
      ))}
    </>
  );
}

function Badges({ profile }: { profile: Profile }) {
  const t = profilesCopy();
  const shown = (['default', 'session', 'pinned', 'declared'] as const).filter((key) => profile[key]);
  return shown.length ? <View style={styles.row}>
    {shown.map((key) => <Chip key={key} label={t.badges[key]} tone={key === 'default' ? 'ok' : 'sub'} />)}
  </View> : null;
}

function ProfileDetail({ state, profile, edits, busy, onBack, onEdit, onDiscard, onRun, onAsk }: {
  state: Profiles; profile: Profile; edits: ProfileEdit[]; busy: boolean; onBack: () => void;
  onEdit: (edit: ProfileEdit) => void; onDiscard: () => void; onRun: (action: ProfileAction) => void;
  onAsk: (pending: Pending) => void;
}) {
  const t = profilesCopy();
  const [picker, setPicker] = useState<Picker>();
  const draft = draftOf(profile, state, edits);
  const name = profile.name;
  const rows = [ORCHESTRATOR, ALL, ...state.agents];
  return (
    <>
      <Button title={t.back} variant="ghost" onPress={onBack} style={styles.start} />
      <Text accessibilityRole="header" style={styles.heading}>{name}</Text>
      <Badges profile={profile} />
      <Options label={t.orchestrator} options={(['organic', 'full-delegation'] as ProfileMode[])
        .map((mode) => ({ key: mode, title: t.modes[mode], selected: draft.mode === mode }))}
        onSelect={(mode) => onEdit({ kind: 'mode', mode: mode as ProfileMode })} />
      <Options label={t.controlled} options={(['off', 'on'] as const)
        .map((key) => ({ key, title: t.controlledOptions[key], selected: draft.controlledEngineering === (key === 'on') }))}
        onSelect={(key) => onEdit({ kind: 'controlledEngineering', enabled: key === 'on' })} />
      <Text accessibilityRole="header" style={styles.label}>{t.assignments}</Text>
      {rows.map((row) => <RouteEditor key={row} row={row} draft={draft} state={state} onPick={setPicker}
        onTier={(tier) => onEdit({ kind: 'tier', row, tier })} />)}
      <Button title={t.allFast} onPress={() => onEdit({ kind: 'allFast' })} />
      {profile.notes.map((note, index) => <Text key={`${index}:${note}`} style={styles.note}>{note}</Text>)}
      {edits.length > 0 && <View style={styles.row}>
        <Text accessibilityLiveRegion="polite" style={[styles.note, styles.grow]}>{t.unsaved}</Text>
        <Button title={t.discard} variant="ghost" onPress={onDiscard} />
        <Button title={t.save} variant="primary" disabled={busy}
          onPress={() => onRun({ op: 'save', profile: name, edits })} />
      </View>}
      <View style={styles.row}>
        <Button title={t.actions.useInSession} disabled={busy} onPress={() => onRun({ op: 'use_in_session', profile: name })} />
        <Button title={t.actions.makeDefault} disabled={busy} onPress={() => onRun({ op: 'make_default', profile: name })} />
        {state.pin && <>
          <Button title={state.pin.local === name ? t.actions.leaveRepository : t.actions.useInRepository} disabled={busy}
            onPress={() => onRun({ op: 'use_in_repository', profile: name })} />
          <Button title={state.pin.declaration === name ? t.actions.unpublish : t.actions.publish} disabled={busy}
            onPress={() => onRun({ op: 'publish', profile: name })} />
        </>}
        <Button title={t.actions.duplicate} disabled={busy}
          onPress={() => onAsk({ kind: 'name', op: 'duplicate', profile: name, name: '' })} />
        <Button title={t.actions.rename} disabled={busy}
          onPress={() => onAsk({ kind: 'name', op: 'rename', profile: name, name })} />
        <Button title={t.actions.export} disabled={busy} onPress={() => onRun({ op: 'export', profile: name })} />
        <Button title={t.actions.delete} disabled={busy} onPress={() => onAsk({ kind: 'delete', profile: name })} />
      </View>
      {picker?.kind === 'model' && <ModelPicker title={`${t.model} · ${rowLabel(picker.row)}`} state={state}
        selected={draft.routes[picker.row]?.model} onClose={() => setPicker(undefined)}
        onSelect={(model) => { setPicker(undefined); onEdit({ kind: 'model', row: picker.row, model }); }} />}
      {picker?.kind === 'effort' && <Choices title={`${t.effort} · ${rowLabel(picker.row)}`}
        options={effortLevels(picker.row, draft, state).map((level) => ({ key: level, label: effortName(level) }))}
        selected={picker.row === ALL ? commonValue(draft, state, 'thinking') : draft.routes[picker.row]?.thinking}
        onClose={() => setPicker(undefined)}
        onSelect={(level) => { setPicker(undefined); onEdit({ kind: 'thinking', row: picker.row, level }); }} />}
    </>
  );
}

const rowLabel = (row: string) => row === ORCHESTRATOR ? profilesCopy().orchestrator : row === ALL ? profilesCopy().allRow : row;

function effortName(level: string) {
  const efforts: Record<string, string> = composerCopy().efforts;
  return Object.prototype.hasOwnProperty.call(efforts, level) ? efforts[level] : level;
}

function RouteEditor({ row, draft, state, onPick, onTier }: {
  row: string; draft: Draft; state: Profiles; onPick: (picker: Picker) => void; onTier: (tier: ServiceTier) => void;
}) {
  const t = profilesCopy();
  const label = rowLabel(row);
  const value = (key: 'model' | 'thinking') => row === ALL ? commonValue(draft, state, key) : draft.routes[row]?.[key];
  const shown = (key: 'model' | 'thinking', text: (value: string) => string) => {
    const current = value(key);
    return current === null ? t.mixed : current === undefined ? t.inherited : text(current);
  };
  const levels = effortLevels(row, draft, state);
  const tier = draft.routes[row]?.tier ?? 'standard';
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        <Field label={`${t.model} · ${label}`} title={t.model}
          value={shown('model', (id) => modelOf(state.models, id)?.name ?? id)}
          onPress={() => onPick({ kind: 'model', row })} />
        {levels.length > 0 && <Field label={`${t.effort} · ${label}`} title={t.effort}
          value={shown('thinking', effortName)} onPress={() => onPick({ kind: 'effort', row })} />}
      </View>
      {offersTier(row, draft, state) && <Options label={label} name={t.tier} options={(['standard', 'fast'] as const)
        .map((key) => ({ key, title: t.tiers[key], selected: tier === key }))} labelAfter
        onSelect={(key) => onTier(key as ServiceTier)} />}
    </View>
  );
}

function Field({ label, title, value, onPress }: { label: string; title: string; value: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={value} onPress={onPress}
      style={({ pressed }) => [styles.field, pressed && styles.pressed]}>
      <Text style={styles.note}>{title}</Text>
      <Text style={styles.value}>{value}</Text>
    </Pressable>
  );
}

/** Radios; each labelled `<label>: <option>`, or `<option> · <label>` with `labelAfter`. */
function Options({ label, name = label, options, labelAfter, onSelect }: {
  label: string; name?: string; labelAfter?: boolean;
  options: { key: string; title: string; selected: boolean }[]; onSelect: (key: string) => void;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={name} style={styles.group}>
      {!labelAfter && <Text style={styles.label}>{name}</Text>}
      <View style={styles.row}>
        {options.map(({ key, title, selected }) => (
          <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: selected, selected }}
            accessibilityLabel={labelAfter ? `${title} · ${label}` : `${label}: ${title}`}
            onPress={() => { if (!selected) onSelect(key); }}
            style={({ pressed }) => [styles.segment, selected && styles.selected, pressed && styles.pressed]}>
            <Text style={[styles.segmentLabel, selected && styles.segmentSelected]}>{title}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Lowercase, without accents or surrounding spaces, as the model sheet searches. */
const searchable = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

function ModelPicker({ title, state, selected, onSelect, onClose }: {
  title: string; state: Profiles; selected?: string; onSelect: (model: string | null) => void; onClose: () => void;
}) {
  const t = profilesCopy();
  const [query, setQuery] = useState('');
  const wanted = searchable(query);
  const shown = wanted ? state.models.filter(({ id, name }) =>
    searchable(name).includes(wanted) || searchable(id).includes(wanted)) : state.models;
  return (
    <Choices title={title} selected={selected} onClose={onClose} onSelect={onSelect}
      options={shown.map(({ id, name }) => ({ key: id, label: name, meta: id }))}
      search={<TextInput accessibilityLabel={t.searchModels} placeholder={t.searchModels}
        placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} autoCorrect={false}
        autoCapitalize="none" returnKeyType="search" style={styles.input} />} />
  );
}

/** A sheet of radios with Inherit first (`null`). */
function Choices({ title, options, selected, search, onSelect, onClose }: {
  title: string; options: { key: string; label: string; meta?: string }[]; selected: string | null | undefined;
  search?: ReactNode; onSelect: (key: string | null) => void; onClose: () => void;
}) {
  const t = profilesCopy();
  const choice = (key: string | null, label: string, meta?: string) => {
    const checked = key === null ? selected === undefined : selected === key;
    return (
      <Pressable key={key ?? '\u0000'} accessibilityRole="radio" accessibilityLabel={label}
        accessibilityHint={meta} accessibilityState={{ checked }} onPress={() => onSelect(key)}
        style={({ pressed }) => [styles.choice, checked && styles.selected, pressed && styles.pressed]}>
        <Text style={[styles.label, styles.grow]}>{label}</Text>
        {meta && <Text style={styles.note}>{meta}</Text>}
        {checked && <Text accessible={false} style={styles.label}>✓</Text>}
      </Pressable>
    );
  };
  return (
    <ComposerSheet title={title} onClose={onClose}>
      {search}
      {choice(null, t.inherit)}
      {options.map(({ key, label, meta }) => choice(key, label, meta))}
      {search !== undefined && !options.length &&
        <Text accessibilityLiveRegion="polite" style={textStyles.meta}>{t.noResults}</Text>}
    </ComposerSheet>
  );
}

const styles = themedStyles(() => ({
  section: { gap: spacing.md },
  heading: { color: colors.fg, fontSize: typeSize.title, ...font.bold },
  label: { color: colors.fg, fontSize: typeSize.label, ...font.bold, flexShrink: 1 },
  body: { color: colors.fg, fontSize: typeSize.small, ...font.regular },
  note: { color: colors.muted, ...font.regular, fontSize: typeSize.small, flexShrink: 1 },
  value: { color: colors.fg, fontSize: typeSize.small, ...font.semibold },
  error: { color: colors.danger },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  group: { gap: spacing.xs },
  grow: { flex: 1 },
  start: { alignSelf: 'flex-start' },
  card: { gap: spacing.sm, padding: spacing.lg, borderWidth: 1, backgroundColor: colors.surface,
    borderColor: colors.border, borderRadius: radii.card },
  pending: { borderColor: colors.accent },
  pressed: { backgroundColor: colors.hover },
  field: { minHeight: 44, minWidth: 44, flexGrow: 1, justifyContent: 'center', paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs, borderRadius: radii.well, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.well },
  segment: { minHeight: 44, minWidth: 44, paddingHorizontal: spacing.md, justifyContent: 'center', alignItems: 'center',
    borderRadius: radii.well, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  selected: { borderColor: colors.accent, backgroundColor: colors.raised },
  segmentLabel: { color: colors.muted, fontSize: typeSize.small, ...font.medium },
  segmentSelected: { color: colors.fg },
  choice: { minHeight: 44, minWidth: 44, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, flexDirection: 'row',
    alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surface, borderRadius: radii.well, borderWidth: 1,
    borderColor: colors.border },
  input: { minHeight: 44, paddingHorizontal: spacing.md, color: colors.fg, ...font.regular, fontSize: typeSize.label,
    backgroundColor: colors.surface, borderRadius: radii.well, borderWidth: 1, borderColor: colors.border },
}));
