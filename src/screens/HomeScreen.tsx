import { SvgXml } from 'react-native-svg';
import { useEffect, useRef, useState } from 'react';
import { Animated, LayoutAnimation, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Connection, ConnectionStatus } from '../connection';
import type { DialogQueues } from '../dialogs';
import { formatElapsed, subagentStatusLabel } from '../features/activity';
import type { Agent, Session, Subagent, Workspace } from '../protocol';
import { strings } from '../strings';
import { AnimatedLogo } from '../ui/Brand';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { workspaceBadge } from './workspaceBadge';
import { alpha } from '../ui/palette';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../ui/theme';
import { useReducedMotion } from '../ui/useReducedMotion';
import { DialogCard } from './DialogCard';
import { homeCopy } from './homeCopy';
import { isSessionPage, type Listen } from './remoteEvents';
import { byNewest, resumeSession } from './SessionsScreen';
import { styles as screenStyles } from './styles';
import { useHomeActivity } from './useHomeActivity';

const recentLimit = 5;
type RecentSession = { workspaceId: string; session: Session; date: Date };

type Props = {
  name: string;
  status: ConnectionStatus;
  workspaces?: Workspace[];
  workspace?: Workspace;
  loadFailed: boolean;
  notice?: string;
  connection: Connection;
  listen: Listen;
  dialogs: DialogQueues;
  dialogGeneration?: number;
  onDropDialog: (agentId: string, requestId: string, generation: number) => void;
  onOpenDrawer?: () => void;
  /** `resumedGeneration`: opened from a resume reply, which can precede `agents_changed`. */
  onOpen: (agent: Pick<Agent, 'id' | 'title'> & { resumedGeneration?: number }) => void;
};

export function HomeScreen({ name, status, workspaces, workspace, loadFailed, notice, connection, listen,
  dialogs, dialogGeneration, onDropDialog, onOpenDrawer, onOpen }: Props) {
  const [hint, setHint] = useState(0);
  const [pulse] = useState(() => new Animated.Value(1));
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const reducedMotion = useReducedMotion();
  const [{ dayPart, choice }] = useState(() => {
    const hour = new Date().getHours();
    const dayPart = hour < 5 || hour >= 23 ? 'lateNight' : hour < 12 ? 'morning' : hour < 19 ? 'afternoon' : 'evening';
    return { dayPart, choice: Math.random() } as const;
  });
  const greetings = strings.homeGreetings[dayPart];
  const entries = (workspaces ?? []).flatMap((group) => group.tabs.flatMap((tab) =>
    tab.agents.map((agent) => ({ agent, workspaceName: group.name, started: tab.started }))));
  const openEntries = entries.filter(({ started }) => started);
  const active = entries.filter(({ agent }) => agent.light !== 'idle');
  const inProgress = active.filter(({ agent }) => agent.light === 'working' || agent.light === 'subagents' || agent.light === 'jobs');
  const working = inProgress.length;
  const waiting = active.filter(({ agent }) => agent.light === 'needs_you').length;
  const activityOf = useHomeActivity({ agentIds: inProgress.map(({ agent }) => agent.id), status, connection, listen });
  // Until an agent's activity arrives, its light stands in for one subagent or job.
  const running = (kind: 'subagents' | 'jobs') => inProgress.reduce((total, { agent }) => {
    const activity = activityOf(agent.id);
    return total + (activity ? activity[kind].filter(({ status }) => status === 'running').length
      : agent.light === kind ? 1 : 0);
  }, 0);
  const subagents = running('subagents');
  const jobs = running('jobs');
  const summaryRows = [
    [[working, strings.homeCounts.working, colors.wordmarkOsdy], [waiting, strings.homeCounts.waiting, colors.warn]],
    [[subagents, strings.homeCounts.subagents, colors.accent], [jobs, strings.homeCounts.jobs, colors.amber]],
  ] as const;
  const connected = status === 'connected';
  const hasLive = connected && working > 0;
  const workspaceNotice = !connected ? undefined : loadFailed ? strings.workspacesFailed :
    !workspaces ? strings.workspacesLoading : !workspaces.length ? strings.workspacesEmpty : undefined;
  const showInventory = connected && !workspaceNotice;
  const copy = homeCopy();
  const generation = connection.generation;

  // Recent sessions reload on (re)connect and when workspaces or their started tabs change, not on every light.
  const recentKey = connected && workspaces ? JSON.stringify(workspaces.map(({ id, tabs }) =>
    [id, ...tabs.filter(({ started }) => started).map((tab) => tab.id)])) : undefined;
  const [recent, setRecent] = useState<{ generation: number; sessions: RecentSession[]; failed: boolean }>();
  // The clock for the recent sessions' ages: set when they load and on every hint turn.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (recentKey === undefined) return;
    let active = true;
    const ids = (JSON.parse(recentKey) as string[][]).map(([id]) => id);
    void Promise.allSettled(ids.map(async (workspaceId) => {
      const result = await connection.request('list_sessions', { workspaceId }, { generation });
      if (!isSessionPage(result)) throw new Error('Invalid list_sessions result');
      return result.sessions.map((session) => ({ workspaceId, session, date: new Date(session.modified) }));
    })).then((results) => {
      if (!active || generation !== connection.generation) return;
      setNow(Date.now());
      setRecent({ generation, sessions: results.flatMap((result) => result.status === 'fulfilled' ? result.value : [])
        .sort(byNewest), failed: results.length > 0 && results.every(({ status }) => status === 'rejected') });
    });
    return () => { active = false; };
  }, [connection, generation, recentKey]);
  const loadedRecent = recent?.generation === generation ? recent : undefined;
  const recentRows = (loadedRecent?.sessions ?? []).flatMap((entry) => {
    const group = workspaces?.find(({ id }) => id === entry.workspaceId);
    return group ? [{ ...entry, workspaceName: group.name }] : [];
  }).slice(0, recentLimit);
  const recentNote = !loadedRecent ? copy.recentLoading : loadedRecent.failed ? copy.recentFailed :
    !recentRows.length ? copy.recentEmpty : undefined;

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const resuming = useRef(false);
  const [resumeNote, setResumeNote] = useState<string>();
  async function resume({ workspaceId, session }: RecentSession) {
    if (resuming.current) return;
    resuming.current = true;
    setResumeNote(undefined);
    try {
      const outcome = await resumeSession(connection, generation, workspaceId, session);
      if (!mounted.current || connection.generation !== generation) return;
      // Like history: open the resumed agent, else the desktop opens it without one ready yet.
      if ('problem' in outcome) setResumeNote(strings[outcome.problem]);
      else if (outcome.agent) onOpen({ ...outcome.agent, resumedGeneration: generation });
      else setResumeNote(strings.openingOnDesktop);
    } finally {
      resuming.current = false;
    }
  }
  const when = (date: Date) => {
    const minutes = Math.max(0, Math.floor((now - date.getTime()) / 60000));
    return minutes < 7 * 1440 ? copy.ago(minutes) : strings.historyDay(date);
  };
  const desktopStatus = strings.status[status];
  const toggleSubagents = (agentId: string) => {
    if (!reducedMotion) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(agentId)) next.add(agentId);
      return next;
    });
  };
  const pending = connected && dialogGeneration === connection.generation ? [...dialogs].flatMap(([agentId, queue]) => {
    const agent = entries.find(({ agent }) => agent.id === agentId)?.agent;
    return agent && queue[0] ? [{ agent, dialog: queue[0], generation: dialogGeneration }] : [];
  })[0] : undefined;

  useEffect(() => {
    if (reducedMotion) return;
    const timer = setInterval(() => {
      setHint((i) => (i + 1) % strings.homeHints.length);
      setNow(Date.now());
    }, 8000);
    return () => clearInterval(timer);
  }, [reducedMotion]);

  useEffect(() => {
    if (!hasLive || reducedMotion) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.25, duration: 900, useNativeDriver: true, isInteraction: false }),
      Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true, isInteraction: false }),
    ]));
    loop.start();
    return () => { loop.stop(); pulse.setValue(1); };
  }, [hasLive, pulse, reducedMotion]);

  const badge = workspaceBadge(workspace?.badge);
  const inProgressLight = (light: Agent['light']) => light === 'working' || light === 'subagents' || light === 'jobs';

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <View style={styles.top}>
        <Pressable accessibilityRole="button" accessibilityLabel={strings.switchWorkspace} onPress={onOpenDrawer}
          style={styles.workspaceChip}>
          {badge.xml ? <SvgXml xml={badge.xml} width={20} height={20} color={badge.color ?? colors.accent} /> :
            <Icon name="folder" size={20} color={badge.color ?? colors.accent} />}
          <Text numberOfLines={1} style={styles.chipText}>{workspace?.name ?? strings.workspaces}</Text>
          <Icon name="down" size={14} color={colors.muted} />
        </Pressable>
      </View>
      <View style={styles.hero}>
        <AnimatedLogo size={76} interactive />
        <View style={styles.body}>
          <Text accessibilityRole="header" style={styles.heading}>{greetings[Math.floor(choice * greetings.length)]}</Text>
          <Text style={styles.hint}>{strings.homeHints[hint]}</Text>
        </View>
      </View>
      {notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
      {workspaceNotice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{workspaceNotice}</Text>}
      {showInventory && (
        <>
          <View style={styles.summary}>
            {summaryRows.map((row) => (
              <View key={row[0][1]} style={styles.summaryRow}>
                {row.map(([count, label, color]) => (
                  <View key={label} accessible accessibilityLabel={`${label}: ${count}`} style={[styles.card, styles.body]}>
                    <Text style={styles.count}>{count}</Text>
                    <View style={styles.labelRow}>
                      <View style={[styles.dot, { backgroundColor: color }]} />
                      <Text style={styles.countLabel}>{label}</Text>
                    </View>
                  </View>
                ))}
              </View>
            ))}
          </View>
          {pending && (
            <>
              <Text accessibilityRole="header" style={styles.section}>{strings.needsAttention}</Text>
              <View style={[styles.group, styles.attention, { borderColor: colors.warn }]}>
                <View style={styles.attentionTop}>
                  <View style={styles.tile}>
                    <Icon name="shield" color={colors.warn} size={17} />
                  </View>
                  <Text numberOfLines={1} style={[styles.attentionAgent, { color: colors.warn }]}>{pending.agent.title}</Text>
                  <Button title={strings.viewAgent} onPress={() => onOpen({ id: pending.agent.id, title: pending.agent.title })} />
                </View>
                <DialogCard key={`${pending.generation}:${pending.agent.id}:${pending.dialog.id}`}
                  agentId={pending.agent.id} dialog={pending.dialog} generation={pending.generation} connection={connection}
                  onStale={(requestId) => onDropDialog(pending.agent.id, requestId, pending.generation)} />
              </View>
            </>
          )}
        </>
      )}
      <View accessible accessibilityLabel={`${name} · ${desktopStatus}`} accessibilityLiveRegion="polite"
        style={[styles.group, styles.desktopCard]}>
        <View style={styles.tile}>
          <Icon name="monitor" size={18} color={colors.accent} />
        </View>
        <View style={styles.body}>
          <Text numberOfLines={1} style={styles.agentTitle}>{name}</Text>
          <View style={styles.labelRow}>
            <View style={[styles.dot, { backgroundColor: connected ? colors.ok : colors.faint }]} />
            <Text style={styles.countLabel}>{desktopStatus}</Text>
          </View>
        </View>
      </View>
      {showInventory && (
        <>
          <Text accessibilityRole="header" style={styles.section}>{strings.inProgress}</Text>
          <View style={styles.group}>
            {active.length === 0 && <Text style={styles.note}>{strings.noActiveAgents}</Text>}
            {active.map(({ agent, workspaceName }, index) => {
              const open = () => onOpen({ id: agent.id, title: agent.title });
              const subagentList = activityOf(agent.id)?.subagents ?? [];
              const isExpanded = expanded.has(agent.id);
              const progress = inProgressLight(agent.light);
              return (
                // Siblings, not nested: the accordion row keeps its own press and screen reader focus.
                <View key={agent.id} style={index > 0 ? styles.divider : undefined}>
                  <Pressable accessibilityRole="button" onPress={open}
                    style={({ pressed }) => [styles.row, (progress || subagentList.length > 0) && styles.rowTop,
                      pressed && styles.pressed]}>
                    <View style={styles.tile}>
                      <Icon name={agent.light === 'needs_you' ? 'shield' : 'term'} color={colors.accent} size={17} />
                    </View>
                    <View style={styles.body}>
                      <Text numberOfLines={1} style={styles.agentTitle}>{agent.title}</Text>
                      <Text numberOfLines={1} style={styles.meta}>{workspaceName} · {strings.light[agent.light]}</Text>
                    </View>
                    <Icon name="right" size={18} color={colors.faint} />
                  </Pressable>
                  {subagentList.length > 0 && (
                    <SubagentAccordion subagents={subagentList} expanded={isExpanded}
                      onToggle={() => toggleSubagents(agent.id)} />
                  )}
                  {(isExpanded || progress) && (
                    <Pressable accessible={false} style={styles.agentFoot} onPress={open}>
                      {isExpanded && <SubagentRows subagents={subagentList} />}
                      {progress && (
                        <View style={styles.track}>
                          <Animated.View style={[styles.progress, { opacity: pulse }]} />
                        </View>
                      )}
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
          <Text accessibilityRole="header" style={styles.section}>{copy.openSessions}</Text>
          <View style={styles.group}>
            {openEntries.length === 0 && <Text style={styles.note}>{copy.noOpenSessions}</Text>}
            {openEntries.map(({ agent, workspaceName }, index) => (
              <Pressable key={agent.id} accessibilityRole="button"
                style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && styles.pressed]}
                onPress={() => onOpen({ id: agent.id, title: agent.title })}>
                <View style={styles.tile}>
                  <Icon name={agent.light === 'needs_you' ? 'shield' : 'term'} color={colors.accent} size={17} />
                </View>
                <View style={styles.body}>
                  <Text numberOfLines={1} style={styles.agentTitle}>{agent.title}</Text>
                  <Text numberOfLines={1} style={styles.meta}>{workspaceName} · {strings.light[agent.light]}</Text>
                </View>
                <Icon name="right" size={18} color={colors.faint} />
              </Pressable>
            ))}
          </View>
          <Text accessibilityRole="header" style={styles.section}>{copy.recentSessions}</Text>
          <View style={styles.group}>
            {recentNote && <Text accessibilityLiveRegion="polite" style={styles.note}>{recentNote}</Text>}
            {recentRows.map((entry, index) => (
              <Pressable key={JSON.stringify([entry.workspaceId, entry.session.id])} accessibilityRole="button"
                style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && styles.pressed]}
                onPress={() => void resume(entry)}>
                <View style={styles.tile}>
                  <Icon name="paw" color={colors.muted} size={17} />
                </View>
                <View style={styles.body}>
                  <Text numberOfLines={1} style={styles.agentTitle}>{entry.session.title}</Text>
                  <Text numberOfLines={1} style={styles.meta}>{entry.workspaceName} · {when(entry.date)}</Text>
                </View>
                <Icon name="right" size={18} color={colors.faint} />
              </Pressable>
            ))}
            {resumeNote && <Text accessibilityLiveRegion="polite"
              style={[styles.note, (recentNote || recentRows.length > 0) && styles.divider]}>{resumeNote}</Text>}
          </View>
        </>
      )}
    </ScrollView>
  );
}

function SubagentAccordion({ subagents, expanded, onToggle }: {
  subagents: Subagent[]; expanded: boolean; onToggle: () => void;
}) {
  const summary = strings.subagentsSummary(subagents.length, subagents.filter(({ status }) => status === 'running').length);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={summary} accessibilityState={{ expanded }}
      onPress={onToggle} style={styles.accordion}>
      <Text numberOfLines={1} style={styles.accordionText}>{summary}</Text>
      <Icon name={expanded ? 'down' : 'right'} size={16} color={colors.muted} />
    </Pressable>
  );
}

/** Every subagent, running ones first, the rest in the desktop's order. */
function SubagentRows({ subagents }: { subagents: Subagent[] }) {
  const ordered = [...subagents.filter(({ status }) => status === 'running'),
    ...subagents.filter(({ status }) => status !== 'running')];
  return (
    <View style={styles.subagents}>
      {ordered.map((subagent) => (
        <View key={subagent.id} style={styles.subagent}>
          <Text numberOfLines={1} style={styles.subagentLine}>
            <Text style={styles.subagentName}>{subagent.name}</Text>
            {` · ${subagentStatusLabel(subagent)}`}
            {subagent.lastStep ? ` · ${subagent.lastStep}` : ''}
          </Text>
          {subagent.elapsedMs !== undefined && <Text style={styles.subagentTime}>{formatElapsed(subagent.elapsedMs)}</Text>}
        </View>
      ))}
    </View>
  );
}

const styles = themedStyles(() => ({
  content: { alignSelf: 'center', width: '100%', maxWidth: 680, paddingBottom: 28 },
  top: { paddingHorizontal: spacing.xl, paddingTop: spacing.xs, paddingBottom: spacing.md, flexDirection: 'row' },
  workspaceChip: { minHeight: 44, maxWidth: '60%', paddingHorizontal: 10, gap: 6,
    flexDirection: 'row', alignItems: 'center', borderRadius: radii.card, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border },
  chipText: { flexShrink: 1, fontSize: typeSize.small, ...font.semibold, color: colors.fg },
  dot: { width: 7, height: 7, borderRadius: 4 },
  hero: { paddingHorizontal: spacing.xxl, paddingTop: spacing.md, paddingBottom: 6, flexDirection: 'row', alignItems: 'center', gap: 14 },
  body: { flex: 1, minWidth: 0 },
  // Greeting, hint, notices and section titles sit straight on the scene: the shared halo keeps them readable.
  heading: { color: colors.fg, fontSize: typeSize.heading, ...font.extrabold, ...screenStyles.onBackdrop },
  hint: { color: colors.muted, marginTop: spacing.xs, fontSize: 13.5, ...font.italic, ...screenStyles.onBackdrop },
  summary: { paddingHorizontal: spacing.xl, paddingTop: 14, paddingBottom: 6, gap: spacing.md },
  summaryRow: { flexDirection: 'row', gap: spacing.md },
  // Solid cards: the scene shows between them, never behind their text.
  card: { paddingVertical: 10, paddingHorizontal: spacing.lg, borderRadius: radii.card,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  group: { marginHorizontal: spacing.xl, overflow: 'hidden', borderRadius: radii.pane, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.surface },
  desktopCard: { marginTop: spacing.md, paddingVertical: spacing.lg, paddingHorizontal: 14, flexDirection: 'row',
    alignItems: 'center', gap: spacing.lg },
  count: { fontSize: 22, ...font.extrabold, color: colors.fg },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  countLabel: { flexShrink: 1, color: colors.muted, ...font.regular, fontSize: 11.5 },
  notice: { marginHorizontal: spacing.xxl, marginVertical: spacing.md, color: colors.muted, ...font.regular,
    fontSize: typeSize.small, ...screenStyles.onBackdrop },
  note: { paddingVertical: 14, paddingHorizontal: 14, color: colors.muted, ...font.regular, fontSize: typeSize.small },
  // A glass pill: the halo alone is not enough where the city or the sakura sit behind the title.
  section: { alignSelf: 'flex-start', marginTop: 18, marginBottom: spacing.md, marginLeft: spacing.xl,
    paddingHorizontal: spacing.md, paddingVertical: 3, overflow: 'hidden', borderRadius: radii.pill,
    backgroundColor: alpha(colors.bg, 0.86), color: colors.muted,
    textTransform: 'uppercase', fontSize: typeSize.caption, ...font.bold, letterSpacing: 0.7 },
  attention: { padding: 10, gap: 6 },
  attentionTop: { flexDirection: 'row', gap: spacing.lg, alignItems: 'center', paddingLeft: spacing.xs },
  attentionAgent: { flex: 1, ...font.bold, fontSize: typeSize.small },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pressed: { backgroundColor: colors.hover },
  row: { minHeight: 56, paddingVertical: spacing.md, paddingHorizontal: 14, gap: spacing.lg, flexDirection: 'row', alignItems: 'center' },
  rowTop: { paddingBottom: spacing.xs },
  // Indented under the title: row padding (14) + tile (34) + gap (12).
  accordion: { minHeight: 44, marginLeft: 60, paddingRight: 14, gap: 6, flexDirection: 'row', alignItems: 'center' },
  accordionText: { flex: 1, minWidth: 0, color: colors.muted, ...font.semibold, fontSize: typeSize.caption },
  agentFoot: { paddingLeft: 60, paddingRight: 14, paddingBottom: spacing.lg },
  tile: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised },
  agentTitle: { color: colors.fg, fontSize: typeSize.label, ...font.bold },
  meta: { color: colors.muted, ...font.regular, fontSize: 12.5, marginTop: 3 },
  subagents: { gap: 2 },
  subagent: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  subagentLine: { flex: 1, minWidth: 0, color: colors.muted, ...font.regular, fontSize: typeSize.caption },
  subagentName: { color: colors.fg, ...font.semibold },
  subagentTime: { color: colors.faint, ...font.regular, fontSize: typeSize.caption },
  track: { marginTop: spacing.sm, height: 3, borderRadius: 2, backgroundColor: colors.border },
  progress: { height: 3, width: '40%', borderRadius: 2, backgroundColor: colors.wordmarkOsdy },
}));
