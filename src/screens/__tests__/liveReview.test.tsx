import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { Connection } from '../../connection';
import { setLanguage } from '../../strings';
import { useReducedMotion } from '../../ui/useReducedMotion';
import { AgentScreen } from '../AgentScreen';
import type { RemoteFrame } from '../remoteEvents';

jest.mock('react-native', () => {
  class Value {
    value: number;
    constructor(value: number) { this.value = value; }
    setValue(value: number) { this.value = value; }
    interpolate(config: object) { return { animated: this, config }; }
  }
  const animation = () => ({ start: jest.fn(), stop: jest.fn() });
  return {
    BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
    FlatList: 'FlatList', KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal',
    Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
    Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392 }),
    PanResponder: { create: (panHandlers: object) => ({ panHandlers }) },
    Animated: { View: 'AnimatedView', Value, timing: jest.fn(animation), spring: jest.fn(animation), loop: jest.fn(animation) },
    Easing: { linear: (n: number) => n },
    StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ bottom: 0 }),
}));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Path: 'Path', Circle: 'Circle',
  Ellipse: 'Ellipse', Rect: 'Rect', G: 'G', Defs: 'Defs', LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient', Stop: 'Stop' }));
jest.mock('../../ui/Icon', () => ({ Icon: 'Icon' }));
jest.mock('../../ui/brand/BadgeArt', () => ({ BadgeArt: 'BadgeArt' }));
jest.mock('../../ui/Brand', () => ({ AnimatedLogo: 'AnimatedLogo' }));
jest.mock('../../ui/brand/PairingArt', () => ({ PairingSky: 'PairingSky', PulseRing: 'PulseRing' }));
jest.mock('../../ui/Spinner', () => ({ Spinner: 'Spinner' }));
jest.mock('../../ui/useReducedMotion', () => ({ useReducedMotion: jest.fn(() => true) }));
jest.mock('expo-local-authentication', () => ({}));
jest.mock('../../features/composer/pickers', () => ({ pickFiles: jest.fn(), openFile: jest.fn() }));

class Socket {
  static current: Socket;
  onopen?: () => void;
  onmessage?: (message: { data: string }) => void;
  sent: { id: string; method: string; params?: Record<string, unknown> }[] = [];
  constructor() { Socket.current = this; }
  send(frame: string) { this.sent.push(JSON.parse(frame)); }
  receive(frame: object) { this.onmessage?.({ data: JSON.stringify(frame) }); }
  close() {}
}

const agentId = 'a3';

let root: Root;
let connection: Connection;
let socket: Socket;
const originalSocket = globalThis.WebSocket;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, WebSocket: Socket });
  jest.mocked(useReducedMotion).mockReturnValue(true);
  setLanguage('es');
  root = createRoot({ textComponentTypes: ['Text'] });
  const listeners = new Set<(frame: RemoteFrame) => void>();
  connection = new Connection({ host: 'desktop.test', port: 1234 }, { token: 'test-token' }, {
    onEvent: (frame) => { for (const listener of listeners) listener(frame); },
  });
  connection.start();
  socket = Socket.current;
  socket.onopen?.();
  socket.receive({ id: '1', result: { device: { id: 'phone' }, desktop: { name: 'Test', version: '1' } } });
  act(() => root.render(<AgentScreen agentId={agentId} gone={false} status="connected"
    connection={connection} onDropDialog={jest.fn()} listen={(_, listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    }} />));
  expect(socket.sent[1]).toEqual({ id: '2', method: 'subscribe', params: { agentId } });
  socket.receive({ id: '2', result: {} });
});
afterEach(() => {
  act(() => root.unmount());
  connection.close();
  globalThis.WebSocket = originalSocket;
  jest.restoreAllMocks();
  setLanguage('es');
});

const all = (match: (node: Root['container']) => boolean) => root.container.queryAll(match);
const texts = () => all((node) => node.type === 'Text').map((node) => node.children.join(''));
const strip = () => all((node) => node.props.testID === 'chat-status-strip')[0];
const stripIcons = () => strip().queryAll((node) => node.type === 'Icon').map((node) => node.props.name);
const rddSwitch = () => all((node) => node.type === 'Pressable' && node.props.accessibilityRole === 'switch');
const press = (label: string) => {
  const targets = all((node) => node.type === 'Pressable' && (node.props.accessibilityLabel === label ||
    (!node.props.accessibilityLabel && node.queryAll((child) => child.type === 'Text' && child.children.join('') === label).length > 0)));
  expect(targets).toHaveLength(1);
  expect(targets[0].props.disabled).not.toBe(true);
  act(() => targets[0].props.onPress());
};
const composer = { models: [], model: null, compacting: false };
const snapshot = (fields: object) => act(() => socket.receive({
  event: 'snapshot', data: { agentId, epoch: 2, omitted: 0, items: [], composer, ...fields },
}));
const patch = (fields: object) => act(() => socket.receive({
  event: 'patch', data: { agentId, epoch: 2, from: 0, items: [], running: false, ...fields },
}));
const reply = (id: string, body: object) => act(async () => socket.receive({ id, ...body }));
const sent = () => socket.sent.slice(2);
const openSheet = () => press('Modelo');

test('the strip and the sheet show the desktop review state and its scope', () => {
  snapshot({ review: { state: 'enabled', scope: 'default' } });
  expect(strip().props.accessibilityLabel).toContain('RDD activado (predeterminado)');
  expect(strip().props.accessibilityHint).toBeUndefined();
  expect(stripIcons()).toContain('eye');
  openSheet();
  expect(rddSwitch()).toHaveLength(1);
  expect(rddSwitch()[0].props.accessibilityState).toEqual({ checked: true, disabled: false });
  expect(texts()).toEqual(expect.arrayContaining(['Modo de revisión (RDD)', 'Activado', 'Predeterminado']));
  expect(texts()).not.toContain('Simulado');

  patch({ review: { state: 'disabled', scope: 'global' } });
  expect(strip().props.accessibilityLabel).toContain('RDD desactivado (todos los repositorios)');
  expect(stripIcons()).toContain('eye-off');
  expect(rddSwitch()[0].props.accessibilityState).toEqual({ checked: false, disabled: false });
  expect(texts()).toEqual(expect.arrayContaining(['Desactivado', 'Todos los repositorios']));

  patch({ review: { state: 'unknown' } });
  expect(strip().props.accessibilityLabel).toContain('RDD desconocido');
  expect(texts()).toContain('Desconocido');

  patch({ review: { state: 'enabled', scope: 'repository', changing: true } });
  expect(strip().props.accessibilityLabel).toContain('RDD activado (este repositorio)');
  expect(rddSwitch()[0].props.accessibilityState).toEqual({ checked: true, disabled: true });
  expect(texts()).toEqual(expect.arrayContaining(['Este repositorio', 'Cambiando…']));
});

test('without review, or once a patch removes it, the strip and the sheet hide RDD', () => {
  snapshot({});
  expect(strip().props.accessibilityLabel ?? '').not.toContain('RDD');
  expect(stripIcons()).not.toContain('eye');
  expect(stripIcons()).not.toContain('eye-off');
  openSheet();
  expect(rddSwitch()).toHaveLength(0);
  expect(texts()).not.toContain('Modo de revisión (RDD)');
  patch({ review: { state: 'enabled', scope: 'default' } });
  expect(rddSwitch()).toHaveLength(1);
  patch({});
  expect(rddSwitch()).toHaveLength(1);
  patch({ review: null });
  expect(rddSwitch()).toHaveLength(0);
  expect(strip().props.accessibilityLabel ?? '').not.toContain('RDD');
});

test('turning RDD off asks the scope, shows the desktop confirmation and confirms with its token', async () => {
  snapshot({ review: { state: 'enabled', scope: 'default' } });
  openSheet();
  press('Modo de revisión (RDD)');
  expect(texts()).toEqual(expect.arrayContaining(['¿Desactivar RDD?', 'En este repositorio', 'En todos los repositorios']));
  expect(sent()).toEqual([]);
  press('En este repositorio');
  expect(sent()).toEqual([{ id: '3', method: 'set_review_mode', params: { agentId, enabled: false, scope: 'repository' } }]);
  const text = 'Turn review mode off for this repository?\n\nReviews stop here; other repositories keep theirs.';
  await reply('3', { result: { confirm: { text, token: 'r1' } } });
  expect(texts()).toContain(text);
  press('Confirmar');
  expect(sent()[1]).toEqual({ id: '4', method: 'confirm_review_mode', params: { agentId, token: 'r1' } });
  await reply('4', { result: { state: 'disabled' } });
  expect(texts()).not.toContain(text);
  expect(rddSwitch()[0].props.accessibilityState.disabled).toBe(false);
  patch({ review: { state: 'disabled', scope: 'repository' } });
  expect(rddSwitch()[0].props.accessibilityState.checked).toBe(false);
});

test('declining the confirmation sends nothing; a change applied directly needs no confirmation', async () => {
  snapshot({ review: { state: 'disabled', scope: 'repository' } });
  openSheet();
  press('Modo de revisión (RDD)');
  expect(texts()).toContain('¿Activar RDD?');
  press('En todos los repositorios');
  expect(sent()).toEqual([{ id: '3', method: 'set_review_mode', params: { agentId, enabled: true, scope: 'global' } }]);
  await reply('3', { result: { confirm: { text: 'Turn review mode on everywhere?', token: 'r2' } } });
  press('Cancelar');
  expect(texts()).not.toContain('Turn review mode on everywhere?');
  expect(sent()).toHaveLength(1);

  press('Modo de revisión (RDD)');
  press('En este repositorio');
  await reply('4', { result: { state: 'enabled' } });
  expect(sent().map(({ method }) => method)).toEqual(['set_review_mode', 'set_review_mode']);
  expect(texts()).not.toContain('Confirmar');
  expect(rddSwitch()[0].props.accessibilityState.disabled).toBe(false);
});

test('a stale token asks again and lets the user retry', async () => {
  setLanguage('en');
  snapshot({ review: { state: 'enabled', scope: 'default' } });
  press('Model');
  press('Review mode (RDD)');
  press('In this repository');
  await reply('3', { result: { confirm: { text: 'Turn it off?', token: 'old' } } });
  press('Confirm');
  await reply('4', { error: { code: 'bad_request', message: 'Unknown or stale confirmation token; ask again with set_review_mode' } });
  expect(texts()).toContain('The confirmation expired. Try again.');
  expect(texts()).not.toContain('Turn it off?');
  press('Review mode (RDD)');
  press('In this repository');
  expect(sent().at(-1)).toEqual({ id: '5', method: 'set_review_mode', params: { agentId, enabled: false, scope: 'repository' } });
});

test('a busy or unavailable review switch shows the desktop refusal', async () => {
  snapshot({ review: { state: 'enabled', scope: 'default' } });
  openSheet();
  press('Modo de revisión (RDD)');
  press('En este repositorio');
  await reply('3', { error: { code: 'not_ready', message: 'busy' } });
  expect(texts()).toContain('RDD no está disponible ahora o ya hay un cambio en curso.');
  expect(rddSwitch()[0].props.accessibilityState.disabled).toBe(false);
});

test('a malformed review, or null on a snapshot, drops the whole frame', () => {
  snapshot({ review: { state: 'enabled', scope: 'default' } });
  patch({ items: [{ kind: 'message', text: 'Roto' }], review: { state: 'maybe' } });
  patch({ items: [{ kind: 'message', text: 'Roto' }], review: { state: 'enabled', changing: false } });
  expect(texts()).not.toContain('Roto');
  act(() => socket.receive({ event: 'snapshot', data: { agentId, epoch: 3, omitted: 0,
    items: [{ kind: 'message', text: 'Roto' }], review: null } }));
  expect(texts()).not.toContain('Roto');
  expect(strip().props.accessibilityLabel).toContain('RDD activado (predeterminado)');
});
