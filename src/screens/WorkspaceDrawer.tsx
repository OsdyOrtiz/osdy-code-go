import { SvgXml } from 'react-native-svg';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RemoteError, type Connection, type ConnectionStatus } from '../connection';
import type { Route } from '../host';
import type { Terminal, Workspace, WorkspaceGroup } from '../protocol';
import type { NewSessionState, OpenAgent } from './DesktopScreen';
import { strings } from '../strings';
import { AnimatedBanner, AnimatedLogo } from '../ui/Brand';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { workspaceBadge } from './workspaceBadge';
import { WorkspaceGroupActions, type GroupActionTarget } from './WorkspaceGroupActions';
import { useWorkspaceGroups } from './useWorkspaceGroups';
import { timing } from '../ui/brand/motion';
import { Touch } from '../ui/Touch';
import { colors, font, radii, spacing, themed, themedStyles } from '../ui/theme';
import { ComposerSheet, inputColors, textStyles } from '../features/composer/parts';
import { authenticateBiometrics } from './biometrics';

export type DrawerOpener = { onOpenDrawer?: () => void };
export type OpenTerminal = Pick<Terminal, 'id' | 'title'>;
export type TerminalNavigation = {
  onOpen: (terminal: OpenTerminal, generation: number) => void;
  onUnsupported: (connection: Connection, generation: number) => void;
};

function isTerminalEntry(value: unknown): value is OpenTerminal & Pick<Terminal, 'cwd'> {
  if (!value || typeof value !== 'object') return false;
  const { id, title, cwd } = value as Partial<Terminal>;
  return typeof id === 'string' && id.length > 0 && typeof title === 'string' && typeof cwd === 'string';
}

type Props = {
  name: string;
  status: ConnectionStatus;
  route: Route;
  workspaces?: Workspace[];
  workspaceGroups?: { groups: WorkspaceGroup[]; connection: Connection; generation: number };
  /** This phone's fold choice by group ID; the desktop's `collapsed` applies until the user chooses. */
  folds?: Record<string, boolean>;
  onFold?: (groupId: string, folded: boolean) => void;
  currentWorkspaceId?: string;
  activeAgentId?: string;
  activeTabId?: string;
  loadFailed: boolean;
  reducedMotion: boolean;
  starting: Record<string, boolean>;
  startErrors: Partial<Record<string, 'tabGone' | 'tabNotReady' | 'startFailed'>>;
  onClose: () => void;
  onDesktops: () => void;
  onSelectWorkspace: (id: string) => void;
  onStartTab: (tabId: string) => void;
  onOpen: (agent: OpenAgent) => void;
  newSession?: NewSessionState;
  /** Resolves with the new agent once the desktop opened it. */
  onNewSession: (workspaceId: string) => Promise<OpenAgent | undefined>;
  terminals?: TerminalNavigation & { connection: Connection };
  /** Resolves with the message to show under the session, or nothing once closed. */
  onCloseSession: (tabId: string) => Promise<string | undefined>;
  /** A column beside the chat (unfolded phone): no scrim or slide, and opening an agent keeps it open. */
  docked?: boolean;
};

/** `close_session` for a tab; the closed tab leaves the inventory in the next `agents_changed`. */
export async function closeSession(connection: Connection, generation: number, tabId: string): Promise<string | undefined> {
  try {
    await connection.request('close_session', { tabId }, { generation });
  } catch (error) {
    const code = error instanceof RemoteError ? error.code : undefined;
    if (code === 'disconnected' || generation !== connection.generation) return;
    // The desktop's own message, in its language: unsaved edits or a tab already gone.
    if (code === 'not_ready' || code === 'not_found') return (error as RemoteError).message;
    return code === 'unknown_method' ? strings.closeSessionOutdated : strings.closeSessionFailed;
  }
}

const width = 318;
const memberBorder = 2;
/** Width of the drawer docked beside the chat on an unfolded phone. */
export const dockedDrawerWidth = 300;
const avatarColors = themed(() => [colors.wordmarkOsdy, colors.accent, colors.amber, colors.ok]);

/** Both drawers stay mounted until their native slide and scrim fade are done. */
export function useOverlayTransition(offset: number, onClose: () => void, reducedMotion: boolean) {
  const [progress] = useState(() => new Animated.Value(0));
  const [closing, setClosing] = useState(false);
  // Undefined while open, a callback while exiting, null once completed.
  const pendingClose = useRef<(() => void) | null>(undefined);
  const requestClose = useCallback((afterClose?: () => void) => {
    if (pendingClose.current !== undefined) return;
    const finish = () => {
      pendingClose.current = null;
      onClose();
      afterClose?.();
    };
    if (reducedMotion) finish();
    else {
      pendingClose.current = finish;
      setClosing(true);
    }
  }, [onClose, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) {
      if (closing) pendingClose.current?.();
      else progress.setValue(0);
      return;
    }
    const animation = timing(progress, closing ? 0 : 1, 300, 0, Easing.out(Easing.cubic));
    animation.start(({ finished }) => {
      if (closing && finished) pendingClose.current?.();
    });
    return () => animation.stop();
  }, [closing, progress, reducedMotion]);

  useEffect(() => {
    let subscription: ReturnType<typeof BackHandler.addEventListener> | undefined;
    let active = true;
    // App replaces its listener when the drawer opens; register after its effects so the overlay gets Back first.
    void Promise.resolve().then(() => {
      if (active) subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        requestClose();
        return true;
      });
    });
    return () => { active = false; subscription?.remove(); };
  }, [requestClose]);

  return {
    closing,
    requestClose,
    hasCloseStarted: () => pendingClose.current !== undefined,
    opacity: reducedMotion ? 1 : progress,
    translateX: reducedMotion ? 0 : progress.interpolate({ inputRange: [0, 1], outputRange: [offset, 0] }),
  };
}

export function WorkspaceDrawer({ name, status, route, workspaces, workspaceGroups, folds, onFold, currentWorkspaceId, activeAgentId, activeTabId,
  loadFailed, reducedMotion, starting, startErrors, onClose, onDesktops, onSelectWorkspace, onStartTab, onOpen,
  newSession, onNewSession, onCloseSession, terminals, docked = false }: Props) {
  const [query, setQuery] = useState('');
  const [groupAction, setGroupAction] = useState<{
    target: GroupActionTarget; start?: 'create'; connection: Connection; generation: number;
  }>();
  const [addWorkspaceId, setAddWorkspaceId] = useState<string>();
  // Keep session and terminal row IDs separate even if the desktop reuses an ID.
  const [confirmClose, setConfirmClose] = useState<string>();
  const [closingRows, setClosingRows] = useState<Record<string, boolean>>({});
  const [closeErrors, setCloseErrors] = useState<Record<string, string | undefined>>({});
  const closeRow = (key: string, request: () => Promise<string | undefined>) => {
    setConfirmClose(undefined);
    setClosingRows((previous) => ({ ...previous, [key]: true }));
    setCloseErrors((previous) => ({ ...previous, [key]: undefined }));
    void request().then((problem) => {
      setClosingRows((previous) => ({ ...previous, [key]: false }));
      setCloseErrors((previous) => ({ ...previous, [key]: problem }));
    });
  };
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const { closing, requestClose, hasCloseStarted, opacity, translateX } = useOverlayTransition(-width, onClose, reducedMotion || docked);
  // Docked, opening another agent or session keeps the drawer beside the chat.
  const navigate = (open: () => void) => docked ? open() : requestClose(open);
  const { bottom } = useSafeAreaInsets();
  const connected = status === 'connected';
  const [terminalProblem, setTerminalProblem] = useState<{
    workspaceId: string; kind: 'enroll' | 'authenticationFailed' | 'openFailed' | 'desktopTooOld';
  }>();
  const [terminalBusy, setTerminalBusy] = useState(false);
  const terminalPending = useRef(false);
  const terminalContext = useRef<Connection>(undefined);
  const terminalConnection = terminals?.connection;
  const terminalGeneration = terminalConnection?.generation;
  useLayoutEffect(() => {
    terminalContext.current = connected && !closing ? terminalConnection : undefined;
    if (!terminalContext.current) setTerminalBusy(false);
    return () => { terminalContext.current = undefined; };
  }, [closing, connected, terminalConnection]);

  async function closeTerminal(terminalId: string): Promise<string | undefined> {
    if (!terminalConnection || terminalGeneration === undefined || hasCloseStarted()) return;
    try {
      // The next agents_changed removes the row; the reply does not update the inventory.
      await terminalConnection.request('term_close', { terminalId }, { generation: terminalGeneration });
    } catch (error) {
      if (terminalGeneration !== terminalConnection.generation ||
        (error instanceof RemoteError && error.code === 'disconnected')) return;
      return strings.terminal.closeFailed;
    }
  }

  async function enterTerminal(workspaceId: string, existing?: OpenTerminal) {
    if (!terminals || terminalPending.current) return;
    const { connection, onOpen: open, onUnsupported } = terminals;
    const generation = connection.generation;
    const isActive = () => !hasCloseStarted() && terminalContext.current === connection &&
      connection.generation === generation;
    if (!isActive()) return;
    terminalPending.current = true;
    setTerminalBusy(true);
    setTerminalProblem(undefined);
    try {
      const authentication = await authenticateBiometrics(strings.terminal.authenticate, isActive);
      if (!isActive()) return;
      if (authentication !== 'approved') {
        setTerminalProblem({ workspaceId, kind: authentication === 'enroll' ? 'enroll' : 'authenticationFailed' });
        return;
      }
      let next = existing;
      if (!next) {
        // The WebView applies its fitted size on attach.
        const result = await connection.request('term_open', { workspaceId, cols: 48, rows: 30 }, { generation });
        if (!isActive()) return;
        if (!isTerminalEntry(result?.terminal)) throw new RemoteError('bad_response');
        next = result.terminal;
      }
      const { id, title } = next;
      navigate(() => open({ id, title }, generation));
    } catch (error) {
      const code = error instanceof RemoteError ? error.code : undefined;
      if (isActive() && code !== 'disconnected') {
        setTerminalProblem({ workspaceId, kind: code === 'unknown_method' ? 'desktopTooOld' : 'openFailed' });
      }
      if (code === 'unknown_method') onUnsupported(connection, generation);
    } finally {
      terminalPending.current = false;
      if (terminalContext.current) setTerminalBusy(false);
    }
  }

  const term = query.trim().toLocaleLowerCase();
  const visible = (workspaces ?? []).flatMap((workspace, index) => {
    const tabs = term ? workspace.tabs.filter(({ title }) => title.toLocaleLowerCase().includes(term)) : workspace.tabs;
    return !term || tabs.length ? [{ workspace, index, tabs }] : [];
  });

  const groups = workspaceGroups?.groups;
  const groupCopy = strings.workspaceGroups;
  const sections = groups && new Map(groups.map(({ id }) => [id, [] as typeof visible]));
  const ungrouped = sections ? visible.filter((row) => {
    const members = row.workspace.group === undefined ? undefined : sections.get(row.workspace.group);
    if (!members) return true;
    members.push(row);
    return false;
  }) : visible;
  // Dragging needs every target in the same scroll content, so groups render as flat rows, not nested sections.
  // Disconnected or on a legacy inventory the hook gets nothing, which also drops an earlier drag error.
  const grouping = useWorkspaceGroups(connected ? workspaceGroups : undefined);
  const organized = connected && !!groups && !term;
  const current = workspaces?.find(({ id }) => id === currentWorkspaceId);
  const dragged = workspaces?.find(({ id }) => id === grouping.dragging);
  const openGroups = (target: GroupActionTarget, start?: 'create') => {
    if (!workspaceGroups || hasCloseStarted() || workspaceGroups.connection.generation !== workspaceGroups.generation) return;
    setGroupAction({ target, start, connection: workspaceGroups.connection, generation: workspaceGroups.generation });
  };
  const renderWorkspace = ({ workspace, index, tabs }: (typeof visible)[number]) => {
    const badge = workspaceBadge(workspace.badge);
    const open = !!term || (expanded[workspace.id] ?? workspace.id === currentWorkspaceId);
    const mine = newSession?.from === 'drawer' && newSession.workspaceId === workspace.id;
    const pendingHere = mine && !!newSession?.pending;
    const sessionProblem = mine ? newSession?.problem : undefined;
    const zone = 'workspace-' + workspace.id;
    const member = workspace.group !== undefined && !!sections?.has(workspace.group);
    return (
      <View key={workspace.id} {...(organized && grouping.zone(zone, { workspace }))}
        style={[member && styles.member, grouping.hover === zone && styles.drop]}>
        <View style={styles.group}>
          {organized && <View {...grouping.grip(workspace, member ? memberBorder : 0)} style={styles.grip}>
            <View pointerEvents="none"><Icon name="menu" size={16}
              color={grouping.dragging === workspace.id ? colors.wordmarkOsdy : colors.muted} /></View>
          </View>}
          <Touch accessibilityRole="button" accessibilityState={{ expanded: open }}
            style={styles.workspace} onPress={() => {
              setExpanded((previous) => ({ ...previous, [workspace.id]: !open }));
              if (!open) onSelectWorkspace(workspace.id);
            }}>
            <View style={[styles.avatar, { backgroundColor: badge.color ?? avatarColors[index % avatarColors.length] }]}>
              {badge.xml ? <SvgXml xml={badge.xml} width={16} height={16} color={colors.onAccent} /> :
                <Text style={styles.avatarLetter}>{Array.from(workspace.name.trim())[0]?.toUpperCase()}</Text>}
            </View>
            <Text numberOfLines={1} style={[styles.title, styles.flex]}>{workspace.name}</Text>
            <Text style={styles.count}>{workspace.tabs.length}</Text>
            <Icon name={open ? 'down' : 'right'} size={14} color={colors.faint} />
          </Touch>
          {groups !== undefined && <GroupMenuButton label={groupCopy.workspaceActions(workspace.name)}
            onPress={() => openGroups({ kind: 'workspace', workspace })} />}
          <Touch disabled={!!newSession?.pending} accessibilityRole="button"
            accessibilityState={{ disabled: !!newSession?.pending, busy: pendingHere }}
            accessibilityLabel={strings.newSession} style={[styles.add, newSession?.pending && styles.addPending]}
            onPress={() => setAddWorkspaceId(workspace.id)}>
            <Icon name="plus" size={16} color={colors.muted} />
          </Touch>
        </View>
        {pendingHere && <Text accessibilityLiveRegion="polite" style={styles.notice}>{strings.newSessionOpening}</Text>}
        {sessionProblem && <Text accessibilityLiveRegion="polite" style={styles.notice}>
          {strings[sessionProblem]}
        </Text>}
        {terminalProblem?.workspaceId === workspace.id && (terminalProblem.kind !== 'desktopTooOld' || !terminals) &&
          <Text accessibilityLiveRegion="polite" style={styles.notice}>
            {strings.terminal[terminalProblem.kind]}
          </Text>}
        {open && tabs.map((tab) => {
          const currentAgent = tab.agents.find(({ id }) => id === activeAgentId);
          const next = currentAgent ?? tab.agents[0];
          const selected = !!currentAgent || activeTabId === tab.id || (!activeAgentId && !activeTabId &&
            workspace.id === currentWorkspaceId && workspace.tabs[0]?.id === tab.id);
          const waiting = tab.agents.some(({ light }) => light === 'needs_you');
          const live = tab.agents.some(({ light }) => light === 'working' || light === 'subagents' || light === 'jobs');
          const busy = !!starting[tab.id];
          const disabled = busy || (tab.started && !next);
          const error = startErrors[tab.id];
          const action = busy ? strings.startingTab : strings.startTab;
          const tabKey = `tab:${tab.id}`;
          const closingTab = !!closingRows[tabKey];
          const closeError = closeErrors[tabKey];
          return (
            <View key={tab.id}>
              <View style={styles.tabRow}>
                <Touch accessibilityRole="button" accessibilityLabel={tab.started ? tab.title : `${tab.title} · ${action}`}
                  accessibilityState={{ selected, disabled }} disabled={disabled}
                  style={[styles.tab, styles.flex, selected && styles.selectedTab]} onPress={() => {
                    if (!tab.started) {
                      onSelectWorkspace(workspace.id);
                      onStartTab(tab.id);
                    } else if (next) navigate(() => {
                      onSelectWorkspace(workspace.id);
                      onOpen({ id: next.id, title: next.title });
                    });
                  }}>
                  {selected && <View style={styles.stripe} />}
                  {waiting || live ? <View style={[styles.dot, { backgroundColor: waiting ? colors.warn : colors.wordmarkOsdy }]} /> :
                    <Icon name="paw" size={15} color={colors.faint} />}
                  <Text numberOfLines={1} style={[styles.tabTitle, selected && styles.selectedText]}>{tab.title}</Text>
                  {!tab.started && <Text style={styles.start}>{action}</Text>}
                </Touch>
                <CloseRowButton label={strings.closeSession(tab.title)} busy={closingTab}
                  onPress={() => setConfirmClose(tabKey)} />
              </View>
              {confirmClose === tabKey && !closingTab &&
                <CloseConfirmation question={strings.closeSessionQuestion}
                  warning={live || tab.agents.some(({ running }) => running) ? strings.closeSessionRunning : undefined}
                  onCancel={() => setConfirmClose(undefined)} onConfirm={() => closeRow(tabKey, () => onCloseSession(tab.id))} />}
              {closeError && <Text accessibilityLiveRegion="polite" style={styles.error}>{closeError}</Text>}
              {tab.started && tab.agents.length > 1 && tab.agents.map((item) => {
                const current = item.id === activeAgentId;
                const itemLive = item.light === 'working' || item.light === 'subagents' || item.light === 'jobs';
                return (
                  <Touch key={item.id} accessibilityRole="button" accessibilityLabel={item.title}
                    accessibilityState={{ selected: current }} style={[styles.tab, styles.agentRow, current && styles.selectedTab]}
                    onPress={() => navigate(() => {
                      onSelectWorkspace(workspace.id);
                      onOpen({ id: item.id, title: item.title });
                    })}>
                    {item.light === 'needs_you' || itemLive ?
                      <View style={[styles.dot, { backgroundColor: item.light === 'needs_you' ? colors.warn : colors.wordmarkOsdy }]} /> :
                      <Icon name="paw" size={13} color={colors.faint} />}
                    <Text numberOfLines={1} style={[styles.tabTitle, current && styles.selectedText]}>{item.title}</Text>
                  </Touch>
                );
              })}
              {terminals && Array.isArray(tab.terminals) && tab.terminals.filter(isTerminalEntry).map((terminal) => {
                const terminalKey = `terminal:${terminal.id}`;
                const closingTerminal = !!closingRows[terminalKey];
                const disabled = terminalBusy || closingTerminal;
                return (
                  <View key={terminal.id}>
                    <View style={styles.tabRow}>
                      <Touch accessibilityRole="button" accessibilityLabel={terminal.title}
                        accessibilityState={{ disabled }} disabled={disabled}
                        style={[styles.tab, styles.terminalRow, styles.flex]} onPress={() => void enterTerminal(workspace.id, terminal)}>
                        <Text style={styles.terminalGlyph}>{'›_'}</Text>
                        <View style={styles.flex}>
                          <Text numberOfLines={1} style={styles.title}>{terminal.title}</Text>
                          <Text numberOfLines={1} style={styles.meta}>{terminal.cwd}</Text>
                        </View>
                      </Touch>
                      <CloseRowButton label={strings.terminal.close(terminal.title)} busy={closingTerminal}
                        disabled={terminalBusy} onPress={() => setConfirmClose(terminalKey)} />
                    </View>
                    {confirmClose === terminalKey && !disabled &&
                      <CloseConfirmation question={strings.terminal.closeQuestion} onCancel={() => setConfirmClose(undefined)}
                        onConfirm={() => closeRow(terminalKey, () => closeTerminal(terminal.id))} />}
                    {closeErrors[terminalKey] && <Text accessibilityLiveRegion="polite" style={styles.error}>
                      {closeErrors[terminalKey]}
                    </Text>}
                  </View>
                );
              })}
              {error && <Text accessibilityLiveRegion="polite" style={styles.error}>{strings[error]}</Text>}
            </View>
          );
        })}
      </View>
    );
  };

  const panel = (
    <>
      <View style={styles.header}>
        <AnimatedLogo size={44} />
        <AnimatedBanner width={124} heading />
        {docked && <Touch accessibilityRole="button" accessibilityLabel={strings.closeDrawer}
          onPress={() => requestClose()} style={styles.close}>
          <Icon name="left" size={18} color={colors.muted} />
        </Touch>}
      </View>
      <Touch accessibilityRole="button" onPress={() => requestClose(onDesktops)} style={styles.desktop}>
        <Icon name="monitor" size={18} color={colors.wordmarkOsdy} />
        <View style={styles.flex}>
          <Text numberOfLines={1} style={styles.title}>{name}</Text>
          <Text style={styles.meta}>{connected ? strings.connectedBy[route] : strings.status[status]}</Text>
        </View>
        <Icon name="right" size={14} color={colors.faint} />
      </Touch>
      <View style={styles.search}>
        <Icon name="search" size={16} color={colors.faint} />
        <TextInput accessibilityLabel={strings.searchTabs} placeholder={strings.searchTabs} placeholderTextColor={colors.faint}
          value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} style={styles.input} {...inputColors()} />
      </View>
      {organized && current && (
        <Touch accessibilityRole="button" accessibilityLabel={groupCopy.defaultName} disabled={grouping.busy}
          accessibilityState={{ disabled: grouping.busy }} style={styles.shortcut}
          onPress={() => openGroups({ kind: 'workspace', workspace: current }, 'create')}>
          <Icon name={grouping.hover === 'ungroup' ? 'left' : 'plus'} size={18} color={colors.wordmarkOsdy} />
          {/* While a grip is pulled left this names the drop, since the ungroup zone may be scrolled away. */}
          <Text numberOfLines={1} style={[styles.title, styles.flex]}>{grouping.hover === 'ungroup' && dragged
            ? `${groupCopy.ungroup} · ${dragged.name}` : `${groupCopy.defaultName} · ${current.name}`}</Text>
        </Touch>
      )}
      {grouping.failed && <Text accessibilityLiveRegion="polite" style={styles.error}>{groupCopy.failed}</Text>}
      <ScrollView scrollEnabled={!grouping.dragging} contentContainerStyle={[styles.list, { paddingBottom: bottom }]} keyboardShouldPersistTaps="handled">
        {connected && ((!workspaces?.length && !groups?.length) || (!!term && !visible.length)) && (
          <Text accessibilityLiveRegion="polite" style={styles.meta}>{loadFailed ? strings.workspacesFailed :
            !workspaces ? strings.workspacesLoading : !workspaces.length && !groups?.length ? strings.workspacesEmpty :
              strings.noMatchingTabs}</Text>
        )}
        {organized && workspaces?.some(({ group }) => group !== undefined && sections?.has(group)) &&
          <View {...grouping.zone('ungroup', { groupId: null })}
            style={[styles.ungroup, grouping.hover === 'ungroup' && styles.drop]}>
            <Icon name="left" size={16} color={colors.muted} />
            <Text style={styles.meta}>{groupCopy.ungroup}</Text>
          </View>}
        {connected && groups?.flatMap((group) => {
          const members = sections?.get(group.id) ?? [];
          const open = !!term || !(folds?.[group.id] ?? group.collapsed);
          return [
            <WorkspaceGroupHeader key={'group:' + group.id} group={group} count={members.length} open={open}
              searching={!!term} zone={organized ? grouping.zone('group-' + group.id, { groupId: group.id }) : undefined}
              drop={grouping.hover === 'group-' + group.id} onFold={() => onFold?.(group.id, open)}
              onActions={() => openGroups({ kind: 'group', group })} />,
            ...(open ? members.map(renderWorkspace) : []),
          ];
        })}
        {connected && ungrouped.map(renderWorkspace)}
      </ScrollView>
      {connected && !closing && workspaceGroups && groupAction?.connection === workspaceGroups.connection &&
        groupAction.generation === workspaceGroups.generation &&
        <WorkspaceGroupActions target={groupAction.target} start={groupAction.start} {...workspaceGroups} onClose={() => setGroupAction(undefined)} />}
      {connected && !closing && addWorkspaceId !== undefined &&
        <ComposerSheet centered title={strings.newSession} onClose={() => setAddWorkspaceId(undefined)}>
          <Touch accessibilityRole="button" accessibilityLabel={strings.workspaceAdd.agent}
            style={({ pressed }) => [styles.addChoice, pressed && styles.choicePressed]} onPress={() => {
              setAddWorkspaceId(undefined);
              void onNewSession(addWorkspaceId).then((next) => {
                if (next) navigate(() => {
                  onSelectWorkspace(addWorkspaceId);
                  onOpen(next);
                });
              });
            }}>
            <Icon name="paw" size={18} color={colors.accent} />
            <Text style={textStyles.label}>{strings.workspaceAdd.agent}</Text>
          </Touch>
          {terminals && <Touch accessibilityRole="button" accessibilityLabel={strings.workspaceAdd.terminal}
            disabled={terminalBusy} accessibilityState={{ disabled: terminalBusy }}
            style={({ pressed }) => [styles.addChoice, terminalBusy ? styles.addPending : pressed && styles.choicePressed]}
            onPress={() => {
              setAddWorkspaceId(undefined);
              void enterTerminal(addWorkspaceId);
            }}>
            <Icon name="term" size={18} color={colors.accent} />
            <Text style={textStyles.label}>{strings.workspaceAdd.terminal}</Text>
          </Touch>}
        </ComposerSheet>}
    </>
  );
  if (docked) return <View testID="docked-workspace-drawer" style={styles.docked}>{panel}</View>;

  return (
    <View collapsable={false} style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Animated.View style={[styles.dim, { opacity }]}>
        <Touch accessibilityRole="button" accessibilityLabel={strings.closeDrawer}
          onPress={() => requestClose()} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View pointerEvents={closing ? 'none' : 'auto'} style={[styles.panel, { transform: [{ translateX }] }]}>
        {panel}
      </Animated.View>
    </View>
  );
}

function WorkspaceGroupHeader({ group, count, open, searching, zone, drop, onFold, onActions }: {
  group: WorkspaceGroup; count: number; open: boolean; searching: boolean; drop: boolean;
  zone?: ReturnType<ReturnType<typeof useWorkspaceGroups>['zone']>; onFold: () => void; onActions: () => void;
}) {
  const badge = workspaceBadge(group.badge);
  return (
    <View {...zone} style={[styles.groupHeader, drop && styles.drop]}>
      <Touch accessibilityRole="button" accessibilityLabel={group.name} accessibilityState={{ expanded: open, disabled: searching }}
        disabled={searching} style={styles.workspace} onPress={onFold}>
        <View style={[styles.avatar, { backgroundColor: badge.color ?? colors.raised }]}>
          {badge.xml ? <SvgXml xml={badge.xml} width={16} height={16} color={badge.color ? colors.onAccent : colors.fg} /> :
            <Icon name="folder" size={16} color={badge.color ? colors.onAccent : colors.muted} />}
        </View>
        <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, styles.flex]}>{group.name}</Text>
        <Text style={styles.count}>{count}</Text>
        <Icon name={open ? 'down' : 'right'} size={14} color={colors.faint} />
      </Touch>
      <GroupMenuButton label={strings.workspaceGroups.groupActions(group.name)} onPress={onActions} />
    </View>
  );
}

function GroupMenuButton({ label, onPress }: { label: string; onPress: () => void }) {
  return <Touch accessibilityRole="button" accessibilityLabel={label} style={styles.add} onPress={onPress}>
    <Icon name="dots" size={16} color={colors.muted} />
  </Touch>;
}

function CloseRowButton({ label, busy, disabled = false, onPress }: {
  label: string; busy: boolean; disabled?: boolean; onPress: () => void;
}) {
  return (
    <Touch accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }} disabled={disabled || busy}
      style={[styles.closeTab, (disabled || busy) && styles.addPending]} onPress={onPress}>
      <Text style={styles.closeGlyph}>×</Text>
    </Touch>
  );
}

function CloseConfirmation({ question, warning, onCancel, onConfirm }: {
  question: string; warning?: string; onCancel: () => void; onConfirm: () => void;
}) {
  return (
    <View style={styles.confirm}>
      <Text accessibilityLiveRegion="polite" style={styles.meta}>{question}</Text>
      {warning && <Text style={styles.warning}>{warning}</Text>}
      <View style={styles.confirmActions}>
        <Button title={strings.cancel} variant="ghost" onPress={onCancel} />
        <Button title={strings.closeSessionConfirm} variant="primary" onPress={onConfirm} />
      </View>
    </View>
  );
}

const styles = themedStyles(() => ({
  dim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8,6,20,.62)' },
  panel: { width, maxWidth: '92%', height: '100%', backgroundColor: colors.panel, borderRightWidth: 1,
    borderColor: colors.glassBorder, elevation: 16 },
  docked: { width: dockedDrawerWidth, height: '100%', backgroundColor: colors.panel, borderRightWidth: 1,
    borderColor: colors.glassBorder },
  close: { width: 44, height: 44, marginLeft: 'auto', alignItems: 'center', justifyContent: 'center' },
  header: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 14, gap: 10, flexDirection: 'row', alignItems: 'center' },
  desktop: { marginHorizontal: 12, marginBottom: 10, paddingHorizontal: 12, paddingVertical: 10, gap: 10,
    flexDirection: 'row', alignItems: 'center', borderRadius: 12, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border },
  flex: { flex: 1, minWidth: 0 },
  title: { color: colors.fg, fontSize: 13.5, ...font.semibold },
  meta: { color: colors.muted, ...font.regular, fontSize: 11.5 },
  search: { marginHorizontal: 12, marginBottom: 12, minHeight: 44, paddingHorizontal: 12, gap: 8,
    flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.well },
  input: { flex: 1, color: colors.fg, ...font.regular, fontSize: 13, paddingVertical: 6 },
  list: { paddingHorizontal: 8 },
  group: { flexDirection: 'row', alignItems: 'center' },
  groupHeader: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radii.well },
  member: { marginLeft: spacing.md, borderLeftWidth: memberBorder, borderLeftColor: colors.border },
  grip: { width: 34, height: 44, justifyContent: 'center', alignItems: 'center' },
  drop: { borderWidth: 1, borderColor: colors.wordmarkOsdy, borderRadius: radii.well },
  shortcut: { marginHorizontal: 12, marginBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 12, minHeight: 44, backgroundColor: colors.surface, borderRadius: radii.well },
  ungroup: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, minHeight: 44,
    backgroundColor: colors.surface, borderRadius: radii.well },
  workspace: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingLeft: 8 },
  avatar: { width: 26, height: 26, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  avatarLetter: { color: colors.onAccent, fontSize: 12, ...font.extrabold },
  count: { color: colors.faint, ...font.regular, fontSize: 11 },
  add: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  addPending: { opacity: 0.5 },
  addChoice: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radii.well,
    backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  choicePressed: { backgroundColor: colors.hover },
  notice: { color: colors.muted, ...font.regular, fontSize: 12, marginLeft: 34, marginBottom: 4 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, paddingLeft: 22, paddingRight: 10,
    marginLeft: 12, borderRadius: 10 },
  selectedTab: { backgroundColor: colors.raised },
  tabTitle: { flex: 1, color: colors.muted, ...font.regular, fontSize: 12.5 },
  agentRow: { marginLeft: 28, minHeight: 40 },
  terminalRow: { marginLeft: 28 },
  terminalGlyph: { color: colors.faint, ...font.mono, fontSize: 13 },
  selectedText: { color: colors.fg },
  stripe: { position: 'absolute', top: 12, bottom: 12, left: 6, width: 2, borderRadius: 2, backgroundColor: colors.accent },
  dot: { width: 8, height: 8, borderRadius: 4, marginHorizontal: 3.5 },
  start: { color: colors.accent, ...font.regular, fontSize: 11.5 },
  tabRow: { flexDirection: 'row', alignItems: 'center' },
  closeTab: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  closeGlyph: { color: colors.faint, ...font.regular, fontSize: 18 },
  confirm: { marginLeft: 34, marginRight: 8, marginVertical: 4, padding: 10, gap: 6, borderRadius: 10,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  warning: { color: colors.warn, ...font.semibold, fontSize: 12 },
  confirmActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  error: { color: colors.danger, ...font.regular, fontSize: 12, marginLeft: 34 },
}));
