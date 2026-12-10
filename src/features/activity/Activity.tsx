import { useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ActivityItem, ActivitySnapshot } from '../../preview/activity';
import { Button } from '../../ui/Button';
import { Chip, type ChipTone } from '../../ui/Chip';
import { Glass } from '../../ui/Glass';
import { Spinner } from '../../ui/Spinner';
import { colors, font, radii, spacing, typeSize } from '../../ui/theme';
import { activityCopy } from './copy';

export type ActivityGroup = keyof ActivitySnapshot;
export type ActivitySelection = Pick<ActivityItem, 'kind' | 'id'>;

export function selectedItem(activity: ActivitySnapshot, selection: ActivitySelection | null) {
  if (!selection) return;
  const group = selection.kind === 'subagent' ? activity.subagents : activity.jobs;
  return group.find(({ id }) => id === selection.id);
}

function title(item: ActivityItem) {
  return item.kind === 'subagent' ? `${item.role} · ${item.name}` : item.command;
}

function formatElapsed(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function SimulatedChip() {
  return <Chip label={activityCopy().simulated} tone="idle" />;
}

function ItemStatus({ item }: { item: ActivityItem }) {
  const copy = activityCopy();
  const running = item.status === 'running';
  const failed = item.status === 'failed' || (item.status === 'exited' && item.exitCode !== 0);
  const tone: ChipTone = running ? 'work' : failed ? 'danger' : 'ok';
  const label = failed ? copy.status.failed : item.status === 'exited' ? copy.exited : copy.status[item.status];

  return (
    <View style={styles.status}>
      {running ? <Spinner /> : (
        <Text aria-hidden style={[styles.statusIcon, { color: failed ? colors.danger : colors.ok }]}>
          {failed ? '✕' : '✓'}
        </Text>
      )}
      <Chip label={label} tone={tone} />
    </View>
  );
}

export function ActivityRows({ group, items, onSelect }: {
  group: ActivityGroup;
  items: readonly ActivityItem[];
  onSelect: (item: ActivitySelection) => void;
}) {
  const copy = activityCopy();
  if (items.length === 0) {
    return <Text style={styles.meta}>{group === 'subagents' ? copy.emptySubagents : copy.emptyJobs}</Text>;
  }

  return items.map((item) => (
    <Pressable key={item.id} accessibilityRole="button" onPress={() => onSelect({ kind: item.kind, id: item.id })}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Text style={[styles.rowTitle, item.kind === 'job' && styles.mono]}>{title(item)}</Text>
      <Text style={styles.meta}>{formatElapsed(item.elapsedMs)}</Text>
      <ItemStatus item={item} />
    </Pressable>
  ));
}

function Field({ label, children, code = false }: { label: string; children: string; code?: boolean }) {
  return (
    <View style={styles.field}>
      <Text style={styles.meta}>{label}</Text>
      <Text selectable={code} style={[styles.value, code && styles.code]}>{children}</Text>
    </View>
  );
}

export function ActivityDetail({ item, onBack }: { item: ActivityItem; onBack: () => void }) {
  const copy = activityCopy();

  return (
    <View style={styles.stack}>
      <View style={styles.detailHeader}>
        <Button title={copy.back} variant="ghost" onPress={onBack} />
        <SimulatedChip />
      </View>
      <Text accessibilityRole="header" style={[styles.detailTitle, item.kind === 'job' && styles.mono]}>
        {title(item)}
      </Text>
      <View style={styles.status}>
        <ItemStatus item={item} />
        <Text style={styles.meta}>{formatElapsed(item.elapsedMs)}</Text>
      </View>
      {item.kind === 'subagent' ? (
        <>
          <Field label={copy.role}>{item.role}</Field>
          <Field label={copy.model}>{item.model}</Field>
          <Field label={copy.lastStep}>{item.lastStep}</Field>
        </>
      ) : (
        <>
          <Field label={copy.command} code>{item.command}</Field>
          <Field label={copy.cwd} code>{item.cwd}</Field>
          <Field label={copy.exitCode}>{item.exitCode === null ? '—' : String(item.exitCode)}</Field>
        </>
      )}
      <Field label={copy.output} code>{item.lastOutputLines.join('\n') || '—'}</Field>
    </View>
  );
}

function ActivitySection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

export function ActivityPanel({ activity, embedded = false }: { activity: ActivitySnapshot; embedded?: boolean }) {
  const copy = activityCopy();
  const [selection, setSelection] = useState<ActivitySelection | null>(null);
  const item = selectedItem(activity, selection);

  const content = item ? <ActivityDetail item={item} onBack={() => setSelection(null)} /> : (
    <>
      <SimulatedChip />
      <ActivitySection title={`${copy.groups.subagents} · ${activity.subagents.length}`}>
        <ActivityRows group="subagents" items={activity.subagents} onSelect={setSelection} />
      </ActivitySection>
      <ActivitySection title={`${copy.groups.jobs} · ${activity.jobs.length}`}>
        <ActivityRows group="jobs" items={activity.jobs} onSelect={setSelection} />
      </ActivitySection>
    </>
  );
  return embedded ? <View style={styles.panelContent}>{content}</View> : (
    <Glass style={styles.panel}>
      <ScrollView style={styles.panel} contentContainerStyle={[styles.panelContent, styles.panelPadding]}
        keyboardShouldPersistTaps="handled">
        {content}
      </ScrollView>
    </Glass>
  );
}

export function ActivityPill({ activity, onPress }: { activity: ActivitySnapshot; onPress: () => void }) {
  const copy = activityCopy();
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [styles.pill, pressed && styles.pressed]}>
      <Text style={styles.rowTitle}>
        {`${copy.subagents(activity.subagents.length)} · ${copy.jobCount(activity.jobs.length)}`}
      </Text>
      <SimulatedChip />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, minHeight: 0 },
  panelContent: { gap: spacing.lg },
  panelPadding: { padding: spacing.lg },
  section: { gap: spacing.xs },
  sectionTitle: { color: colors.muted, fontSize: typeSize.caption, ...font.semibold, letterSpacing: 0.7 },
  row: {
    minWidth: 44, minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
    paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, gap: spacing.sm,
    borderRadius: radii.well,
  },
  rowTitle: { color: colors.fg, fontSize: typeSize.small, ...font.semibold, flexShrink: 1 },
  pressed: { backgroundColor: colors.hover },
  meta: { color: colors.muted, ...font.regular, fontSize: typeSize.caption },
  status: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  statusIcon: { width: 14, backgroundColor: colors.well, ...font.bold, textAlign: 'center' },
  stack: { gap: spacing.lg },
  detailHeader: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm,
  },
  detailTitle: { color: colors.fg, fontSize: typeSize.title, ...font.bold },
  field: { gap: spacing.xs },
  value: { color: colors.fg, ...font.regular, fontSize: typeSize.label },
  mono: font.monoBold,
  code: { backgroundColor: colors.well, ...font.mono, borderRadius: radii.well, padding: spacing.md },
  pill: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignSelf: 'flex-start',
    justifyContent: 'center', gap: spacing.md, minWidth: 44, minHeight: 44, maxWidth: '100%',
    backgroundColor: colors.surface, borderRadius: radii.pill, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs,
  },
});
