import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { appLock } from '../appLock';
import type { Connection } from '../connection';
import { toBase64 } from '../features/composer/uploads';
import { injectTerminalMessage, readTerminalMessage, terminalDocument, terminalTheme } from '../features/terminal/page';
import { TerminalSession, type TerminalState } from '../features/terminal/session';
import type { TerminalSize } from '../protocol';
import { strings } from '../strings';
import { Button } from '../ui/Button';
import { Chip, type ChipTone } from '../ui/Chip';
import { Glass } from '../ui/Glass';
import { Icon } from '../ui/Icon';
import { backgroundMotion, motionSpeed, subscribeBackgroundMotion } from '../ui/motionPreference';
import { mix } from '../ui/palette';
import { colors, currentTheme, font, radii, spacing, subscribeTheme, themedStyles, typeSize } from '../ui/theme';
import { Touch as Pressable } from '../ui/Touch';

type Props = {
  connection: Connection;
  terminalId: string;
  title: string;
  onBack?: () => void;
  onUnsupported?: (connection: Connection, generation: number) => void;
};
const extraKeys = [
  ['Esc', '\x1b'], ['Tab', '\t'], ['Ctrl', null],
  ['←', '\x1b[D'], ['↑', '\x1b[A'], ['↓', '\x1b[B'], ['→', '\x1b[C'],
  ['|', '|'], ['~', '~'], ['/', '/'], ['-', '-'],
] as const;

function control(data: string): string {
  const arrow = /^\x1b[\[O]([ABCD])$/.exec(data);
  if (arrow) return `\x1b[1;5${arrow[1]}`;
  if (data.length !== 1) return data;
  if (data === '?') return '\x7f';
  if (data === '-') return '\x1f';
  const code = data.charCodeAt(0);
  return code === 32 || (code >= 64 && code <= 95) || (code >= 97 && code <= 122)
    ? String.fromCharCode(code & 31) : data;
}

/** The caller must authorize entry before mounting this screen. */
export function TerminalScreen({ connection, terminalId, title, onBack, onUnsupported }: Props) {
  const web = useRef<WebView<object> | null>(null);
  // The ready page of a terminal (its WebView remounts per terminalId), with its last reported size.
  const page = useRef<{ terminalId: string; size?: TerminalSize }>(undefined);
  const active = useRef<{ connection: Connection; terminalId: string; session: TerminalSession } | null>(null);
  const ctrl = useRef(false);
  const [ctrlSelected, selectCtrl] = useState(false);
  const [state, setState] = useState<TerminalState>({ kind: 'connecting' });
  const theme = useSyncExternalStore(subscribeTheme, currentTheme);
  const motion = useSyncExternalStore(subscribeBackgroundMotion, backgroundMotion);
  // Seed the first paint without rebuilding the page on later appearance changes.
  const source = useMemo(() => ({
    html: terminalDocument(terminalTheme(currentTheme(), motionSpeed[backgroundMotion()])), baseUrl: 'about:blank',
  }), []);

  const setCtrl = useCallback((selected: boolean) => {
    ctrl.current = selected;
    selectCtrl(selected);
  }, []);
  const send = useCallback((message: Parameters<typeof injectTerminalMessage>[0]) => {
    if (page.current?.terminalId === terminalId) web.current?.injectJavaScript(injectTerminalMessage(message));
  }, [terminalId]);
  const sendTheme = useCallback(() => {
    send({ kind: 'theme', theme: terminalTheme(theme, motionSpeed[motion]) });
  }, [motion, send, theme]);
  useLayoutEffect(() => { sendTheme(); }, [sendTheme]);

  useLayoutEffect(() => {
    const session = new TerminalSession(connection, terminalId, {
      reset: (snapshot, size) => send({ kind: 'reset', snapshot, ...size }),
      write: (bytes) => send({ kind: 'write', data: toBase64(bytes) }),
      resize: (size) => send({ kind: 'resize', ...size }),
    }, (next) => {
      // Report the attach rejection before a reconnect can advance the generation.
      if (next.kind === 'desktop-too-old') onUnsupported?.(connection, connection.generation);
      setState(next);
      if (next.kind !== 'attached') setCtrl(false);
    });
    active.current = { connection, terminalId, session };
    const size = page.current?.terminalId === terminalId ? page.current.size : undefined;
    if (size) session.resize(size);
    return () => {
      active.current = null;
      session.dispose();
    };
  }, [connection, terminalId, send, setCtrl, onUnsupported]);

  function sendInput(data: string) {
    const input = ctrl.current ? control(data) : data;
    if (ctrl.current) setCtrl(false);
    active.current?.session.input(input);
  }

  function onMessage({ nativeEvent }: WebViewMessageEvent) {
    const current = active.current;
    if (!current || current.connection !== connection || current.terminalId !== terminalId) return;
    const message = readTerminalMessage(nativeEvent.data);
    const ready = page.current?.terminalId === terminalId;
    if (message?.kind === 'ready') {
      if (!ready) page.current = { terminalId };
      sendTheme();
    } else if (ready && message?.kind === 'size') {
      const size = { cols: message.cols, rows: message.rows };
      page.current = { terminalId, size };
      current.session.resize(size);
    // The page keeps the keyboard focus under the lock cover.
    } else if (ready && message?.kind === 'data' && !appLock().locked) sendInput(message.data);
  }

  const attached = state.kind === 'attached';
  const t = strings.terminal;
  const status = state.kind === 'exited' ? t.exited(state.code) : state.kind === 'desktop-too-old' ? t.desktopTooOld : t[state.kind];
  const failed = state.kind === 'desktop-too-old' || (state.kind === 'exited' && state.code !== null && state.code !== 0);
  const tone: ChipTone = attached ? 'ok' : state.kind === 'connecting' ? 'need' : failed ? 'danger' : 'idle';
  return (
    <KeyboardAvoidingView style={styles.screen}
      behavior={Platform.OS === 'ios' || Platform.OS === 'android' ? 'padding' : undefined}>
      <Glass style={styles.header}>
        {onBack && <Button variant="ghost" title={strings.back} onPress={onBack} />}
        <View accessible={false} style={styles.terminalBadge}>
          <Icon name="term" size={22} color={colors.accent} />
        </View>
        <View style={styles.heading}>
          <Text numberOfLines={1} style={styles.title}>{title}</Text>
          <View accessibilityLiveRegion="polite">
            <Chip label={status} tone={tone} style={styles.status} />
          </View>
        </View>
      </Glass>
      <View style={[styles.terminal, attached && styles.liveBorder, failed && styles.errorBorder]}>
        <WebView
          key={terminalId}
          ref={web}
          source={source}
          style={styles.web}
          onMessage={onMessage}
          // A whitelist rejection opens the system browser. Send all URLs to the handler instead.
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={({ url }) => url === 'about:blank'}
          javaScriptEnabled
          javaScriptCanOpenWindowsAutomatically={false}
          setSupportMultipleWindows={false}
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          mixedContentMode="never"
          incognito={Platform.OS === 'ios'}
          sharedCookiesEnabled={false}
          thirdPartyCookiesEnabled={false}
          domStorageEnabled={false}
          cacheEnabled={false}
          geolocationEnabled={false}
          mediaCapturePermissionGrantType="deny"
          allowsLinkPreview={false}
          allowsBackForwardNavigationGestures={false}
          webviewDebuggingEnabled={false}
          setBuiltInZoomControls={false}
          hideKeyboardAccessoryView
        />
      </View>
      <Glass style={styles.rail}>
        <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.keys}>
          {extraKeys.map(([label, data]) => {
            const selected = data === null && ctrlSelected;
            return <Pressable key={label} accessibilityRole="button" accessibilityState={{ disabled: !attached, selected }}
              disabled={!attached} onPress={() => data === null ? setCtrl(!ctrl.current) : sendInput(data)}
              style={({ pressed }) => [
                styles.key, selected && styles.selected, pressed && (selected ? styles.selectedPressed : styles.pressed),
                !attached && styles.disabled,
              ]}>
              <Text style={[styles.keyLabel, selected && styles.selectedLabel]}>{label}</Text>
            </Pressable>;
          })}
        </ScrollView>
      </Glass>
    </KeyboardAvoidingView>
  );
}

const styles = themedStyles(() => ({
  screen: { flex: 1, backgroundColor: colors.screen, padding: spacing.md, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', padding: spacing.md, gap: spacing.sm },
  terminalBadge: {
    width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: radii.card,
    backgroundColor: mix(colors.well, colors.accent, 0.14),
    borderWidth: StyleSheet.hairlineWidth, borderColor: mix(colors.border, colors.accent, 0.28),
  },
  heading: { flex: 1, gap: spacing.xs },
  title: { color: colors.fg, ...font.bold, fontSize: typeSize.title },
  status: { maxWidth: '100%' },
  terminal: {
    flex: 1, overflow: 'hidden', borderRadius: radii.pane, backgroundColor: colors.well,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  liveBorder: { borderColor: mix(colors.border, colors.accent, 0.36) },
  errorBorder: { borderColor: mix(colors.border, colors.danger, 0.45) },
  web: { flex: 1, backgroundColor: colors.well },
  rail: { overflow: 'hidden' },
  keys: { gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  key: {
    minHeight: 44, minWidth: 44, paddingHorizontal: spacing.lg,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  selected: { backgroundColor: colors.accent, borderColor: colors.accent },
  pressed: { backgroundColor: colors.hover, borderColor: colors.accent },
  selectedPressed: { opacity: 0.8 },
  disabled: { opacity: 0.5 },
  keyLabel: { color: colors.fg, ...font.mono, fontSize: typeSize.label },
  selectedLabel: { color: colors.onAccent },
}));
