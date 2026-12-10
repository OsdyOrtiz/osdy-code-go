import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type FlatListProps, type NativeScrollEvent, type NativeSyntheticEvent,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { fitsUtf8, RemoteError, type Connection, type ConnectionStatus } from '../connection';
import { AccountSettingsEntry, AccountSwitcher } from '../features/account';
import { ActivityPanel, ActivityPill, ActivitySheet, useActivity } from '../features/activity';
import { AttachmentTray, ComposerBar, ContextSheet, ModelEffortSheet, useComposerPreview } from '../features/composer';
import { createActivitySource } from '../preview/activity';
import type { Agent, Dialog, Item, ItemStatus, Workspace } from '../protocol';
import { strings } from '../strings';
import { reduceTranscript, type Transcript } from '../transcript';
import { Badge } from '../ui/Brand';
import { IconButton } from '../ui/Button';
import { Chip, type ChipTone } from '../ui/Chip';
import { Glass } from '../ui/Glass';
import { Icon, type IconName } from '../ui/Icon';
import { colors, font, radii, spacing, typeSize } from '../ui/theme';
import { useWideLayout } from '../ui/useWideLayout';
import { agentCopy } from './agentCopy';
import { DialogCard } from './DialogCard';
import { PermissionPicker } from './PermissionPicker';
import { isTranscriptEvent, type Listen } from './remoteEvents';
import { styles } from './styles';
import type { DrawerOpener } from './WorkspaceDrawer';

type Props = DrawerOpener & {
  agentId: string;
  title: string;
  desktopName?: string;
  workspace?: Pick<Workspace, 'name' | 'tabs'>;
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
  agentId, title, desktopName, workspace, pendingDialogCount, onOpen, gone, agent, inventoryGeneration,
  dialog, dialogGeneration, onDropDialog, status, connection, listen, onBack, onOpenDrawer,
}: Props) {
  const [transcript, setTranscript] = useState<Transcript>();
  const [problem, setProblem] = useState<'agentGone' | 'subscribeFailed'>();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [commandProblem, setCommandProblem] = useState<
    'promptTooLong' | 'frameTooLarge' | 'agentGone' | 'agentNotReady' | 'promptFailed' | 'stopFailed'
  >();
  const [hint, setHint] = useState(0);
  const [visibleThrough, setVisibleThrough] = useState<number>();
  const [activityOpen, setActivityOpen] = useState(false);
  const [activitySource] = useState(createActivitySource);
  const activity = useActivity(activitySource);
  const composer = useComposerPreview();
  const inFlight = useRef({ prompt: false, stop: false });
  const list = useRef<FlatList<Item>>(null);
  const atBottom = useRef(true);
  const userScrolling = useRef(false);
  const onViewableItemsChanged = useRef<NonNullable<FlatListProps<Item>['onViewableItemsChanged']>>(({ viewableItems }) => {
    const last = viewableItems.at(-1)?.index;
    if (last != null) setVisibleThrough(last);
  }).current;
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
        setVisibleThrough(undefined);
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
  const promptHints = [strings.promptPlaceholder, ...agentCopy().promptHints];
  const rotateHint = ready && !running && !draft;
  useEffect(() => {
    if (!rotateHint) return;
    const timer = setInterval(() => setHint((current) => (current + 1) % promptHints.length), 8000);
    return () => clearInterval(timer);
  }, [rotateHint, promptHints.length]);

  const items = transcript?.items;
  const marks = useMemo(() => items?.flatMap(({ kind }, index) => kind === 'user' ? [index] : []) ?? [], [items]);
  const nextMark = marks.findIndex((mark) => mark > (visibleThrough ?? Infinity));
  const currentMark = nextMark < 0 ? marks.at(-1) : marks[Math.max(0, nextMark - 1)];
  const lastItemIndex = Math.max(1, (items?.length ?? 0) - 1);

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
  const subtitle = [workspace?.name, desktopName].filter(Boolean).join(' · ');

  function openSession(next: Agent) {
    if (available && generation === connection.generation && next.id !== agentId) {
      onOpen?.({ id: next.id, title: next.title });
    }
  }

  const light = currentAgent?.light;
  const stateLabel = currentAgent?.state === 'starting' ? strings.startingTab :
    currentAgent?.state === 'failed' ? strings.itemStatus.failed :
    light === 'working' ? `${strings.light.working}…` : light && strings.light[light];
  const summary = (
    <View style={consoleStyles.stateSummary}>
      {stateLabel && <>
        <View style={[consoleStyles.dot, { backgroundColor: currentAgent?.state === 'failed' ? colors.danger :
          light === 'needs_you' ? colors.warn : light === 'idle' ? colors.faint : colors.accent }]} />
        <Text numberOfLines={1} style={consoleStyles.stateText}>{stateLabel}</Text>
      </>}
      {!!subtitle && <Text numberOfLines={1} style={[consoleStyles.meta, consoleStyles.flex]}>
        {stateLabel ? `· ${subtitle}` : subtitle}
      </Text>}
    </View>
  );

  return (
    <KeyboardAvoidingView style={[styles.app, consoleStyles.screen]}
      behavior={Platform.OS === 'ios' || Platform.OS === 'android' ? 'padding' : undefined}>
      <View style={consoleStyles.header}>
        <View style={consoleStyles.headerRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={strings.back}
            onPress={onBack} style={consoleStyles.iconButton}>
            <Icon name="left" size={20} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={strings.switchWorkspace}
            disabled={!onOpenDrawer} accessibilityState={{ disabled: !onOpenDrawer }}
            onPress={onOpenDrawer} style={consoleStyles.workspaceChip}>
            <Badge size={26} />
            <Icon name="menu" size={14} color={colors.muted} />
          </Pressable>
          <View style={consoleStyles.tabStrip}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              contentContainerStyle={consoleStyles.tabs} accessibilityRole="tablist">
              {workspace?.tabs.length ? workspace.tabs.map((tab) => {
                const selectedAgent = tab.agents.find((entry) => entry.id === agentId);
                const next = selectedAgent ?? tab.agents[0];
                const disabled = !available || !tab.started || !next || !onOpen;
                return (
                  <Pressable key={tab.id} accessibilityRole="tab" accessibilityLabel={tab.title}
                    accessibilityHint={next ? strings.light[next.light] : tab.started ? undefined : strings.notStarted}
                    accessibilityState={{ selected: !!selectedAgent, disabled }} disabled={disabled}
                    onPress={() => { if (next) openSession(next); }}
                    style={[consoleStyles.tab, selectedAgent && consoleStyles.selectedTab]}>
                    <TabMarker light={next?.light} />
                    <Text numberOfLines={1} style={[consoleStyles.tabTitle, selectedAgent && consoleStyles.selectedTitle]}>
                      {tab.title}
                    </Text>
                  </Pressable>
                );
              }) : <Text accessibilityRole="header" numberOfLines={1} style={consoleStyles.selectedTitle}>{title}</Text>}
            </ScrollView>
            {workspace && workspace.tabs.length > 2 && <View pointerEvents="none" style={consoleStyles.fade}>
              <Svg width={14} height="100%" accessible={false}>
                <Defs>
                  <LinearGradient id="tab-fade" x1="0%" y1="0%" x2="100%" y2="0%">
                    <Stop offset="0" stopColor={colors.window} stopOpacity={0} />
                    <Stop offset="1" stopColor={colors.window} />
                  </LinearGradient>
                </Defs>
                <Rect width={14} height="100%" fill="url(#tab-fade)" />
              </Svg>
            </View>}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={strings.newSession}
            accessibilityHint={strings.newSessionOnDesktop} disabled accessibilityState={{ disabled: true }}
            style={[consoleStyles.iconButton, consoleStyles.add]}>
            <Icon name="plus" size={20} />
          </Pressable>
        </View>
        <View style={consoleStyles.subbar}>
          {ready ? <PermissionPicker key={generation} agentId={agentId} mode={currentAgent.mode}
            connection={connection} generation={generation} summary={summary} /> : summary}
        </View>
        {notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
      </View>
      <View style={[consoleStyles.columns, wide && consoleStyles.wideColumns]}>
        <View style={consoleStyles.conversation}>
          {showConversation && (
            <View style={consoleStyles.transcript}>
              <FlatList
                ref={list}
                data={items}
                onViewableItemsChanged={onViewableItemsChanged}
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
              {marks.length > 0 && <View pointerEvents="none" accessible={false}
                importantForAccessibility="no-hide-descendants" style={consoleStyles.rail}>
                {marks.map((mark) => <View key={mark} testID="message-rail-mark" style={[
                  consoleStyles.railMark, { top: `${100 * (mark / lastItemIndex)}%` },
                  mark === currentMark && consoleStyles.currentMark,
                ]} />)}
              </View>}
            </View>
          )}
          {available && dialog && dialogGeneration === generation && <DialogCard
            key={JSON.stringify([dialogGeneration, dialog.id, dialog.kind, dialog.kind === 'editor' && dialog.prefill, dialog.truncated])}
            agentId={agentId} dialog={dialog} connection={connection} generation={dialogGeneration} session
            onStale={(requestId) => onDropDialog(requestId, dialogGeneration)}
          />}
          {showConversation && (
            <>
              <View style={consoleStyles.utility}>
                {!wide && <ActivityPill activity={activity} onPress={() => setActivityOpen(true)} />}
                <AccountSwitcher showRdd />
              </View>
              <Glass style={consoleStyles.composer}>
                <AttachmentTray attachments={composer.attachments} onRemove={composer.removeAttachment} />
                <TextInput
                  accessibilityLabel={strings.promptPlaceholder}
                  placeholder={running ? strings.steerPlaceholder : promptHints[hint]}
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
                        icon={(color) => <Icon name="stop" size={21} color={color} />}
                        onPress={() => void command('stop')} />}
                      {(!running || !!draft) &&
                        <IconButton title={running ? strings.steer : strings.send} variant="send" disabled={!ready || sending || !draft}
                          icon={(color) => <Icon name="up" size={21} color={color} />}
                          onPress={() => void command('prompt')} />}
                    </View>
                  )} />
                {commandProblem && <Text accessibilityLiveRegion="polite" style={styles.error}>{strings[commandProblem]}</Text>}
              </Glass>
            </>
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

const teal = '#7dcfff';

function TabMarker({ light }: { light?: Agent['light'] }) {
  if (!light || light === 'idle') return <Icon name="paw" size={14} color={colors.faint} />;
  return <View style={[consoleStyles.dot, { backgroundColor: light === 'needs_you' ? colors.warn : colors.accent }]} />;
}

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

const toolTiles = {
  file: { icon: 'file', color: teal, tint: 'rgba(125,207,255,0.12)' },
  edit: { icon: 'pen', color: colors.accent, tint: 'rgba(187,154,247,0.14)' },
  shell: { icon: 'term', color: colors.amber, tint: 'rgba(224,175,104,0.14)' },
} satisfies Record<string, { icon: IconName; color: string; tint: string }>;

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
  const { icon, color, tint } = toolTiles[tile];
  return (
    <View style={(shell || expanded) && consoleStyles.stepCard}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        accessibilityLabel={[name, strings.itemStatus[status], duration].filter(Boolean).join(' · ')}
        style={[consoleStyles.line, (shell || expanded) && consoleStyles.cardHeader]}
        onPress={() => setExpanded(!expanded)}>
        <View style={[consoleStyles.toolTile, { backgroundColor: tint }]}>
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
      item.kind === 'assistant' && consoleStyles.assistant, item.kind === 'notice' && consoleStyles.notice]}>
      {item.kind === 'assistant' && item.streaming && <View style={consoleStyles.liveLine} />}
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
          ) : <Text key={index} selectable accessibilityLabel={strings.assistantMessage(block.text)}
            style={consoleStyles.prose}>{block.text}</Text>)}
          {item.streaming && <Text accessibilityLiveRegion="polite" style={consoleStyles.meta}>{strings.streaming}</Text>}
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

const consoleStyles = StyleSheet.create({
  screen: { width: '100%', maxWidth: 974, alignSelf: 'center', backgroundColor: colors.window },
  header: { backgroundColor: colors.window },
  headerRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingTop: 4, gap: 4 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  workspaceChip: { minWidth: 48, height: 40, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4,
    paddingHorizontal: 5, borderRadius: 12, backgroundColor: colors.raised,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.glassBorder },
  tabStrip: { flex: 1, minWidth: 0 },
  tabs: { gap: 6, padding: 2, alignItems: 'center' },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 7, minWidth: 44, height: 40, maxWidth: 104,
    paddingHorizontal: 8, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: 'transparent' },
  tabTitle: { flexShrink: 1, color: colors.muted, ...font.regular, fontSize: 12.5 },
  selectedTitle: { color: colors.fg, fontSize: 12.5, ...font.semibold },
  selectedTab: { backgroundColor: colors.popover, borderColor: colors.glassBorder,
    boxShadow: '0px 2px 8px rgba(0,0,0,0.35)' },
  fade: { position: 'absolute', right: 0, top: 0, bottom: 0 },
  add: { opacity: 0.45 },
  subbar: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.glassBorder },
  stateSummary: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  stateText: { color: colors.accent, ...font.regular, fontSize: typeSize.caption, flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: 4, flexShrink: 0 },
  flex: { flex: 1, minWidth: 0 },
  selectedRow: { backgroundColor: colors.raised, borderRadius: radii.card },
  columns: { flex: 1, minHeight: 0, flexDirection: 'row' },
  wideColumns: { gap: spacing.sm, padding: spacing.md },
  conversation: { flex: 1, minWidth: 0, maxWidth: 640, gap: spacing.sm },
  transcript: { flex: 1, minHeight: 0 },
  transcriptContent: { paddingTop: 8, paddingBottom: 16, paddingLeft: 16, paddingRight: 20, gap: 14 },
  rail: { position: 'absolute', top: 8, bottom: 16, right: 4, width: 10 },
  railMark: { position: 'absolute', alignSelf: 'center', width: 6, height: 2, borderRadius: 2, backgroundColor: colors.border },
  currentMark: { width: 10, height: 3, backgroundColor: colors.accent, zIndex: 1 },
  side: { width: '34%', maxWidth: 290, minWidth: 0 },
  sideContent: { gap: spacing.lg, padding: spacing.lg },
  sideSection: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingBottom: spacing.lg, gap: spacing.sm },
  sessionGroup: { gap: spacing.xs },
  sessionRow: {
    minWidth: 44, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md,
    backgroundColor: colors.surface, borderRadius: radii.well,
  },
  utility: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end',
    gap: spacing.sm, paddingHorizontal: 12 },
  composer: { padding: 12, marginHorizontal: 12, marginBottom: 12, gap: spacing.xs, borderRadius: 20,
    backgroundColor: colors.popover, boxShadow: '0px 12px 34px rgba(0,0,0,0.45)' },
  input: { ...styles.input, backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 4, paddingVertical: 2,
    ...font.regular, fontSize: 15 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.xs },
  prose: { color: colors.fg, ...font.regular, fontSize: 14, lineHeight: 21 },
  userBubble: {
    alignSelf: 'flex-end', maxWidth: '86%', paddingVertical: 10, paddingHorizontal: 14,
    backgroundColor: colors.raised, borderTopLeftRadius: 16, borderTopRightRadius: 16,
    borderBottomRightRadius: 6, borderBottomLeftRadius: 16,
  },
  assistant: { paddingLeft: 12 },
  liveLine: { position: 'absolute', left: 0, top: 4, bottom: 4, width: 2, borderRadius: 2, backgroundColor: '#f7768e' },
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
});
