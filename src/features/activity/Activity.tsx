import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RemoteError } from '../../connection';
import type { Activity, Job, Results, Subagent } from '../../protocol';
import { language, strings } from '../../strings';
import { Button } from '../../ui/Button';
import { Chip, type ChipTone } from '../../ui/Chip';
import { Glass } from '../../ui/Glass';
import { Spinner } from '../../ui/Spinner';
import { colors, font, radii, spacing, typeSize } from '../../ui/theme';
import { activityCopy } from './copy';

type ActivityGroup = 'subagents' | 'jobs';
type ActivityItem = (Subagent & { kind: 'subagent' }) | (Job & { kind: 'job' });
export type LoadJobOutput = (jobId: string) => Promise<Results['get_job_output']>;

function title(item: ActivityItem) {
  return item.kind === 'subagent' ? item.name : item.label;
}

function elapsed(item: ActivityItem) {
  if (item.kind !== 'subagent' || item.elapsedMs === undefined) return undefined;
  const seconds = Math.floor(item.elapsedMs / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function SimulatedChip() {
  return <Chip label={activityCopy().simulated} tone="idle" />;
}

function ItemStatus({ item }: { item: ActivityItem }) {
  const copy = activityCopy();
  const running = item.status === 'running';
  const code = item.kind === 'job' ? item.exitCode : undefined;
  const failed = item.kind === 'job'
    ? item.status === 'exited' && typeof code === 'number' && code !== 0
    : ['failed', 'error', 'aborted', 'cancelled', 'stopped'].includes(item.status);
  const done = item.kind === 'job'
    ? item.status === 'exited' && code === 0
    : ['done', 'finished', 'completed', 'succeeded'].includes(item.status);
  const tone: ChipTone = running ? 'work' : failed ? 'danger' : done ? 'ok' : 'idle';
  const label = running ? copy.status.running : item.kind === 'job'
    ? (failed ? copy.status.failed : copy.exited)
    : (done ? copy.status.done : item.status === 'failed' ? copy.status.failed : item.status);

  return (
    <View style={styles.status}>
      {running ? <Spinner /> : (failed || done) && (
        <Text aria-hidden style={[styles.statusIcon, { color: failed ? colors.danger : colors.ok }]}>
          {failed ? '✕' : '✓'}
        </Text>
      )}
      <Chip label={label} tone={tone} />
    </View>
  );
}

function ActivityRows({ group, items, onSelect }: {
  group: ActivityGroup;
  items: ActivityItem[];
  onSelect: (id: string) => void;
}) {
  const copy = activityCopy();
  if (items.length === 0) {
    return <Text style={styles.meta}>{group === 'subagents' ? copy.emptySubagents : copy.emptyJobs}</Text>;
  }

  return items.map((item) => {
    const time = elapsed(item);
    return (
      <Pressable key={item.id} accessibilityRole="button" onPress={() => onSelect(item.id)}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <Text style={[styles.rowTitle, item.kind === 'job' && styles.mono]}>{title(item)}</Text>
        {time !== undefined && <Text style={styles.meta}>{time}</Text>}
        <ItemStatus item={item} />
      </Pressable>
    );
  });
}

function Field({ label, children, code = false }: { label: string; children: string; code?: boolean }) {
  return (
    <View style={styles.field}>
      <Text style={styles.meta}>{label}</Text>
      <Text selectable={code} style={[styles.value, code && styles.code]}>{children}</Text>
    </View>
  );
}

type OutputState = Results['get_job_output'] | 'loading' | 'outputMissing' | 'outputFailed';

function JobOutput({ jobId, loadJobOutput }: { jobId: string; loadJobOutput: LoadJobOutput }) {
  const [state, setState] = useState<OutputState>('loading');
  const copy = activityCopy();

  useEffect(() => {
    let active = true;
    loadJobOutput(jobId).then(
      (result) => { if (active) setState(result); },
      (error: unknown) => {
        if (active) setState(error instanceof RemoteError && error.code === 'not_found' ? 'outputMissing' : 'outputFailed');
      },
    );
    return () => { active = false; };
  }, [jobId, loadJobOutput]);

  return typeof state === 'string'
    ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{copy[state]}</Text>
    : (
      <>
        <Field label={copy.output} code>{state.output || copy.outputEmpty}</Field>
        {state.truncated && <Text style={styles.meta}>{strings.cut}</Text>}
      </>
    );
}

function ActivityDetail({ item, onBack, loadJobOutput }: {
  item: ActivityItem; onBack: () => void; loadJobOutput: LoadJobOutput;
}) {
  const copy = activityCopy();
  const time = elapsed(item);

  return (
    <View style={styles.stack}>
      <Button title={copy.back} variant="ghost" onPress={onBack} />
      <Text accessibilityRole="header" style={[styles.detailTitle, item.kind === 'job' && styles.mono]}>
        {title(item)}
      </Text>
      <View style={styles.status}>
        <ItemStatus item={item} />
        {time !== undefined && <Text style={styles.meta}>{time}</Text>}
      </View>
      {item.kind === 'subagent' ? (
        <>
          {!!item.model && <Field label={copy.model}>{item.model}</Field>}
          {!!item.lastStep && <Field label={copy.lastStep}>{item.lastStep}</Field>}
        </>
      ) : (
        <>
          {item.startedAt !== undefined && <Field label={copy.started}>{new Date(item.startedAt).toLocaleString(language)}</Field>}
          {item.endedAt !== undefined && <Field label={copy.ended}>{new Date(item.endedAt).toLocaleString(language)}</Field>}
          {item.exitCode !== undefined && <Field label={copy.exitCode}>{item.exitCode === null ? copy.noExitCode : String(item.exitCode)}</Field>}
          <JobOutput key={item.id} jobId={item.id} loadJobOutput={loadJobOutput} />
        </>
      )}
    </View>
  );
}

export function ActivityPanel({ activity, group, loadJobOutput, embedded = false }: {
  activity: Activity | null | undefined; group: ActivityGroup; loadJobOutput: LoadJobOutput; embedded?: boolean;
}) {
  const copy = activityCopy();
  const [selection, setSelection] = useState<string>();
  const items: ActivityItem[] = group === 'subagents'
    ? activity?.subagents.map((item) => ({ ...item, kind: 'subagent' })) ?? []
    : activity?.jobs.map((item) => ({ ...item, kind: 'job' })) ?? [];
  const item = items.find(({ id }) => id === selection);
  const content = !activity ? (
    <Text style={styles.meta}>{activity === null ? copy.unavailable : copy.activityLoading}</Text>
  ) : item ? <ActivityDetail item={item} onBack={() => setSelection(undefined)} loadJobOutput={loadJobOutput} /> : (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>{`${copy.groups[group]} · ${items.length}`}</Text>
      {activity.truncated && <Text style={styles.meta}>{strings.cut}</Text>}
      <ActivityRows group={group} items={items} onSelect={setSelection} />
    </View>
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
  detailTitle: { color: colors.fg, fontSize: typeSize.title, ...font.bold },
  field: { gap: spacing.xs },
  value: { color: colors.fg, ...font.regular, fontSize: typeSize.label },
  mono: font.monoBold,
  code: { backgroundColor: colors.well, ...font.mono, borderRadius: radii.well, padding: spacing.md },
});
