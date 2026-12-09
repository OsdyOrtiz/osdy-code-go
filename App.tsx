import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Platform, SafeAreaView, StatusBar as NativeStatusBar, View } from 'react-native';
import { Connection, type ConnectionStatus } from './src/connection';
import { forgetDesktop, listDesktops, readToken, saveDesktop, type Desktop } from './src/desktops';
import { reduceDialogs, type DialogEvent, type DialogQueues } from './src/dialogs';
import type { Agent, Workspace } from './src/protocol';
import type { PairingQr } from './src/qr';
import { DesktopScreen } from './src/screens/DesktopScreen';
import { DesktopsScreen, type DesktopState } from './src/screens/DesktopsScreen';
import { PairingScreen } from './src/screens/PairingScreen';
import { isDialogEvent, type Listen, type RemoteFrame } from './src/screens/remoteEvents';
import { ScanScreen } from './src/screens/ScanScreen';
import { styles } from './src/screens/styles';
import { strings } from './src/strings';

type Screen =
  | { kind: 'desktops' | 'scan' }
  | { kind: 'pairing'; name: string; status: ConnectionStatus }
  | { kind: 'desktop'; id: string; notice?: string }
  | { kind: 'sessions'; workspace: Pick<Workspace, 'id' | 'name'>; generation: number }
  | { kind: 'agent'; agent: Pick<Agent, 'id' | 'title'> & { resumedGeneration?: number } };
const root: Screen = { kind: 'desktops' };
const emptyDialogs: DialogQueues = new Map();
type DeliveredDialogs = { generation: number; queue: DialogQueues };

export default function App() {
  const [stack, setStack] = useState<Screen[]>([root]);
  const screen = stack[stack.length - 1];
  const [desktops, setDesktops] = useState<Desktop[]>([]);
  const [states, setStates] = useState(new Map<string, DesktopState>());
  const [dialogs, setDialogs] = useState(new Map<Connection, DeliveredDialogs>());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const connections = useRef(new Map<string, Connection>());
  const pairing = useRef<Connection | null>(null);
  const writing = useRef(false);
  const listeners = useRef(new Set<(source: Connection, frame: RemoteFrame) => void>());

  const listen: Listen = useCallback((connection, listener) => {
    const relay = (source: Connection, frame: RemoteFrame) => {
      if (source === connection) listener(frame);
    };
    listeners.current.add(relay);
    return () => { listeners.current.delete(relay); };
  }, []);

  const updateDialogs = useCallback((
    source: Connection, event: DialogEvent | { event: 'reset' }, generation = source.generation,
  ) => {
    if (generation !== source.generation) return;
    setDialogs((current) => {
      const delivered = current.get(source);
      const previous = delivered && (event.event === 'reset' || delivered.generation === generation)
        ? delivered.queue : emptyDialogs;
      const queue = reduceDialogs(previous, event);
      if (queue === previous) return current;
      const next = new Map(current);
      if (queue.size) next.set(source, { generation, queue });
      else next.delete(source);
      return next;
    });
  }, []);

  const dispatch = useCallback((source: Connection, frame: RemoteFrame) => {
    if (isDialogEvent(frame)) updateDialogs(source, frame);
    for (const listener of listeners.current) listener(source, frame);
  }, [updateDialogs]);

  function showState(id: string, state: DesktopState) {
    setStates((current) => new Map(current).set(id, state));
  }

  useEffect(() => {
    let active = true;
    const open = connections.current;
    void (async () => {
      try {
        const saved = await listDesktops();
        if (!active) return;
        setDesktops(saved);
        await Promise.all(saved.map(async (desktop) => {
          try {
            const token = await readToken(desktop.id);
            if (!active || !token) return;
            let state: DesktopState = { status: 'connecting' };
            const connection = new Connection(desktop, { token }, {
              onStatus: (status) => {
                if (active && (status === 'connected' || status.startsWith('closed'))) {
                  updateDialogs(connection, { event: 'reset' });
                }
                state = { ...state, status };
                if (open.get(desktop.id) === connection) showState(desktop.id, state);
              },
              onEvent: (frame) => dispatch(connection, frame),
              onOpened: ({ desktop: info }) => {
                state = { ...state, info };
                if (open.get(desktop.id) === connection) showState(desktop.id, state);
              },
            });
            open.set(desktop.id, connection);
            connection.start();
          } catch {
            if (active) setMessage(strings.loadFailed);
          }
        }));
      } catch {
        if (active) setMessage(strings.loadFailed);
      } finally {
        if (active) setLoading(false);
      }
    })();

    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      for (const connection of open.values()) connection.retryNow();
      pairing.current?.retryNow();
    });
    return () => {
      active = false;
      subscription.remove();
      const all = [...open.values()];
      open.clear();
      const pending = pairing.current;
      pairing.current = null;
      pending?.close();
      for (const connection of all) connection.close();
    };
  }, [dispatch, updateDialogs]);

  function closeSaved(id: string) {
    const connection = connections.current.get(id);
    connections.current.delete(id);
    connection?.close();
    setStates((current) => {
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  }

  const back = useCallback(() => {
    if (screen.kind === 'desktops') return false;
    if (writing.current) return true;
    const connection = pairing.current;
    pairing.current = null;
    connection?.close();
    setStack((current) => current.length > 1 ? current.slice(0, -1) : current);
    return true;
  }, [screen.kind]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', back);
    return () => subscription.remove();
  }, [back]);

  function pair({ host, port, name, code }: PairingQr) {
    if (pairing.current) return;
    const device = {
      name: ('Model' in Platform.constants && typeof Platform.constants.Model === 'string'
        ? Platform.constants.Model : '') || strings.deviceFallback,
      platform: Platform.OS === 'ios' ? 'ios' as const : 'android' as const,
    };
    let state: DesktopState = { status: 'connecting' };
    let savedId: string | undefined;
    const connection = new Connection({ host, port }, { pairing: { code, device } }, {
      onStatus: (status) => {
        if (status === 'connected' || status.startsWith('closed')) updateDialogs(connection, { event: 'reset' });
        state = { ...state, status };
        if (savedId !== undefined && connections.current.get(savedId) === connection) showState(savedId, state);
        else if (pairing.current === connection) setStack([root, { kind: 'pairing', name, status }]);
      },
      onEvent: (frame) => dispatch(connection, frame),
      onOpened: ({ desktop: info }) => {
        state = { ...state, info };
        if (savedId !== undefined && connections.current.get(savedId) === connection) showState(savedId, state);
      },
      onPaired: (token, { device: { id } }) => {
        writing.current = true;
        setBusy(true);
        void (async () => {
          try {
            await saveDesktop({ id, host, port, name }, token);
            const saved = await listDesktops();
            if (pairing.current !== connection) return;
            for (const previous of connections.current.keys()) {
              if (previous === id || !saved.some((desktop) => desktop.id === previous)) closeSaved(previous);
            }
            connections.current.set(id, connection);
            savedId = id;
            showState(id, state);
            setDesktops(saved);
          } catch {
            if (pairing.current !== connection) return;
            connection.close();
            setMessage(strings.saveFailed);
          } finally {
            if (pairing.current === connection) {
              pairing.current = null;
              setStack([root]);
              setBusy(false);
            }
            writing.current = false;
          }
        })();
      },
    });
    pairing.current = connection;
    setStack([root, { kind: 'pairing', name, status: 'connecting' }]);
    connection.start();
  }

  async function forget(id: string) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setMessage(undefined);
    try {
      await forgetDesktop(id);
      closeSaved(id);
      setDesktops((saved) => saved.filter((desktop) => desktop.id !== id));
    } catch {
      setMessage(strings.forgetFailed);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const desktopRoute = stack.find((route) => route.kind === 'desktop');
  const desktop = desktopRoute && desktops.find(({ id }) => id === desktopRoute.id);
  const connection = desktop && connections.current.get(desktop.id);
  const state = desktop && states.get(desktop.id);
  const delivered = connection && dialogs.get(connection);
  const currentDialogs = delivered?.generation === connection?.generation ? delivered : undefined;

  return (
    <SafeAreaView style={styles.app}>
      <StatusBar style="light" />
      <View style={{ flex: 1, paddingTop: Platform.OS === 'android' ? NativeStatusBar.currentHeight : 0 }}>
        {screen.kind === 'scan' ? <ScanScreen onPair={pair} onCancel={back} /> :
          screen.kind === 'pairing' ? (
            <PairingScreen name={screen.name} status={screen.status} saving={busy} onCancel={back} />
          ) : desktop && connection && state ? (
            <DesktopScreen
              key={desktop.id} name={state.info?.name ?? desktop.name} status={state.status}
              connection={connection} listen={listen} onBack={back}
              dialogs={currentDialogs?.queue ?? emptyDialogs} dialogGeneration={currentDialogs?.generation}
              onDropDialog={(agentId, requestId, generation) => updateDialogs(connection, {
                event: 'dialog_closed', data: { agentId, requestId },
              }, generation)}
              notice={screen.kind === 'desktop' ? screen.notice : undefined}
              selectedAgent={screen.kind === 'agent' ? screen.agent : undefined}
              selectedHistory={screen.kind === 'sessions' ? {
                workspace: screen.workspace, generation: screen.generation,
                onResume: (agent) => setStack((current) => {
                  if (current[current.length - 1] !== screen || connection.generation !== screen.generation) return current;
                  const previous = current[current.length - 2];
                  if (previous.kind !== 'desktop') return current;
                  return agent
                    ? [...current, { kind: 'agent', agent: { ...agent, resumedGeneration: screen.generation } }]
                    : [...current.slice(0, -2), { ...previous, notice: strings.openingOnDesktop }];
                }),
              } : undefined}
              onHistory={(workspace, generation) => setStack((current) => {
                const last = current[current.length - 1];
                return last.kind === 'desktop' && last.id === desktop.id && generation === connection.generation
                  ? [...current.slice(0, -1), { kind: 'desktop', id: last.id }, { kind: 'sessions', workspace, generation }]
                  : current;
              })}
              onOpen={(agent) => setStack((current) => {
                const last = current[current.length - 1];
                return last.kind === 'desktop'
                  ? [...current.slice(0, -1), { kind: 'desktop', id: last.id }, { kind: 'agent', agent }]
                  : current;
              })}
            />
          ) : (
            <DesktopsScreen
              desktops={desktops} states={states} loading={loading} busy={busy} message={message}
              onForget={(id) => void forget(id)}
              onOpen={(id) => {
                if (writing.current || states.get(id)?.status !== 'connected') return;
                setStack((current) => current.length === 1 ? [...current, { kind: 'desktop', id }] : current);
              }}
              onPair={() => {
                if (writing.current) return;
                setMessage(undefined);
                setStack((current) => current.length === 1 ? [...current, { kind: 'scan' }] : current);
              }}
            />
          )}
      </View>
    </SafeAreaView>
  );
}
