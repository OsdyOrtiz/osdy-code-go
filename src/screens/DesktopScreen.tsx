import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, Pressable, ScrollView, Text, View } from 'react-native';
import { RemoteError, type Connection, type ConnectionStatus } from '../connection';
import type { DialogQueues } from '../dialogs';
import type { Agent, Workspace } from '../protocol';
import { strings } from '../strings';
import { AgentScreen } from './AgentScreen';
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

const lightColor: Record<Agent['light'], string> = {
  needs_you: '#ffc278',
  working: '#85c9ff',
  subagents: '#d8b8ff',
  jobs: '#9cdec4',
  idle: '#c5ccd7',
};

export function DesktopScreen({
  name, status, connection, listen, dialogs, dialogGeneration, onDropDialog, notice, selectedAgent,
  selectedHistory, onBack, onOpen, onHistory,
}: Props) {
  const [inventory, setInventory] = useState<{ generation: number; workspaces: Workspace[] }>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [starting, setStarting] = useState<Record<string, boolean>>({});
  const [startErrors, setStartErrors] = useState<Record<string, string | undefined>>({});
  const generation = connection.generation;
  const workspaces = inventory?.generation === generation ? inventory.workspaces : undefined;
  const agent = selectedAgent && workspaces?.flatMap(({ tabs }) => tabs).flatMap(({ agents }) => agents)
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
      const message = code === 'not_found' ? strings.tabGone : code === 'not_ready' ? strings.tabNotReady : strings.startFailed;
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
      <ScrollView contentContainerStyle={styles.content}>
        <Button title={strings.back} onPress={onBack} />
        <Text style={styles.heading}>{strings.history}</Text>
        <Text accessibilityLiveRegion="polite" style={styles.notice}>{unavailable}</Text>
      </ScrollView>
    ) : (
      <SessionsScreen key={workspace.id} workspace={workspace} connection={connection}
        generation={historyGeneration} onBack={onBack} onResume={onResume} />
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Button title={strings.back} onPress={onBack} />
      <Text style={styles.heading}>{name}</Text>
      {notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
      {status !== 'connected' ? <Text style={styles.text}>{strings.status[status]}</Text> :
        loadFailed ? <Text style={styles.notice}>{strings.workspacesFailed}</Text> :
        !workspaces ? <Text style={styles.text}>{strings.workspacesLoading}</Text> :
        workspaces.length === 0 ? <Text style={styles.text}>{strings.workspacesEmpty}</Text> :
        workspaces.map((workspace) => (
          <View key={workspace.id} style={styles.stack}>
            <Text accessibilityRole="header" style={styles.title}>{workspace.name}</Text>
            {onHistory && <Button title={strings.history}
              onPress={() => onHistory({ id: workspace.id, name: workspace.name }, generation)} />}
            {workspace.tabs.map((tab) => (
              <View key={tab.id} style={styles.row}>
                <Text style={styles.title}>{tab.title}</Text>
                {!tab.started && (
                  <>
                    <Button
                      title={starting[tab.id] === true ? strings.startingTab : strings.startTab}
                      disabled={starting[tab.id] === true}
                      onPress={() => void startTab(tab.id)}
                    />
                    {typeof startErrors[tab.id] === 'string' && (
                      <Text accessibilityLiveRegion="polite" style={styles.notice}>{startErrors[tab.id]}</Text>
                    )}
                  </>
                )}
                {tab.agents.map((agent) => (
                  <Pressable key={agent.id} accessibilityRole="button" style={styles.stack}
                    onPress={() => onOpen({ id: agent.id, title: agent.title })}>
                    <Text style={styles.text}>{agent.title}</Text>
                    <View style={styles.badges}>
                      <Text style={[styles.chip, { backgroundColor: lightColor[agent.light] }]}>
                        {strings.light[agent.light]}
                      </Text>
                      {agent.running && <Text style={styles.text}>{strings.running}</Text>}
                      {agent.mode && <Text style={styles.text}>{strings.mode[agent.mode]}</Text>}
                      <Text style={styles.text}>{strings.pendingDialogs(dialogs.get(agent.id)?.length ?? 0)}</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            ))}
          </View>
        ))}
    </ScrollView>
  );
}
