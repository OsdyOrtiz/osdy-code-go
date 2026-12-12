import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { openBrowserAsync } from 'expo-web-browser';
import { Connection } from '../../connection';
import type { Activity } from '../../protocol';
import { setLanguage, strings } from '../../strings';
import { alpha } from '../../ui/palette';
import { colors, currentTheme, DEFAULT_THEME, setTheme } from '../../ui/theme';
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
    FlatList: 'FlatList', Image: 'Image', KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal',
    Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
    Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392, height: 800 }),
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
jest.mock('expo-secure-store', () => ({ getItem: jest.fn(), setItemAsync: jest.fn(async () => {}) }));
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
const NOW = Date.UTC(2026, 6, 15, 12, 0);
const sonnet = { id: 'claude-sonnet-4-5', name: 'Claude Sonnet 4.5', provider: 'anthropic' };
const gpt = { id: 'gpt-5', name: 'GPT-5', provider: 'openai-codex' };
const local = { id: 'local', name: 'Local' };
const realComposer = {
  models: [sonnet, gpt, local],
  model: sonnet,
  thinkingLevels: ['off', 'minimal', 'low', 'medium', 'high'],
  thinkingLevel: 'medium',
  context: { tokens: 51234, window: 200000, percent: 26 },
  compacting: false,
  plan: { name: 'plus', windows: [
    { label: '5-hour limit', percent: 42, resetsAt: NOW + (2 * 60 + 5) * 60_000 },
    { label: 'Weekly · all models', percent: 9 },
  ] },
  futureField: 'ignore me',
};

let root: Root;
let connection: Connection;
let socket: Socket;
let renderScreen: (key?: string) => void;
const originalSocket = globalThis.WebSocket;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, WebSocket: Socket });
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  jest.mocked(useReducedMotion).mockReturnValue(true);
  jest.mocked(openBrowserAsync).mockClear();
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
  // A key change remounts the screen, as App does when the theme changes.
  renderScreen = (key = 'screen') => act(() => root.render(<AgentScreen key={key} agentId={agentId} gone={false}
    status="connected" connection={connection} onDropDialog={jest.fn()} listen={(_, listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    }} />));
  renderScreen();
  expect(socket.sent[1]).toEqual({ id: '2', method: 'subscribe', params: { agentId } });
  socket.receive({ id: '2', result: {} });
});
afterEach(() => {
  act(() => root.unmount());
  connection.close();
  globalThis.WebSocket = originalSocket;
  jest.restoreAllMocks();
  setLanguage('es');
  setTheme(DEFAULT_THEME);
});

const all = (match: (node: Root['container']) => boolean) => root.container.queryAll(match);
const texts = () => all((node) => node.type === 'Text').map((node) => node.children.join(''));
const bar = () => all((node) => node.props.testID === 'composer-bar')[0];
const barButtons = () => bar().queryAll((node) => node.type === 'Pressable').map((node) => node.props.accessibilityLabel);
const meter = () => all((node) => node.props.testID === 'context-meter')[0];
const island = () => all((node) => node.props.accessibilityLabel === 'Tareas 0 de 1')[0];
const strip = () => all((node) => node.props.testID === 'chat-status-strip')[0];
const usageButton = () => bar().queryAll((node) => node.type === 'Pressable' &&
  String(node.props.accessibilityLabel).startsWith('Consumo'))[0];
const nodeTexts = (node: Root['container']) => node.queryAll((child) => child.type === 'Text').map((child) => child.children.join(''));
const arc = (node: Root['container']) => node.queryAll((child) => child.type === 'Circle' && child.props.strokeDasharray)[0]
  ?.props.strokeDasharray;
const ringArc = (percent: number) => `${2 * Math.PI * 13 * percent / 100} ${2 * Math.PI * 13}`;
const sheetTexts = () => all((node) => node.type === 'Modal')
  .flatMap((modal) => modal.queryAll((node) => node.type === 'Text').map((node) => node.children.join('')));
const radios = () => all((node) => node.props.accessibilityRole === 'radio')
  .map(({ props }) => [props.accessibilityLabel, props.accessibilityState.checked]);
const sliders = () => all((node) => node.props.accessibilityRole === 'adjustable');
const press = (label: string) => {
  const targets = all((node) => node.type === 'Pressable' && (node.props.accessibilityLabel === label ||
    (!node.props.accessibilityLabel && node.queryAll((child) => child.type === 'Text' && child.children.join('') === label).length > 0)));
  expect(targets).toHaveLength(1);
  expect(targets[0].props.disabled).not.toBe(true);
  act(() => targets[0].props.onPress());
};
const closeSheet = () => {
  const [modal] = all((node) => node.type === 'Modal');
  act(() => modal.props.onRequestClose());
};
const snapshot = (fields: object, epoch = 2) => act(() => socket.receive({
  event: 'snapshot', data: { agentId, epoch, omitted: 0, items: [{ kind: 'user', text: 'Hola' }], ...fields },
}));
const patch = (fields: object) => act(() => socket.receive({
  event: 'patch', data: { agentId, epoch: 2, from: 1, items: [], running: false, ...fields },
}));
const reply = (id: string, body: object) => act(async () => socket.receive({ id, ...body }));
const sentAfterSubscribe = () => socket.sent.slice(2);
const beats = () => ['surge-comet', 'surge-flare', 'surge-core', 'surge-hatch']
  .filter((id) => all((node) => node.props.testID === id).length > 0);
const openSlider = () => {
  press('Esfuerzo: Medio');
  act(() => sliders()[0].props.onLayout({ nativeEvent: { layout: { width: 300 } } }));
};

test('a snapshot composer shows the real model, level, context meter and plan windows', () => {
  snapshot({ composer: realComposer });
  expect(barButtons()).toEqual(['Adjuntar archivo', 'Modelo: Claude Sonnet 4.5', 'Esfuerzo: Medio', 'Consumo: 42%', 'Enviar']);
  expect(bar().queryAll((node) => node.type === 'Text').map((node) => node.children.join('')))
    .toEqual(['Claude Sonnet 4.5', '·', 'Medio', '42%']);

  press('Modelo: Claude Sonnet 4.5');
  expect(radios()).toEqual([['Claude Sonnet 4.5 · anthropic', true], ['GPT-5 · openai-codex', false], ['Local', false]]);
  // The model sheet holds no effort: that has its own sheet.
  expect(sheetTexts()).toContain('Modelo');
  expect(sheetTexts()).not.toContain('Esfuerzo');
  expect(sliders()).toHaveLength(0);
  closeSheet();
  press('Esfuerzo: Medio');
  expect(radios()).toEqual([]);
  expect(sliders()[0].props.accessibilityValue).toEqual({ text: 'Medio' });
  expect(sheetTexts()).toEqual(expect.arrayContaining(['Esfuerzo', 'no', 'mín', 'bajo', 'med', 'alto']));
  expect(sheetTexts()).not.toContain('m.alto');
  // Model, effort and RDD are real: no simulated marks; without the desktop's review state there is no RDD row.
  expect(sheetTexts()).not.toContain('Simulado');
  expect(sheetTexts()).not.toContain('Modo de revisión (RDD)');
  expect(sheetTexts()).not.toContain('ignore me');
  closeSheet();

  press('Contexto: 26%');
  const number = new Intl.NumberFormat('es-ES');
  expect(sheetTexts()).toEqual(expect.arrayContaining([
    'Uso del contexto', '26%', number.format(51234), number.format(200000 - 51234), number.format(200000),
    'Compactar conversación', 'Límites del plan', 'plus', '5-hour limit', '42%', 'Se restablece en 2 h 5 min',
    'Weekly · all models', '9%',
  ]));
  // The weekly window has no reset time.
  expect(sheetTexts().filter((text) => text.startsWith('Se restablece'))).toEqual(['Se restablece en 2 h 5 min']);
  expect(sheetTexts()).not.toContain('Simulado');
});

test('the English plan shows the relative reset; an estimated context gets a ~', () => {
  setLanguage('en');
  snapshot({ composer: { ...realComposer, context: { tokens: 1200, window: 200000, percent: 1, estimated: true },
    plan: { windows: [{ label: '5-hour limit', percent: 100, resetsAt: NOW + 3 * 86_400_000 + 3_600_000 },
      { label: 'Due', percent: 5, resetsAt: NOW - 1 }] } } });
  expect(meter()?.props.accessibilityLabel).toBe('Context: ~1%');
  press('Context: ~1%');
  expect(sheetTexts()).toEqual(expect.arrayContaining(['~1%', `~${(1200).toLocaleString('en-US')}`,
    'Resets in 3 d 1 h', 'Resets shortly']));
});

test('a patch with composer replaces it whole; a patch without it keeps it', () => {
  snapshot({ composer: realComposer });
  patch({ items: [{ kind: 'message', text: 'Nuevo' }] });
  expect(barButtons()).toEqual(['Adjuntar archivo', 'Modelo: Claude Sonnet 4.5', 'Esfuerzo: Medio', 'Consumo: 42%', 'Enviar']);
  expect(meter()?.props.accessibilityLabel).toBe('Contexto: 26%');
  patch({ from: 2, composer: { models: [gpt], model: gpt, compacting: false } });
  expect(barButtons()).toEqual(['Adjuntar archivo', 'Modelo: GPT-5', 'Consumo', 'Enviar']);
  expect(meter()).toBeUndefined();
  patch({ from: 2, agentId: 'other', composer: realComposer });
  patch({ from: 2, epoch: 3, composer: realComposer });
  expect(barButtons()).toEqual(['Adjuntar archivo', 'Modelo: GPT-5', 'Consumo', 'Enviar']);
  // A malformed composer drops the whole frame.
  patch({ from: 2, items: [{ kind: 'message', text: 'Roto' }], composer: { ...realComposer, compacting: 'no' } });
  expect(texts()).not.toContain('Roto');
});

test('choosing a model sends its id and provider; the button follows the next patch', async () => {
  snapshot({ composer: realComposer });
  press('Modelo: Claude Sonnet 4.5');
  press('GPT-5 · openai-codex');
  expect(sentAfterSubscribe()).toEqual([
    { id: '3', method: 'set_model', params: { agentId, model: 'gpt-5', provider: 'openai-codex' } },
  ]);
  await reply('3', { result: { model: gpt } });
  expect(barButtons()).toContain('Modelo: Claude Sonnet 4.5');
  patch({ composer: { ...realComposer, model: gpt, thinkingLevels: ['low', 'medium', 'high'], thinkingLevel: 'low' } });
  expect(barButtons()).toEqual(expect.arrayContaining(['Modelo: GPT-5', 'Esfuerzo: Bajo']));
  expect(radios()).toEqual([['Claude Sonnet 4.5 · anthropic', false], ['GPT-5 · openai-codex', true], ['Local', false]]);

  press('Local');
  expect(sentAfterSubscribe()[1]).toEqual({ id: '4', method: 'set_model', params: { agentId, model: 'local' } });
  await reply('4', { error: { code: 'not_ready', message: 'refused' } });
  expect(sheetTexts()).toContain('El escritorio no cambió el modelo.');
  expect(barButtons()).toEqual(expect.arrayContaining(['Modelo: GPT-5', 'Esfuerzo: Bajo']));
});

test('a level moves at once, is sent, and its surge plays only after the desktop accepts it', async () => {
  jest.mocked(useReducedMotion).mockReturnValue(false);
  snapshot({ composer: realComposer });
  openSlider();
  press('alto');
  expect(sentAfterSubscribe()).toEqual([{ id: '3', method: 'set_thinking_level', params: { agentId, level: 'high' } }]);
  expect(sliders()[0].props.accessibilityValue).toEqual({ text: 'Alto' });
  expect(barButtons()).toContain('Esfuerzo: Alto');
  expect(beats()).toEqual([]);
  await reply('3', { result: { level: 'high' } });
  expect(beats()).toEqual(['surge-comet', 'surge-flare', 'surge-core', 'surge-hatch']);
  expect(barButtons()).toContain('Esfuerzo: Alto');
  patch({ composer: { ...realComposer, thinkingLevel: 'high' } });
  expect(barButtons()).toContain('Esfuerzo: Alto');
});

test('a rejected level reverts the slider and the button with a short error and no surge', async () => {
  jest.mocked(useReducedMotion).mockReturnValue(false);
  snapshot({ composer: realComposer });
  openSlider();
  press('alto');
  expect(barButtons()).toContain('Esfuerzo: Alto');
  await reply('3', { error: { code: 'not_ready', message: 'refused' } });
  expect(sliders()[0].props.accessibilityValue).toEqual({ text: 'Medio' });
  expect(barButtons()).toContain('Esfuerzo: Medio');
  expect(sheetTexts()).toContain('El escritorio no aceptó el esfuerzo.');
  expect(beats()).toEqual([]);
});

test('the levels follow the model, and a model that does not think has no effort section', () => {
  snapshot({ composer: realComposer });
  patch({ composer: { ...realComposer, thinkingLevels: ['low', 'medium', 'high', 'xhigh', 'max'], thinkingLevel: 'max' } });
  expect(barButtons()).toContain('Esfuerzo: Máximo');
  press('Esfuerzo: Máximo');
  expect(sliders()[0].props.accessibilityValue).toEqual({ text: 'Máximo' });
  expect(sheetTexts()).toEqual(expect.arrayContaining(['bajo', 'med', 'alto', 'm.alto', 'máx', 'A fondo']));
  expect(sheetTexts()).not.toContain('no');
  patch({ composer: { ...realComposer, model: local, thinkingLevels: undefined, thinkingLevel: undefined } });
  expect(sliders()).toHaveLength(0);
  expect(sheetTexts()).not.toContain('Esfuerzo');
  expect(barButtons()).toEqual(['Adjuntar archivo', 'Modelo: Local', 'Consumo: 42%', 'Enviar']);
});

test('compact asks first, sends the request and shows compacting while the desktop runs it', async () => {
  snapshot({ composer: realComposer });
  press('Contexto: 26%');
  press('Compactar conversación');
  expect(sheetTexts()).toContain('¿Compactar la conversación? El agente resumirá el historial en el escritorio.');
  press('Cancelar');
  expect(sentAfterSubscribe()).toEqual([]);
  press('Compactar conversación');
  press('Confirmar compactación');
  expect(sentAfterSubscribe()).toEqual([{ id: '3', method: 'compact', params: { agentId } }]);
  const compacting = () => all((node) => node.type === 'Pressable' &&
    node.queryAll((child) => child.type === 'Text' && child.children.join('') === 'Compactando…').length > 0);
  expect(compacting()).toHaveLength(1);
  expect(compacting()[0].props.disabled).toBe(true);
  await reply('3', { result: {} });
  expect(compacting()).toHaveLength(0);
  patch({ composer: { ...realComposer, compacting: true } });
  expect(compacting()[0].props.disabled).toBe(true);
  patch({ composer: { ...realComposer, context: { tokens: 9000, window: 200000, percent: 5 } } });
  expect(compacting()).toHaveLength(0);
  expect(meter()?.props.accessibilityLabel).toBe('Contexto: 5%');

  press('Compactar conversación');
  press('Confirmar compactación');
  await reply('4', { error: { code: 'not_ready', message: 'running' } });
  expect(sheetTexts()).toContain('Ya hay una compactación en curso.');
});

test.each([
  ['es', 'Modelo', 'Modelos y esfuerzo no disponibles en este escritorio.'],
  ['en', 'Model', 'Models and effort are not available on this desktop.'],
] as const)('a desktop without composer state shows a neutral %s button and no fake models', (lang, model, unavailable) => {
  setLanguage(lang);
  snapshot({});
  expect(barButtons()?.slice(1, 2)).toEqual([model]);
  expect(meter()).toBeUndefined();
  press(model);
  expect(sheetTexts()).toContain(unavailable);
  expect(radios()).toEqual([]);
  expect(sliders()).toHaveLength(0);
  expect(texts().some((text) => /gpt|claude/i.test(text))).toBe(false);
  // A later snapshot without composer drops what an earlier one had.
  closeSheet();
  snapshot({ composer: realComposer }, 3);
  snapshot({}, 4);
  expect(barButtons()?.slice(1, 2)).toEqual([model]);
});

test('the context sits immediately before the running-job summary above the input card and opens the context sheet', () => {
  const activity: Activity = {
    subagents: [], jobs: [{ id: 'j1', label: 'Run tests', status: 'running' }],
    todos: [{ id: 1, title: 'Write the parser', status: 'in_progress' }],
  };
  snapshot({ composer: realComposer, activity, git: { branch: null, changes: [] } });
  expect(nodeTexts(strip())).toEqual(['1 en curso', '±', '0', '0']);
  expect(strip().props).toMatchObject({
    accessible: true, accessibilityLabel: '1 tarea en curso · 0 cambios en Git · 0 subagentes en curso',
  });
  const row = meter().parent!;
  expect(row.children.map((child) => typeof child !== 'string' && child.props.testID))
    .toEqual(['context-meter', 'chat-status-strip']);
  expect(row.props.accessible).not.toBe(true);
  // No "Contexto" word: only the ring and the percent.
  expect(nodeTexts(meter())).toEqual(['26%']);
  expect(meter().queryAll((node) => node.type === 'Svg')).toHaveLength(1);
  expect(meter().props).toMatchObject({
    accessibilityRole: 'button', accessibilityLabel: 'Contexto: 26%',
    hitSlop: { top: 10, bottom: 10, left: 8, right: 8 },
  });
  // The row is a sibling immediately before the input card, not inside it.
  const card = all((node) => node.props.testID === 'composer-input-row')[0].parent!;
  const siblings = card.parent!.children;
  expect(siblings[siblings.indexOf(card) - 1]).toBe(row);
  expect(card.queryAll((node) => node.props.testID === 'context-meter')).toHaveLength(0);
  const overlay = island().parent!.parent!;
  expect(overlay.props.pointerEvents).toBe('box-none');
  expect(overlay.props.style).toEqual({ position: 'absolute', top: 8, left: 0, right: 0, zIndex: 1 });
  expect(overlay.queryAll((node) => node.props.testID === 'context-meter')).toHaveLength(0);
  press('Tareas 0 de 1');
  expect(island().props.accessibilityState).toEqual({ expanded: true });
  expect(nodeTexts(overlay)).toContain('Write the parser');
  press('Contexto: 26%');
  expect(sheetTexts()).toEqual(expect.arrayContaining(['Uso del contexto', 'Compactar conversación']));
});

test('the context stays above the input without activity, with ~ for an estimate and – without a percent', () => {
  snapshot({ composer: realComposer });
  expect(meter().parent?.children.map((child) => typeof child !== 'string' && child.props.testID))
    .toEqual(['context-meter', 'chat-status-strip']);
  expect(nodeTexts(strip())).not.toContain('0 en curso');
  expect(island()).toBeUndefined();
  expect(nodeTexts(meter())).toEqual(['26%']);
  patch({ composer: { ...realComposer, context: { tokens: 1200, window: 200000, percent: 1, estimated: true } } });
  expect(nodeTexts(meter())).toEqual(['~1%']);
  patch({ composer: { ...realComposer, context: { tokens: 1200 } } });
  expect(nodeTexts(meter())).toEqual(['–']);
  expect(meter().props.accessibilityLabel).toBe('Contexto: –');
});

test('the usage ring shows the most-used plan window inside and fills to it', () => {
  snapshot({ composer: { ...realComposer, plan: { windows: [{ label: 'A', percent: 9 }, { label: 'B', percent: 68 }] } } });
  expect(usageButton().props.accessibilityLabel).toBe('Consumo: 68%');
  expect(nodeTexts(usageButton())).toEqual(['68%']);
  expect(arc(usageButton())).toBe(ringArc(68));
  expect(usageButton().props.style({ pressed: false })).toEqual(expect.arrayContaining([
    expect.objectContaining({ minWidth: 44, minHeight: 44 })]));
  setLanguage('en');
  patch({ composer: realComposer });
  expect(barButtons()).toContain('Usage: 42%');
});

test('without plan data the usage ring is empty, with no number', () => {
  snapshot({ composer: { ...realComposer, plan: undefined } });
  expect(usageButton().props.accessibilityLabel).toBe('Consumo');
  expect(nodeTexts(usageButton())).toEqual([]);
  expect(arc(usageButton())).toBeUndefined();
  patch({ composer: { ...realComposer, plan: { windows: [] } } });
  expect(usageButton().props.accessibilityLabel).toBe('Consumo');
  expect(nodeTexts(usageButton())).toEqual([]);
});

test('the usage button opens the usage sheet and leaves the context meter alone', () => {
  snapshot({ composer: realComposer });
  press('Consumo: 42%');
  expect(sheetTexts()).toEqual(expect.arrayContaining(['Consumo', 'Suscripción', 'Estadísticas locales']));
  expect(sentAfterSubscribe().map(({ method }) => method)).toEqual(['usage_stats']);
  expect(meter()?.props.accessibilityLabel).toBe('Contexto: 26%');
});

const panelTexts = () => nodeTexts(all((node) => node.type === 'View' && node.props.accessibilityViewIsModal)[0]);

test('the previews tab lists and refreshes dev servers, and opens their URLs without a sheet', async () => {
  snapshot({ composer: realComposer });
  press(strings.openAgentPanel);
  expect(sentAfterSubscribe()).toEqual([]);
  press('Vistas previas');
  const list = expect.objectContaining({ method: 'list_previews', params: { agentId } });
  expect(sentAfterSubscribe()).toEqual([list]);
  await reply(sentAfterSubscribe()[0].id, { result: { previews: [] } });
  press('Actualizar');
  expect(sentAfterSubscribe()).toEqual([list, list]);
  await reply(sentAfterSubscribe()[1].id, { result: { previews: [{ id: 'vite', url: 'http://localhost:5173/' }] } });
  expect(panelTexts()).toEqual(expect.arrayContaining(['Vistas previas', 'Servidores de desarrollo', 'localhost:5173']));
  expect(all((node) => node.type === 'Modal')).toHaveLength(0);
  press('Abrir localhost:5173 en el navegador');
  expect(sentAfterSubscribe()).toEqual([list, list,
    expect.objectContaining({ method: 'open_preview', params: { agentId, previewId: 'vite' } })]);
  const url = 'http://desktop.test:1234/__osdy_preview?token=preview';
  await reply(sentAfterSubscribe()[2].id, { result: { url } });
  expect(openBrowserAsync).toHaveBeenCalledTimes(1);
  expect(openBrowserAsync).toHaveBeenCalledWith(url);
});

test('the previews tab lists the agent\'s running background jobs from activity and stops one', async () => {
  const activity: Activity = { subagents: [], todos: [], jobs: [
    { id: 'job-1', label: 'API backend :5092', status: 'running', startedAt: NOW - 65_000 },
    { id: 'job-2', label: 'old build', status: 'exited', exitCode: 0 },
  ] };
  snapshot({ composer: realComposer, activity });
  press(strings.openAgentPanel);
  press('Vistas previas');
  expect(panelTexts()).toEqual(expect.arrayContaining(['Trabajos en segundo plano', 'API backend :5092', '1:05', 'Detener']));
  expect(panelTexts()).not.toContain('old build');
  press('Detener API backend :5092');
  expect(sentAfterSubscribe()).toEqual([
    expect.objectContaining({ method: 'list_previews', params: { agentId } }),
    expect.objectContaining({ method: 'cancel_job', params: { agentId, jobId: 'job-1' } }),
  ]);
  await reply(sentAfterSubscribe()[1].id, { result: {} });
  expect(panelTexts()).toContain('Deteniendo…');
  patch({ activity: { ...activity, jobs: [{ ...activity.jobs[0], status: 'exited', exitCode: 137 }] } });
  expect(panelTexts()).not.toContain('API backend :5092');
  expect(panelTexts()).toContain('Sin trabajos corriendo.');
});

test('the Memory tab searches, opens details and syncs Engram; closing the panel keeps the chat', async () => {
  snapshot({ composer: realComposer });
  expect(barButtons().slice(-2)).toEqual(['Consumo: 42%', 'Enviar']);
  press(strings.openAgentPanel);
  expect(sentAfterSubscribe()).toEqual([]);
  press('Memoria');
  expect(sentAfterSubscribe()).toEqual([expect.objectContaining({ method: 'engram_memories',
    params: { agentId, scope: 'project', limit: 60 } })]);
  await reply(sentAfterSubscribe()[0].id, { result: { project: 'osdy', items: [] } });
  expect(panelTexts()).toEqual(expect.arrayContaining(['Memoria', 'Engram · osdy', 'Sincronizar']));
  const [search] = all((node) => node.type === 'TextInput' && node.props.accessibilityLabel === 'Buscar en la memoria');
  act(() => search.props.onChangeText('  panel  '));
  act(() => search.props.onSubmitEditing());
  const [, query] = sentAfterSubscribe();
  expect(query).toMatchObject({ method: 'engram_memories', params: { agentId, scope: 'project', query: 'panel' } });
  const memory = { id: 7, title: 'Panel tabs', type: 'decision', project: 'osdy', scope: 'project', revisionCount: 0,
    createdAt: '2026-01-01 10:00:00', updatedAt: '2026-01-02 10:05:00' };
  await reply(query.id, { result: { project: 'osdy', items: [memory] } });
  press('Abrir recuerdo: Panel tabs');
  const detail = sentAfterSubscribe()[2];
  expect(detail).toMatchObject({ method: 'engram_memory', params: { agentId, id: 7 } });
  await reply(detail.id, { result: { ...memory, content: 'Chose icons.' } });
  expect(panelTexts()).toEqual(expect.arrayContaining(['Memoria', 'Chose icons.']));
  press('Volver a los recuerdos');
  expect(panelTexts()).not.toContain('Chose icons.');
  press('Sincronizar');
  const sync = sentAfterSubscribe()[3];
  expect(sync).toMatchObject({ method: 'engram_sync', params: { agentId } });
  await reply(sync.id, { result: { ok: true, message: 'Exported 1 memory' } });
  expect(panelTexts()).toContain('Exported 1 memory');
  expect(all((node) => node.type === 'Modal')).toHaveLength(0);
  const [, close] = all((node) => node.type === 'Pressable' && node.props.accessibilityLabel === strings.closeAgentPanel);
  act(() => close.props.onPress());
  expect(all((node) => node.type === 'View' && node.props.accessibilityViewIsModal)).toHaveLength(0);
  expect(bar()).toBeDefined();
});

test('on a light theme the chat input and its card use that theme, not the dark default', () => {
  const flat = (style: unknown): Record<string, unknown> =>
    Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
  const dark = { ...colors };
  setTheme('GitHub Light');
  renderScreen('light');
  expect(currentTheme().light).toBe(true);
  const [input] = all((node) => node.type === 'TextInput' && node.props.accessibilityLabel === 'Escribe un prompt…');
  expect(input).toBeDefined();
  const palette = Object.values(colors);
  expect(flat(input.props.style).color).toBe(colors.fg);
  expect(colors.fg).not.toBe(dark.fg);
  expect(palette).toContain(input.props.placeholderTextColor);
  expect(input.props.placeholderTextColor).toBe(colors.muted);
  expect(input.props.placeholderTextColor).not.toBe(dark.muted);
  expect(input.props.cursorColor).toBe(colors.accent);
  expect(input.props.selectionHandleColor).toBe(colors.accent);
  expect(input.props.selectionColor).toBe(alpha(colors.accent, 0.4));
  expect(input.props.keyboardAppearance).toBe('light');
  // The card behind the text comes from the light palette (popover and accent), not the dark default.
  const card = flat(all((node) => node.props.testID === 'composer-input-row')[0].parent!.props.style);
  expect(card.backgroundColor).toBe(alpha(colors.popover, 0.78));
  expect(card.backgroundColor).not.toBe(alpha(dark.popover, 0.78));
  expect(card.borderColor).toBe('rgba(9, 105, 218, 0.35)');
});

test('the default dark theme keeps the chat card colors and a dark keyboard', () => {
  const [input] = all((node) => node.type === 'TextInput' && node.props.accessibilityLabel === 'Escribe un prompt…');
  expect(input.props.keyboardAppearance).toBe('dark');
  expect(input.props.placeholderTextColor).toBe('#9096bc');
  const card = Object.assign({}, ...[all((node) => node.props.testID === 'composer-input-row')[0].parent!.props.style]
    .flat(Infinity).filter(Boolean));
  expect(card.backgroundColor).toBe('rgba(32, 27, 56, 0.78)');
  expect(card.borderColor).toBe('rgba(187, 154, 247, 0.35)');
});
