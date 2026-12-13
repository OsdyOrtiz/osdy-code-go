import { useState, type ReactNode } from 'react';
import { Text, TextInput, View } from 'react-native';
import type { ConnectionStatus, Connection } from '../../connection';
import type { Profile, ProfileEdit, ProfileMode, Profiles, ServiceTier } from '../../protocol';
import { strings } from '../../strings';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { composerCopy } from '../composer/copy';
import { ComposerSheet, textStyles } from '../composer/parts';
import { profilesCopy, type OpKey } from './copy';
import { pickProfileText, shareProfileExport } from './files';
import { ALL, ORCHESTRATOR, commonValue, draftOf, effortLevels, modelOf, offersTier, type Draft } from './routes';
import { useProfiles, type ProfileAction } from './useProfiles';
import { Touch as Pressable } from '../../ui/Touch';

export type ProfilesSectionProps = { agentId?: string; status: ConnectionStatus; connection: Connection };

/**
 * What waits for the user: a name to type, the phone's own delete question, or a desktop confirmation (`of`: the
 * operation it confirms, `profile`: the profile that operation names).
 */
type Pending =
  | { kind: 'name'; op: 'create' | 'duplicate' | 'rename'; profile?: string; name: string }
  | { kind: 'delete'; profile: string }
  | { kind: 'desktop'; text: string; token: string; of: OpKey; profile?: string };

/**
 * The last operation's line: running, done, cancelled (`neutral`) or failed, with the desktop's own message as
 * `detail` and the next step as `hint`. `edits`: shown by the save bar, where Guardar was pressed.
 */
type Outcome = { tone: 'running' | 'done' | 'neutral' | 'error'; title: string; detail?: string; hint?: string;
  at?: 'edits' };

type Picker = { kind: 'model' | 'effort'; row: string };

/** The operation's copy and the profile it names; the repository ops report the way they go. */
function describe(action: Exclude<ProfileAction, { op: 'confirm' }>, state?: Profiles): [OpKey, string | undefined] {
  switch (action.op) {
    case 'create': return ['create', action.name];
    case 'import': return [action.op, undefined];
    case 'unlink': return [action.op, state?.session ?? undefined];
    case 'use_in_repository':
      return [state?.pin?.local === action.profile ? 'unpin' : 'use_in_repository', action.profile];
    case 'publish': return [state?.pin?.declaration === action.profile ? 'unpublish' : 'publish', action.profile];
    default: return [action.op, action.profile];
  }
}

/** The desktop's Profiles screen (`/gentle:profiles`) for the agent's tab: every operation it offers. */
export function ProfilesSection({ agentId, status, connection }: ProfilesSectionProps) {
  const t = profilesCopy();
  const { state, problem, busy, load, act } = useProfiles({ agentId, status, connection });
  const [open, setOpen] = useState<string>();
  const [edits, setEdits] = useState<ProfileEdit[]>([]);
  const [pending, setPending] = useState<Pending>();
  const [outcome, setOutcome] = useState<Outcome>();

  function show(name: string | undefined) {
    setOpen(name);
    setEdits([]);
  }

  async function run(action: ProfileAction) {
    const asked = pending;
    const [key, name] = action.op !== 'confirm' ? describe(action, state)
      : asked?.kind === 'desktop' ? [asked.of, asked.profile] : ['import' as const, undefined];
    const ops = t.ops[key];
    const label = name ?? '';
    const at = action.op === 'save' ? 'edits' as const : undefined;
    setPending(undefined);
    setOutcome({ tone: 'running', title: ops.running(label), at });
    const result = await act(action);
    if (result === 'outdated') {
      setOutcome(undefined);
      return;
    }
    if (!('state' in result)) {
      // A desktop refusal carries its reason; the generic copy means the request itself failed.
      const detail = result.text === t.actionFailed ? undefined : result.text;
      if (result.uncertain) {
        setOutcome({ tone: 'neutral', title: t.uncertain(name), detail, hint: t.checkDesktop, at });
        return;
      }
      const naming = asked?.kind === 'name';
      // The typed name stays to correct it.
      if (naming) setPending(asked);
      setOutcome({ tone: 'error', title: ops.failed(label), detail, at,
        hint: naming ? t.nameHint : key === 'import' ? t.importHint : detail ? t.retryHint : t.connectionHint });
      return;
    }
    if (action.op === 'save') setEdits([]);
    const names = result.state.profiles.map(({ name }) => name);
    const shown = result.state.shown ?? undefined;
    // New, duplicated, renamed or imported: the desktop shows that profile; a deleted one is gone.
    if (['create', 'duplicate', 'rename', 'import', 'confirm'].includes(action.op) && shown && names.includes(shown)) {
      if (shown !== open) show(shown);
    } else if (open !== undefined && !names.includes(open)) show(undefined);
    if (result.confirm) {
      // Nothing is done yet: the desktop's status line, if any, until the user answers.
      setPending({ kind: 'desktop', ...result.confirm, of: key, profile: name });
      setOutcome(result.message ? { tone: 'neutral', title: result.message } : undefined);
      return;
    }
    if (result.export) {
      let shared: boolean;
      try {
        shared = await shareProfileExport(result.export);
      } catch {
        setOutcome({ tone: 'error', title: t.exportFailed(label), detail: result.message, hint: t.retryHint });
        return;
      }
      if (!shared) {
        setOutcome({ tone: 'neutral', title: t.exportCancelled(label) });
        return;
      }
    }
    setOutcome({ tone: 'done', title: ops.done(label, shown), detail: result.message, at });
  }

  async function importProfile() {
    setOutcome(undefined);
    let text: string | null;
    try {
      text = await pickProfileText();
    } catch {
      setOutcome({ tone: 'error', title: t.importFailed, hint: t.importHint });
      return;
    }
    if (text === null) setOutcome({ tone: 'neutral', title: t.cancelled() });
    else await run({ op: 'import', text });
  }

  const offline = agentId !== undefined && status !== 'connected';
  const notice = agentId === undefined ? t.noAgent : offline ? strings.status[status] :
    problem === 'outdated' ? t.outdated : problem ? problem.text : state === undefined ? t.loading :
    state.profiles.length ? undefined : t.empty;
  const profile = open === undefined ? undefined : state?.profiles.find(({ name }) => name === open);
  const feedback = <>
    {pending && <PendingCard pending={pending} busy={busy} onChange={setPending}
      onCancel={() => {
        setPending(undefined);
        setOutcome({ tone: 'neutral', title: t.cancelled(pending.profile) });
      }}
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
    {outcome && <OutcomeLines outcome={outcome} />}
  </>;
  return (
    <View style={styles.section}>
      {notice && <Text accessibilityLiveRegion="polite" style={styles.note}>{notice}</Text>}
      {offline && <Text style={styles.note}>{t.offline}</Text>}
      {problem && problem !== 'outdated' && !state && <Button title={t.retry} onPress={() => void load()} />}
      {state && problem !== 'outdated' && (profile
        ? <ProfileDetail state={state} profile={profile} edits={edits} busy={busy} feedback={feedback}
          feedbackAtEdits={!pending && outcome?.at === 'edits'}
          onBack={() => { show(undefined); setPending(undefined); }}
          onEdit={(edit) => setEdits((current) => [...current, edit])} onDiscard={() => setEdits([])}
          onRun={(action) => void run(action)} onAsk={setPending} />
        : <ProfileList state={state} busy={busy} feedback={feedback}
          onOpen={(name) => { show(name); setOutcome(undefined); }}
          onCreate={() => setPending({ kind: 'name', op: 'create', name: '' })}
          onImport={() => void importProfile()} onUnlink={() => void run({ op: 'unlink' })} />)}
    </View>
  );
}

/** Each line whole, wrapping on narrow panels; a failure is announced as an alert. */
function OutcomeLines({ outcome }: { outcome: Outcome }) {
  const error = outcome.tone === 'error';
  return (
    <View accessibilityLiveRegion="polite" style={[styles.outcome, error && styles.outcomeError]}>
      <Text accessibilityRole={error ? 'alert' : undefined}
        style={[styles.body, error && styles.error, outcome.tone === 'done' && styles.done]}>{outcome.title}</Text>
      {outcome.detail && <Text style={styles.note}>{outcome.detail}</Text>}
      {outcome.hint && <Text style={styles.note}>{outcome.hint}</Text>}
    </View>
  );
}

function PendingCard({ pending, busy, onChange, onCancel, onConfirm }: {
  pending: Pending; busy: boolean; onChange: (pending: Pending) => void; onCancel: () => void; onConfirm: () => void;
}) {
  const t = profilesCopy();
  const naming = pending.kind === 'name';
  const blank = naming && !pending.name.trim() && pending.op !== 'duplicate';
  const unchanged = naming && pending.op === 'rename' && pending.name.trim() === pending.profile;
  return (
    <View style={[styles.card, styles.pending]}>
      {pending.kind === 'desktop' && <>
        <Text style={styles.label}>{t.desktopAsks(pending.profile)}</Text>
        <Text accessibilityLiveRegion="polite" style={styles.body}>{pending.text}</Text>
        <Text style={styles.note}>{t.nothingYet}</Text>
      </>}
      {pending.kind === 'delete' && <Text accessibilityLiveRegion="polite" style={styles.body}>
        {t.deleteQuestion(pending.profile)}</Text>}
      {naming && <>
        <Text style={styles.label}>{`${t.actions[pending.op]}${pending.profile ? `: ${pending.profile}` : ''}`}</Text>
        <TextInput accessibilityLabel={t.name} placeholder={t.name} placeholderTextColor={colors.muted}
          value={pending.name} onChangeText={(name) => onChange({ ...pending, name })} autoCorrect={false}
          autoCapitalize="none" autoFocus style={styles.input} />
        {pending.op === 'duplicate' && <Text style={styles.note}>{t.duplicateHint}</Text>}
        {blank && <Text style={styles.note}>{t.nameRequired}</Text>}
      </>}
      <View style={styles.row}>
        <Button title={t.cancel} variant="ghost" onPress={onCancel} />
        <Button title={naming ? t.accept : t.confirm} variant="primary" disabled={busy || blank || unchanged}
          onPress={onConfirm} />
      </View>
    </View>
  );
}

function ProfileList({ state, busy, feedback, onOpen, onCreate, onImport, onUnlink }: {
  state: Profiles; busy: boolean; feedback: ReactNode; onOpen: (name: string) => void; onCreate: () => void;
  onImport: () => void; onUnlink: () => void;
}) {
  const t = profilesCopy();
  return (
    <>
      <View style={styles.row}>
        <Button title={t.actions.create} disabled={busy} onPress={onCreate} />
        <Button title={t.actions.import} disabled={busy} onPress={onImport} />
      </View>
      {feedback}
      <Section title={t.applies}>
        <Text style={styles.note}>{t.globalDefault(state.default)}</Text>
        {state.session !== null && <>
          <Text style={styles.note}>{t.sessionLine(state.session)}</Text>
          <Button title={t.actions.unlink} variant="ghost" disabled={busy} onPress={onUnlink} style={styles.start} />
        </>}
        <Text style={styles.note}>{t.repository(state.pin)}</Text>
        {state.notices.map((notice, index) => <Text key={`${index}:${notice}`} style={styles.note}>{notice}</Text>)}
      </Section>
      {state.profiles.length > 0 && <Text accessibilityRole="header" style={styles.label}>{t.saved}</Text>}
      {state.profiles.map((profile) => (
        <Pressable key={profile.name} accessibilityRole="button" accessibilityLabel={t.open(profile.name)}
          accessibilityHint={[t.roles(profile.roles), ...badgesOf(profile).map((key) => t.badges[key])].join(' · ')}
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

const badgesOf = (profile: Profile) => (['default', 'session', 'pinned', 'declared'] as const).filter((key) => profile[key]);

function Badges({ profile }: { profile: Profile }) {
  const t = profilesCopy();
  const shown = badgesOf(profile);
  return shown.length ? <View style={styles.row}>
    {shown.map((key) => <Chip key={key} label={t.badges[key]} tone={key === 'default' ? 'ok' : 'sub'} />)}
  </View> : null;
}

/** A titled group of the detail, with an optional line on what it does. */
function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.block}>
      <Text accessibilityRole="header" style={styles.label}>{title}</Text>
      {hint && <Text style={styles.note}>{hint}</Text>}
      {children}
    </View>
  );
}

/** A button with the line saying where it applies. */
function Action({ title, hint, busy, onPress }: { title: string; hint: string; busy: boolean; onPress: () => void }) {
  return (
    <View style={styles.group}>
      <Button title={title} disabled={busy} onPress={onPress} style={styles.start} />
      <Text style={styles.note}>{hint}</Text>
    </View>
  );
}

function ProfileDetail({ state, profile, edits, busy, feedback, feedbackAtEdits, onBack, onEdit, onDiscard, onRun,
  onAsk }: {
  state: Profiles; profile: Profile; edits: ProfileEdit[]; busy: boolean; feedback: ReactNode; feedbackAtEdits: boolean;
  onBack: () => void; onEdit: (edit: ProfileEdit) => void; onDiscard: () => void; onRun: (action: ProfileAction) => void;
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
      <View style={styles.group}>
        <Text style={styles.note}>{t.editing}</Text>
        <Text accessibilityRole="header" style={styles.heading}>{name}</Text>
      </View>
      <Badges profile={profile} />
      <Section title={t.general}>
        <Options label={t.orchestrator} options={(['organic', 'full-delegation'] as ProfileMode[])
          .map((mode) => ({ key: mode, title: t.modes[mode], selected: draft.mode === mode }))}
          onSelect={(mode) => onEdit({ kind: 'mode', mode: mode as ProfileMode })} />
        <Options label={t.controlled} options={(['off', 'on'] as const)
          .map((key) => ({ key, title: t.controlledOptions[key], selected: draft.controlledEngineering === (key === 'on') }))}
          onSelect={(key) => onEdit({ kind: 'controlledEngineering', enabled: key === 'on' })} />
      </Section>
      <Section title={t.fast} hint={t.fastHint}>
        <Button title={t.allFast} onPress={() => onEdit({ kind: 'allFast' })} style={styles.start} />
      </Section>
      <Section title={t.assignments} hint={t.assignmentsHint}>
        {rows.map((row) => <RouteEditor key={row} row={row} draft={draft} state={state} onPick={setPicker}
          onTier={(tier) => onEdit({ kind: 'tier', row, tier })} />)}
      </Section>
      {profile.notes.map((note, index) => <Text key={`${index}:${note}`} style={styles.note}>{note}</Text>)}
      {edits.length > 0 && <View style={[styles.card, styles.pending]}>
        <Text accessibilityLiveRegion="polite" style={styles.label}>{t.unsaved(edits.length, name)}</Text>
        <Text style={styles.note}>{t.unsavedHint}</Text>
        <View style={styles.row}>
          <Button title={t.discard} variant="ghost" onPress={onDiscard} />
          <Button title={t.save} variant="primary" disabled={busy}
            onPress={() => onRun({ op: 'save', profile: name, edits })} />
        </View>
      </View>}
      {feedbackAtEdits && feedback}
      <Section title={t.apply}>
        {edits.length > 0 && <Text style={styles.note}>{t.savedOnly}</Text>}
        <Action title={t.actions.useInSession} hint={t.hints.session} busy={busy}
          onPress={() => onRun({ op: 'use_in_session', profile: name })} />
        <Action title={t.actions.makeDefault} hint={t.hints.default} busy={busy}
          onPress={() => onRun({ op: 'make_default', profile: name })} />
        {state.pin && <Action title={state.pin.local === name ? t.actions.leaveRepository : t.actions.useInRepository}
          hint={t.hints.repository} busy={busy} onPress={() => onRun({ op: 'use_in_repository', profile: name })} />}
      </Section>
      <Section title={t.manage}>
        {state.pin && <Action title={state.pin.declaration === name ? t.actions.unpublish : t.actions.publish}
          hint={t.hints.publish} busy={busy} onPress={() => onRun({ op: 'publish', profile: name })} />}
        <View style={styles.row}>
          <Button title={t.actions.duplicate} disabled={busy}
            onPress={() => onAsk({ kind: 'name', op: 'duplicate', profile: name, name: '' })} />
          <Button title={t.actions.rename} disabled={busy}
            onPress={() => onAsk({ kind: 'name', op: 'rename', profile: name, name })} />
          <Button title={t.actions.export} disabled={busy} onPress={() => onRun({ op: 'export', profile: name })} />
          <Button title={t.actions.delete} disabled={busy} onPress={() => onAsk({ kind: 'delete', profile: name })} />
        </View>
      </Section>
      {!feedbackAtEdits && feedback}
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
  done: { color: colors.ok },
  block: { gap: spacing.sm },
  outcome: { gap: spacing.xs, padding: spacing.md, borderRadius: radii.well, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.well },
  outcomeError: { borderColor: colors.danger },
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
