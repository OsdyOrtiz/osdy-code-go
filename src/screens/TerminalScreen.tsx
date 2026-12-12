import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { Connection } from '../connection';
import { toBase64 } from '../features/composer/uploads';
import { injectTerminalMessage, readTerminalMessage, terminalDocument } from '../features/terminal/page';
import { TerminalSession, type TerminalState } from '../features/terminal/session';
import type { TerminalSize } from '../protocol';
import { strings } from '../strings';
import { Button } from '../ui/Button';
import { colors, currentTheme, font, radii, spacing, subscribeTheme, themedStyles, typeSize } from '../ui/theme';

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
  const page = useMemo(() => ({ ready: false, size: undefined as TerminalSize | undefined }), [terminalId]);
  const active = useRef<{ connection: Connection; terminalId: string; session: TerminalSession } | null>(null);
  const ctrl = useRef(false);
  const [ctrlSelected, selectCtrl] = useState(false);
  const [state, setState] = useState<TerminalState>({ kind: 'connecting' });
  const theme = useSyncExternalStore(subscribeTheme, currentTheme);
  const source = useMemo(() => ({ html: terminalDocument(), baseUrl: 'about:blank' }), []);

  const setCtrl = useCallback((selected: boolean) => {
    ctrl.current = selected;
    selectCtrl(selected);
  }, []);
  const send = useCallback((message: Parameters<typeof injectTerminalMessage>[0]) => {
    if (page.ready) web.current?.injectJavaScript(injectTerminalMessage(message));
  }, [page]);
  const sendTheme = useCallback(() => {
    const palette = currentTheme().palette;
    send({ kind: 'theme', theme: { background: palette.well, foreground: palette.fg,
      cursor: palette.accent, selectionBackground: palette.hover } });
  }, [send]);
  useLayoutEffect(() => { sendTheme(); }, [theme, sendTheme]);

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
    if (page.size) session.resize(page.size);
    return () => {
      active.current = null;
      session.dispose();
    };
  }, [connection, terminalId, page, send, setCtrl, onUnsupported]);

  function sendInput(data: string) {
    const input = ctrl.current ? control(data) : data;
    if (ctrl.current) setCtrl(false);
    active.current?.session.input(input);
  }

  function onMessage({ nativeEvent }: WebViewMessageEvent) {
    const current = active.current;
    if (!current || current.connection !== connection || current.terminalId !== terminalId) return;
    const message = readTerminalMessage(nativeEvent.data);
    if (message?.kind === 'ready') {
      page.ready = true;
      sendTheme();
    } else if (page.ready && message?.kind === 'size') {
      page.size = { cols: message.cols, rows: message.rows };
      current.session.resize(page.size);
    } else if (page.ready && message?.kind === 'data') sendInput(message.data);
  }

  const attached = state.kind === 'attached';
  const t = strings.terminal;
  const status = state.kind === 'exited' ? t.exited(state.code) : state.kind === 'desktop-too-old' ? t.desktopTooOld : t[state.kind];
  return (
    <KeyboardAvoidingView style={styles.screen}
      behavior={Platform.OS === 'ios' || Platform.OS === 'android' ? 'padding' : undefined}>
      <View style={styles.header}>
        {onBack && <Button variant="ghost" title={strings.back} onPress={onBack} />}
        <View style={styles.heading}>
          <Text numberOfLines={1} style={styles.title}>{title}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.status}>{status}</Text>
        </View>
      </View>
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
      <View style={styles.rail}>
        <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.keys}>
          {extraKeys.map(([label, data]) => {
            const selected = data === null && ctrlSelected;
            return <Pressable key={label} accessibilityRole="button" accessibilityState={{ disabled: !attached, selected }}
              disabled={!attached} onPress={() => data === null ? setCtrl(!ctrl.current) : sendInput(data)}
              style={[styles.key, selected && styles.selected, !attached && styles.disabled]}>
              <Text style={[styles.keyLabel, selected && styles.selectedLabel]}>{label}</Text>
            </Pressable>;
          })}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = themedStyles(() => ({
  screen: { flex: 1, backgroundColor: colors.screen },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.xs },
  heading: { flex: 1, gap: spacing.xs },
  title: { color: colors.fg, ...font.semibold, fontSize: typeSize.title },
  status: { color: colors.muted, ...font.regular, fontSize: typeSize.caption },
  web: { flex: 1, backgroundColor: colors.well },
  rail: { backgroundColor: colors.panel },
  keys: { gap: spacing.xs, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  key: {
    minHeight: 44, minWidth: 44, paddingHorizontal: spacing.sm,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised, borderRadius: radii.xs,
  },
  selected: { backgroundColor: colors.accent },
  disabled: { opacity: 0.5 },
  keyLabel: { color: colors.fg, ...font.mono, fontSize: typeSize.label },
  selectedLabel: { color: colors.onAccent },
}));
