import { memo, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { alpha } from '../../../ui/palette';
import { colors, font, radii, spacing, themedStyles } from '../../../ui/theme';
import { Action, EditorFooter } from '../controls';
import { genuiCopy } from '../copy';
import { idsOf, moved, nextStep, running, runOf, statusOf, stepNumber, steps } from '../edits/checklist';
import { chipFill, look } from '../look';
import type { ChecklistItem, ChecklistSpec, ItemStatus } from '../specs';
import type { Editor } from '../useEditor';
import { Touch as Pressable } from '../../../ui/Touch';

const count = (items: ChecklistItem[]): { done: number; total: number } => items.reduce((sum, item) => {
  const nested = count(item.items);
  return { done: sum.done + nested.done + (item.status === 'done' ? 1 : 0), total: sum.total + nested.total + 1 };
}, { done: 0, total: 0 });

type Controls = {
  editor: Editor; selected?: string; select(id: string | undefined): void;
};

/**
 * A checklist's items and sub-items with their run status (desktop checklist.rs icons and tones). With an `editor`, a
 * row's check toggles it, a tap on its label offers Move up / Move down and, in a run plan, Skip (and back); a run plan
 * adds the desktop's run bar (Run next, Run, or Stop while it runs), sent at once with the edits made before.
 */
export function ChecklistView({ spec, editor }: { spec: ChecklistSpec; editor?: Editor }) {
  const t = genuiCopy();
  const [selected, select] = useState<string>();
  const { done, total } = count(spec.items);
  const controls = editor && { editor, selected, select };
  return (
    <View style={look.gap}>
      <View style={look.row}>
        {spec.run && <Text style={[look.chip, { color: colors.accent, backgroundColor: chipFill(colors.accent) }]}>{t.runPlan}</Text>}
        <Text style={look.faint}>{t.progress(done, total)}</Text>
      </View>
      {editor && spec.run && <RunBar editor={editor} />}
      {spec.items.map((item) => <Row key={item.id} item={item} depth={0} parent={null} controls={controls} />)}
      {editor && <EditorFooter editor={editor} />}
    </View>
  );
}

/** The run plan's bar: steps through, what runs or comes next, and Run next + Run, or Stop while it runs. */
function RunBar({ editor }: { editor: Editor }) {
  const t = genuiCopy();
  const list = editor.spec;
  const all = steps(list);
  const through = all.filter((item) => ['done', 'skipped'].includes(statusOf(item))).length;
  const now = running(list);
  const mode = runOf(list);
  const busy = !!now || mode === 'all' || mode === 'step';
  const next = nextStep(list);
  const status = now ? t.runningStep(stepNumber(list, now.id), now.label) :
    next ? t.nextStep(stepNumber(list, next.id), next.label) : t.allThrough;
  const run = (how: 'all' | 'step') => {
    if (!next) {
      editor.refuse(t.nothingToRun);
      return;
    }
    editor.edit({ op: 'run', mode: how, item: next.id }, { now: true });
  };
  return (
    <View testID="genui-run-bar" style={styles.runBar}>
      <View style={look.row}>
        <Text style={[look.chip, { color: busy ? colors.accent : colors.muted, backgroundColor: chipFill(busy ? colors.accent : colors.muted) }]}>
          {`${through}/${all.length}`}</Text>
        <Text numberOfLines={2} style={[look.muted, styles.flex]}>{status}</Text>
      </View>
      <View style={[look.row, styles.end]}>
        {busy ?
          <Action testID="genui-run-stop" label={t.stop} disabled={editor.sending}
            onPress={() => editor.edit({ op: 'stop' }, { now: true })} /> :
          <>
            <Action testID="genui-run-next" label={t.runNext} disabled={editor.sending || !next} onPress={() => run('step')} />
            <Action testID="genui-run-all" label={t.run} tone="primary" disabled={editor.sending || !next} onPress={() => run('all')} />
          </>}
      </View>
    </View>
  );
}

const Row = memo(function Row({ item, depth, parent, controls }: {
  item: ChecklistItem; depth: number; parent: string | null; controls?: Controls;
}) {
  const t = genuiCopy();
  const finished = item.status === 'done' || item.status === 'skipped';
  const label = `${item.label} · ${t.status[item.status]}`;
  const text = <View style={styles.text}>
    <Text style={[look.body, finished && styles.finished]}>{item.label}</Text>
    {!!item.note && <Text style={look.muted}>{item.note}</Text>}
  </View>;
  if (!controls) {
    return (
      <>
        <View testID={`genui-item-${item.id}`} accessible accessibilityLabel={label}
          style={[styles.row, depth > 0 && { marginLeft: 26 * depth }]}>
          <StatusIcon status={item.status} />
          {text}
        </View>
        {item.items.map((child) => <Row key={child.id} item={child} depth={depth + 1} parent={item.id} />)}
      </>
    );
  }
  const { editor, selected, select } = controls;
  const busy = editor.sending;
  const isSelected = selected === item.id;
  const siblings = idsOf(editor.spec, parent);
  const at = siblings.indexOf(item.id);
  const move = (by: number) => editor.edit({ op: 'order', parent, items: moved(editor.spec, item.id, parent, at + by) });
  const step = !item.items.length && runOf(editor.spec) !== undefined && item.status !== 'running';
  return (
    <>
      <View testID={`genui-item-${item.id}`} accessibilityLabel={label}
        style={[styles.row, depth > 0 && { marginLeft: 26 * depth }, isSelected && styles.selected]}>
        <Pressable testID={`genui-toggle-${item.id}`} accessibilityRole="checkbox" accessibilityLabel={t.toggle(item.label)}
          accessibilityState={{ checked: item.status === 'done', disabled: busy }} disabled={busy}
          onPress={() => editor.edit({ op: 'toggle', item: item.id, done: item.status !== 'done' })} style={styles.toggle}>
          <StatusIcon status={item.status} />
        </Pressable>
        <Pressable testID={`genui-pick-${item.id}`} accessibilityRole="button" accessibilityLabel={label}
          accessibilityState={{ selected: isSelected }} onPress={() => select(isSelected ? undefined : item.id)} style={styles.pick}>
          {text}
        </Pressable>
      </View>
      {isSelected && <View style={[look.row, styles.actions, depth > 0 && { marginLeft: 26 * depth }]}>
        <Action testID={`genui-up-${item.id}`} label="↑" accessibilityLabel={t.moveUp} disabled={busy || at <= 0} onPress={() => move(-1)} />
        <Action testID={`genui-down-${item.id}`} label="↓" accessibilityLabel={t.moveDown} disabled={busy || at >= siblings.length - 1}
          onPress={() => move(1)} />
        {step && <Action testID={`genui-skip-${item.id}`} label={item.status === 'skipped' ? t.unskip : t.skip} disabled={busy}
          onPress={() => editor.edit({ op: 'status', item: item.id, status: item.status === 'skipped' ? 'pending' : 'skipped' })} />}
      </View>}
      {item.items.map((child) => <Row key={child.id} item={child} depth={depth + 1} parent={item.id} controls={controls} />)}
    </>
  );
});

function StatusIcon({ status }: { status: ItemStatus }) {
  const color = status === 'done' ? colors.ok : status === 'running' ? colors.accent : status === 'failed' ? colors.danger :
    colors.faint;
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round"
      strokeLinejoin="round" accessible={false}>
      <Circle cx="12" cy="12" r="9" strokeDasharray={status === 'running' ? '4 3' : undefined} />
      {status === 'done' && <Path d="M8 12.5l2.7 2.7L16 9.5" />}
      {status === 'failed' && <Path d="M9 9l6 6M15 9l-6 6" />}
      {status === 'skipped' && <Path d="M6 18L18 6" />}
    </Svg>
  );
}

const styles = themedStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, paddingVertical: spacing.xs },
  selected: { backgroundColor: alpha(colors.accent, 0.1), borderRadius: radii.well },
  toggle: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  pick: { flex: 1, minHeight: 44, justifyContent: 'center' },
  actions: { paddingLeft: 44 + spacing.md, flexWrap: 'wrap' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  finished: { color: colors.muted, textDecorationLine: 'line-through', ...font.regular },
  runBar: { gap: spacing.sm, padding: spacing.md, borderRadius: radii.well, backgroundColor: colors.well },
  end: { justifyContent: 'flex-end' },
  flex: { flex: 1 },
}));
