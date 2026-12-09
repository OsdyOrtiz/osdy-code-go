import { useEffect, useRef, useState } from 'react';
import {
  FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from 'react-native';
import { fitsUtf8, RemoteError, type Connection, type ConnectionStatus } from '../connection';
import { AccountSettingsEntry, AccountSwitcher } from '../features/account';
import { ActivityPanel, ActivityPill, ActivitySheet, useActivity } from '../features/activity';
import { AttachmentTray, ComposerBar, ContextSheet, ModelEffortSheet, useComposerPreview } from '../features/composer';
import { createActivitySource } from '../preview/activity';
import type { Agent, Dialog, Item, ItemStatus, Workspace } from '../protocol';
import { strings } from '../strings';
import { reduceTranscript, type Transcript } from '../transcript';
import { Badge, Wordmark } from '../ui/Brand';
import { Button, IconButton } from '../ui/Button';
import { Chip, type ChipTone } from '../ui/Chip';
import { Glass } from '../ui/Glass';
import { Spinner } from '../ui/Spinner';
import { colors, radii, spacing, typeSize } from '../ui/theme';
import { useWideLayout } from '../ui/useWideLayout';
import { DialogCard } from './DialogCard';
import { PermissionPicker } from './PermissionPicker';
import { isTranscriptEvent, type Listen } from './remoteEvents';
import { styles } from './styles';

type Props = {
  agentId: string;
  title: string;
  desktopName?: string;
  workspace?: Pick<Workspace, 'name' | 'tabs'>;
  workspaces?: Pick<Workspace, 'id' | 'name' | 'tabs'>[];
  pendingDialogCount?: number;
  onOpen?: (agent: Pick<Agent, 'id' | 'title'>) => void;
  gone: boolean;
  agent?: Agent;
  inventoryGeneration?: number;
  dialog?: Dialog;
  dialogGeneration?: number;
  onDropDialog: (requestId: string, generation: number) => void;
  status: ConnectionStatus;
  connection: Connection;
  listen: Listen;
  onBack: () => void;
};

const lightTones: Record<Agent['light'], ChipTone> = {
  needs_you: 'need', working: 'work', subagents: 'sub', jobs: 'jobs', idle: 'idle',
};

export function AgentLightChip({ light }: { light: Agent['light'] }) {
  return <Chip label={strings.light[light]} tone={lightTones[light]} />;
}

export function AgentScreen({
  agentId, title, desktopName, workspace, workspaces, pendingDialogCount, onOpen, gone, agent, inventoryGeneration,
  dialog, dialogGeneration, onDropDialog, status, connection, listen, onBack,
}: Props) {
  const [transcript, setTranscript] = useState<Transcript>();
  const [problem, setProblem] = useState<'agentGone' | 'subscribeFailed'>();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [commandProblem, setCommandProblem] = useState<
    'promptTooLong' | 'frameTooLarge' | 'agentGone' | 'agentNotReady' | 'promptFailed' | 'stopFailed'
  >();
  const [switching, setSwitching] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [activitySource] = useState(createActivitySource);
  const activity = useActivity(activitySource);
  const composer = useComposerPreview();
  const inFlight = useRef({ prompt: false, stop: false });
  const list = useRef<FlatList<Item>>(null);
  const atBottom = useRef(true);
  const userScrolling = useRef(false);
  const generation = connection.generation;
  const wide = useWideLayout();

  if (wide && activityOpen) setActivityOpen(false);

  useEffect(() => {
    if (status !== 'connected') return;
    setProblem(undefined);

    let active = true;
    let awaitingSnapshot = true;
    const unlisten = listen(connection, (frame) => {
      if (generation !== connection.generation || !isTranscriptEvent(frame) || frame.data.agentId !== agentId) return;
      if (frame.event === 'snapshot') {
        awaitingSnapshot = false;
        setProblem(undefined);
      }
      if (!awaitingSnapshot) setTranscript((current) => reduceTranscript(current, frame));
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

  function trackBottom({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    atBottom.current = contentSize.height - layoutMeasurement.height - contentOffset.y <= 24;
  }

  const notice = gone ? strings.agentGone : status !== 'connected' ? strings.status[status] : problem && strings[problem];
  const available = status === 'connected' && !gone && problem !== 'agentGone';
  const currentAgent = inventoryGeneration === generation ? agent : undefined;
  const ready = available && currentAgent?.state === 'ready';
  const running = currentAgent?.running ?? false;

  async function command(method: 'prompt' | 'stop') {
    if (!available || inFlight.current[method] || (method === 'prompt' ? !ready || !draft : !running)) return;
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
        await connection.request('prompt', { agentId, text: draft }, { generation });
        setDraft((current) => current === draft ? '' : current);
      } else {
        await connection.request('stop', { agentId }, { generation });
      }
    } catch (error) {
      const code = error instanceof RemoteError ? error.code : undefined;
      setCommandProblem(code === 'too_large' ? 'frameTooLarge' : code === 'not_found' ? 'agentGone' :
        code === 'not_ready' ? 'agentNotReady' : method === 'prompt' ? 'promptFailed' : 'stopFailed');
    } finally {
      inFlight.current[method] = false;
      setBusy(false);
    }
  }

  const showConversation = !gone && problem !== 'agentGone';
  const agentActivity = (
    <View style={consoleStyles.activityRow}>
      <Badge size={22} />
      {currentAgent && <Text style={consoleStyles.activity}>{running ? strings.light.working : strings.light.idle}</Text>}
    </View>
  );
  const account = <AccountSwitcher showRdd />;
  const subtitle = [workspace?.name, desktopName].filter(Boolean).join(' · ');

  function openSession(next: Agent) {
    if (available && generation === connection.generation && next.id !== agentId) {
      onOpen?.({ id: next.id, title: next.title });
    }
  }
  const switchable = (workspaces ?? []).map((entry) => ({
    ...entry, agents: entry.tabs.filter((tab) => tab.started).flatMap((tab) => tab.agents),
  })).filter((entry) => entry.agents.length > 0);
  const canSwitch = available && !!onOpen && switchable.length > 0;
  const workspaceLabel = wide ? subtitle : workspace?.name ?? desktopName;
  const tabs = wide && workspace && workspace.tabs.length > 0 && (
    <ScrollView style={consoleStyles.flex} horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={consoleStyles.tabs}>
      {workspace.tabs.map((tab) => {
        const selectedAgent = tab.agents.find((entry) => entry.id === agentId);
        const next = selectedAgent ?? tab.agents[0];
        const disabled = !available || !tab.started || !next || !onOpen;
        return (
          <Pressable key={tab.id} accessibilityRole="tab" accessibilityLabel={tab.title}
            accessibilityHint={next ? strings.light[next.light] : tab.started ? undefined : strings.notStarted}
            accessibilityState={{ selected: !!selectedAgent, disabled }} disabled={disabled}
            onPress={() => { if (next) openSession(next); }}
            style={[consoleStyles.tab, selectedAgent && consoleStyles.selectedTab]}>
            <Text numberOfLines={1} style={[styles.text, consoleStyles.tabTitle]}>{tab.title}</Text>
            {next ? <AgentLightChip light={next.light} /> : !tab.started && <Chip label={strings.notStarted} tone="idle" />}
          </Pressable>
        );
      })}
    </ScrollView>
  );

  return (
    <KeyboardAvoidingView style={[styles.app, consoleStyles.screen]}
      behavior={Platform.OS === 'ios' || Platform.OS === 'android' ? 'padding' : undefined}>
      <Glass style={consoleStyles.header}>
        <View style={consoleStyles.headerRow}>
          <Button title={strings.back} variant="ghost" style={consoleStyles.back} onPress={onBack} />
          <View style={consoleStyles.brand}>
            <Badge />
            <Wordmark />
          </View>
          {tabs || <View style={consoleStyles.flex} />}
          {canSwitch ? (
            <Pressable accessibilityRole="button" accessibilityLabel={strings.switchWorkspace}
              accessibilityState={{ expanded: switching }} onPress={() => setSwitching(!switching)}
              style={({ pressed }) => [consoleStyles.switcher, pressed && consoleStyles.selectedRow]}>
              <Text numberOfLines={1} style={consoleStyles.switcherText}>
                {workspaceLabel || strings.switchWorkspace} {switching ? '▴' : '▾'}
              </Text>
            </Pressable>
          ) : !!workspaceLabel && <Text numberOfLines={1} style={[consoleStyles.meta, consoleStyles.workspaceLabel]}>
            {workspaceLabel}
          </Text>}
        </View>
        <View style={consoleStyles.summary}>
          <View style={consoleStyles.flex}>
            <Text accessibilityRole="header" style={styles.title}>{title}</Text>
            {!wide && !!subtitle && <Text numberOfLines={1} style={consoleStyles.meta}>{subtitle}</Text>}
          </View>
          {currentAgent && (currentAgent.state === 'ready' ? <AgentLightChip light={currentAgent.light} /> :
            <Chip label={currentAgent.state === 'starting' ? strings.startingTab : strings.itemStatus.failed}
              tone={currentAgent.state === 'starting' ? 'work' : 'danger'} />)}
        </View>
        {notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
      </Glass>
      {canSwitch && switching && (
        <Glass style={consoleStyles.island}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={consoleStyles.sideContent}>
            {switchable.map((entry) => (
              <View key={entry.id} style={consoleStyles.sessionGroup}>
                <Text accessibilityRole="header" style={consoleStyles.label}>{entry.name}</Text>
                {entry.agents.map((next) => (
                  <Pressable key={next.id} accessibilityRole="button" accessibilityLabel={next.title}
                    accessibilityHint={strings.light[next.light]} accessibilityState={{ selected: next.id === agentId }}
                    onPress={() => { setSwitching(false); openSession(next); }}
                    style={[consoleStyles.sessionRow, next.id === agentId && consoleStyles.selectedRow]}>
                    <Text numberOfLines={1} style={[styles.text, consoleStyles.flex]}>{next.title}</Text>
                    <AgentLightChip light={next.light} />
                  </Pressable>
                ))}
              </View>
            ))}
          </ScrollView>
        </Glass>
      )}
      {!wide && showConversation && <ActivityPill activity={activity} onPress={() => setActivityOpen(true)} />}
      <View style={consoleStyles.columns}>
        <View style={consoleStyles.conversation}>
          {showConversation && (
            <Glass style={consoleStyles.transcript}>
              <FlatList
                ref={list}
                data={transcript?.items}
                contentContainerStyle={consoleStyles.transcriptContent}
                keyExtractor={(_, index) => `${transcript?.epoch}:${(transcript?.omitted ?? 0) + index}`}
                renderItem={({ item }) => <ItemRow item={item} />}
                ListEmptyComponent={!notice ? (
                  <Text style={styles.text}>{transcript ? strings.transcriptEmpty : strings.transcriptLoading}</Text>
                ) : undefined}
                scrollEventThrottle={16}
                onScroll={(event) => { if (userScrolling.current) trackBottom(event); }}
                onScrollBeginDrag={() => { userScrolling.current = true; }}
                onMomentumScrollBegin={() => { userScrolling.current = true; }}
                onScrollEndDrag={(event) => { trackBottom(event); userScrolling.current = false; }}
                onMomentumScrollEnd={(event) => { trackBottom(event); userScrolling.current = false; }}
                onContentSizeChange={() => {
                  if (atBottom.current && !userScrolling.current) list.current?.scrollToEnd({ animated: false });
                }}
              />
            </Glass>
          )}
          {available && dialog && dialogGeneration === generation && <DialogCard
            key={JSON.stringify([dialogGeneration, dialog.id, dialog.kind, dialog.kind === 'editor' && dialog.prefill, dialog.truncated])}
            agentId={agentId} dialog={dialog} connection={connection} generation={dialogGeneration}
            onStale={(requestId) => onDropDialog(requestId, dialogGeneration)}
          />}
          {showConversation && (
            <Glass style={consoleStyles.composer}>
              {ready ? <PermissionPicker key={generation} agentId={agentId} mode={currentAgent.mode}
                connection={connection} generation={generation} activity={agentActivity} account={account} /> :
                <View style={consoleStyles.composerHeader}>{agentActivity}{account}</View>}
              <View style={consoleStyles.composerWell}>
                <AttachmentTray attachments={composer.attachments} onRemove={composer.removeAttachment} />
                <TextInput
                  accessibilityLabel={strings.promptPlaceholder}
                  placeholder={running ? strings.steerPlaceholder : strings.promptPlaceholder}
                  style={consoleStyles.input} placeholderTextColor={colors.muted} multiline
                  value={draft} editable={ready && !sending} onChangeText={setDraft}
                />
                <ComposerBar model={composer.selection.model} effort={composer.selection.effort}
                  context={composer.context} attaching={composer.attaching} onAttach={composer.attach}
                  onModelPress={() => composer.setSheet('model')} onEffortPress={() => composer.setSheet('model')}
                  onContextPress={() => composer.setSheet('context')}
                  send={(
                    <View style={consoleStyles.actions}>
                      {running && <IconButton title={strings.stop} variant="stop" disabled={!available || stopping}
                        icon={(color) => <View style={[consoleStyles.stopIcon, { backgroundColor: color }]} />}
                        onPress={() => void command('stop')} />}
                      <IconButton title={running ? strings.steer : strings.send} variant="send" disabled={!ready || sending || !draft}
                        icon={(color) => <Text style={[consoleStyles.sendIcon, { color }]}>↑</Text>}
                        onPress={() => void command('prompt')} />
                    </View>
                  )} />
              </View>
              {commandProblem && <Text accessibilityLiveRegion="polite" style={styles.error}>{strings[commandProblem]}</Text>}
            </Glass>
          )}
        </View>
        {wide && (
          <Glass style={consoleStyles.side}>
            <ScrollView contentContainerStyle={consoleStyles.sideContent} keyboardShouldPersistTaps="handled">
              {workspace && <View style={consoleStyles.sideSection}>
                <Text accessibilityRole="header" style={consoleStyles.label}>{strings.workspaceSessions}</Text>
                {workspace.tabs.map((tab) => tab.agents.length === 0 ? (
                  <View key={tab.id} style={consoleStyles.sessionRow}>
                    <Text style={[styles.text, consoleStyles.flex]}>{tab.title}</Text>
                    {!tab.started && <Chip label={strings.notStarted} tone="idle" />}
                  </View>
                ) : (
                  <View key={tab.id} style={consoleStyles.sessionGroup}>
                    <Text style={consoleStyles.meta}>{tab.title}</Text>
                    {tab.agents.map((entry) => (
                      <Pressable key={entry.id} accessibilityRole="button"
                        accessibilityLabel={`${entry.title} · ${strings.light[entry.light]}`}
                        accessibilityState={{ selected: entry.id === agentId, disabled: !available || !onOpen || !tab.started }}
                        disabled={!available || !onOpen || !tab.started} onPress={() => openSession(entry)}
                        style={[consoleStyles.sessionRow, entry.id === agentId && consoleStyles.selectedRow]}>
                        <Text numberOfLines={2} style={[styles.text, consoleStyles.flex]}>{entry.title}</Text>
                        <AgentLightChip light={entry.light} />
                      </Pressable>
                    ))}
                  </View>
                ))}
              </View>}
              <View style={consoleStyles.sideSection}>
                <ActivityPanel activity={activity} embedded />
              </View>
              <AccountSettingsEntry />
              {currentAgent && <>
                <Text accessibilityRole="header" style={consoleStyles.label}>{strings.agentState}</Text>
                <Text style={styles.text}>{currentAgent.mode ? strings.currentMode(strings.mode[currentAgent.mode]) :
                  strings.currentMode(strings.modeUnknown)}</Text>
                <Chip tone={running ? 'work' : 'idle'} label={running ? strings.running : strings.notRunning} />
                {pendingDialogCount !== undefined &&
                  <Text style={styles.text}>{strings.pendingDialogs(pendingDialogCount)}</Text>}
              </>}
            </ScrollView>
          </Glass>
        )}
      </View>
      <ModelEffortSheet visible={composer.sheet === 'model'} models={composer.models} efforts={composer.efforts}
        selection={composer.selection} onChange={composer.setSelection} onClose={() => composer.setSheet(null)} />
      <ContextSheet visible={composer.sheet === 'context'} context={composer.context} quota={composer.quota}
        onCompact={composer.compact} onClose={() => composer.setSheet(null)} />
      <ActivitySheet visible={!wide && activityOpen} activity={activity} onClose={() => setActivityOpen(false)} />
    </KeyboardAvoidingView>
  );
}

function Thought({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={strings.thought} accessibilityState={{ expanded }}
        style={consoleStyles.disclosure} onPress={() => setExpanded(!expanded)}>
        <Text style={consoleStyles.meta}>{expanded ? '▾' : '▸'}  {strings.thought}</Text>
      </Pressable>
      {expanded && <Text selectable style={styles.text}>{text}</Text>}
    </View>
  );
}

function Step({ name, detail, detailLabel, status, output, durationMs }: {
  name: string; detail: string; detailLabel: string; status: ItemStatus; output: string; durationMs?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const excerpt = detail.replace(/\s+/g, ' ').trim();
  const duration = typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs >= 0 ?
    strings.durationMs(durationMs) : undefined;
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        accessibilityLabel={[name, strings.itemStatus[status], duration].filter(Boolean).join(' · ')}
        style={[consoleStyles.disclosure, consoleStyles.line]} onPress={() => setExpanded(!expanded)}>
        <View style={consoleStyles.statusTile}>
          {status === 'running' ? <Spinner /> :
            <Text style={{ color: status === 'done' ? colors.ok : colors.danger }}>
              {status === 'done' ? '✓' : '✕'}
            </Text>}
        </View>
        <Text numberOfLines={1} style={consoleStyles.stepName}>{name}</Text>
        <Text numberOfLines={1} style={[styles.code, consoleStyles.flex]}>{excerpt}</Text>
        {!!duration && <Text style={consoleStyles.meta}>{duration}</Text>}
        <Text style={consoleStyles.meta}>{expanded ? '▾' : '▸'}</Text>
      </Pressable>
      {expanded && <View style={consoleStyles.well}>
        <Text style={consoleStyles.label}>{detailLabel}</Text>
        <Text selectable style={styles.code}>{detail}</Text>
        <Text style={consoleStyles.label}>{strings.output}</Text>
        <Text selectable style={styles.code}>{output}</Text>
      </View>}
    </View>
  );
}

function ItemRow({ item }: { item: Item }) {
  return (
    <View style={item.kind === 'user' ? consoleStyles.userBubble : styles.stack}>
      <ItemBody item={item} />
      {item.truncated === true && <Text style={styles.notice}>{strings.cut}</Text>}
    </View>
  );
}

function ItemBody({ item }: { item: Item }) {
  switch (item.kind) {
    case 'user':
      return <Text selectable accessibilityLabel={strings.userMessage(item.text)} style={styles.text}>{item.text}</Text>;
    case 'assistant':
      return (
        <>
          {item.blocks.map((block, index) => block.type === 'thinking' ? (
            <Thought key={index} text={block.text} />
          ) : <Text key={index} selectable accessibilityLabel={strings.assistantMessage(block.text)}
            style={styles.text}>{block.text}</Text>)}
          {item.streaming && <Text style={consoleStyles.meta}>{strings.streaming}</Text>}
          {item.error && <Text selectable style={styles.error}>{item.error}</Text>}
        </>
      );
    case 'tool':
      return <Step name={item.name} detail={item.args} detailLabel={strings.toolArgs} output={item.output}
        status={item.status} durationMs={item.durationMs} />;
    case 'shell':
      return <Step name={strings.shell} detail={item.command} detailLabel={strings.command}
        output={item.output} status={item.status} />;
    case 'notice': {
      const color = item.severity === 'error' ? colors.danger : item.severity === 'warning' ? colors.warn : colors.brand;
      return (
        <Text selectable style={[styles.text, consoleStyles.notice, { color, borderColor: color }]}>
          {strings.severity[item.severity]}: {item.text}
        </Text>
      );
    }
    case 'message':
      return <Text selectable style={styles.text}>{item.text}</Text>;
    default:
      return <Text style={styles.text}>{strings.unsupportedItem}</Text>;
  }
}

const consoleStyles = StyleSheet.create({
  screen: { width: '100%', maxWidth: 974, alignSelf: 'center', padding: spacing.md, gap: spacing.sm },
  header: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, gap: spacing.xs },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  brand: { flexDirection: 'row', alignItems: 'center', flexShrink: 0, gap: spacing.sm },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingBottom: spacing.xs },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  back: { paddingHorizontal: spacing.sm },
  flex: { flex: 1, minWidth: 0 },
  tabs: { gap: spacing.xs, paddingHorizontal: spacing.sm },
  tab: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minWidth: 44, minHeight: 46, maxWidth: 240,
    paddingHorizontal: spacing.md, borderBottomWidth: 2, borderBottomColor: 'transparent',
  },
  tabTitle: { flexShrink: 1 },
  selectedTab: { borderBottomColor: colors.accent },
  selectedRow: { backgroundColor: colors.raised, borderRadius: radii.card },
  switcher: {
    minHeight: 44, minWidth: 44, maxWidth: '34%', justifyContent: 'center', flexShrink: 1,
    paddingHorizontal: spacing.lg, borderRadius: radii.pill, backgroundColor: colors.surface,
  },
  workspaceLabel: { flexShrink: 1, maxWidth: '34%' },
  switcherText: { color: colors.fg, fontSize: typeSize.caption, fontWeight: '600' },
  island: { backgroundColor: colors.popover, borderRadius: radii.island, maxHeight: 320 },
  columns: { flex: 1, minHeight: 0, flexDirection: 'row', gap: spacing.sm },
  conversation: { flex: 1, minWidth: 0, maxWidth: 640, gap: spacing.sm },
  transcript: { flex: 1, minHeight: 0 },
  transcriptContent: { padding: spacing.lg, gap: spacing.lg },
  side: { width: '34%', maxWidth: 290, minWidth: 0 },
  sideContent: { gap: spacing.lg, padding: spacing.lg },
  sideSection: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingBottom: spacing.lg, gap: spacing.sm },
  sessionGroup: { gap: spacing.xs },
  sessionRow: {
    minWidth: 44, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md,
    backgroundColor: colors.surface, borderRadius: radii.well,
  },
  composer: { padding: spacing.md, gap: spacing.xs, borderRadius: radii.island },
  composerHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  activityRow: { flexDirection: 'row', alignItems: 'center', flexGrow: 1, flexShrink: 1, gap: spacing.sm },
  activity: { color: colors.fg, fontWeight: '600', fontSize: typeSize.small, flexShrink: 1 },
  composerWell: { backgroundColor: colors.well, borderRadius: radii.card, paddingHorizontal: spacing.md },
  input: { ...styles.input, backgroundColor: 'transparent', borderWidth: 0, padding: spacing.md },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
  stopIcon: { width: 12, height: 12, borderRadius: 2 },
  sendIcon: { fontSize: 24, fontWeight: 'bold' },
  userBubble: {
    alignSelf: 'flex-end', maxWidth: '88%', paddingVertical: spacing.md, paddingHorizontal: spacing.lg,
    backgroundColor: colors.raised, borderTopLeftRadius: radii.pane, borderTopRightRadius: radii.pane,
    borderBottomRightRadius: 4, borderBottomLeftRadius: radii.pane,
  },
  disclosure: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  statusTile: {
    width: 20, height: 20, borderRadius: radii.xs, backgroundColor: colors.surface,
    alignItems: 'center', justifyContent: 'center',
  },
  stepName: { maxWidth: '40%', color: colors.fg, fontSize: typeSize.label, fontWeight: 'bold' },
  well: {
    backgroundColor: colors.well, borderRadius: radii.well, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border, padding: spacing.md, gap: spacing.xs,
  },
  meta: { color: colors.muted, fontSize: typeSize.caption, fontVariant: ['tabular-nums'] },
  notice: { backgroundColor: colors.well, borderLeftWidth: 2, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  label: { color: colors.muted, fontSize: typeSize.caption, fontWeight: '600', textTransform: 'uppercase' },
});
