import { useEffect, useLayoutEffect, useMemo, useReducer, useState, useSyncExternalStore } from 'react';
import { Alert, Linking, Platform, Text, View, type LayoutChangeEvent } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { Surface } from '../../../protocol';
import { language } from '../../../strings';
import { mix } from '../../../ui/palette';
import { colors, currentTheme, font, radii, spacing, subscribeTheme, themedStyles } from '../../../ui/theme';
import { useGenUiActions, type GenUiActions } from '../context';
import { Action, Notice } from '../controls';
import { genuiCopy } from '../copy';
import { look } from '../look';
import { hostContext, type PagePalette } from './bridge';
import { htmlCopy } from './copy';
import { CARD_MAX_HEIGHT, HtmlHost, type HostEffects } from './host';
import { allowNavigation, deliverScript, newNonce, readRelayMessage, relayDocument } from './relay';
import { pageDocument, tooLarge, type HtmlSpec } from './page';

const FONT_SANS = '-apple-system, Roboto, "Segoe UI", system-ui, sans-serif';
const FONT_MONO = 'ui-monospace, Menlo, "Roboto Mono", monospace';
/** The card's width until it is laid out. */
const START_WIDTH = 360;

/** The phone's theme roles under the desktop's palette names (the page sits in a well, as on the desktop). */
export function pagePalette(): PagePalette {
  return {
    dark: !currentTheme().light, background: colors.well, raised: colors.raised, well: colors.panel, fg: colors.fg,
    muted: colors.muted, faint: colors.faint, border: colors.border, borderStrong: mix(colors.border, colors.fg, 0.25),
    accent: colors.accent, info: colors.brand, success: colors.ok, danger: colors.danger, warning: colors.warn,
    fontSans: FONT_SANS, fontMono: FONT_MONO, rem: 16,
  };
}

/** The host's defaults under the page's own styles: the app's text color, font and color scheme. */
const baseCss = () => `:root{color-scheme:${currentTheme().light ? 'light' : 'dark'};color:${colors.fg};` +
  `font-family:${FONT_SANS};background:transparent}`;

const contextFor = (width: number) => hostContext({ palette: pagePalette(), width: width || START_WIDTH,
  maxHeight: CARD_MAX_HEIGHT, locale: language });

/** "isolated · no network" or the origins the page may reach. */
function reach(spec: HtmlSpec): { text: string; open: boolean } {
  const { connect, resources, frames } = spec.csp;
  const origins = [...new Set([...connect, ...resources, ...frames]
    .map((origin) => origin.includes('://') ? origin.slice(origin.indexOf('://') + 3) : origin))].sort();
  const t = htmlCopy();
  return origins.length ? { text: t.mayReach(origins.join(', ')), open: true } : { text: t.isolated, open: false };
}

/**
 * An `html` surface: the agent's page running in an isolated WebView (a sandboxed iframe inside a relay document, the
 * spec's policy, no files, cookies, windows or navigation) that speaks MCP Apps; what the page sends the agent goes
 * through `genui_event` as on the desktop.
 */
/**
 * The live WebView and actions the host's callbacks use, set after render (the WebView's ref callback and a layout
 * effect) and read only when the host calls back: page messages, timers, user answers.
 */
class HostBridge {
  private web: WebView<object> | null = null;
  private actions: GenUiActions | null = null;
  readonly setWeb = (web: WebView<object> | null) => { this.web = web; };
  readonly setActions = (actions: GenUiActions | null) => { this.actions = actions; };
  post(message: Parameters<typeof deliverScript>[0]) { this.web?.injectJavaScript(deliverScript(message)); }
  current() { return this.actions; }
}

function hostEffects(bridge: HostBridge, changed: () => void): HostEffects {
  return {
    post: (message) => bridge.post(message),
    get send() {
      const current = bridge.current();
      return current ? (params: Parameters<GenUiActions['send']>[0]) => current.send(params) : undefined;
    },
    adopt: (current) => bridge.current()?.adopt(current),
    confirmLink: (url, answer) => {
      const t = htmlCopy();
      Alert.alert(t.linkTitle, url, [
        { text: t.cancel, style: 'cancel', onPress: () => answer(false) },
        { text: t.open, onPress: () => answer(true) },
      ], { cancelable: true, onDismiss: () => answer(false) });
    },
    openUrl: (url) => { Linking.openURL(url).catch(() => {}); },
    changed,
    setTimer: (run, ms) => {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    },
  };
}

export function HtmlSurface({ surface }: { surface: Surface }) {
  const actions = useGenUiActions();
  const [bridge] = useState(() => new HostBridge());
  useLayoutEffect(() => { bridge.setActions(actions); }, [bridge, actions]);
  const [, changed] = useReducer((n: number) => n + 1, 0);
  const [width, setWidth] = useState(0);
  const theme = useSyncExternalStore(subscribeTheme, currentTheme);

  const [host] = useState(() => new HtmlHost(surface, contextFor(0), hostEffects(bridge, changed)));

  // One relay document (and nonce) per page instance; none without a secure nonce (null).
  const load = host.load;
  const relay = useMemo(() => {
    if (!host.spec) return undefined;
    const nonce = newNonce();
    if (!nonce) return null;
    return { load, nonce, html: relayDocument({
      page: pageDocument(host.spec, baseCss()), csp: host.spec.csp, nonce, background: colors.well }) };
  }, [host, load]);

  // A reload redraws through `changed`; new data goes straight to the running page.
  useEffect(() => { host.update(surface); }, [host, surface]);
  useEffect(() => { host.setContext(contextFor(width)); }, [host, width, theme]);
  useEffect(() => {
    host.attach();
    return () => host.dispose();
  }, [host]);

  const g = genuiCopy();
  const t = htmlCopy();
  if (!host.spec) {
    if (tooLarge(host.errors)) return <Text style={look.muted}>{g.tooLarge}</Text>;
    return (
      <View style={look.gap}>
        <Text style={look.muted}>{t.cantShow}</Text>
        {host.errors.map((error) => <Text key={error} style={styles.error}>{error}</Text>)}
      </View>
    );
  }

  if (relay === null) return <Text style={look.muted}>{t.noSecureRandom}</Text>;
  if (!relay) return null;
  const { text: reachText, open } = reach(host.spec);
  const { nonce } = relay;
  const onMessage = ({ nativeEvent }: WebViewMessageEvent) => {
    // A callback queued by a WebView of an earlier load: its page is gone.
    if (relay.load !== host.load) return;
    const message = readRelayMessage(nativeEvent.data, nonce);
    if (typeof message === 'string') host.receive(message);
    else if (message) host.revoke();
  };
  const status = host.status;

  return (
    <View style={styles.wrap} onLayout={(event: LayoutChangeEvent) => setWidth(Math.round(event.nativeEvent.layout.width))}>
      <Text numberOfLines={1} style={[look.faint, open && { color: colors.warn }]}>{reachText}</Text>
      {host.stopped ? (
        <View style={look.gap}>
          <Notice tone="danger" text={host.stopped === 'navigated' ? t.navigated : t.crashed} />
          <View style={look.row}>
            <Action label={g.retry} tone="primary" onPress={() => host.reloadPage()} />
          </View>
        </View>
      ) : (
      <View style={styles.frame}>
        <WebView
          key={relay.load}
          ref={(view) => bridge.setWeb(view)}
          source={{ html: relay.html, baseUrl: 'about:blank' }}
          style={[styles.web, { height: host.height }]}
          // The whitelist isn't a block list: react-native-webview hands any URL it refuses to the system browser.
          // Every URL reaches the handler instead, which refuses all but the relay and the page's own document.
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={allowNavigation}
          onMessage={onMessage}
          onRenderProcessGone={() => host.restart()}
          onContentProcessDidTerminate={() => host.restart()}
          // The page needs scripts; everything else is off.
          javaScriptEnabled
          javaScriptCanOpenWindowsAutomatically={false}
          setSupportMultipleWindows={false}
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          mixedContentMode="never"
          osdyLockdown
          // iOS: a nonpersistent data store (Android's incognito would wipe the app-wide cookie jar; osdyLockdown covers it).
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
          nestedScrollEnabled
        />
      </View>
      )}
      {status.state === 'failed' ? (
        <View style={look.gap}>
          <Notice tone="danger" text={status.error} />
          {host.canRetry && (
            <View style={look.row}>
              <Action label={g.discard} onPress={() => host.discard()} />
              <Action label={g.retry} tone="primary" onPress={() => host.retry()} />
            </View>
          )}
        </View>
      ) : status.state === 'sending' ? <Notice tone="muted" text={t.sending} />
        : status.state === 'sent' ? <Notice tone="ok" text={t.sent} />
          : <Text style={look.faint}>{t.idle}</Text>}
    </View>
  );
}

const styles = themedStyles(() => ({
  wrap: { gap: spacing.sm },
  frame: { borderRadius: radii.well, overflow: 'hidden', backgroundColor: colors.well },
  web: { width: '100%', backgroundColor: colors.well },
  error: { color: colors.danger, ...font.mono, fontSize: 12, lineHeight: 18 },
}));
