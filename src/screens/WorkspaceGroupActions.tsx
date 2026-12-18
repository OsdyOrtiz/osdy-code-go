import { useLayoutEffect, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { RemoteError, type Connection } from '../connection';
import { ComposerSheet, inputColors, textStyles } from '../features/composer/parts';
import type { BadgeColor, BadgeInput, Request, Workspace, WorkspaceGroup } from '../protocol';
import { strings } from '../strings';
import { Button } from '../ui/Button';
import { Touch } from '../ui/Touch';
import { colors, font, radii, spacing, themedStyles } from '../ui/theme';
import { badgeIcons, workspaceBadge } from './workspaceBadge';

export type GroupActionTarget = { kind: 'workspace'; workspace: Workspace } | { kind: 'group'; group: WorkspaceGroup };
type GroupMethod = 'create_workspace_group' | 'update_workspace_group' | 'delete_workspace_group' | 'move_workspace_to_group';
type Step = 'menu' | 'create' | 'rename' | 'badge' | 'delete' | 'move';
type GroupCall = { [M in GroupMethod]: [method: M, params: Extract<Request, { method: M }>['params']] }[GroupMethod];

/** `start: 'create'` is the drawer's New group shortcut, the same create step as the menu's. */
export function WorkspaceGroupActions({ target, groups, connection, generation, start = 'menu', onClose }: {
  target: GroupActionTarget; groups: WorkspaceGroup[]; connection: Connection; generation: number;
  start?: 'menu' | 'create'; onClose: () => void;
}) {
  const copy = strings.workspaceGroups;
  const [step, setStep] = useState<Step>(start);
  // The shortcut starts with the name a dragged pair gets; the menu's create step stays blank until typed.
  const [name, setName] = useState(target.kind === 'group' ? target.group.name : start === 'create' ? copy.defaultName : '');
  const [badge, setBadge] = useState<BadgeInput>({});
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string>();
  const submitting = useRef(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function submit(...[method, params]: GroupCall) {
    const isActive = () => mounted.current && connection.generation === generation;
    if (!isActive() || submitting.current) return;
    submitting.current = true;
    setPending(true);
    setProblem(undefined);
    try {
      await connection.request(method, params, { generation });
      // The next agents_changed supplies canonical names, badges and membership.
      if (isActive()) onClose();
    } catch (error) {
      if (!isActive() || (error instanceof RemoteError && error.code === 'disconnected')) return;
      setProblem(error instanceof RemoteError && (error.code === 'bad_request' || error.code === 'not_found')
        ? error.message : copy.failed);
    } finally {
      submitting.current = false;
      if (isActive()) setPending(false);
    }
  }

  const title = { menu: target.kind === 'group' ? target.group.name : target.workspace.name,
    create: copy.create, rename: copy.rename, badge: copy.changeBadge, delete: copy.deleteGroup, move: copy.move }[step];
  const trimmed = name.trim();
  const badgeChanged = badge.icon !== undefined || badge.color !== undefined;
  const destinations = target.kind === 'workspace' ? groups.filter(({ id }) => id !== target.workspace.group) : [];

  return (
    <ComposerSheet centered title={title} onClose={onClose} closingDisabled={pending}>
      {step === 'menu' && (target.kind === 'group' ? <>
        <Button title={copy.rename} onPress={() => setStep('rename')} />
        <Button title={copy.changeBadge} onPress={() => setStep('badge')} />
        <Button title={copy.deleteGroup} onPress={() => setStep('delete')} />
      </> : <>
        <Button title={copy.newGroup} disabled={pending} onPress={() => setStep('create')} />
        {destinations.length > 0 && <Button title={copy.move} disabled={pending} onPress={() => setStep('move')} />}
        {target.workspace.group !== undefined && <Button title={copy.ungroup} disabled={pending}
          onPress={() => void submit('move_workspace_to_group', { workspaceId: target.workspace.id, groupId: null })} />}
      </>)}
      {(step === 'create' || step === 'rename') &&
        <TextInput accessibilityLabel={copy.name} placeholder={copy.name} placeholderTextColor={colors.faint}
          value={name} onChangeText={setName} editable={!pending} style={styles.input} {...inputColors()} />}
      {(step === 'create' || step === 'badge') && <>
        {step === 'badge' && <Text style={textStyles.meta}>{copy.badgeHint}</Text>}
        <BadgeChoices badge={badge} onChange={setBadge} disabled={pending} />
      </>}
      {step === 'create' && target.kind === 'workspace' &&
        <Button title={copy.create} variant="primary" disabled={pending || !trimmed} onPress={() => {
          if (trimmed) void submit('create_workspace_group', { workspaceId: target.workspace.id, name: trimmed,
            ...(badgeChanged ? { badge } : {}) });
        }} />}
      {step === 'rename' && target.kind === 'group' &&
        <Button title={copy.save} variant="primary" disabled={pending || !trimmed} onPress={() => {
          if (trimmed) void submit('update_workspace_group', { groupId: target.group.id, name: trimmed });
        }} />}
      {step === 'badge' && target.kind === 'group' &&
        <Button title={copy.save} variant="primary" disabled={pending || !badgeChanged} onPress={() => {
          if (badgeChanged) void submit('update_workspace_group', { groupId: target.group.id, badge });
        }} />}
      {step === 'delete' && target.kind === 'group' && <>
        <Text style={textStyles.meta}>{copy.deleteWarning}</Text>
        <View style={styles.confirmActions}>
          <Button title={strings.cancel} disabled={pending} variant="ghost" onPress={onClose} />
          <Button title={copy.delete} disabled={pending} variant="primary"
            onPress={() => void submit('delete_workspace_group', { groupId: target.group.id })} />
        </View>
      </>}
      {step === 'move' && target.kind === 'workspace' && destinations.map(({ id, name: destination }) =>
        <Touch key={id} accessibilityRole="button" accessibilityLabel={copy.moveTo(destination)}
          accessibilityState={{ disabled: pending }} disabled={pending} style={styles.destination}
          onPress={() => void submit('move_workspace_to_group', { workspaceId: target.workspace.id, groupId: id })}>
          <Text style={textStyles.label}>{destination}</Text>
        </Touch>)}
      {pending && <Text accessibilityLiveRegion="polite" style={textStyles.meta}>{copy.pending}</Text>}
      {problem && <Text accessibilityLiveRegion="polite" style={styles.error}>{problem}</Text>}
    </ComposerSheet>
  );
}

type SwatchColor = 'accent' | 'wordmarkOsdy' | 'teal' | 'ok' | 'amber' | 'warn' | 'danger' | 'magenta';
const swatches: Record<BadgeColor, SwatchColor> = {
  accent: 'accent', info: 'wordmarkOsdy', teal: 'teal', success: 'ok', champagne: 'amber',
  warning: 'warn', danger: 'danger', purple: 'magenta',
};
const colorKeys = Object.keys(swatches) as BadgeColor[];

function BadgeChoices({ badge, onChange, disabled }: { badge: BadgeInput; onChange: (next: BadgeInput) => void; disabled: boolean }) {
  const copy = strings.workspaceGroups;
  const choose = (field: 'color' | 'icon', value: string | null) => {
    if (badge[field] !== value) onChange({ ...badge, [field]: value });
    else {
      const next = { ...badge };
      delete next[field];
      onChange(next);
    }
  };
  return <>
    <Text style={textStyles.label}>{copy.color}</Text>
    <View style={styles.options}>
      {[null, ...colorKeys].map((color) => {
        const selected = badge.color === color;
        return <Touch key={color ?? 'none'} accessibilityRole="button" accessibilityLabel={color ? copy.colors[color] : copy.noColor}
          accessibilityState={{ selected, disabled }} disabled={disabled} style={[styles.option, selected && styles.selected]}
          onPress={() => choose('color', color)}>
          {color ? <View style={[styles.swatch, { backgroundColor: colors[swatches[color]] }]} /> :
            <Text style={textStyles.meta}>{copy.noColor}</Text>}
        </Touch>;
      })}
    </View>
    <Text style={textStyles.label}>{copy.icon}</Text>
    <View style={styles.options}>
      {[null, ...badgeIcons].map((icon) => {
        const selected = badge.icon === icon;
        return <Touch key={icon ?? 'none'} accessibilityRole="button"
          accessibilityLabel={icon ? copy.iconChoice(icon.replaceAll('_', ' ')) : copy.noIcon}
          accessibilityState={{ selected, disabled }} disabled={disabled} style={[styles.option, selected && styles.selected]}
          onPress={() => choose('icon', icon)}>
          {icon ? <SvgXml xml={workspaceBadge({ icon }).xml!} width={20} height={20} color={colors.fg} /> :
            <Text style={textStyles.meta}>{copy.noIcon}</Text>}
        </Touch>;
      })}
    </View>
  </>;
}

const styles = themedStyles(() => ({
  input: { minHeight: 44, color: colors.fg, backgroundColor: colors.well, ...font.regular,
    borderRadius: radii.well, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.lg },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  option: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm,
    backgroundColor: colors.surface, borderRadius: radii.well, borderWidth: 1, borderColor: colors.border },
  selected: { borderColor: colors.accent, backgroundColor: colors.raised },
  swatch: { width: 20, height: 20, borderRadius: radii.pill },
  destination: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.lg,
    borderRadius: radii.card, backgroundColor: colors.surface },
  confirmActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.md },
  error: { ...font.regular, color: colors.danger },
}));
