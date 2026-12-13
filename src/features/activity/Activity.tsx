import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { RemoteError } from '../../connection';
import type { Activity, Job, Results, Subagent } from '../../protocol';
import { language, strings } from '../../strings';
import { Chip, type ChipTone } from '../../ui/Chip';
import { Glass } from '../../ui/Glass';
import { Icon } from '../../ui/Icon';
import { Spinner } from '../../ui/Spinner';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { activityCopy } from './copy';
import { Touch as Pressable } from '../../ui/Touch';

const groups = ['subagents', 'jobs'] as const;
type ActivityGroup = (typeof groups)[number];
type ActivityItem = (Subagent & { kind: 'subagent' }) | (Job & { kind: 'job' });
export type LoadJobOutput = (jobId: string) => Promise<Results['get_job_output']>;
/** Reads one subagent's redacted steps; a new function per session, so a session change reads again. */
export type LoadSubagentActivity = (subagentId: string) => Promise<Results['get_subagent_activity']>;

/** A subagent shows its nonblank task label, else its role; a job its command. */
function title(item: ActivityItem) {
  return item.kind === 'job' ? item.label : item.label?.trim() ? item.label : item.name;
}

/** Formats a subagent's elapsed run time as m:ss. */
export function formatElapsed(elapsedMs: number) {
  const seconds = Math.floor(elapsedMs / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function elapsed(item: ActivityItem) {
  return item.kind !== 'subagent' || item.elapsedMs === undefined ? undefined : formatElapsed(item.elapsedMs);
}

function itemStatus(item: ActivityItem) {
  const copy = activityCopy();
  const running = item.status === 'running';
  const code = item.kind === 'job' ? item.exitCode : undefined;
  const failed = item.kind === 'job'
    ? item.status === 'exited' && typeof code === 'number' && code !== 0
    : ['failed', 'error', 'aborted', 'cancelled', 'stopped'].includes(item.status);
  const done = item.kind === 'job'
    ? item.status === 'exited' && code === 0
    : ['done', 'finished', 'completed', 'succeeded'].includes(item.status);
  const label = running ? copy.status.running : item.kind === 'job'
    ? (failed ? copy.status.failed : copy.exited)
    : (done ? copy.status.done : item.status === 'failed' ? copy.status.failed : item.status);
  return { running, failed, done, label };
}

/** The label the activity panel shows for a subagent's status as Gentle Shell reports it. */
export function subagentStatusLabel(subagent: Subagent) {
  return itemStatus({ ...subagent, kind: 'subagent' }).label;
}

function ItemStatus({ item }: { item: ActivityItem }) {
  const { running, failed, done, label } = itemStatus(item);
  const tone: ChipTone = running ? 'work' : failed ? 'danger' : done ? 'ok' : 'idle';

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
        <Text style={[styles.rowTitle, item.kind === 'job' ? styles.mono : styles.subagentTitle]}>{title(item)}</Text>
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

type StepsState = Results['get_subagent_activity'] | 'stepsLoading' | 'stepsMissing' | 'stepsFailed' |
  'stepsUnsupported' | 'stepsOutdated';

function stepsError(error: unknown): StepsState {
  const code = error instanceof RemoteError ? error.code : undefined;
  return code === 'not_found' ? 'stepsMissing' : code === 'unsupported' ? 'stepsUnsupported'
    : code === 'unknown_method' ? 'stepsOutdated' : 'stepsFailed';
}

/**
 * The opened subagent's step categories and states. Reads on open, then again only when its status or
 * last step changes (not its elapsed time); changes during a read make one follow-up read, whose answer
 * replaces the superseded one. Answers after closing or for another session are dropped.
 */
function SubagentSteps({ subagent, load }: { subagent: Subagent; load: LoadSubagentActivity }) {
  const copy = activityCopy();
  const { id, status, lastStep } = subagent;
  const [answer, setAnswer] = useState<{ load: LoadSubagentActivity; state: StepsState }>();
  const read = useRef<() => void>(undefined);

  useEffect(() => {
    let active = true;
    let reading = false;
    let again = false;
    const next = () => {
      if (!active) return;
      if (reading) { again = true; return; }
      reading = true;
      again = false;
      const settle = (state: StepsState) => {
        reading = false;
        if (!active) return;
        if (again) next();
        else setAnswer({ load, state });
      };
      load(id).then(settle, (error: unknown) => settle(stepsError(error)));
    };
    read.current = next;
    return () => { active = false; };
  }, [id, load]);
  // status and lastStep are the refresh triggers.
  useEffect(() => read.current?.(), [id, load, status, lastStep]);

  // An answer read in another session never shows here.
  const state = answer?.load === load ? answer.state : 'stepsLoading';
  if (typeof state === 'string') return <Text accessibilityLiveRegion="polite" style={styles.meta}>{copy[state]}</Text>;
  return (
    <View style={styles.field}>
      <Text style={styles.meta}>{copy.steps}</Text>
      {state.truncated && <Text style={styles.meta}>{strings.cut}</Text>}
      {state.tools.length === 0 ? <Text style={styles.meta}>{copy.stepsEmpty}</Text> : state.tools.map((tool, index) => (
        <Text key={index} style={styles.value}>
          {`${copy.stepKinds[tool.kind]} · ${tool.state === 'error' ? copy.status.failed : copy.status[tool.state]}`}
        </Text>
      ))}
    </View>
  );
}

function ActivityDetail({ item, onBack, loadJobOutput, loadSubagentActivity }: {
  item: ActivityItem; onBack: () => void; loadJobOutput: LoadJobOutput; loadSubagentActivity: LoadSubagentActivity;
}) {
  const copy = activityCopy();
  const time = elapsed(item);

  return (
    <View style={styles.stack}>
      <Pressable accessibilityRole="button" accessibilityLabel={copy.back} onPress={onBack}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
        <Icon name="left" size={18} color={colors.accent} />
        <Text style={styles.backText}>{copy.back}</Text>
      </Pressable>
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
          <SubagentSteps key={item.id} subagent={item} load={loadSubagentActivity} />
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

export function ActivityPanel({ activity, loadJobOutput, loadSubagentActivity, embedded = false }: {
  activity: Activity | null | undefined; loadJobOutput: LoadJobOutput; loadSubagentActivity: LoadSubagentActivity;
  embedded?: boolean;
}) {
  const copy = activityCopy();
  const [selection, setSelection] = useState<{ group: ActivityGroup; id: string }>();
  const [tab, setTab] = useState<ActivityGroup>();
  const items: Record<ActivityGroup, ActivityItem[]> = {
    subagents: activity?.subagents.map((item) => ({ ...item, kind: 'subagent' })) ?? [],
    jobs: activity?.jobs.map((item) => ({ ...item, kind: 'job' })) ?? [],
  };
  // The first activity picks the starting tab: jobs only when there are jobs and no subagents.
  if (activity && !tab) setTab(!items.subagents.length && items.jobs.length ? 'jobs' : 'subagents');
  const group = tab ?? 'subagents';
  const item = selection && items[selection.group].find(({ id }) => id === selection.id);
  const content = !activity ? (
    <Text style={styles.meta}>{activity === null ? copy.unavailable : copy.activityLoading}</Text>
  ) : item ? <ActivityDetail item={item} onBack={() => setSelection(undefined)}
    loadJobOutput={loadJobOutput} loadSubagentActivity={loadSubagentActivity} /> : (
    <>
      {activity.truncated && <Text style={styles.meta}>{strings.cut}</Text>}
      <View accessibilityRole="tablist" style={styles.tabs}>
        {groups.map((id) => {
          const label = `${copy.groups[id]} · ${items[id].length}`;
          const selected = id === group;
          return (
            <Pressable key={id} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected }}
              onPress={() => setTab(id)}
              style={({ pressed }) => [styles.tab, selected && styles.selectedTab, pressed && styles.pressed]}>
              <Text numberOfLines={1} style={[styles.tabLabel, selected && styles.selectedTabLabel]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.section}>
        <ActivityRows group={group} items={items[group]} onSelect={(id) => setSelection({ group, id })} />
      </View>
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

const styles = themedStyles(() => ({
  panel: { flex: 1, minHeight: 0 },
  panelContent: { gap: spacing.lg },
  panelPadding: { padding: spacing.lg },
  section: { gap: spacing.xs },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  tab: {
    minHeight: 44, minWidth: 44, paddingHorizontal: spacing.md, justifyContent: 'center', alignItems: 'center',
    borderRadius: radii.pill, borderWidth: 1, borderColor: colors.glassBorder, backgroundColor: colors.well,
  },
  selectedTab: { borderColor: colors.accent, backgroundColor: colors.raised },
  tabLabel: { color: colors.muted, fontSize: typeSize.small, ...font.semibold },
  selectedTabLabel: { color: colors.fg },
  row: {
    minWidth: 44, minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
    paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, gap: spacing.sm,
    borderRadius: radii.well,
  },
  rowTitle: { color: colors.fg, fontSize: typeSize.small, ...font.semibold, flexShrink: 1 },
  subagentTitle: { fontSize: typeSize.body, flexBasis: '100%' },
  pressed: { backgroundColor: colors.hover },
  back: {
    alignSelf: 'flex-start', minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center',
    gap: spacing.xs, paddingLeft: spacing.md, paddingRight: spacing.lg, borderRadius: radii.pill,
    borderWidth: 1, borderColor: colors.glassBorder, backgroundColor: colors.raised,
  },
  backText: { color: colors.accent, fontSize: typeSize.label, ...font.semibold },
  meta: { color: colors.muted, ...font.regular, fontSize: typeSize.caption },
  status: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  statusIcon: { width: 14, backgroundColor: colors.well, ...font.bold, textAlign: 'center' },
  stack: { gap: spacing.lg },
  detailTitle: { color: colors.fg, fontSize: typeSize.title, ...font.bold },
  field: { gap: spacing.xs },
  value: { color: colors.fg, ...font.regular, fontSize: typeSize.label },
  mono: font.monoBold,
  code: { backgroundColor: colors.well, ...font.mono, borderRadius: radii.well, padding: spacing.md },
}));
