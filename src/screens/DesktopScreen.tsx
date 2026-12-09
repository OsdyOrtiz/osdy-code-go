import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RemoteError, type Connection, type ConnectionStatus } from '../connection';
import type { DialogQueues } from '../dialogs';
import { AccountSettingsEntry } from '../features/account';
import type { Agent, Workspace } from '../protocol';
import { strings } from '../strings';
import { Badge, Wordmark } from '../ui/Brand';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Glass } from '../ui/Glass';
import { colors, radii, spacing, typeSize } from '../ui/theme';
import { useWideLayout } from '../ui/useWideLayout';
import { AgentLightChip, AgentScreen } from './AgentScreen';
import { isInventory, type Listen } from './remoteEvents';
import { SessionsScreen } from './SessionsScreen';
import { styles } from './styles';

type Props = {
  name: string;
  status: ConnectionStatus;
  connection: Connection;
  listen: Listen;
  dialogs: DialogQueues;
  dialogGeneration?: number;
  onDropDialog: (agentId: string, requestId: string, generation: number) => void;
  notice?: string;
  selectedAgent?: Pick<Agent, 'id' | 'title'> & { resumedGeneration?: number };
  selectedHistory?: {
    workspace: Pick<Workspace, 'id' | 'name'>;
    generation: number;
    onResume: (agent?: Pick<Agent, 'id' | 'title'>) => void;
  };
  onBack: () => void;
  onOpen: (agent: Pick<Agent, 'id' | 'title'>) => void;
  onHistory?: (workspace: Pick<Workspace, 'id' | 'name'>, generation: number) => void;
};

export function DesktopScreen({
  name, status, connection, listen, dialogs, dialogGeneration, onDropDialog, notice, selectedAgent,
  selectedHistory, onBack, onOpen, onHistory,
}: Props) {
  const [inventory, setInventory] = useState<{ generation: number; workspaces: Workspace[] }>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [starting, setStarting] = useState<Record<string, boolean>>({});
  const [startErrors, setStartErrors] = useState<Partial<Record<string, 'tabGone' | 'tabNotReady' | 'startFailed'>>>({});
  const generation = connection.generation;
  const wide = useWideLayout();
  const workspaces = inventory?.generation === generation ? inventory.workspaces : undefined;
  const agentWorkspace = selectedAgent && workspaces?.find(({ tabs }) =>
    tabs.some(({ agents }) => agents.some(({ id }) => id === selectedAgent.id)));
  const agent = selectedAgent && agentWorkspace?.tabs.flatMap(({ agents }) => agents)
    .find(({ id }) => id === selectedAgent.id);
  const seenAgent = useRef<Props['selectedAgent']>(undefined);
  useLayoutEffect(() => {
    if (agent) seenAgent.current = selectedAgent;
  }, [agent, selectedAgent]);

  useEffect(() => {
    setInventory(undefined);
    setLoadFailed(false);
    if (status !== 'connected') return;

    let active = true;
    let receivedInventory = false;
    const unlisten = listen(connection, ({ event, data }) => {
      if (generation !== connection.generation || event !== 'agents_changed' || !isInventory(data)) return;
      receivedInventory = true;
      setInventory({ generation, workspaces: data.workspaces });
      setLoadFailed(false);
    });
    void connection.request('list_agents', undefined, { generation }).then((result) => {
      if (!active || generation !== connection.generation || receivedInventory) return;
      if (isInventory(result)) setInventory({ generation, workspaces: result.workspaces });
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

  if (selectedAgent) {
    // The resume reply can precede agents_changed; subscribe can already resolve the new agent.
    const awaitingInventory = selectedAgent.resumedGeneration === generation && seenAgent.current !== selectedAgent;
    return (
      <AgentScreen
        key={selectedAgent.id} agentId={selectedAgent.id} title={agent?.title ?? selectedAgent.title}
        gone={status === 'connected' && workspaces !== undefined && !agent && !awaitingInventory}
        agent={agent} inventoryGeneration={inventory?.generation}
        desktopName={name} workspace={agentWorkspace} workspaces={workspaces} onOpen={onOpen}
        pendingDialogCount={dialogGeneration === generation ? dialogs.get(selectedAgent.id)?.length ?? 0 : 0}
        dialog={dialogs.get(selectedAgent.id)?.[0]} dialogGeneration={dialogGeneration}
        onDropDialog={(requestId, generation) => onDropDialog(selectedAgent.id, requestId, generation)}
        status={status} connection={connection} listen={listen} onBack={onBack}
      />
    );
  }

  if (selectedHistory) {
    const { workspace, generation: historyGeneration, onResume } = selectedHistory;
    const unavailable = status !== 'connected' ? strings.status[status] :
      historyGeneration !== generation ? strings.historyExpired :
      !workspaces ? strings.workspacesLoading :
      !workspaces.some(({ id }) => id === workspace.id) ? strings.workspaceGone : undefined;
    return unavailable ? (
      <ScrollView contentContainerStyle={desktopStyles.content}>
        <Glass style={desktopStyles.card}>
          <Button variant="ghost" title={strings.back} onPress={onBack} style={desktopStyles.back} />
          <Text style={styles.heading}>{strings.history}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.notice}>{unavailable}</Text>
        </Glass>
      </ScrollView>
    ) : (
      <SessionsScreen key={workspace.id} workspace={workspace} connection={connection}
        generation={historyGeneration} onBack={onBack} onResume={onResume} />
    );
  }

  return (
    <ScrollView contentContainerStyle={[desktopStyles.content, wide && desktopStyles.wide]}>
      <Glass style={desktopStyles.card}>
        <View style={desktopStyles.line}>
          <Button variant="ghost" title={strings.back} onPress={onBack} style={desktopStyles.back} />
          <Badge />
          <View style={desktopStyles.flex}>
            <Wordmark />
            <Text accessibilityRole="header" style={styles.title}>{name}</Text>
          </View>
        </View>
        {notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
        {status !== 'connected' ? <Text style={styles.text}>{strings.status[status]}</Text> :
          loadFailed ? <Text style={styles.notice}>{strings.workspacesFailed}</Text> :
          !workspaces ? <Text style={styles.text}>{strings.workspacesLoading}</Text> :
          workspaces.length === 0 ? <Text style={styles.text}>{strings.workspacesEmpty}</Text> : null}
        <AccountSettingsEntry />
      </Glass>
      {!!workspaces?.length && status === 'connected' && !loadFailed && <>
        <Glass style={desktopStyles.section}>
          <Text accessibilityRole="header" style={desktopStyles.sectionTitle}>{strings.workspaces}</Text>
        </Glass>
        <View style={[desktopStyles.grid, wide && desktopStyles.wideGrid]}>
          {workspaces.map((workspace) => (
            <Glass key={workspace.id} style={[desktopStyles.card, wide && desktopStyles.gridCard]}>
              <View style={desktopStyles.line}>
                <View accessible={false} style={desktopStyles.avatar}>
                  <Text accessible={false} style={desktopStyles.avatarText}>{Array.from(workspace.name.trim())[0]?.toUpperCase()}</Text>
                </View>
                <Text accessibilityRole="header" style={[styles.title, desktopStyles.flex]}>{workspace.name}</Text>
                {onHistory && <Button title={strings.history} variant="secondary"
                  onPress={() => onHistory({ id: workspace.id, name: workspace.name }, generation)} />}
              </View>
              {workspace.tabs.map((tab) => {
                const startError = startErrors[tab.id];
                return (
                  <View key={tab.id} style={desktopStyles.tab}>
                    <Text style={desktopStyles.meta}>{tab.title}</Text>
                    {!tab.started && (
                      <>
                        <Button
                          title={starting[tab.id] === true ? strings.startingTab : strings.startTab}
                          variant="primary" disabled={starting[tab.id] === true}
                          onPress={() => void startTab(tab.id)}
                        />
                        {startError && (
                          <Text accessibilityLiveRegion="polite" style={styles.notice}>{strings[startError]}</Text>
                        )}
                      </>
                    )}
                    {tab.agents.map((agent) => (
                      <Pressable key={agent.id} accessibilityRole="button" style={desktopStyles.agent}
                        onPress={() => onOpen({ id: agent.id, title: agent.title })}>
                        <Text style={styles.text}>{agent.title}</Text>
                        <View style={styles.badges}>
                          <AgentLightChip light={agent.light} />
                          {agent.running && <Text style={desktopStyles.meta}>{strings.running}</Text>}
                          {agent.mode && <Text style={desktopStyles.meta}>{strings.mode[agent.mode]}</Text>}
                          <Text style={desktopStyles.meta}>{strings.pendingDialogs(dialogs.get(agent.id)?.length ?? 0)}</Text>
                        </View>
                      </Pressable>
                    ))}
                  </View>
                );
              })}
            </Glass>
          ))}
        </View>
      </>}
    </ScrollView>
  );
}

const desktopStyles = StyleSheet.create({
  content: { alignSelf: 'center', width: '100%', maxWidth: 520, padding: spacing.md, gap: spacing.lg },
  wide: { maxWidth: 950 },
  grid: { gap: spacing.lg },
  wideGrid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  gridCard: { width: '48.5%' },
  section: { borderWidth: 0, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  sectionTitle: { color: colors.muted, fontSize: typeSize.caption, fontWeight: '600', textTransform: 'uppercase' },
  card: { padding: spacing.lg, gap: spacing.md, borderRadius: radii.card },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1, minWidth: 0 },
  back: { alignSelf: 'flex-start', paddingHorizontal: spacing.sm },
  avatar: {
    width: 40, height: 40, borderRadius: radii.card, backgroundColor: colors.raised,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: colors.accent, fontSize: typeSize.title, fontWeight: 'bold' },
  tab: { gap: spacing.sm },
  agent: {
    minWidth: 44, minHeight: 44, gap: spacing.xs, justifyContent: 'center', padding: spacing.md,
    backgroundColor: colors.surface, borderRadius: radii.well,
  },
  meta: { color: colors.muted, fontSize: typeSize.caption },
});
