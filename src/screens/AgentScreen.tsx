import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { fitsUtf8, RemoteError, type Connection, type ConnectionStatus } from '../connection';
import { activityCopy } from '../features/activity/copy';
import {
  AttachmentTray, AttachSheet, ComposerBar, ContextMeter, ContextSheet, EffortSheet, ModelSheet, planPercent, useAttachments,
  useLiveComposer,
} from '../features/composer';
import { inputColors } from '../features/composer/parts';
import { PalLogo } from '../features/pal';
import { ReviewSection } from '../features/review';
import { TodoIsland } from '../features/todos';
import { UsageSheet } from '../features/usage';
import type { Activity, Agent, Dialog, Git, Item, ItemStatus, Pal, PermissionMode, Review } from '../protocol';
import { strings } from '../strings';
import { reduceTranscript, type Transcript } from '../transcript';
import { AnimatedLogo } from '../ui/Brand';
import { IconButton } from '../ui/Button';
import { Chip, type ChipTone } from '../ui/Chip';
import { Glass } from '../ui/Glass';
import { Icon, type IconName } from '../ui/Icon';
import { alpha, mix } from '../ui/palette';
import { colors, font, spacing, themedStyles, typeSize } from '../ui/theme';
import { PulseRing } from '../ui/brand/PairingArt';
import { useReducedMotion } from '../ui/useReducedMotion';
import { AgentPanel } from './AgentPanel';
import { WorkingIndicator, workingKind } from './WorkingIndicator';
import { DialogCard } from './DialogCard';
import { PermissionPicker } from './PermissionPicker';
import { promptPlaceholder, randomPlaceholderIndex } from './promptPlaceholders';
import { promptMarkLabel } from './promptRail';
import { isDirListing, isJobOutput, isTranscriptEvent, type Listen } from './remoteEvents';
import { styles } from './styles';
import type { DockedPanel } from './DesktopScreen';
import type { DrawerOpener } from './WorkspaceDrawer';

type Props = DrawerOpener & {
  /** Unfolded: the chat panel docked beside the transcript. */
  dockedPanel?: DockedPanel;
  /** Set while the agent panel can dock: its button toggles the docked panel instead of the overlay. */
  onToggleAgentPanel?: () => void;
  agentId: string;
  gone: boolean;
  agent?: Agent;
  inventoryGeneration?: number;
  dialog?: Dialog;
  dialogGeneration?: number;
  onDropDialog: (requestId: string, generation: number) => void;
  status: ConnectionStatus;
  connection: Connection;
  listen: Listen;
  /** The desktop's Pal, shown in place of the raccoon; null or absent keeps the raccoon. */
  pal?: Pal | null;
};

const lightTones: Record<Agent['light'], ChipTone> = {
  needs_you: 'need', working: 'work', subagents: 'sub', jobs: 'jobs', idle: 'idle',
};

export function AgentLightChip({ light }: { light: Agent['light'] }) {
  return <Chip label={strings.light[light]} tone={lightTones[light]} />;
}

export function AgentScreen({
  agentId, gone, agent, inventoryGeneration,
  dialog, dialogGeneration, onDropDialog, status, connection, listen, pal, onOpenDrawer, dockedPanel, onToggleAgentPanel,
}: Props) {
  const [received, setReceived] = useState<{ transcript: Transcript; agentId: string; connection: Connection; generation: number }>();
  const transcript = received?.transcript;
  const [problem, setProblem] = useState<'agentGone' | 'subscribeFailed'>();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [commandProblem, setCommandProblem] = useState<
    'promptTooLong' | 'frameTooLarge' | 'agentGone' | 'agentNotReady' | 'promptFailed' | 'stopFailed'
  >();
  const [placeholder, setPlaceholder] = useState(() => ({ agentId, index: randomPlaceholderIndex() }));
  if (placeholder.agentId !== agentId) setPlaceholder({ agentId, index: randomPlaceholderIndex() });
  const [visibleThrough, setVisibleThrough] = useState<number>();
  const [panelOpen, setPanelOpen] = useState(false);
  const reducedMotion = useReducedMotion();
  const [attachMenu, setAttachMenu] = useState(false);
  const inFlight = useRef({ prompt: false, stop: false });
  const list = useRef<FlatList<Item>>(null);
  const generation = connection.generation;

  useEffect(() => {
    if (status !== 'connected') return;
    setProblem(undefined);

    let active = true;
    let awaitingSnapshot = true;
    const unlisten = listen(connection, (frame) => {
      if (!active || generation !== connection.generation || !isTranscriptEvent(frame) || frame.data.agentId !== agentId) return;
      if (frame.event === 'snapshot') {
        awaitingSnapshot = false;
        setProblem(undefined);
        setVisibleThrough(undefined);
      }
      if (!awaitingSnapshot) setReceived((current) => {
        const previous = current?.agentId === agentId && current.connection === connection &&
          current.generation === generation ? current.transcript : undefined;
        const next = reduceTranscript(previous, frame);
        return next === previous || !next ? current : { transcript: next, agentId, connection, generation };
      });
    });
    void connection.request('subscribe', { agentId }, { generation }).catch((error: unknown) => {
      if (!active || !awaitingSnapshot || generation !== connection.generation) return;
      const code = error instanceof RemoteError ? error.code : undefined;
      setProblem(code === 'not_found' ? 'agentGone' : 'subscribeFailed');
    });
    return () => {
      active = false;
      unlisten();
      // If the socket dropped, its subscription is already gone.
      void connection.request('unsubscribe', { agentId }, { generation }).catch(() => {});
    };
  }, [agentId, connection, generation, listen, status]);

  const notice = gone ? strings.agentGone : status !== 'connected' ? strings.status[status] : problem && strings[problem];
  const available = status === 'connected' && !gone && problem !== 'agentGone';
  const live = available && received?.agentId === agentId && received.connection === connection &&
    received.generation === generation ? received.transcript : undefined;
  // undefined: waiting for the snapshot; null: this desktop does not send it.
  const activity = live ? live.activity ?? null : undefined;
  const git = live ? live.git ?? null : undefined;
  const composerState = live ? live.composer ?? null : undefined;
  // Absent while the desktop (or its Gentle Shell) has no review switch: RDD stays hidden.
  const review = live?.review;
  const composer = useLiveComposer({ composer: composerState, agentId, connection, generation });
  const attachments = useAttachments({ agentId, connection, generation });
  const { uploadIds } = attachments;
  const loadJobOutput = useCallback(async (jobId: string) => {
    const result = await connection.request('get_job_output', { agentId, jobId }, { generation });
    if (!isJobOutput(result)) throw new RemoteError('bad_response');
    return result;
  }, [agentId, connection, generation]);
  const listDir = useCallback(async (path: string) => {
    const result = await connection.request('list_dir', { agentId, path }, { generation });
    if (!isDirListing(result)) throw new RemoteError('bad_response');
    return result;
  }, [agentId, connection, generation]);
  const currentAgent = inventoryGeneration === generation ? agent : undefined;
  const ready = available && currentAgent?.state === 'ready';
  const running = currentAgent?.running ?? false;
  // When the current run started, for the working row's elapsed time.
  const [runningSince, setRunningSince] = useState<number>();
  if (running && runningSince === undefined) setRunningSince(Date.now());
  if (!running && runningSince !== undefined) setRunningSince(undefined);

  const items = transcript?.items;
  const newestFirst = useMemo(() => items?.slice().reverse(), [items]);
  const lastItemIndex = (items?.length ?? 0) - 1;
  const omitted = transcript?.omitted ?? 0;
  const absoluteIndex = (reversedIndex: number) => omitted + lastItemIndex - reversedIndex;
  const marks = useMemo(() => items?.flatMap(({ kind }, index) => kind === 'user' ? [index] : []) ?? [], [items]);
  const nextMark = marks.findIndex((mark) => omitted + mark > (visibleThrough ?? Infinity));
  const currentMark = nextMark < 0 ? marks.at(-1) : marks[Math.max(0, nextMark - 1)];
  // The pressed mark as an item index: new items shift list indices while a retry waits.
  const markTarget = useRef<{ mark: number; lastItemIndex: number; retry?: ReturnType<typeof setTimeout> }>(undefined);
  useEffect(() => () => clearTimeout(markTarget.current?.retry), []);
  useEffect(() => {
    if (markTarget.current) markTarget.current.lastItemIndex = lastItemIndex;
  }, [lastItemIndex]);
  function scrollToMark() {
    const target = markTarget.current;
    const index = target ? target.lastItemIndex - target.mark : -1;
    // Inverted (newest first): viewPosition 1 puts the message at the top of the viewport.
    if (index >= 0) list.current?.scrollToIndex({ index, viewPosition: 1, animated: !reducedMotion });
  }
  // In the inverted list the offset is the distance from the end; past this the jump-to-end button shows.
  const [awayFromEnd, setAwayFromEnd] = useState(false);
  function pressMark(mark: number) {
    clearTimeout(markTarget.current?.retry);
    markTarget.current = { mark, lastItemIndex };
    scrollToMark();
  }

  async function command(method: 'prompt' | 'stop') {
    if (!available || inFlight.current[method] ||
      (method === 'prompt' ? !ready || (!draft && !uploadIds.length) || attachments.uploading : !running)) return;
    if (method === 'prompt' && !fitsUtf8(draft, 900_000)) {
      setCommandProblem('promptTooLong');
      return;
    }
    const setBusy = method === 'prompt' ? setSending : setStopping;
    inFlight.current[method] = true;
    setBusy(true);
    setCommandProblem(undefined);
    try {
      if (method === 'prompt') {
        // Finished uploads go with the prompt; without any, `attachments` stays absent.
        await connection.request('prompt',
          { agentId, text: draft, ...(uploadIds.length && { attachments: uploadIds }) }, { generation });
        // Sending a prompt always returns to the end of the conversation.
        list.current?.scrollToOffset({ offset: 0, animated: true });
        setDraft((current) => current === draft ? '' : current);
        attachments.sent(uploadIds);
      } else {
        await connection.request('stop', { agentId }, { generation });
      }
    } catch (error) {
      const code = error instanceof RemoteError ? error.code : undefined;
      // A refused attachment (e.g. a model without image input) keeps the chips with the desktop's message.
      if (method === 'prompt' && uploadIds.length && code === 'bad_request') {
        attachments.failed(error);
        return;
      }
      setCommandProblem(code === 'too_large' ? 'frameTooLarge' : code === 'not_found' ? 'agentGone' :
        code === 'not_ready' ? 'agentNotReady' : method === 'prompt' ? 'promptFailed' : 'stopFailed');
    } finally {
      inFlight.current[method] = false;
      setBusy(false);
    }
  }

  const showConversation = !gone && problem !== 'agentGone';
  const commandNotice = commandProblem && <Text accessibilityLiveRegion="polite" style={styles.error}>{strings[commandProblem]}</Text>;
  const actions = (
    <View style={consoleStyles.actions}>
      {running && <View style={consoleStyles.pulsing}>
        {/* While the agent answers, a soft ring keeps pinging from the stop button. */}
        <PulseRing size={44} radius={22} color={colors.accent} />
        <IconButton title={strings.stop} variant="stop" disabled={!available || stopping}
          icon={(color) => <Icon name="stop" size={21} color={color} />}
          onPress={() => void command('stop')} />
      </View>}
      {(!running || !!draft || !!uploadIds.length) &&
        <IconButton title={running ? strings.steer : strings.send} variant="send"
          disabled={!ready || sending || (!draft && !uploadIds.length) || attachments.uploading}
          icon={(color) => <Icon name="up" size={21} color={color} />}
          onPress={() => void command('prompt')} />}
    </View>
  );
  const composerControls = {
    model: composerState?.model?.name, effort: composerState?.thinkingLevels ? composer.level : undefined,
    attaching: attachments.picking, attachDisabled: !available || attachments.unsupported,
    onAttach: () => setAttachMenu(true),
    onModelPress: () => composer.setSheet('model'),
    onEffortPress: () => composer.setSheet('effort'),
    onUsagePress: () => composer.setSheet('usage'), usagePercent: planPercent(composerState?.plan),
  };

  return (
    <KeyboardAvoidingView style={[styles.app, consoleStyles.screen]}
      behavior={Platform.OS === 'ios' || Platform.OS === 'android' ? 'padding' : undefined}>
      {/* A docked agent panel sits beside the chat column, which shrinks to make room. */}
      <View style={consoleStyles.body}>
        <View style={consoleStyles.chat}>
          <View style={consoleStyles.header}>
            <View style={consoleStyles.headerRow}>
              <Pressable accessibilityRole="button" accessibilityLabel={strings.switchWorkspace}
                disabled={!onOpenDrawer} accessibilityState={{ disabled: !onOpenDrawer }}
                onPress={onOpenDrawer} style={consoleStyles.headerButton}>
                <Icon name="menu" size={24} />
              </Pressable>
              {/* The desktop's Pal sits centered; without one, the raccoon with its idle bob and blinks (intro badge). */}
              <PalLogo pal={pal} connection={connection} size={40} style={consoleStyles.headerBadge} fallback={
                <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
                  style={consoleStyles.headerBadge}>
                  <AnimatedLogo size={40} />
                </View>
              } />
              <Pressable accessibilityRole="button" accessibilityLabel={strings.openAgentPanel}
                accessibilityState={{ expanded: panelOpen || dockedPanel === 'agent' }}
                onPress={onToggleAgentPanel ?? (() => setPanelOpen(true))} style={consoleStyles.headerButton}>
                <Icon name="grid" size={24} />
              </Pressable>
            </View>
            {notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
          </View>
          <View style={consoleStyles.conversation}>
            {showConversation && (
              // collapsable={false}: keep a real native parent so the floating todo island's elevation
              // stays inside the transcript and never draws above the panel or drawer scrims.
              <View collapsable={false} style={consoleStyles.transcript}>
                <FlatList
                  ref={list}
                  inverted
                  data={newestFirst}
                  // FlatList skips the working header; index 1 also skips the growing newest row so
                  // history stays anchored. Only readers already at offset zero are returned there.
                  maintainVisibleContentPosition={{ minIndexForVisible: 1, autoscrollToTopThreshold: 0 }}
                  scrollEventThrottle={100}
                  onScroll={({ nativeEvent }) => setAwayFromEnd(nativeEvent.contentOffset.y > 400)}
                  onViewableItemsChanged={({ viewableItems }) => {
                    // The smallest list index is the newest visible item, at the bottom of the viewport.
                    let newest = Infinity;
                    for (const { index } of viewableItems) if (index != null) newest = Math.min(newest, index);
                    if (newest !== Infinity) setVisibleThrough(absoluteIndex(newest));
                  }}
                  contentContainerStyle={[consoleStyles.transcriptContent, !!activity?.todos.length && consoleStyles.todoSpace]}
                  keyExtractor={(_, index) => `${transcript?.epoch}:${absoluteIndex(index)}`}
                  onScrollToIndexFailed={({ index, averageItemLength }) => {
                    // The row is outside the rendered window: jump to its estimated offset so it renders, then aim again.
                    list.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
                    const target = markTarget.current;
                    if (!target) return;
                    clearTimeout(target.retry);
                    target.retry = setTimeout(scrollToMark, 100);
                  }}
                  renderItem={({ item }) => <ItemRow item={item} />}
                  ListHeaderComponent={running && runningSince !== undefined ? (
                    <WorkingIndicator kind={workingKind(items)} since={runningSince} />
                  ) : undefined}
                  // VirtualizedList counter-inverts the empty element, just like its header and rows.
                  ListEmptyComponent={!notice ? (
                    <Text style={styles.text}>{transcript ? strings.transcriptEmpty : strings.transcriptLoading}</Text>
                  ) : undefined}
                />
                {marks.length > 0 && <View pointerEvents="box-none" style={consoleStyles.rail}>
                  {marks.map((mark, n) => {
                    const top = `${100 * (mark / Math.max(1, lastItemIndex))}%` as const;
                    const item = items?.[mark];
                    return <Fragment key={mark}>
                      <View testID="message-rail-mark" style={[
                        consoleStyles.railMark, { top }, mark === currentMark && consoleStyles.currentMark,
                      ]} />
                      {/* The visible mark stays a thin line; this invisible 44 dp target sits centered on it. */}
                      <Pressable accessibilityRole="button"
                        accessibilityLabel={promptMarkLabel(n + 1, item?.kind === 'user' ? item.text : '')}
                        onPress={() => pressMark(mark)} style={[consoleStyles.railTarget, { top }]} />
                    </Fragment>;
                  })}
                </View>}
                {awayFromEnd && <Pressable accessibilityRole="button" accessibilityLabel={strings.scrollToEnd}
                  onPress={() => list.current?.scrollToOffset({ offset: 0, animated: !reducedMotion })}
                  style={({ pressed }) => [consoleStyles.toEnd, pressed && consoleStyles.toEndPressed]}>
                  <Icon name="down" size={20} color={colors.fg} />
                </Pressable>}
                {!!activity?.todos.length && (
                  <View pointerEvents="box-none" style={consoleStyles.todoOverlay}><TodoIsland tasks={activity.todos} /></View>
                )}
              </View>
            )}
            {available && dialog && dialogGeneration === generation && <DialogCard
              key={JSON.stringify([dialogGeneration, dialog.id, dialog.kind, dialog.kind === 'editor' && dialog.prefill, dialog.truncated])}
              agentId={agentId} dialog={dialog} connection={connection} generation={dialogGeneration} session
              onStale={(requestId) => onDropDialog(requestId, dialogGeneration)}
            />}
            {showConversation && <View accessible={false}
              style={[consoleStyles.statusRow, composerState?.context && consoleStyles.statusRowWithContext]}>
              <ContextMeter context={composerState?.context} onPress={() => composer.setSheet('context')} />
              <ChatStatusStrip activity={activity} git={git} review={review} mode={currentAgent?.mode ?? null} />
            </View>}
            {showConversation && (
              <Glass style={consoleStyles.composer}>
                <AttachmentTray chips={attachments.chips} notice={attachments.notice} onRemove={attachments.remove} />
                <View testID="composer-input-row" style={consoleStyles.inputRow}>
                  <PromptInput key={agentId} line={promptPlaceholder(placeholder.index)}
                    value={draft} editable={ready && !sending} onChangeText={setDraft} />
                </View>
                <ComposerBar {...composerControls} send={actions} />
                {commandNotice}
              </Glass>
            )}
          </View>
        </View>
        {dockedPanel === 'agent' && onToggleAgentPanel && <AgentPanel docked activity={activity} git={git} listDir={listDir}
          loadJobOutput={loadJobOutput} reducedMotion={reducedMotion} onClose={onToggleAgentPanel} />}
      </View>
      <ModelSheet visible={composer.sheet === 'model'} composer={composerState}
        modelPending={composer.modelPending} error={composer.errorFor('model')}
        onSelectModel={composer.selectModel} onClose={() => composer.setSheet(null)}>
        {ready && <PermissionPicker key={generation} agentId={agentId} mode={currentAgent.mode}
          connection={connection} generation={generation} inline />}
        {review && <ReviewSection key={generation} review={review} agentId={agentId} connection={connection}
          generation={generation} />}
      </ModelSheet>
      <EffortSheet visible={composer.sheet === 'effort'} levels={composerState?.thinkingLevels} level={composer.level}
        error={composer.errorFor('effort')} onSelectLevel={composer.selectLevel} onClose={() => composer.setSheet(null)} />
      <AttachSheet visible={attachMenu} onClose={() => setAttachMenu(false)} onPick={(source) => {
        setAttachMenu(false);
        void attachments.attach(source);
      }} />
      {composerState && <ContextSheet visible={composer.sheet === 'context'} composer={composerState}
        compacting={composer.compacting} error={composer.errorFor('context')}
        onCompact={() => void composer.compact()} onClose={() => composer.setSheet(null)} />}
      <UsageSheet visible={composer.sheet === 'usage'} connection={connection} generation={generation}
        onClose={() => composer.setSheet(null)} />
      {panelOpen && <AgentPanel activity={activity} git={git} listDir={listDir} loadJobOutput={loadJobOutput}
        reducedMotion={reducedMotion} onClose={() => setPanelOpen(false)} />}
    </KeyboardAvoidingView>
  );
}

// Desktop session/view/permissions.rs: one icon and color per permission mode.
const modeIcons: Record<PermissionMode, { icon: IconName; color: string }> = {
  normal: { icon: 'shield', color: colors.muted },
  auto: { icon: 'sparkles', color: colors.wordmarkOsdy },
  yolo: { icon: 'bolt', color: colors.warn },
  'super-yolo': { icon: 'flame', color: colors.danger },
};

function ChatStatusStrip({ activity, git, review, mode }: {
  activity: Activity | null | undefined; git: Git | null | undefined; review?: Review; mode: PermissionMode | null;
}) {
  const jobs = activity?.jobs.filter(({ status }) => status === 'running').length;
  const subagents = activity?.subagents.filter(({ status }) => status === 'running').length;
  const changes = git?.changes.length;
  const copy = strings.chatStatus;
  const liveCopy = activityCopy();
  const jobsColor = jobs ? colors.accent : colors.muted;
  const subagentsColor = subagents ? colors.warn : colors.muted;
  const labels = [
    ...(jobs !== undefined ? [copy.jobs(jobs)] : activity === null ? [liveCopy.unavailable] : []),
    ...(changes !== undefined ? [copy.git(changes)] : git === null ? [strings.gitUnavailable] : []),
    ...(subagents !== undefined ? [liveCopy.subagentsRunning(subagents)] : []),
  ];
  if (review) {
    const state = review.state === 'enabled' ? copy.rddOn : review.state === 'disabled' ? copy.rddOff : copy.rddUnknown;
    labels.push(review.scope ? `${state} (${copy.rddScope[review.scope]})` : state);
  }
  if (activity?.truncated) labels.push(strings.cut);
  if (mode) labels.push(strings.mode[mode]);

  return (
    <View testID="chat-status-strip" accessible accessibilityLabel={labels.join(' · ')}
      style={consoleStyles.statusStrip}>
      {jobs !== undefined && <View style={[consoleStyles.statusItem, consoleStyles.statusJobs]}>
        <Icon name="activity" size={13} color={jobsColor} />
        <Text numberOfLines={1} style={[consoleStyles.statusText, consoleStyles.statusJobs, { color: jobsColor }]}>
          {copy.running(jobs)}
        </Text>
      </View>}
      {activity === null && <Text style={[consoleStyles.statusText, consoleStyles.statusJobs, { color: colors.muted }]}>
        {liveCopy.unavailable}
      </Text>}
      {changes !== undefined && <View style={consoleStyles.statusItem}>
        <Text style={[consoleStyles.statusText, { color: colors.faint }]}>±</Text>
        {/* A truncated list holds only the desktop's first changes, so the count is a lower bound. */}
        <Text style={[consoleStyles.statusText, { color: colors.warn }]}>{git?.truncated ? `${changes}+` : changes}</Text>
      </View>}
      {subagents !== undefined && <View style={consoleStyles.statusItem}>
        <Icon name="users" size={13} color={subagentsColor} />
        <Text numberOfLines={1} style={[consoleStyles.statusText, { color: subagentsColor }]}>{subagents}</Text>
      </View>}
      {activity?.truncated && <Text style={[consoleStyles.statusText, { color: colors.muted }]}>{strings.cut}</Text>}
      {review && <Icon name={review.state === 'enabled' ? 'eye' : 'eye-off'} size={13}
        color={review.state === 'enabled' ? colors.muted : review.state === 'disabled' ? colors.warn : colors.faint} />}
      {mode && <Icon name={modeIcons[mode].icon} size={13} color={modeIcons[mode].color} />}
    </View>
  );
}

function PromptInput({ line, value, editable, onChangeText }: {
  line: string; value: string; editable: boolean; onChangeText: (text: string) => void;
}) {
  // The placeholder keeps its desktop line with static dots (no animation).
  return <TextInput accessibilityLabel={strings.promptPlaceholder} placeholder={value ? undefined : line}
    style={[consoleStyles.input, consoleStyles.flex]} placeholderTextColor={colors.muted} multiline
    {...inputColors()}
    value={value} editable={editable} onChangeText={onChangeText} />;
}

const teal = '#7dcfff';

function Thought({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={strings.thought} accessibilityState={{ expanded }}
        style={consoleStyles.line} onPress={() => setExpanded(!expanded)}>
        <Icon name="brain" size={16} color={colors.muted} />
        <Text style={[consoleStyles.thinking, consoleStyles.flex]}>{strings.thought}</Text>
        <Icon name={expanded ? 'down' : 'right'} size={14} color={colors.faint} />
      </Pressable>
      {expanded && <Text selectable style={consoleStyles.prose}>{text}</Text>}
    </View>
  );
}

// Colors are read at render so the tiles follow the active theme; the tint is blended into an opaque fill.
const toolTiles = {
  file: { icon: 'file', color: () => teal, tint: 0.12 },
  edit: { icon: 'pen', color: () => colors.accent, tint: 0.14 },
  shell: { icon: 'term', color: () => colors.amber, tint: 0.14 },
} satisfies Record<string, { icon: IconName; color: () => string; tint: number }>;

function toolPresentation(name: string, args: string): { tile: keyof typeof toolTiles; subject: string } {
  const tool = name.toLowerCase();
  const tile = ['edit', 'write', 'apply_patch', 'edit_file', 'write_file'].includes(tool) ? 'edit' :
    ['bash', 'shell', 'exec_command'].includes(tool) ? 'shell' : 'file';
  try {
    // v1 supplies raw argument text, not a dedicated subject or diff summary.
    const data: unknown = JSON.parse(args);
    if (data && typeof data === 'object') {
      for (const key of tile === 'shell' ? ['command', 'cmd'] : ['file_path', 'path']) {
        const value = (data as Record<string, unknown>)[key];
        if (typeof value === 'string' && value) return { tile, subject: value };
      }
    }
  } catch { /* Truncated arguments may not be valid JSON. */ }
  return { tile, subject: args };
}

function Step({ name, subject, detail, detailLabel, status, output, durationMs, tile, shell = false }: {
  name: string; subject: string; detail?: string; detailLabel?: string; status: ItemStatus;
  output: string; durationMs?: number; tile: keyof typeof toolTiles; shell?: boolean;
}) {
  const [expanded, setExpanded] = useState(shell);
  const excerpt = subject.replace(/\s+/g, ' ').trim();
  const duration = typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs >= 0 ?
    strings.durationMs(durationMs) : undefined;
  const { icon, tint } = toolTiles[tile];
  const color = toolTiles[tile].color();
  return (
    <View style={(shell || expanded) && consoleStyles.stepCard}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        accessibilityLabel={[name, strings.itemStatus[status], duration].filter(Boolean).join(' · ')}
        style={[consoleStyles.line, (shell || expanded) && consoleStyles.cardHeader]}
        onPress={() => setExpanded(!expanded)}>
        {/* Solid so the backdrop never shows through the tile, even on a plain (cardless) row. */}
        <View style={[consoleStyles.toolTile, { backgroundColor: mix(colors.window, color, tint) }]}>
          <Icon name={icon} size={14} color={color} />
        </View>
        {!shell && <Text numberOfLines={1} style={consoleStyles.stepName}>{name}</Text>}
        <Text numberOfLines={1} style={[styles.code, consoleStyles.flex]}>{excerpt}</Text>
        {!!duration && <Text style={consoleStyles.meta}>{duration}</Text>}
      </Pressable>
      {expanded && <View style={consoleStyles.well}>
        {detailLabel && <Text style={consoleStyles.label}>{detailLabel}</Text>}
        {detail !== undefined && <Text selectable style={styles.code}>{detail}</Text>}
        {shell && subject !== excerpt && <Text selectable style={styles.code}>{subject}</Text>}
        {!shell && <Text style={consoleStyles.label}>{strings.output}</Text>}
        <Text selectable style={styles.code}>{output}</Text>
      </View>}
    </View>
  );
}

function ItemRow({ item }: { item: Item }) {
  return (
    <View style={[styles.stack, item.kind === 'user' && consoleStyles.userBubble,
      item.kind === 'message' && consoleStyles.assistantBubble,
      item.kind === 'notice' && consoleStyles.notice]}>
      <ItemBody item={item} />
      {item.truncated === true && <Text style={styles.notice}>{strings.cut}</Text>}
    </View>
  );
}

function ItemBody({ item }: { item: Item }) {
  switch (item.kind) {
    case 'user':
      return <Text selectable accessibilityLabel={strings.userMessage(item.text)} style={consoleStyles.prose}>{item.text}</Text>;
    case 'assistant':
      return (
        <>
          {item.blocks.map((block, index) => block.type === 'thinking' ? (
            <Thought key={index} text={block.text} />
          ) : (
            // Only the agent's written answer is a bubble; thinking, tools and notices stay plain rows.
            <View key={index} testID="assistant-bubble" style={consoleStyles.assistantBubble}>
              <Text selectable accessibilityLabel={strings.assistantMessage(block.text)}
                style={consoleStyles.prose}>{block.text}</Text>
            </View>
          ))}
          {item.error && <Text selectable style={styles.error}>{item.error}</Text>}
        </>
      );
    case 'tool': {
      const { subject, tile } = toolPresentation(item.name, item.args);
      return <Step name={item.name} subject={subject} detail={item.args} detailLabel={strings.toolArgs}
        output={item.output} status={item.status} durationMs={item.durationMs} tile={tile} />;
    }
    case 'shell':
      return <Step name={strings.shell} subject={item.command} output={item.output} status={item.status} tile="shell" shell />;
    case 'notice': {
      const color = item.severity === 'error' ? colors.danger : item.severity === 'warning' ? colors.warn : colors.faint;
      return (
        <View style={consoleStyles.noticeRow}>
          <Icon name="paw" size={14} color={color} />
          <Text selectable style={[consoleStyles.meta, consoleStyles.noticeText, { color }]}>
            {`${strings.severity[item.severity]}: ${item.text}`}
          </Text>
        </View>
      );
    }
    case 'message':
      return <Text selectable style={consoleStyles.prose}>{item.text}</Text>;
    default:
      return <Text style={consoleStyles.prose}>{strings.unsupportedItem}</Text>;
  }
}

const consoleStyles = themedStyles(() => ({
  // Transparent from top to bottom: the global Backdrop's glow, particles and motifs show behind the chat.
  screen: { width: '100%', maxWidth: 974, alignSelf: 'center' },
  body: { flex: 1, flexDirection: 'row' },
  chat: { flex: 1, minWidth: 0 },
  header: {},
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingTop: 4 },
  headerButton: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 16,
    backgroundColor: colors.raised, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.glassBorder },
  headerBadge: { position: 'absolute', left: 0, right: 0, top: 4, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, minWidth: 0 },
  conversation: { flex: 1, minWidth: 0, maxWidth: 720, alignSelf: 'center', width: '100%', gap: spacing.sm },
  transcript: { flex: 1, minHeight: 0 },
  todoOverlay: { position: 'absolute', top: 8, left: 0, right: 0, zIndex: 1 },
  toEnd: { position: 'absolute', right: spacing.xl, bottom: spacing.md, width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.popover, borderWidth: 1,
    borderColor: colors.border, zIndex: 2 },
  toEndPressed: { opacity: 0.7 },
  transcriptContent: { paddingTop: 16, paddingBottom: 16, paddingLeft: 16, paddingRight: 20, gap: 14 },
  // Inverted: reserve the resting island at the visual top (the logical bottom).
  todoSpace: { paddingBottom: 54 },
  // 44 dp wide for the touch targets; the marks keep their old place, centered 9 dp from the edge.
  rail: { position: 'absolute', top: 8, bottom: 16, right: 0, width: 44 },
  railMark: { position: 'absolute', right: 6, width: 6, height: 2, borderRadius: 2, backgroundColor: colors.border },
  currentMark: { right: 4, width: 10, height: 3, backgroundColor: colors.accent, zIndex: 1 },
  railTarget: { position: 'absolute', right: 0, width: 44, height: 44, marginTop: -21, zIndex: 2 },
  statusRow: { flexDirection: 'row', flexWrap: 'nowrap', justifyContent: 'flex-end', alignItems: 'center',
    minHeight: 20, marginHorizontal: spacing.xl, gap: spacing.md },
  // Hit slop is clipped by the parent; keep room for the meter's touch target.
  statusRowWithContext: { minHeight: 44 },
  statusStrip: { flexDirection: 'row', flexWrap: 'nowrap', justifyContent: 'flex-end', alignItems: 'center',
    flexShrink: 1, minWidth: 0, gap: spacing.md },
  statusItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  statusJobs: { flexShrink: 1, minWidth: 0 },
  statusText: { ...font.mono, fontSize: 11 },
  composer: { padding: 12, marginHorizontal: 12, marginBottom: 12, gap: spacing.xs, borderRadius: 20,
    // Slightly see-through popover so the backdrop shows, with a visible accent border.
    backgroundColor: alpha(colors.popover, 0.78), borderWidth: 1, borderColor: alpha(colors.accent, 0.35),
    boxShadow: '0px 12px 34px rgba(0,0,0,0.45)' },
  input: { ...styles.input, backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 4, paddingVertical: 2,
    ...font.regular, fontSize: 15 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.xs },
  pulsing: { alignItems: 'center', justifyContent: 'center' },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs },
  prose: { color: colors.fg, ...font.regular, fontSize: 14, lineHeight: 21 },
  // Cards are solid: today's tints blended over the window, so the backdrop shows only between them.
  userBubble: {
    alignSelf: 'flex-end', maxWidth: '86%', paddingVertical: 10, paddingHorizontal: 14,
    backgroundColor: mix(colors.window, colors.accent, 0.26), borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(187,154,247,0.6)', borderTopLeftRadius: 16, borderTopRightRadius: 16,
    borderBottomRightRadius: 6, borderBottomLeftRadius: 16,
  },
  assistantBubble: {
    alignSelf: 'flex-start', maxWidth: '86%', paddingVertical: 10, paddingHorizontal: 14,
    backgroundColor: mix(colors.window, colors.wordmarkOsdy, 0.12), borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(122,162,247,0.32)', borderRadius: 16, borderBottomLeftRadius: 6,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 },
  thinking: { color: colors.muted, fontSize: 13, ...font.italic },
  toolTile: { width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  stepName: { maxWidth: '40%', color: colors.fg, fontSize: 13, ...font.semibold },
  stepCard: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border, overflow: 'hidden' },
  cardHeader: { paddingHorizontal: 12, paddingVertical: 6 },
  well: { backgroundColor: colors.well, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    paddingVertical: 10, paddingHorizontal: 12, gap: 4 },
  meta: { color: colors.muted, ...font.regular, fontSize: 12, fontVariant: ['tabular-nums'] },
  notice: { alignItems: 'center' },
  noticeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  noticeText: { textAlign: 'center', flexShrink: 1 },
  label: { color: colors.muted, fontSize: typeSize.caption, ...font.semibold, textTransform: 'uppercase' },
}));
