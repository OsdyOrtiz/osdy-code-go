import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { RemoteError, type Connection } from '../connection';
import type { Agent, Results, Session, Workspace } from '../protocol';
import { appendPage } from '../sessions';
import { strings } from '../strings';
import { Button } from '../ui/Button';
import { Glass } from '../ui/Glass';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../ui/theme';
import { useWideLayout } from '../ui/useWideLayout';
import { isSessionPage, isSessionResumed } from './remoteEvents';
import { styles } from './styles';
import { tapping } from '../ui/Touch';

type Props = {
  workspace: Workspace;
  workspaces: Workspace[];
  connection: Connection;
  generation: number;
  onResume: (agent?: Pick<Agent, 'id' | 'title'>) => void;
};

type Load = { workspaceId: string; cursor?: string };
type Problem = {
  message: 'workspaceGone' | 'historyNotReady' | 'historyFailed' | 'sessionGone' | 'resumeFailed';
  retry?: () => void;
};
type HistoryPage = { page?: Results['list_sessions']; problem?: Problem };

/** Newest first; a date that does not parse goes last. */
export function byNewest(a: { date: Date }, b: { date: Date }) {
  return (Number.isNaN(b.date.getTime()) ? -Infinity : b.date.getTime()) -
    (Number.isNaN(a.date.getTime()) ? -Infinity : a.date.getTime());
}

/**
 * Resumes a saved session: the agent to open, none when the desktop opens it without a ready agent,
 * or the problem to show. Callers check the connection generation after it settles.
 */
export async function resumeSession(connection: Connection, generation: number, workspaceId: string, session: Session):
  Promise<{ agent?: Pick<Agent, 'id' | 'title'> } | { problem: 'sessionGone' | 'historyNotReady' | 'resumeFailed' }> {
  try {
    const result = await connection.request('resume_session', { workspaceId, sessionId: session.id }, { generation });
    if (!isSessionResumed(result)) throw new Error('Invalid resume_session result');
    const [id] = result.agentIds;
    return { agent: id === undefined ? undefined : { id, title: session.title } };
  } catch (error) {
    const code = error instanceof RemoteError ? error.code : undefined;
    return { problem: code === 'not_found' ? 'sessionGone' : code === 'not_ready' ? 'historyNotReady' : 'resumeFailed' };
  }
}

export function SessionsScreen({ workspace, workspaces, connection, generation, onResume }: Props) {
  const [all, setAll] = useState(false);
  const [pages, setPages] = useState(new Map<string, HistoryPage>());
  const [busy, setBusy] = useState(false);
  const [resumeProblem, setResumeProblem] = useState<Problem>();
  const active = useRef(false);
  const pending = useRef(false);
  const wide = useWideLayout();

  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const load = useCallback(async function loadPages(requests: Load[]) {
    if (!active.current || pending.current || connection.generation !== generation) return;
    pending.current = true;
    setBusy(true);
    setResumeProblem(undefined);
    const save = (workspaceId: string, update: (previous?: HistoryPage) => HistoryPage) => {
      setPages((previous) => new Map(previous).set(workspaceId, update(previous.get(workspaceId))));
    };
    try {
      await Promise.all(requests.map(async ({ workspaceId, cursor }) => {
        for (;;) {
          try {
            const result = await connection.request('list_sessions',
              cursor === undefined ? { workspaceId } : { workspaceId, cursor }, { generation });
            if (!active.current || connection.generation !== generation) return;
            if (!isSessionPage(result)) throw new Error('Invalid list_sessions result');
            const append = cursor !== undefined;
            save(workspaceId, (previous) => ({
              page: { ...result, sessions: appendPage(append ? previous?.page?.sessions ?? [] : [], result.sessions) },
            }));
            return;
          } catch (error) {
            if (!active.current || connection.generation !== generation) return;
            const code = error instanceof RemoteError ? error.code : undefined;
            if (code === 'bad_request' && cursor !== undefined) {
              // An expired offset is local to this workspace. Restart once, without a cursor.
              cursor = undefined;
              save(workspaceId, () => ({}));
              continue;
            }
            const problem: Problem = code === 'not_found' ? { message: 'workspaceGone' } : {
              message: code === 'not_ready' ? 'historyNotReady' : 'historyFailed',
              retry: () => void loadPages([{ workspaceId, cursor }]),
            };
            save(workspaceId, (previous) => ({ page: code === 'not_found' ? undefined : previous?.page, problem }));
            return;
          }
        }
      }));
    } finally {
      pending.current = false;
      if (active.current && connection.generation === generation) setBusy(false);
    }
  }, [connection, generation]);

  useEffect(() => {
    if (busy) return;
    const missing = (all ? workspaces : [workspace]).filter(({ id }) => !pages.has(id));
    if (missing.length) void load(missing.map(({ id }) => ({ workspaceId: id })));
  }, [all, busy, load, pages, workspace, workspaces]);

  async function resume(workspaceId: string, session: Session) {
    if (!active.current || pending.current || connection.generation !== generation) return;
    pending.current = true;
    setBusy(true);
    setResumeProblem(undefined);
    try {
      const outcome = await resumeSession(connection, generation, workspaceId, session);
      if (!active.current || connection.generation !== generation) return;
      if (!('problem' in outcome)) onResume(outcome.agent);
      else if (outcome.problem === 'sessionGone') setResumeProblem({ message: 'sessionGone' });
      else setResumeProblem({ message: outcome.problem, retry: () => void resume(workspaceId, session) });
    } finally {
      pending.current = false;
      if (active.current && connection.generation === generation) setBusy(false);
    }
  }

  const groups = all ? workspaces : [workspace];
  const loading = busy || groups.some(({ id }) => !pages.has(id));
  const more = groups.flatMap(({ id }) => {
    const entry = pages.get(id);
    return entry && !entry.problem && entry.page?.nextCursor !== undefined
      ? [{ workspaceId: id, cursor: entry.page.nextCursor }] : [];
  });
  const problems = groups.flatMap((group) => {
    const problem = pages.get(group.id)?.problem;
    return problem ? [{ key: group.id, project: all ? group.name : undefined, problem }] : [];
  });
  const sessions = groups.flatMap(({ id, name, tabs }) => {
    const open = new Set(tabs.filter(({ started }) => started).map(({ id }) => id));
    return (pages.get(id)?.page?.sessions ?? []).map((session) => ({
      workspaceId: id, name, session, date: new Date(session.modified),
      current: session.tabId !== undefined && open.has(session.tabId),
    }));
  }).sort(byNewest);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  function showProblem(problem: Problem, project?: string) {
    return <Glass style={local.pane}>
      {project && <Text style={styles.title}>{project}</Text>}
      <Text accessibilityLiveRegion="polite" style={styles.error}>{strings[problem.message]}</Text>
      {problem.retry && <Button title={strings.retry} disabled={loading} onPress={problem.retry} />}
    </Glass>;
  }

  return (
    <View style={[local.layout, wide && local.wide]}>
      <FlatList
        data={sessions}
        contentContainerStyle={local.content}
        keyExtractor={({ workspaceId, session }) => JSON.stringify([workspaceId, session.id])}
        ListHeaderComponent={<View>
          <Text accessibilityRole="header" style={local.heading}>{strings.history}</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={strings.historyScope} style={local.segments}>
            {[false, true].map((option) => <Pressable key={String(option)} accessibilityRole="radio"
              accessibilityState={{ selected: option === all, checked: option === all }}
              style={[local.segment, option === all && local.selected]} onPress={tapping(() => {
                setAll(option);
                setResumeProblem(undefined);
              })}>
              <Text style={[local.segmentLabel, option === all && local.selectedLabel]}>
                {option ? strings.historyAllProjects : strings.historyThisProject}
              </Text>
            </Pressable>)}
          </View>
        </View>}
        renderItem={({ item, index }) => {
          const { workspaceId, name, session, date, current } = item;
          const valid = !Number.isNaN(date.getTime());
          const key = date.toDateString();
          const day = valid && key !== sessions[index - 1]?.date.toDateString()
            ? key === today.toDateString() ? strings.historyToday
              : key === yesterday.toDateString() ? strings.historyYesterday : strings.historyDay(date)
            : undefined;
          const meta = [session.messageCount === undefined ? undefined : strings.sessionMessages(session.messageCount),
            valid ? strings.historyTime(date) : undefined].filter(Boolean).join(' · ');
          return <>
            {day && <Text accessibilityRole="header" style={local.day}>{day}</Text>}
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: loading }} disabled={loading}
              style={({ pressed }) => [local.row, current && local.current, pressed && local.pressed]}
              onPress={tapping(() => void resume(workspaceId, session), loading)}>
              {current && <View style={local.stripe} />}
              <View style={local.tile}>
                <Icon name={current ? 'check' : 'paw'} size={15} color={current ? colors.accent : colors.muted} />
              </View>
              <View style={local.body}>
                <Text numberOfLines={1} style={local.title}>{session.title}</Text>
                {all && <Text numberOfLines={1} style={local.project}>{name}</Text>}
                {!!meta && <Text style={local.meta}>{meta}</Text>}
              </View>
              {current && <Text style={local.chip}>{strings.historyCurrent}</Text>}
            </Pressable>
          </>;
        }}
        ListEmptyComponent={!loading && !problems.length ? (
          <Glass style={local.pane}><Text style={styles.text}>{strings.historyEmpty}</Text></Glass>
        ) : undefined}
        ListFooterComponent={<View style={local.footer}>
          {loading && <Glass style={[local.pane, styles.badges]}>
            <Spinner />
            <Text accessibilityLiveRegion="polite" style={styles.text}>{strings.historyLoading}</Text>
          </Glass>}
          {problems.map(({ key, project, problem }) => <View key={key}>{showProblem(problem, project)}</View>)}
          {resumeProblem && showProblem(resumeProblem)}
          {!!more.length && <Button title={strings.loadMore} variant="secondary" disabled={loading}
            onPress={() => void load(more)} />}
        </View>}
      />
    </View>
  );
}

const local = themedStyles(() => ({
  layout: { flex: 1 },
  wide: { alignSelf: 'center', width: '100%', maxWidth: 640 },
  content: { paddingTop: spacing.sm, paddingBottom: spacing.xl },
  heading: { ...styles.heading, ...font.extrabold, ...styles.onBackdrop, paddingHorizontal: spacing.xxl, paddingBottom: spacing.md },
  segments: { flexDirection: 'row', backgroundColor: colors.well, borderRadius: radii.card, borderWidth: 1,
    borderColor: colors.border, marginHorizontal: spacing.xl, marginVertical: spacing.xs, padding: 3 },
  segment: { flex: 1, minHeight: 44, padding: spacing.xs, alignItems: 'center', justifyContent: 'center', borderRadius: radii.well },
  selected: { backgroundColor: colors.surface },
  segmentLabel: { color: colors.muted, fontSize: typeSize.small, ...font.semibold, textAlign: 'center' },
  selectedLabel: { color: colors.fg },
  day: { color: colors.muted, fontSize: typeSize.caption, ...font.semibold, ...styles.onBackdrop, paddingHorizontal: spacing.xxl,
    paddingTop: 14, paddingBottom: spacing.sm },
  // Solid cards: the scene shows between the rows, never behind their text.
  row: { flexDirection: 'row', gap: spacing.lg, alignItems: 'flex-start', paddingVertical: 10,
    paddingHorizontal: spacing.lg, marginHorizontal: spacing.md, marginBottom: spacing.xs, minHeight: 44, borderRadius: radii.card,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  tile: { width: 30, height: 30, borderRadius: 9, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minWidth: 0 },
  title: { color: colors.fg, fontSize: typeSize.label, ...font.bold },
  project: { color: colors.muted, ...font.regular, fontSize: typeSize.caption, marginTop: 2 },
  meta: { color: colors.faint, ...font.regular, fontSize: 11, marginTop: spacing.xs },
  current: { backgroundColor: colors.raised },
  stripe: { position: 'absolute', left: 0, top: 10, bottom: 10, width: 2, borderRadius: 2, backgroundColor: colors.accent },
  chip: { color: colors.accent, ...font.regular, fontSize: 10.5, borderColor: 'rgba(187,154,247,0.4)', borderWidth: 1,
    borderRadius: radii.pill, paddingVertical: 2, paddingHorizontal: spacing.md },
  pressed: { backgroundColor: colors.hover },
  pane: { marginHorizontal: spacing.md, padding: spacing.xl, gap: spacing.md },
  footer: { marginHorizontal: spacing.md, marginTop: spacing.md, gap: spacing.md },
}));
