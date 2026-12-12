import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError, type Connection, type ConnectionStatus } from '../../connection';
import { setLanguage } from '../../strings';
import { currentTheme, DEFAULT_THEME, setTheme, themes } from '../../ui/theme';
import { TerminalScreen } from '../TerminalScreen';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return { StyleSheet, View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView',
    KeyboardAvoidingView: 'KeyboardAvoidingView', Platform: { OS: 'android' } };
});

jest.mock('expo-secure-store', () => ({ getItem: () => null, setItemAsync: async () => {} }));

const mockInjectJavaScript = jest.fn<void, [string]>();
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
  setLanguage('en');
  mockInjectJavaScript.mockReset();
  root = createRoot();
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
  setTheme(DEFAULT_THEME);
});

const size = { cols: 48, rows: 20 };
const terminalId = 'term';
const attach = ['term_attach', { terminalId, ...size }];
const payload = (data: string) => ({ kind: 'data', data });
const sizeMessage = { kind: 'size', ...size };

function render() {
  let listener: Parameters<Connection['listen']>[0] = {};
  let resolveAttach: (value: unknown) => void = () => {};
  let rejectAttach: (error: unknown) => void = () => {};
  const request = jest.fn((method: string, _params: object, _options: { generation: number }) =>
    method === 'term_attach' ? new Promise((yes, no) => { resolveAttach = yes; rejectAttach = no; }) : Promise.resolve({}));
  const connection = {
    request, generation: 1,
    listen: (value: typeof listener) => {
      listener = value;
      listener.onStatus?.('connected');
      return () => { listener = {}; };
    },
  } as unknown as Connection;
  act(() => root.render(<TerminalScreen connection={connection} terminalId={terminalId} title="zsh" />));
  return {
    calls: () => request.mock.calls.map(([method, params]) => [method, params]),
    attachReply: (snapshot = '', offset = 0) => act(async () => resolveAttach({ snapshot, offset })),
    error: (code: string) => act(async () => rejectAttach(new RemoteError(code))),
    event: (event: string, data: object) => act(async () => listener.onEvent?.({ event, data: { terminalId, ...data } })),
    status: (status: ConnectionStatus) => act(() => listener.onStatus?.(status)),
  };
}

const web = () => {
  const [node] = root.container.queryAll((child) => child.type === 'WebView');
  expect(node).toBeDefined();
  return node;
};
const texts = () => root.container.queryAll((node) => node.type === 'Text').map((node) => node.children[0]);
const source = () => (web().props.source as { html: string; baseUrl: string });
const key = (name: string) => {
  const [button] = root.container.queryAll((node) => node.type === 'Pressable' &&
    node.children.some((child) => typeof child !== 'string' && child.children[0] === name));
  expect(button).toBeDefined();
  return button;
};
const press = (name: string) => act(() => (key(name).props.onPress as () => void)());
const postRaw = (data: string) => act(() => (web().props.onMessage as (event: object) => void)({ nativeEvent: { data } }));
const post = (message: object) => postRaw(JSON.stringify(message));
const ready = () => { post({ kind: 'ready' }); post(sizeMessage); };
const delivered = () => mockInjectJavaScript.mock.calls.map(([script]) =>
  JSON.parse(/^window\.__osdyTerminal\((.*)\);true;$/s.exec(script)![1]));

test('runs bundled xterm and the fit addon offline in a keyboard-aware, locked-down WebView', () => {
  render();
  const props = web().props;
  expect(source().baseUrl).toBe('about:blank');
  expect(source().html).toMatch(/<script>[^<]*Copyright.*xterm\.js authors/s);
  expect(source().html).toContain('FitAddon');
  expect(source().html).toContain("default-src 'none'");
  expect(source().html).not.toMatch(/<script\b[^>]*\bsrc\s*=/i);
  expect(props).toMatchObject({
    javaScriptEnabled: true, allowFileAccess: false, allowFileAccessFromFileURLs: false,
    allowUniversalAccessFromFileURLs: false, sharedCookiesEnabled: false, thirdPartyCookiesEnabled: false,
    setSupportMultipleWindows: false, javaScriptCanOpenWindowsAutomatically: false,
    mixedContentMode: 'never', domStorageEnabled: false, cacheEnabled: false, geolocationEnabled: false,
    mediaCapturePermissionGrantType: 'deny', allowsLinkPreview: false, webviewDebuggingEnabled: false,
    allowsBackForwardNavigationGestures: false, originWhitelist: ['*'],
  });
  const allow = props.onShouldStartLoadWithRequest as (request: object) => boolean;
  expect(allow({ url: 'about:blank' })).toBe(true);
  for (const url of ['https://example.com/', 'file:///local', 'intent://open', 'javascript:alert(1)', 'about:srcdoc']) {
    expect(allow({ url })).toBe(false);
  }
  expect(root.container.queryAll((node) => node.type === 'KeyboardAvoidingView')[0].props.behavior).toBe('padding');
  expect(root.container.queryAll((node) => node.type === 'ScrollView')[0].props.keyboardShouldPersistTaps).toBe('always');
  expect(texts()).toEqual(expect.arrayContaining(['zsh', 'Connecting to terminal…']));
});

test('bridges ready, fit size, input, snapshot, bytes, resize and live theme without reloading', async () => {
  const terminal = render();
  const initial = source();
  post(sizeMessage);
  post(payload('before ready'));
  expect(terminal.calls()).toEqual([]);
  expect(delivered()).toEqual([]);
  post({ kind: 'ready' });
  postRaw('not JSON');
  post({ kind: 'size', cols: 501, rows: 20 });
  post({ kind: 'size', cols: 48.5, rows: 20 });
  post({ kind: 'data', data: 5 });
  expect(terminal.calls()).toEqual([]);
  expect(delivered()).toEqual([{
    kind: 'theme', theme: expect.objectContaining({ background: currentTheme().palette.well, foreground: currentTheme().palette.fg }),
  }]);
  post(sizeMessage);
  post(payload('before attach'));
  expect(terminal.calls()).toEqual([attach]);
  const snapshot = '\x1b[H</script>\u2028';
  await terminal.attachReply(snapshot, 10);
  expect(texts()).toContain('Terminal connected');
  expect(mockInjectJavaScript.mock.lastCall?.[0]).not.toContain('</script>');
  expect(mockInjectJavaScript.mock.lastCall?.[0]).not.toContain('\u2028');
  expect(delivered().at(-1)).toEqual({ kind: 'reset', snapshot, ...size });
  await terminal.event('term_output', { offset: 10, data: 'AOM=' });
  await terminal.event('term_size', { cols: 100, rows: 40 });
  expect(delivered().slice(-2)).toEqual([{ kind: 'write', data: 'AOM=' }, { kind: 'resize', cols: 100, rows: 40 }]);
  expect(terminal.calls()).toEqual([attach]);
  post(payload('é\r'));
  post({ kind: 'size', cols: 46, rows: 12 });
  expect(terminal.calls()).toEqual([attach,
    ['term_input', { terminalId, data: 'é\r' }], ['term_resize', { terminalId, cols: 46, rows: 12 }],
  ]);
  act(() => setTheme(themes.find((theme) => theme.name !== DEFAULT_THEME)!.name));
  expect(delivered().at(-1)).toMatchObject({ kind: 'theme', theme: { background: currentTheme().palette.well } });
  expect(source()).toBe(initial);
  act(() => root.render(<></>));
  expect(terminal.calls().at(-1)).toEqual(['term_detach', { terminalId }]);
});

test('forwards each extra key and applies Ctrl to only the next key', async () => {
  const terminal = render();
  expect(key('Esc').props.disabled).toBe(true);
  ready();
  await terminal.attachReply();
  for (const name of ['Esc', 'Tab', '←', '↑', '↓', '→', '|', '~', '/', '-']) press(name);
  press('Ctrl');
  expect(key('Ctrl').props.accessibilityState).toMatchObject({ selected: true });
  post(payload('c'));
  expect(key('Ctrl').props.accessibilityState).toMatchObject({ selected: false });
  post(payload('c'));
  press('Ctrl');
  press('←');
  expect(terminal.calls()).toEqual([attach, ...[
    '\x1b', '\t', '\x1b[D', '\x1b[A', '\x1b[B', '\x1b[C', '|', '~', '/', '-', '\x03', 'c', '\x1b[1;5D',
  ].map((data) => ['term_input', { terminalId, data }])]);
});

test.each([7, null])('shows a closed terminal (%s) and disables input', async (code) => {
  const terminal = render();
  ready();
  await terminal.attachReply();
  terminal.status('waiting');
  expect(texts()).toContain('Connecting to terminal…');
  expect(key('Tab').props.disabled).toBe(true);
  terminal.status('connected');
  await terminal.attachReply();
  await terminal.event('term_exit', { code });
  expect(texts()).toContain(code === null ? 'Terminal closed' : 'Terminal exited (code 7)');
  expect(key('Tab').props.disabled).toBe(true);
  post(payload('no input'));
  expect(terminal.calls()).toEqual([attach, attach]);
});

test('shows the localized update instruction when the desktop does not support terminals', async () => {
  setLanguage('es');
  const terminal = render();
  ready();
  await terminal.error('unknown_method');
  expect(texts()).toContain('Actualiza Osdy Code Desktop para usar terminales.');
  expect(key('Ctrl').props.disabled).toBe(true);
  post(payload('no input'));
  expect(terminal.calls()).toEqual([attach]);
});

test('only sends user input from the bundled xterm, not its automatic reports', async () => {
  const terminal = render();
  const [bundle, , bootstrap] = [...source().html.matchAll(/<script>(.*?)<\/script>/gs)].map(([, script]) => script);
  const { Terminal: Xterm } = new Function('module', 'exports', bundle + ';return module.exports;')(
    { exports: {} }, {}) as typeof import('@xterm/xterm');
  let emulator!: InstanceType<typeof Xterm>;
  const Terminal = class extends Xterm {
    constructor(options: ConstructorParameters<typeof Xterm>[0]) {
      super(options);
      emulator = this;
    }
    override open() {
      // Keep the bundled parser and clipboard logic, but stand in for the browser renderer.
      const { _core: core } = this as unknown as { _core: { textarea: object; _themeService: object } };
      core.textarea = { value: '' };
      core._themeService = { colors: { foreground: 0x112233ff } };
    }
  };
  const FitAddon = { FitAddon: class { activate() {} dispose() {} proposeDimensions() { return size; } } };
  const ResizeObserver = class { observe() {} };
  const document = { getElementById: () => ({ clientWidth: 360, clientHeight: 320, style: {} }) };
  const onMessage = web().props.onMessage as (event: object) => void;
  const window = { ReactNativeWebView: { postMessage: (data: string) => onMessage({ nativeEvent: { data } }) } };
  mockInjectJavaScript.mockImplementation((script) => { new Function('window', script)(window); });
  await act(async () => {
    new Function('Terminal', 'FitAddon', 'ResizeObserver', 'document', 'window', bootstrap)(
      Terminal, FitAddon, ResizeObserver, document, window);
  });
  const nextParsed = () => new Promise<void>((resolve) => {
    const subscription = emulator.onWriteParsed(() => { subscription.dispose(); resolve(); });
  });
  try {
    const snapshotParsed = nextParsed();
    await terminal.attachReply();
    await snapshotParsed;
    const emitted = jest.fn();
    emulator.onData(emitted);
    const queries = ['\x1b[6n', '\x1b[c', '\x1b[>c', '\x1b[?1$p', '\x1b[5n', '\x1b]10;?\x07', '\x1b[?1004h', '\x1b[?1;1004h', '\x1b[?47h', '\x1b[?1047h'];
    const outputParsed = nextParsed();
    await terminal.event('term_output', { offset: 0, data: btoa(queries.join('')) });
    await outputParsed;
    const cursorReport = '\x1b[1;1R';
    // The combined set still applies its other modes; only the focus report is held back.
    expect(emitted.mock.calls.flat().filter((data) => data !== '\x1b[I' && data !== '\x1b[O')).toEqual([]);
    expect(emulator.modes.applicationCursorKeysMode).toBe(true);
    // Like the desktop, the phone ignores the legacy alternate-screen modes 47 and 1047.
    expect(emulator.buffer.active.type).toBe('normal');
    expect(terminal.calls()).toEqual([attach]);
    act(() => {
      emulator.input('z');
      emulator.paste('echo café');
      emulator.paste(cursorReport);
    });
    expect(terminal.calls()).toEqual([attach, ...['z', 'echo café', cursorReport].map((data) =>
      ['term_input', { terminalId, data }])]);
  } finally {
    emulator.dispose();
  }
});

test('the page serializes xterm writes, reset and resize, and only reports layout-driven size', async () => {
  render();
  const code = [...source().html.matchAll(/<script>(.*?)<\/script>/gs)].at(-1)![1];
  const host = { clientWidth: 360, clientHeight: 320 };
  const native: object[] = [];
  const writes: unknown[] = [];
  let complete: () => void = () => {};
  let typed: (data: string) => void = () => {};
  let layout: () => void = () => {};
  let dimensions = size;
  const resize = jest.fn();
  const reset = jest.fn();
  const window = { ReactNativeWebView: { postMessage: (data: string) => native.push(JSON.parse(data)) },
    __osdyTerminal: (_message: object) => {} };
  const Terminal = class {
    parser = { registerCsiHandler() {}, registerDcsHandler() {}, registerOscHandler() {} };
    open() {}
    loadAddon() {}
    onData(callback: typeof typed) { typed = callback; }
    resize = resize;
    reset = reset;
    write(data: string | Uint8Array, callback: typeof complete) { writes.push(data); complete = callback; }
  };
  const FitAddon = { FitAddon: class { proposeDimensions() { return dimensions; } } };
  const ResizeObserver = class { constructor(callback: typeof layout) { layout = callback; } observe() {} };
  new Function('Terminal', 'FitAddon', 'ResizeObserver', 'document', 'window', code)(
    Terminal, FitAddon, ResizeObserver, { getElementById: () => host }, window);
  const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
  await flush();
  expect(native).toEqual([{ kind: 'ready' }, sizeMessage]);
  typed('z');
  expect(native.at(-1)).toEqual(payload('z'));
  window.__osdyTerminal({ kind: 'write', data: '/w==' });
  window.__osdyTerminal({ kind: 'reset', snapshot: 'new screen', ...size });
  window.__osdyTerminal({ kind: 'resize', cols: 100, rows: 40 });
  window.__osdyTerminal({ kind: 'write', data: 'YQ==' });
  await flush();
  expect(writes).toEqual([Uint8Array.of(255)]);
  expect(reset).not.toHaveBeenCalled();
  complete();
  await flush();
  expect(reset).toHaveBeenCalledTimes(1);
  expect(writes).toEqual([Uint8Array.of(255), 'new screen']);
  expect(resize).not.toHaveBeenCalledWith(100, 40);
  complete();
  await flush();
  expect(resize).toHaveBeenLastCalledWith(100, 40);
  expect(writes.at(-1)).toEqual(Uint8Array.of(97));
  complete();
  layout();
  await flush();
  expect(native).toEqual([{ kind: 'ready' }, sizeMessage, payload('z')]);
  dimensions = { cols: 2000, rows: 2000 };
  layout();
  await flush();
  expect(resize).toHaveBeenLastCalledWith(500, 300);
  expect(native.at(-1)).toEqual({ kind: 'size', cols: 500, rows: 300 });
});
