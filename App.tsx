import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, SafeAreaView, StatusBar as NativeStatusBar, View } from 'react-native';
import { Connection, type ConnectionStatus } from './src/connection';
import { forgetDesktop, listDesktops, readToken, saveDesktop, type Desktop } from './src/desktops';
import type { PairingQr } from './src/qr';
import { DesktopsScreen, type DesktopState } from './src/screens/DesktopsScreen';
import { PairingScreen } from './src/screens/PairingScreen';
import { ScanScreen } from './src/screens/ScanScreen';
import { styles } from './src/screens/styles';
import { strings } from './src/strings';

type Screen = { kind: 'desktops' | 'scan' } | { kind: 'pairing'; name: string; status: ConnectionStatus };

export default function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'desktops' });
  const [desktops, setDesktops] = useState<Desktop[]>([]);
  const [states, setStates] = useState(new Map<string, DesktopState>());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const connections = useRef(new Map<string, Connection>());
  const pairing = useRef<Connection | null>(null);
  const writing = useRef(false);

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
                state = { ...state, status };
                if (open.get(desktop.id) === connection) showState(desktop.id, state);
              },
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
  }, []);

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

  function cancel() {
    if (writing.current) return;
    const connection = pairing.current;
    pairing.current = null;
    connection?.close();
    setScreen({ kind: 'desktops' });
  }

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
        state = { ...state, status };
        if (savedId !== undefined && connections.current.get(savedId) === connection) showState(savedId, state);
        else if (pairing.current === connection) setScreen({ kind: 'pairing', name, status });
      },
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
              setScreen({ kind: 'desktops' });
              setBusy(false);
            }
            writing.current = false;
          }
        })();
      },
    });
    pairing.current = connection;
    setScreen({ kind: 'pairing', name, status: 'connecting' });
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

  return (
    <SafeAreaView style={styles.app}>
      <StatusBar style="light" />
      <View style={{ flex: 1, paddingTop: Platform.OS === 'android' ? NativeStatusBar.currentHeight : 0 }}>
        {screen.kind === 'scan' ? <ScanScreen onPair={pair} onCancel={cancel} /> :
          screen.kind === 'pairing' ? (
            <PairingScreen name={screen.name} status={screen.status} saving={busy} onCancel={cancel} />
          ) : (
            <DesktopsScreen
              desktops={desktops} states={states} loading={loading} busy={busy} message={message}
              onForget={(id) => void forget(id)}
              onPair={() => {
                if (writing.current) return;
                setMessage(undefined);
                setScreen({ kind: 'scan' });
              }}
            />
          )}
      </View>
    </SafeAreaView>
  );
}
