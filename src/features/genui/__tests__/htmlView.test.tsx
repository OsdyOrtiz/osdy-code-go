import * as ExpoCrypto from 'expo-crypto';
import { act } from 'react';
import { Alert, Linking, Platform } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import type { Surface } from '../../../protocol';
import { setLanguage } from '../../../strings';
import { SurfaceCard } from '..';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return { StyleSheet, View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView',
    Platform: { OS: 'android' }, Alert: { alert: jest.fn() }, Linking: { openURL: jest.fn(async () => {}) } };
});
const mockInjectJavaScript = jest.fn();
jest.mock('react-native-webview', () => {
  const { createElement, forwardRef, useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
  const WebView = forwardRef((props: object, ref) => {
    useImperativeHandle(ref, () => ({ injectJavaScript: mockInjectJavaScript }));
    return createElement('WebView', props);
  });
  return { __esModule: true, default: WebView, WebView };
});

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mockInjectJavaScript.mockClear();
  jest.mocked(Alert.alert).mockClear();
  jest.mocked(Linking.openURL).mockClear();
  root = createRoot();
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
});

const page: Surface = { id: 'page', version: 1, kind: 'html', title: 'Contador',
  spec: { html: '<p>0</p>', data: { n: 0 } } };
const render = (surface: Surface = page) => act(() => root.render(<SurfaceCard surface={surface} />));
const web = () => root.container.queryAll((node) => node.type === 'WebView')[0];
const texts = () => root.container.queryAll((node) => node.type === 'Text')
  .map((node) => node.children.filter((child) => typeof child === 'string').join(''));
const nonce = () => /var NONCE = "([^"]+)"/.exec((web().props.source as { html: string }).html)?.[1] ?? '';
const fromPage = (message: object, relay = nonce()) => act(() => {
  (web().props.onMessage as (event: object) => void)({ nativeEvent: {
    data: JSON.stringify({ relay, message: JSON.stringify({ jsonrpc: '2.0', ...message }) }) } });
});
const delivered = () => mockInjectJavaScript.mock.calls.map(([script]) =>
  JSON.parse(/^window\.__gentleDeliver\((.*)\);true;$/s.exec(script as string)![1]) as Record<string, unknown>);

test('an html surface runs in a hardened WebView: one sandboxed relay, no files, cookies, windows or navigation', () => {
  render();
  const props = web().props;
  const html = (props.source as { html: string; baseUrl?: string }).html;
  expect(html).toContain('<iframe id="view" sandbox="allow-scripts" allow="" referrerpolicy="no-referrer" srcdoc="');
  expect(html).not.toContain('allow-same-origin');
  expect(props).toMatchObject({
    javaScriptEnabled: true, allowFileAccess: false, allowFileAccessFromFileURLs: false,
    allowUniversalAccessFromFileURLs: false, osdyLockdown: true, sharedCookiesEnabled: false,
    thirdPartyCookiesEnabled: false, setSupportMultipleWindows: false, javaScriptCanOpenWindowsAutomatically: false,
    mixedContentMode: 'never', domStorageEnabled: false, cacheEnabled: false, geolocationEnabled: false,
    mediaCapturePermissionGrantType: 'deny', allowsLinkPreview: false, webviewDebuggingEnabled: false,
    allowsBackForwardNavigationGestures: false,
  });
  // react-native-webview opens any URL its whitelist refuses in the system browser: everything must reach the handler.
  expect(props.originWhitelist).toEqual(['*']);
  const allow = props.onShouldStartLoadWithRequest as (request: object) => boolean;
  expect(allow({ url: 'about:blank', isTopFrame: true })).toBe(true);
  expect(allow({ url: 'https://evil.example.com', isTopFrame: true })).toBe(false);
  expect(allow({ url: 'https://evil.example.com' })).toBe(false);
  expect(allow({ url: 'intent://scan#Intent;end', isTopFrame: true })).toBe(false);
  expect(texts()).toEqual(expect.arrayContaining(['aislado · sin acceso a la red']));
});

test("the page's handshake gets the theme and its data; forged messages are dropped", () => {
  render();
  fromPage({ id: 1, method: 'ui/initialize', params: {} }, 'forged');
  expect(mockInjectJavaScript).not.toHaveBeenCalled();
  fromPage({ id: 1, method: 'ui/initialize', params: {} });
  const [init] = delivered();
  const context = (init.result as { hostContext: { styles: { variables: Record<string, string> }; locale: string } })
    .hostContext;
  expect(context.styles.variables['--color-text-primary']).toMatch(/^(#|rgb)/);
  expect(context.locale).toBe('es');
  fromPage({ method: 'ui/notifications/initialized' });
  expect(delivered().slice(1).map((message) => message.method))
    .toEqual(['ui/notifications/tool-input', 'ui/notifications/tool-result']);
});

test('the page sizes its card within limits', () => {
  jest.useFakeTimers();
  try {
    render();
    expect(web().props.style).toEqual(expect.arrayContaining([expect.objectContaining({ height: 320 })]));
    fromPage({ method: 'ui/notifications/size-changed', params: { height: 5000 } });
    act(() => { jest.runOnlyPendingTimers(); });
    expect(web().props.style).toEqual(expect.arrayContaining([expect.objectContaining({ height: 900 })]));
  } finally {
    jest.useRealTimers();
  }
});

test('another surface in the same place gets its own page, not the previous one', () => {
  render();
  const first = nonce();
  render({ ...page, id: 'other' });
  expect(nonce()).not.toBe(first);
  mockInjectJavaScript.mockClear();
  fromPage({ id: 1, method: 'ping' }, first);
  expect(mockInjectJavaScript).not.toHaveBeenCalled();
});

test('a page that leaves its document stops, and loads again only when the user retries', () => {
  render();
  const first = nonce();
  act(() => {
    (web().props.onMessage as (event: object) => void)({ nativeEvent: {
      data: JSON.stringify({ relay: first, revoked: true }) } });
  });
  expect(web()).toBeUndefined();
  expect(texts()).toEqual(expect.arrayContaining(['La página salió de su documento y se detuvo.']));
  const retry = root.container.queryAll((node) => node.type === 'Pressable' && node.props.accessibilityLabel === 'Reintentar')[0];
  act(() => { (retry.props.onPress as () => void)(); });
  expect(nonce()).not.toBe(first);
});

test('without a secure random source the page does not run', () => {
  const getRandomValues = jest.mocked(ExpoCrypto.getRandomValues);
  getRandomValues.mockImplementationOnce(() => { throw new Error('no native module'); });
  render();
  expect(web()).toBeUndefined();
  expect(texts()).toEqual(expect.arrayContaining([
    'Este teléfono no puede generar un código seguro para aislar la página.']));
});

test('a link opens only after the user says so', async () => {
  render();
  fromPage({ id: 4, method: 'ui/open-link', params: { url: 'https://example.com/a' } });
  expect(Alert.alert).toHaveBeenCalledTimes(1);
  const [title, message, buttons] = jest.mocked(Alert.alert).mock.calls[0];
  expect(title).toBe('La página quiere abrir un enlace');
  expect(message).toBe('https://example.com/a');
  expect(Linking.openURL).not.toHaveBeenCalled();
  await act(async () => { buttons!.find((button) => button.style !== 'cancel')!.onPress!(); });
  expect(Linking.openURL).toHaveBeenCalledWith('https://example.com/a');
  expect(delivered().at(-1)).toEqual({ jsonrpc: '2.0', id: 4, result: {} });
});

test('a page over the limit says so instead of running', () => {
  render({ ...page, spec: { html: 'a'.repeat(512 * 1024 + 1) } });
  expect(web()).toBeUndefined();
  expect(texts()).toEqual(expect.arrayContaining(['Demasiado grande para mostrarse aquí.']));
});

test('a page that does not parse shows why', () => {
  render({ ...page, spec: { html: 'x', csp: { connectDomains: ['*'] } } });
  expect(web()).toBeUndefined();
  expect(texts().join('\n')).toContain('spec.csp.connectDomains: "*" is not an origin like https://api.example.com');
});

test('new data reaches the running page; a new page reloads with a fresh relay', () => {
  render();
  fromPage({ id: 1, method: 'ui/initialize', params: {} });
  fromPage({ method: 'ui/notifications/initialized' });
  const first = (web().props.source as { html: string }).html;
  mockInjectJavaScript.mockClear();
  render({ ...page, version: 2, spec: { html: '<p>0</p>', data: { n: 4 } } });
  expect((web().props.source as { html: string }).html).toBe(first);
  expect(delivered()).toEqual([expect.objectContaining({ method: 'ui/notifications/tool-result',
    params: expect.objectContaining({ structuredContent: { n: 4 } }) })]);
  const old = nonce();
  render({ ...page, version: 3, spec: { html: '<p>nuevo</p>', data: { n: 4 } } });
  expect((web().props.source as { html: string }).html).toContain('&lt;p&gt;nuevo&lt;/p&gt;');
  expect(nonce()).not.toBe(old);
  // The old relay's nonce no longer gets through.
  mockInjectJavaScript.mockClear();
  fromPage({ id: 1, method: 'ping' }, old);
  expect(mockInjectJavaScript).not.toHaveBeenCalled();
});

test('an event queued by an old WebView cannot reach its replacement', () => {
  render();
  const oldNonce = nonce();
  const oldOnMessage = web().props.onMessage as (event: object) => void;
  render({ ...page, version: 2, spec: { html: '<p>replacement</p>' } });
  expect(nonce()).not.toBe(oldNonce);
  mockInjectJavaScript.mockClear();
  act(() => oldOnMessage({ nativeEvent: { data: JSON.stringify({
    relay: oldNonce, message: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
  }) } }));
  expect(mockInjectJavaScript).not.toHaveBeenCalled();
});

test('only iOS asks for a nonpersistent data store; Android relies on osdyLockdown and keeps the shared cookie jar', () => {
  render();
  expect(web().props.incognito).toBe(false);
  const os = Platform.OS;
  Object.assign(Platform, { OS: 'ios' });
  try {
    render({ ...page, version: 2 });
    expect(web().props.incognito).toBe(true);
  } finally {
    Object.assign(Platform, { OS: os });
  }
});
