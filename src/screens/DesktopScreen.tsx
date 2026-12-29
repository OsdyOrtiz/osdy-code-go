import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { RemoteError, type Connection, type ConnectionStatus } from '../connection';
import type { DialogQueues } from '../dialogs';
import { AccountScreen } from '../features/account';
import { feedback } from '../feedback';
import { resolveNotificationTarget, type NotificationTarget } from '../notificationRoute';
import type { Agent, Agents, DesktopInfo, Workspace } from '../protocol';
import { strings } from '../strings';
import { Button } from '../ui/Button';
import { Glass } from '../ui/Glass';
import { TabBar, type ShellTab } from '../ui/TabBar';
import { spacing } from '../ui/theme';
import { useReducedMotion } from '../ui/useReducedMotion';
import { useWideLayout } from '../ui/useWideLayout';
import { loadGroupCollapsed, loadWorkspace, saveGroupCollapsed, saveWorkspace } from '../workspaceMemory';
import { dockedAgentPanelWidth } from './AgentPanel';
import { AgentScreen } from './AgentScreen';
import { HomeScreen } from './HomeScreen';
import { isInventory, isPalData, isSessionResumed, type Listen } from './remoteEvents';
import { SessionsScreen } from './SessionsScreen';
import { styles } from './styles';
import { TerminalScreen } from './TerminalScreen';
import { closeSession, dockedDrawerWidth, WorkspaceDrawer, type DrawerOpener, type OpenTerminal, type TerminalNavigation } from './WorkspaceDrawer';

/** The chat panel docked beside the transcript on an unfolded phone; one at a time. */
export type DockedPanel = 'workspaces' | 'agent';
// Narrower than this beside a panel, the chat keeps the overlay panels.
const minChatWidth = 360;

/** `resumedGeneration`: opened from a resume or new-session reply, which can precede `agents_changed`. */
export type OpenAgent = Pick<Agent, 'id' | 'title'> & { resumedGeneration?: number };

export type NewSessionState = {
  workspaceId: string;
  from: 'drawer' | 'tabBar';
  pending: boolean;
  problem?: 'workspaceGone' | 'newSessionNotReady' | 'newSessionOutdated' | 'newSessionFailed' | 'openingOnDesktop';
};

type Props = DrawerOpener & {
  name: string;
  desktop?: DesktopInfo;
  /** Remembers the chosen workspace for this desktop. */
  desktopId?: string;
  status: ConnectionStatus;
  connection: Connection;
  listen: Listen;
  dialogs: DialogQueues;
  dialogGeneration?: number;
  onDropDialog: (agentId: string, requestId: string, generation: number) => void;
  notice?: string;
  notificationTarget?: NotificationTarget;
  onNotificationFallback?: () => void;
  selectedAgent?: OpenAgent;
  terminals?: TerminalNavigation & { selected?: OpenTerminal; unsupported: boolean };
  selectedHistory?: {
    workspace?: Pick<Workspace, 'id' | 'name'>;
    generation: number;
    onResume: (agent?: Pick<Agent, 'id' | 'title'>) => void;
  };
  drawerOpen?: boolean;
  showDesktops?: boolean;
  desktopsContent?: (tabCount?: number) => ReactNode;
  showAccount?: boolean;
  onAccount?: () => void;
  onCloseDrawer?: () => void;
  onBack: () => void;
  onDesktops?: () => void;
  onOpen: (agent: OpenAgent) => void;
  onHistory?: (workspace: Pick<Workspace, 'id' | 'name'> | undefined, generation: number) => void;
};

export function DesktopScreen({
  name, desktop, desktopId, status, connection, listen, dialogs, dialogGeneration, onDropDialog, notice, selectedAgent,
  selectedHistory, drawerOpen, showDesktops, desktopsContent, showAccount, onAccount, onOpenDrawer, onCloseDrawer,
  onBack, onOpen, onHistory, onDesktops, terminals, notificationTarget, onNotificationFallback,
}: Props) {
  const [inventory, setInventory] = useState<Agents & { generation: number }>();
  // Resolve the OS preference before mounting the overlay so it can animate from the first frame.
  const reducedMotion = useReducedMotion();
  const [loadFailed, setLoadFailed] = useState(false);
  const [foldState, setFoldState] = useState<{ desktopId?: string; values: Record<string, boolean> }>();
  const folds = foldState && foldState.desktopId === desktopId ? foldState.values : {};
  // This phone's choice per group, kept here so it survives the drawer closing; a tap made before loading wins.
  const groupIds = JSON.stringify(inventory?.groups?.map(({ id }) => id) ?? []);
  useEffect(() => {
    if (!desktopId) return;
    let active = true;
    for (const id of JSON.parse(groupIds) as string[]) {
      void loadGroupCollapsed(desktopId, id).then((saved) => {
        if (!active || saved === undefined) return;
        setFoldState((previous) => {
          const values = previous?.desktopId === desktopId ? previous.values : {};
          return id in values ? previous : { desktopId, values: { ...values, [id]: saved } };
        });
      });
    }
    return () => { active = false; };
  }, [desktopId, groupIds]);
  // The connection keeps the last `pal` event, which can come before this screen; each one renders it again.
  const [, setPalEvents] = useState(0);
  const pal = isPalData(connection.pal) ? connection.pal.pal : null;
  const [starting, setStarting] = useState<Record<string, boolean>>({});
  const [startErrors, setStartErrors] = useState<Partial<Record<string, 'tabGone' | 'tabNotReady' | 'startFailed'>>>({});
  const generation = connection.generation;
  const { workspaces, groups } = inventory?.generation === generation ? inventory : {};
  const agentWorkspace = selectedAgent && workspaces?.find(({ tabs }) =>
    tabs.some(({ agents }) => agents.some(({ id }) => id === selectedAgent.id)));
  const agent = selectedAgent && agentWorkspace?.tabs.flatMap(({ agents }) => agents)
    .find(({ id }) => id === selectedAgent.id);
  const seenAgent = useRef<Props['selectedAgent']>(undefined);
  useLayoutEffect(() => {
    if (agent) seenAgent.current = selectedAgent;
  }, [agent, selectedAgent]);

  const [workspaceId, setWorkspaceId] = useState<string>();
  const [activeTabId, setActiveTabId] = useState<string>();

  useEffect(() => {
    if (!notificationTarget || status !== 'connected' || !workspaces) return;
    const { workspace, agent } = resolveNotificationTarget(notificationTarget, workspaces);
    if (agent) openAgent({ id: agent.id, title: agent.title });
    else {
      if (workspace) selectWorkspace(workspace.id);
      onNotificationFallback?.();
    }
  });

  // A saved workspace that no longer exists falls back to the first one below.
  useEffect(() => {
    if (desktopId === undefined) return;
    let active = true;
    void loadWorkspace(desktopId).then((saved) => {
      if (active && saved !== undefined) setWorkspaceId((current) => current ?? saved);
    });
    return () => { active = false; };
  }, [desktopId]);

  // Each subscription starts without the previous one's inventory or failure.
  const subscription = { connection, generation, listen, status };
  const [subscribed, setSubscribed] = useState(subscription);
  if (subscribed.connection !== connection || subscribed.generation !== generation ||
    subscribed.listen !== listen || subscribed.status !== status) {
    setSubscribed(subscription);
    setInventory(undefined);
    setLoadFailed(false);
  }

  useEffect(() => {
    if (status !== 'connected') return;

    let active = true;
    let receivedInventory = false;
    const unlisten = listen(connection, ({ event, data }) => {
      if (generation === connection.generation && event === 'pal') setPalEvents((count) => count + 1);
      if (generation !== connection.generation || event !== 'agents_changed' || !isInventory(data)) return;
      receivedInventory = true;
      setInventory({ generation, workspaces: data.workspaces, groups: data.groups });
      setLoadFailed(false);
    });
    void connection.request('list_agents', undefined, { generation }).then((result) => {
      if (!active || generation !== connection.generation || receivedInventory) return;
      if (isInventory(result)) setInventory({ generation, workspaces: result.workspaces, groups: result.groups });
      else setLoadFailed(true);
    }, () => {
      if (active && generation === connection.generation && !receivedInventory) setLoadFailed(true);
    });
    return () => {
      active = false;
      unlisten();
    };
  }, [connection, generation, listen, status]);

  async function startTab(tabId: string) {
    if (starting[tabId]) return;
    setStarting((previous) => ({ ...previous, [tabId]: true }));
    setStartErrors((previous) => ({ ...previous, [tabId]: undefined }));
    try {
      await connection.request('start_tab', { tabId }, { generation });
      // The inventory event supplies the newly started agents.
    } catch (error) {
      const code = error instanceof RemoteError ? error.code : undefined;
      const message = code === 'not_found' ? 'tabGone' : code === 'not_ready' ? 'tabNotReady' : 'startFailed';
      if (code !== 'disconnected') setStartErrors((previous) => ({ ...previous, [tabId]: message }));
    } finally {
      setStarting((previous) => ({ ...previous, [tabId]: false }));
    }
  }

  function chooseWorkspace(id: string) {
    setWorkspaceId(id);
    if (desktopId !== undefined) void saveWorkspace(desktopId, id);
  }
  const currentWorkspace = agentWorkspace ?? workspaces?.find(({ id }) => id === workspaceId) ?? workspaces?.[0];
  const activeTab = currentWorkspace?.id === workspaceId ? activeTabId : undefined;
  const shellTab = showAccount ? 'account' : showDesktops ? 'desktops' : selectedHistory ? 'history' : 'home';
  const page = selectedAgent ? `agent:${selectedAgent.id}` : shellTab;
  // Only the chat docks its panels, and only unfolded with minChatWidth left for it.
  // Folding back below that closes the docked panel.
  const fits = { workspaces: useWideLayout(dockedDrawerWidth + minChatWidth),
    agent: useWideLayout(dockedAgentPanelWidth + minChatWidth) };
  const dockable = (panel: DockedPanel) => !!selectedAgent && fits[panel];
  const [dockedPanel, setDockedPanel] = useState<DockedPanel>();
  if (dockedPanel && !dockable(dockedPanel)) setDockedPanel(undefined);
  const toggleDock = (panel: DockedPanel) => setDockedPanel((current) => current === panel ? undefined : panel);
  const [shown, setShown] = useState({ page, from: 1 as -1 | 1 });
  if (shown.page !== page) {
    const previous = tabOrder.indexOf(shown.page as ShellTab);
    const next = tabOrder.indexOf(page as ShellTab);
    // An agent opens from the right and uses Inicio's position when choosing a menu tab.
    setShown({ page, from: next === -1 || next > Math.max(0, previous) ? 1 : -1 });
  }

  function selectWorkspace(id: string) {
    if (id !== workspaceId) {
      chooseWorkspace(id);
      setActiveTabId(undefined);
    }
  }

  // new_session answers like resume_session; its agent opens through the same path.
  const [newSession, setNewSession] = useState<NewSessionState>();
  const creating = useRef(false);
  async function createSession(workspaceId: string, from: NewSessionState['from']): Promise<OpenAgent | undefined> {
    if (creating.current) return;
    creating.current = true;
    setNewSession({ workspaceId, from, pending: true });
    try {
      const result = await connection.request('new_session', { workspaceId }, { generation });
      if (generation !== connection.generation) return;
      if (!isSessionResumed(result)) throw new RemoteError('bad_response');
      const [id] = result.agentIds;
      if (id !== undefined) feedback('created');
      setNewSession(id === undefined ? { workspaceId, from, pending: false, problem: 'openingOnDesktop' } : undefined);
      return id === undefined ? undefined : { id, title: strings.newSession, resumedGeneration: generation };
    } catch (error) {
      const code = error instanceof RemoteError ? error.code : undefined;
      setNewSession(code === 'disconnected' ? undefined : { workspaceId, from, pending: false,
        problem: code === 'not_found' ? 'workspaceGone' : code === 'not_ready' ? 'newSessionNotReady' :
          code === 'unknown_method' ? 'newSessionOutdated' : 'newSessionFailed' });
    } finally {
      creating.current = false;
    }
  }

  function openAgent(next: OpenAgent) {
    for (const group of workspaces ?? []) {
      const tab = group.tabs.find(({ agents }) => agents.some(({ id }) => id === next.id));
      if (tab) {
        if (group.id !== workspaceId) chooseWorkspace(group.id);
        setActiveTabId(tab.id);
        break;
      }
    }
    onOpen(next);
  }

  function selectTab(tab: ShellTab) {
    if (tab === shellTab) return;
    if (tab === 'account') onAccount?.();
    else if (tab === 'desktops') onDesktops?.();
    else if (tab === 'history') {
      onHistory?.(currentWorkspace && { id: currentWorkspace.id, name: currentWorkspace.name }, generation);
    } else onBack();
  }

  if (terminals?.selected) {
    const { id, title } = terminals.selected;
    return <TerminalScreen key={id} connection={connection} terminalId={id} title={title} onBack={onBack}
      onUnsupported={terminals.onUnsupported} />;
  }

  let content: ReactNode;
  if (selectedAgent) {
    // The resume reply can precede agents_changed; subscribe can already resolve the new agent.
    const awaitingInventory = selectedAgent.resumedGeneration === generation && seenAgent.current !== selectedAgent;
    content = (
      <AgentScreen
        onOpenDrawer={dockable('workspaces') ? () => toggleDock('workspaces') : onOpenDrawer}
        dockedPanel={dockedPanel} onToggleAgentPanel={dockable('agent') ? () => toggleDock('agent') : undefined}
        key={selectedAgent.id} agentId={selectedAgent.id}
        gone={status === 'connected' && workspaces !== undefined && !agent && !awaitingInventory}
        agent={agent} inventoryGeneration={inventory?.generation}
        dialog={dialogs.get(selectedAgent.id)?.[0]} dialogGeneration={dialogGeneration}
        onDropDialog={(requestId, generation) => onDropDialog(selectedAgent.id, requestId, generation)}
        status={status} connection={connection} listen={listen} pal={pal}
      />
    );
  } else if (showAccount) {
    content = <AccountScreen status={status} connection={connection} desktop={desktop} />;
  } else if (showDesktops) {
    const tabCount = status === 'connected'
      ? workspaces?.reduce((total, group) => total + group.tabs.length, 0) : undefined;
    content = desktopsContent?.(tabCount);
  } else if (selectedHistory) {
    const { workspace: selected = currentWorkspace, generation: historyGeneration, onResume } = selectedHistory;
    const workspace = workspaces?.find(({ id }) => id === selected?.id);
    const reason = status !== 'connected' ? strings.status[status] :
      historyGeneration !== generation ? strings.historyExpired :
      loadFailed ? strings.workspacesFailed : !workspaces ? strings.workspacesLoading :
      !selected ? strings.workspacesEmpty :
      !workspace ? strings.workspaceGone : undefined;
    content = reason || !workspace || !workspaces ? (
      <ScrollView contentContainerStyle={desktopStyles.content}>
        <Glass style={desktopStyles.card}>
          <Button variant="ghost" title={strings.back} onPress={() => onBack()} />
          <Text accessibilityRole="header" style={styles.heading}>{strings.history}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.notice}>{reason}</Text>
        </Glass>
      </ScrollView>
    ) : (
      <SessionsScreen key={workspace.id} workspace={workspace} workspaces={workspaces} connection={connection}
        generation={historyGeneration} onResume={onResume} />
    );
  } else {
    content = <HomeScreen name={name} status={status} workspaces={notificationTarget ? undefined : workspaces}
      workspace={currentWorkspace} loadFailed={loadFailed} notice={notice} connection={connection} listen={listen}
      dialogs={dialogs} dialogGeneration={dialogGeneration}
      onDropDialog={onDropDialog} onOpenDrawer={onOpenDrawer} onOpen={openAgent} />;
  }

  const drawerProps = {
    folds, onFold: (id: string, folded: boolean) => {
      setFoldState({ desktopId, values: { ...folds, [id]: folded } });
      if (desktopId) void saveGroupCollapsed(desktopId, id, folded);
    },
    name, status, route: connection.route, workspaces, loadFailed, reducedMotion, currentWorkspaceId: currentWorkspace?.id,
    workspaceGroups: groups === undefined ? undefined : { groups, connection, generation },
    activeAgentId: selectedAgent?.id, activeTabId: activeTab, starting, startErrors,
    onSelectWorkspace: selectWorkspace, onOpen: openAgent, onStartTab: (id: string) => void startTab(id),
    newSession, onNewSession: (id: string) => createSession(id, 'drawer'), onDesktops: () => onDesktops?.(),
    terminals: terminals && !terminals.unsupported ? { ...terminals, connection } : undefined,
    // A closed tab drops out of the next agents_changed; its open chat then shows as gone.
    onCloseSession: (tabId: string) => closeSession(connection, generation, tabId),
  };

  return (
    <View style={[desktopStyles.frame, dockedPanel === 'workspaces' && desktopStyles.row]}>
      {dockedPanel === 'workspaces' &&
        <WorkspaceDrawer {...drawerProps} docked onClose={() => setDockedPanel(undefined)} />}
      <View collapsable={false} style={desktopStyles.frame} accessibilityElementsHidden={drawerOpen}
        importantForAccessibility={drawerOpen ? 'no-hide-descendants' : 'auto'}>
        <View style={[desktopStyles.frame, desktopStyles.clip]}>
          <SlideIn key={page} from={shown.page === page ? shown.from : 1}>{content}</SlideIn>
        </View>
        {/* The chat uses the whole height; the bottom menu belongs to the shell tabs. */}
        {!selectedAgent && newSession?.from === 'tabBar' && newSession.problem &&
          <Text accessibilityLiveRegion="polite" style={[styles.error, desktopStyles.tabBarNotice]}>
            {strings[newSession.problem]}
          </Text>}
        {!selectedAgent && <TabBar active={shellTab} onSelect={selectTab} newSessionPending={newSession?.pending}
          onNewSession={status === 'connected' && currentWorkspace ? () => {
            void createSession(currentWorkspace.id, 'tabBar').then((next) => {
              if (!next) return;
              // Only Inicio's route opens an agent on top; the other menu tabs return to it first.
              if (shellTab !== 'home') onBack();
              openAgent(next);
            });
          } : undefined} />}
      </View>
      {drawerOpen && <WorkspaceDrawer {...drawerProps} onClose={() => onCloseDrawer?.()} />}
    </View>
  );
}

const tabOrder: ShellTab[] = ['home', 'history', 'desktops', 'account'];

/** Slides a newly shown page in from the side it was picked on: menu tabs to the right enter from the right. */
function SlideIn({ from, children }: { from: -1 | 1; children: ReactNode }) {
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const [progress] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    if (reduced) return;
    const animation = Animated.timing(progress, {
      toValue: 1, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [progress, reduced]);
  const style = reduced ? undefined : {
    opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }),
    transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [from * width, 0] }) }],
  };
  return <Animated.View style={[desktopStyles.frame, style]}>{children}</Animated.View>;
}

const desktopStyles = StyleSheet.create({
  frame: { flex: 1 },
  row: { flexDirection: 'row' },
  clip: { overflow: 'hidden' },
  content: { alignSelf: 'center', width: '100%', maxWidth: 520, padding: spacing.md },
  card: { padding: spacing.lg, gap: spacing.md },
  tabBarNotice: { paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
});
