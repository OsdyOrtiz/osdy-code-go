import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_400Regular_Italic } from '@expo-google-fonts/inter/400Regular_Italic';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';
import { Inter_800ExtraBold_Italic } from '@expo-google-fonts/inter/800ExtraBold_Italic';
import { JetBrainsMono_400Regular } from '@expo-google-fonts/jetbrains-mono/400Regular';
import { JetBrainsMono_700Bold } from '@expo-google-fonts/jetbrains-mono/700Bold';
import { useFonts } from 'expo-font';
import type { DevicePushToken, NotificationResponse } from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, BackHandler, Platform } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { appLock, subscribeAppLock } from './src/appLock';
import { Connection, type ConnectionStatus, type Target } from './src/connection';
import {
  forgetDesktop, listDesktops, readRelay, readToken, renameDesktop, saveDesktop, saveRelayDesktop, type Desktop,
} from './src/desktops';
import { isNewDialog, reduceDialogs, type DialogEvent, type DialogQueues } from './src/dialogs';
import { AppSettingsProvider } from './src/features/account';
import { feedback } from './src/feedback';
import type { Route } from './src/host';
import { loadLanguage, saveLanguage } from './src/language';
import { notificationRoute, type NotificationTarget } from './src/notificationRoute';
import type { Agent, Terminal, Workspace } from './src/protocol';
import { forgetWithPush, pushRegistrations } from './src/push';
import type { PairingQr, RelayQr } from './src/qr';
import { createRelayEndpoint } from './src/relay';
import { DesktopScreen } from './src/screens/DesktopScreen';
import { DesktopsScreen, type DesktopState } from './src/screens/DesktopsScreen';
import { PairedScreen } from './src/screens/PairedScreen';
import { PairingScreen } from './src/screens/PairingScreen';
import { isDialogEvent, isInventory, type Listen, type RemoteFrame } from './src/screens/remoteEvents';
import { ScanScreen } from './src/screens/ScanScreen';
import { styles } from './src/screens/styles';
import { language as currentLanguage, setLanguage, strings, type Language } from './src/strings';
import { Backdrop } from './src/ui/Backdrop';
import { Intro } from './src/ui/Intro';
import { AppLock } from './src/ui/LockCover';
import { currentTheme, font, subscribeTheme } from './src/ui/theme';
import { checkForUpdate, type Update } from './src/update';

const fonts = {
  [font.regular.fontFamily]: Inter_400Regular,
  [font.medium.fontFamily]: Inter_500Medium,
  [font.semibold.fontFamily]: Inter_600SemiBold,
  [font.bold.fontFamily]: Inter_700Bold,
  [font.extrabold.fontFamily]: Inter_800ExtraBold,
  [font.italic.fontFamily]: Inter_400Regular_Italic,
  [font.extraboldItalic.fontFamily]: Inter_800ExtraBold_Italic,
  [font.mono.fontFamily]: JetBrainsMono_400Regular,
  [font.monoBold.fontFamily]: JetBrainsMono_700Bold,
};

type Screen =
  | { kind: 'desktops' | 'scan' }
  | { kind: 'pairing'; name: string; status: ConnectionStatus }
  | { kind: 'paired'; name: string; id: string; route: Route }
  | { kind: 'pairingError'; name: string; error: 'saveFailed' | Extract<ConnectionStatus, `closed:${string}`> }
  | { kind: 'desktop'; id: string; notice?: 'openingOnDesktop'; notification?: NotificationTarget }
  | { kind: 'desktopPicker' | 'account' }
  | { kind: 'sessions'; workspace?: Pick<Workspace, 'id' | 'name'>; generation: number }
  | { kind: 'agent'; agent: Pick<Agent, 'id' | 'title'> & { resumedGeneration?: number } }
  | { kind: 'terminal'; terminal: Pick<Terminal, 'id' | 'title'> };
const root: Screen = { kind: 'desktops' };
const emptyDialogs: DialogQueues = new Map();
const dialogKey = (agentId: string, requestId: string) => JSON.stringify([agentId, requestId]);

/** Where a saved desktop is reached and its token; undefined when its credentials are missing. */
async function savedAccess(desktop: Desktop) {
  if ('relayRoute' in desktop) {
    const saved = await readRelay(desktop.id);
    return saved ? { target: { relay: saved.endpoint }, token: saved.token } : undefined;
  }
  const token = await readToken(desktop.id);
  return token ? { target: desktop, token } : undefined;
}

type DeliveredDialogs = { generation: number; queue: DialogQueues };

export default function App() {
  const [fontsLoaded] = useFonts(fonts);
  const { locked } = useSyncExternalStore(subscribeAppLock, appLock);
  const [stack, setStack] = useState<Screen[]>([root]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const screen = stack[stack.length - 1];
  const underlying = screen.kind === 'terminal' ? stack[stack.length - 2] : screen;
  const [desktops, setDesktops] = useState<Desktop[]>([]);
  const [states, setStates] = useState(new Map<string, DesktopState>());
  const [terminalUnsupported, setTerminalUnsupported] = useState<ReadonlyMap<Connection, number>>();
  const [dialogs, setDialogs] = useState(new Map<Connection, DeliveredDialogs>());
  // The latest queues, read outside a state updater to decide a dialog's cue.
  const latestDialogs = useRef(dialogs);
  // Keys of requests shown before a drop and not yet replayed or closed: the desktop replays them after hello.
  const replayable = useRef(new WeakMap<Connection, Set<string>>());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<'loadFailed' | 'forgetFailed' | 'renameFailed'>();
  const [notificationsOff, setNotificationsOff] = useState(false);
  const [update, setUpdate] = useState<Update>();
  const [language, setAppLanguage] = useState<Language>(currentLanguage);
  const theme = useSyncExternalStore(subscribeTheme, currentTheme);
  const languageChosen = useRef(false);
  const updateNotificationChannel = useRef<() => Promise<unknown>>(undefined);
  const refreshPushRegistrations = useRef<() => void>(undefined);
  const connections = useRef(new Map<string, Connection>());
  const connected = useRef(new Map<Connection, number>());
  const markTerminalUnsupported = useCallback((source: Connection, generation: number) => {
    if (connected.current.get(source) !== generation) return;
    setTerminalUnsupported((current) => current?.get(source) === generation
      ? current : new Map(current).set(source, generation));
  }, []);
  const onPushConnected = useRef<(connection: Connection, generation: number) => void>(undefined);
  const forgetting = useRef<Connection>(undefined);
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
    const replayed = event.event !== 'reset' && !!replayable.current.get(source)?.delete(dialogKey(
      event.data.agentId, event.event === 'dialog_opened' ? event.data.dialog.id : event.data.requestId));
    const current = latestDialogs.current;
    const delivered = current.get(source);
    const previous = delivered && (event.event === 'reset' || delivered.generation === generation)
      ? delivered.queue : emptyDialogs;
    const queue = reduceDialogs(previous, event);
    if (queue === previous) return;
    const next = new Map(current);
    if (queue.size) next.set(source, { generation, queue });
    else next.delete(source);
    latestDialogs.current = next;
    setDialogs(next);
    // Honest limit: at first connection the replay of requests already pending cannot be told from new ones, so each cues once.
    if (event.event === 'dialog_opened' && !replayed && isNewDialog(previous, event)) {
      feedback(event.data.dialog.kind === 'confirm' ? 'approval' : 'attention');
    }
  }, []);

  const dispatch = useCallback((source: Connection, frame: RemoteFrame) => {
    if (isDialogEvent(frame)) updateDialogs(source, frame);
    // The inventory lists every pending request, so one missing from it was closed while away.
    const pending = replayable.current.get(source);
    if (pending?.size && frame.event === 'agents_changed' && isInventory(frame.data)) {
      const listed = new Set(frame.data.workspaces.flatMap(({ tabs }) => tabs.flatMap(({ agents }) =>
        agents.flatMap(({ id, dialogs }) => dialogs.map((dialog) => dialogKey(id, dialog?.id))))));
      for (const key of pending) if (!listed.has(key)) pending.delete(key);
    }
    for (const listener of listeners.current) listener(source, frame);
  }, [updateDialogs]);

  const updateConnection = useCallback((connection: Connection, status: ConnectionStatus) => {
    if (status === 'connected') {
      // Shown requests join those still awaiting replay from an earlier reconnect that dropped too soon.
      const pending = replayable.current.get(connection) ?? new Set<string>();
      for (const [agentId, queue] of latestDialogs.current.get(connection)?.queue ?? emptyDialogs) {
        for (const { id } of queue) pending.add(dialogKey(agentId, id));
      }
      replayable.current.set(connection, pending);
    }
    if (status === 'connected' || status.startsWith('closed')) updateDialogs(connection, { event: 'reset' });
    if (status === 'connected') {
      // `connected` follows a successful hello or pair; each one is a new authenticated generation.
      feedback('connected');
      const generation = connection.generation;
      connected.current.set(connection, generation);
      onPushConnected.current?.(connection, generation);
    } else {
      connected.current.delete(connection);
    }
  }, [updateDialogs]);

  const closePairing = useCallback(() => {
    const pending = pairing.current;
    pairing.current = null;
    pending?.close();
  }, []);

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
            const access = await savedAccess(desktop);
            if (!active || !access) return;
            let state: DesktopState = { status: 'connecting' };
            const connection = new Connection(access.target, { token: access.token }, {
              onStatus: (status) => {
                state = { ...state, status };
                if (open.get(desktop.id) === connection) showState(desktop.id, state);
                if (active) updateConnection(connection, status);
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
            if (active) setMessage('loadFailed');
          }
        }));
      } catch {
        if (active) setMessage('loadFailed');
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
      connected.current.clear();
      closePairing();
      for (const connection of all) connection.close();
    };
  }, [closePairing, dispatch, updateConnection]);

  useEffect(() => {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
    const authenticated = connected.current;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    // Load native modules lazily; Jest's VM cannot run dynamic import. The promise catches load errors.
    void Promise.resolve().then(() => [
      require('expo-constants') as typeof import('expo-constants'),
      require('expo-notifications') as typeof import('expo-notifications'),
    ] as const).then(([{ default: Constants }, Notifications]) => {
      if (!active) return;
      let started = false;
      let expoToken: string | undefined;
      let fetching: Promise<string | undefined> | undefined;
      let tokenListener: ReturnType<typeof Notifications.addPushTokenListener> | undefined;

      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
        }),
      });
      let handledNotificationId: string | undefined;
      function onResponse({ actionIdentifier, notification: { request } }: NotificationResponse) {
        const route = notificationRoute(request.content.data, actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER);
        // The launch lookup and the listener can both see the same tap.
        if (!route || request.identifier === handledNotificationId) return;
        handledNotificationId = request.identifier;
        Notifications.clearLastNotificationResponse();
        if (pairing.current && writing.current) return; // Let the save reach its outcome screen.
        closePairing();
        setDrawerOpen(false);
        setStack(route.kind === 'desktop' ? [root, route] : [root]);
      }
      const responseListener = Notifications.addNotificationResponseReceivedListener(onResponse);
      unsubscribe = () => {
        tokenListener?.remove();
        responseListener.remove();
        Notifications.setNotificationHandler(null);
      };
      const launchResponse = Notifications.getLastNotificationResponse();
      if (launchResponse) onResponse(launchResponse);

      function register(targets: Iterable<readonly [Connection, number]>) {
        for (const { desktop, generation, params } of pushRegistrations(targets, expoToken, currentLanguage)) {
          if (desktop === forgetting.current) continue;
          void desktop.request('register_push', params, { generation }).catch(() => {});
        }
      }

      function fetchToken(projectId: string, devicePushToken?: DevicePushToken) {
        // A rollover supersedes an older lookup. Pass the native token to Expo so the listener cannot retrigger itself.
        expoToken = undefined;
        const request = (async () => {
          if (devicePushToken && !(await Notifications.getPermissionsAsync()).granted) return;
          return (await Notifications.getExpoPushTokenAsync({ projectId, devicePushToken })).data;
        })().catch(() => undefined);
        fetching = request;
        void request.then((token) => {
          if (!active || fetching !== request) return;
          expoToken = token;
          setNotificationsOff(!token);
          register(authenticated);
        });
      }

      function onConnected(connection: Connection, generation: number) {
        register([[connection, generation]]);
        if (started) return;
        started = true;
        void (async () => {
          if (Platform.OS === 'android') {
            updateNotificationChannel.current = () => Notifications.setNotificationChannelAsync('default', {
              name: strings.notificationsChannel, importance: Notifications.AndroidImportance.HIGH,
            });
            await updateNotificationChannel.current();
          }
          if (!active) return;
          let permission = await Notifications.getPermissionsAsync();
          if (active && !permission.granted && permission.canAskAgain) {
            permission = await Notifications.requestPermissionsAsync();
          }
          if (!active) return;
          const projectId: unknown = Constants.expoConfig?.extra?.eas?.projectId;
          if (!permission.granted || typeof projectId !== 'string' || !projectId) {
            setNotificationsOff(true);
            return;
          }
          tokenListener = Notifications.addPushTokenListener((token) => fetchToken(projectId, token));
          fetchToken(projectId);
        })().catch(() => { if (active) setNotificationsOff(true); });
      }

      refreshPushRegistrations.current = () => register(authenticated);
      onPushConnected.current = onConnected;
      for (const [connection, generation] of authenticated) onConnected(connection, generation);
    }).catch(() => {
      if (!active) return;
      onPushConnected.current = () => setNotificationsOff(true);
      if (authenticated.size) setNotificationsOff(true);
    });
    return () => {
      active = false;
      onPushConnected.current = undefined;
      updateNotificationChannel.current = undefined;
      refreshPushRegistrations.current = undefined;
      unsubscribe?.();
    };
  }, [closePairing]);

  function closeSaved(id: string) {
    const connection = connections.current.get(id);
    connections.current.delete(id);
    connection?.close();
    if (connection) setTerminalUnsupported((current) => {
      if (!current?.has(connection)) return current;
      const next = new Map(current);
      next.delete(connection);
      return next;
    });
    setStates((current) => {
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  }

  const back = useCallback(() => {
    if (appLock().locked) {
      BackHandler.exitApp();
      return true;
    }
    if (drawerOpen) {
      setDrawerOpen(false);
      return true;
    }
    if (screen.kind === 'desktops') return false;
    if (writing.current) return true;
    closePairing();
    setStack((current) => current.length > 1 ? current.slice(0, -1) : current);
    return true;
  }, [closePairing, drawerOpen, screen.kind]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', back);
    return () => subscription.remove();
  }, [back]);

  function pair(qr: PairingQr | RelayQr) {
    if (pairing.current) return;
    const { code } = qr;
    const target: Target = 'relay' in qr ? { relay: createRelayEndpoint(qr) } : { host: qr.host, port: qr.port };
    // A relay QR doesn't name the computer; the computer does once it answers.
    let name = 'relay' in qr ? 'Osdy Code Desktop' : qr.name;
    const device = {
      name: ('Model' in Platform.constants && typeof Platform.constants.Model === 'string'
        ? Platform.constants.Model : '') || strings.deviceFallback,
      platform: Platform.OS === 'ios' ? 'ios' as const : 'android' as const,
    };
    let state: DesktopState = { status: 'connecting' };
    let savedId: string | undefined;
    const connection = new Connection(target, { pairing: { code, device } }, {
      onStatus: (status) => {
        state = { ...state, status };
        if (savedId !== undefined && connections.current.get(savedId) === connection) showState(savedId, state);
        else if (pairing.current === connection && !writing.current) {
          if (status === 'closed:pairing_failed' || status === 'closed:revoked' || status === 'closed:unsupported_protocol') {
            pairing.current = null;
            setStack([root, { kind: 'pairingError', name, error: status }]);
          } else {
            setStack([root, { kind: 'pairing', name, status }]);
          }
        }
        updateConnection(connection, status);
      },
      onEvent: (frame) => dispatch(connection, frame),
      onOpened: ({ desktop: info }) => {
        state = { ...state, info };
        if (savedId !== undefined && connections.current.get(savedId) === connection) showState(savedId, state);
      },
      onPaired: (token, { device: { id }, desktop: info }) => {
        writing.current = true;
        setBusy(true);
        void (async () => {
          try {
            if ('relay' in target) {
              name = info.name;
              await saveRelayDesktop({ id, name }, { token, endpoint: target.relay });
            } else await saveDesktop({ id, name, ...target }, token);
            const saved = await listDesktops();
            if (pairing.current !== connection) return;
            for (const previous of connections.current.keys()) {
              if (previous === id || !saved.some((desktop) => desktop.id === previous)) closeSaved(previous);
            }
            connections.current.set(id, connection);
            savedId = id;
            showState(id, state);
            setDesktops(saved);
            setStack([root, { kind: 'paired', name, id, route: connection.route }]);
          } catch {
            if (pairing.current !== connection) return;
            connection.close();
            setStack([root, { kind: 'pairingError', name, error: 'saveFailed' }]);
          } finally {
            if (pairing.current === connection) {
              pairing.current = null;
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
    const connection = connections.current.get(id);
    forgetting.current = connection;
    try {
      await forgetWithPush(connection && connected.current.get(connection),
        async (params, generation) => connection?.request('register_push', params, { generation }),
        async () => {
          await forgetDesktop(id);
          closeSaved(id);
          setDesktops((saved) => saved.filter((desktop) => desktop.id !== id));
          setStack((current) => current.some((route) => route.kind === 'desktop' && route.id === id) ? [root] : current);
        });
    } catch {
      setMessage('forgetFailed');
    } finally {
      forgetting.current = undefined;
      writing.current = false;
      setBusy(false);
    }
  }

  async function rename(id: string, alias: string) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setMessage(undefined);
    try {
      await renameDesktop(id, alias);
      setDesktops((saved) => saved.map((desktop) => desktop.id === id ? { ...desktop, alias } : desktop));
    } catch {
      setMessage('renameFailed');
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

  useEffect(() => {
    if (screen.kind !== 'desktop' || !screen.notification) return;
    if (connection) connection.retryNow();
    else if (!loading) setStack((current) => current.at(-1) === screen ? [root] : current);
  }, [connection, loading, screen]);

  function changeLanguage(next: Language) {
    languageChosen.current = true;
    setLanguage(next);
    setAppLanguage(next);
    void saveLanguage(next);
  }

  useEffect(() => {
    void updateNotificationChannel.current?.().catch(() => {});
    refreshPushRegistrations.current?.();
  }, [language]);

  useEffect(() => {
    let active = true;
    void loadLanguage().then((saved) => {
      if (!active || languageChosen.current) return;
      setLanguage(saved);
      setAppLanguage(saved);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return; // Releases ship Android APKs only.
    let active = true;
    // Lazy require, as for push: Jest's VM cannot run dynamic import.
    void Promise.resolve().then(() => {
      const { default: Constants } = require('expo-constants') as typeof import('expo-constants');
      // The release workflow sets android.versionCode to the build number in the release tag.
      return checkForUpdate(Constants.expoConfig?.android?.versionCode);
    }).then((found) => { if (active) setUpdate(found); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const [showIntro, setShowIntro] = useState(true);
  const hasShell = !!(desktop && connection && state && screen.kind !== 'scan' && screen.kind !== 'pairing');
  function showShellTab(kind: 'account' | 'desktopPicker') {
    setStack((current) => {
      const index = current.findIndex((route) => route.kind === 'desktop');
      const desktop = current[index];
      if (desktop?.kind !== 'desktop') return current;
      // Choosing another screen abandons a notification still waiting for inventory.
      return [...current.slice(0, index), desktop.notification ? { kind: 'desktop', id: desktop.id } : desktop, { kind }];
    });
  }

  const desktopsContent = (currentDesktop?: { id: string; tabCount?: number }) => (
    <DesktopsScreen
      desktops={desktops} states={states} loading={loading} busy={busy} currentDesktop={currentDesktop}
      message={message && strings[message]} notificationsOff={notificationsOff} update={update}
      onForget={(id) => void forget(id)}
      onRename={(id, alias) => void rename(id, alias)}
      onOpen={(id) => {
        if (writing.current || states.get(id)?.status !== 'connected') return;
        setDrawerOpen(false);
        setStack([root, { kind: 'desktop', id }]);
      }}
      onPair={() => {
        if (writing.current) return;
        setMessage(undefined);
        setStack((current) => [...current, { kind: 'scan' }]);
      }}
    />
  );

  return (
    <SafeAreaProvider>
      {/* The theme name as key rebuilds every screen with the new colors. */}
      <Backdrop key={theme.name} />
      <StatusBar style={theme.light ? 'dark' : 'light'} />
      {(fontsLoaded || !showIntro) && <AppSettingsProvider language={language} onLanguageChange={changeLanguage}>
        <SafeAreaView key={theme.name} style={styles.app} edges={hasShell && screen.kind !== 'agent' && screen.kind !== 'terminal' ? ['top', 'left', 'right'] : ['top', 'bottom', 'left', 'right']}
          accessibilityElementsHidden={showIntro || locked} importantForAccessibility={showIntro || locked ? 'no-hide-descendants' : 'auto'}>
          {screen.kind === 'scan' ? <ScanScreen onPair={pair} onCancel={back} /> :
            screen.kind === 'pairing' ? (
              <PairingScreen name={screen.name} status={screen.status} saving={busy} onCancel={back} />
            ) : screen.kind === 'paired' ? (
              <PairedScreen name={screen.name} route={screen.route} status={states.get(screen.id)?.status ?? 'closed'}
                onOpen={() => setStack([root, { kind: 'desktop', id: screen.id }])} />
            ) : screen.kind === 'pairingError' ? (
              <PairedScreen name={screen.name} error={screen.error === 'saveFailed' ? strings.saveFailed : strings.status[screen.error]}
                onRetry={() => setStack([root, { kind: 'scan' }])} onCancel={back} />
            ) : desktop && connection && state ? (
              <DesktopScreen
                key={desktop.id} desktopId={desktop.id} name={desktop.alias ?? state.info?.name ?? desktop.name} status={state.status}
                desktop={state.info} connection={connection} listen={listen} onBack={back}
                drawerOpen={drawerOpen} onOpenDrawer={() => setDrawerOpen(true)} onCloseDrawer={() => setDrawerOpen(false)}
                showDesktops={screen.kind === 'desktopPicker'}
                desktopsContent={(tabCount) => desktopsContent({ id: desktop.id, tabCount })}
                onDesktops={() => showShellTab('desktopPicker')}
                showAccount={screen.kind === 'account'} onAccount={() => showShellTab('account')}
                dialogs={currentDialogs?.queue ?? emptyDialogs} dialogGeneration={currentDialogs?.generation}
                onDropDialog={(agentId, requestId, generation) => updateDialogs(connection, {
                  event: 'dialog_closed', data: { agentId, requestId },
                }, generation)}
                notice={screen.kind === 'desktop' && screen.notice ? strings[screen.notice] : undefined}
                notificationTarget={screen.kind === 'desktop' ? screen.notification : undefined}
                onNotificationFallback={() => setStack((current) => current.at(-1) === screen
                  ? [root, { kind: 'desktop', id: desktop.id }] : current)}
                selectedAgent={underlying?.kind === 'agent' ? underlying.agent : undefined}
                terminals={{
                  selected: screen.kind === 'terminal' ? screen.terminal : undefined,
                  unsupported: terminalUnsupported?.get(connection) === connection.generation,
                  onUnsupported: markTerminalUnsupported,
                  onOpen: (terminal, generation) => setStack((current) => {
                    if (current[current.length - 1] !== screen || generation !== connection.generation ||
                        connections.current.get(desktop.id) !== connection) return current;
                    return [...current, { kind: 'terminal', terminal }];
                  }),
                }}
                selectedHistory={screen.kind === 'sessions' ? {
                  workspace: screen.workspace, generation: screen.generation,
                  onResume: (agent) => setStack((current) => {
                    if (current[current.length - 1] !== screen || connection.generation !== screen.generation) return current;
                    const previous = current[current.length - 2];
                    // History opens from the bottom menu in the shell or in an agent.
                    const home = current.findIndex((route) => route.kind === 'desktop');
                    if ((previous.kind !== 'desktop' && previous.kind !== 'agent') || home === -1) return current;
                    return agent
                      ? [...current, { kind: 'agent', agent: { ...agent, resumedGeneration: screen.generation } }]
                      : [...current.slice(0, home), { kind: 'desktop', id: desktop.id, notice: 'openingOnDesktop' }];
                  }),
                } : undefined}
                onHistory={(workspace, generation) => setStack((current) => {
                  const last = current[current.length - 1];
                  if (generation !== connection.generation) return current;
                  if (last.kind === 'agent') return [...current, { kind: 'sessions', workspace, generation }];
                  if (last.kind !== 'desktop' && last.kind !== 'desktopPicker' && last.kind !== 'account') return current;
                  return [root, { kind: 'desktop', id: desktop.id }, { kind: 'sessions', workspace, generation }];
                })}
                onOpen={(agent) => setStack((current) => {
                  const last = current[current.length - 1];
                  if (screen.kind === 'desktop' && screen.notification && last !== screen) return current;
                  if (last.kind === 'agent') return [...current.slice(0, -1), { kind: 'agent', agent }];
                  return last.kind === 'desktop'
                    ? [...current.slice(0, -1), { kind: 'desktop', id: last.id }, { kind: 'agent', agent }]
                    : current;
                })}
              />
            ) : desktopsContent()}
        </SafeAreaView>
      </AppSettingsProvider>}
      {showIntro && <Intro fontsLoaded={fontsLoaded} language={language} onDone={() => setShowIntro(false)} />}
      <AppLock />
    </SafeAreaProvider>
  );
}
