import { act } from 'react';
import { Animated, Text } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError, type Connection } from '../../../connection';
import type { Composer as ComposerState } from '../../../protocol';
import { feedback } from '../../../feedback';
import { language, setLanguage } from '../../../strings';
import { useReducedMotion } from '../../../ui/useReducedMotion';
import { useState } from 'react';
import {
  AttachmentTray, AttachSheet, ComposerBar, ContextMeter, ContextSheet, EffortSheet, ModelSheet, planPercent, useAttachments,
  useLiveComposer,
} from '..';
import { EffortSurge, surgeLevel } from '../EffortSurge';
import { openFile, pickFiles } from '../pickers';

jest.mock('react-native', () => {
  // A stand-in Animated value: setValue is observable and interpolations keep their config.
  class Value {
    value: number;
    constructor(value: number) { this.value = value; }
    setValue(value: number) { this.value = value; }
    interpolate(config: object) { return { animated: this, config }; }
  }
  const animation = () => ({ start: jest.fn(), stop: jest.fn() });
  const { createElement, forwardRef, useImperativeHandle } = jest.requireActual('react');
  // A host ScrollView whose ref records scrollTo calls.
  const ScrollView = forwardRef((props: object, ref: unknown) => {
    useImperativeHandle(ref, () => ({ scrollTo: (options: object) => mockScrollTo(props, options) }));
    return createElement('ScrollView', props);
  });
  return {
    Image: 'Image', Modal: 'Modal', Pressable: 'Pressable', ScrollView, Text: 'Text', TextInput: 'TextInput',
    View: 'View',
    StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
    Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392, height: 800 }),
    PanResponder: { create: (panHandlers: object) => ({ panHandlers }) },
    Animated: {
      View: 'AnimatedView', Value,
      timing: jest.fn(animation), spring: jest.fn(animation), loop: jest.fn(animation),
    },
    Easing: { linear: (n: number) => n },
  };
});
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg',
  Circle: 'Circle', Defs: 'Defs', LinearGradient: 'LinearGradient', RadialGradient: 'RadialGradient', Rect: 'Rect', Stop: 'Stop' }));
jest.mock('../../../ui/Icon', () => ({ Icon: 'Icon' }));
jest.mock('../../../ui/brand/BadgeArt', () => ({ BadgeArt: 'BadgeArt' }));
jest.mock('../../../ui/useReducedMotion', () => ({ useReducedMotion: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView',
}));
// The native pickers and file reads are replaced; the upload protocol runs for real against `request`.
jest.mock('../pickers', () => ({ pickFiles: jest.fn(), openFile: jest.fn() }));
jest.mock('../../../feedback', () => ({ feedback: jest.fn() }));
const mockScrollTo = jest.fn();

const NOW = Date.UTC(2026, 6, 15, 12, 0);
const gpt = { id: 'gpt-5.5', name: 'gpt-5.5', provider: 'openai-codex' };
const mini = { id: 'gpt-5.4-mini', name: 'gpt-5.4-mini', provider: 'openai-codex' };
const opus = { id: 'claude-opus-4.7', name: 'claude-opus-4.7', provider: 'anthropic' };
// The desktop's composer state as a snapshot sends it; tests re-render with the next patch's state.
const desktop: ComposerState = {
  models: [gpt, mini, opus], model: gpt,
  thinkingLevels: ['off', 'minimal', 'low', 'medium', 'high', 'xhigh'], thinkingLevel: 'medium',
  context: { tokens: 54_400, window: 128_000, percent: 43 }, compacting: false,
  plan: { name: 'plus', windows: [
    { label: '5-hour limit', percent: 64, resetsAt: NOW + (2 * 60 + 5) * 60_000 },
    { label: 'Weekly limit', percent: 27, resetsAt: NOW + (4 * 24 + 3) * 3_600_000 },
  ] },
};
const request = jest.fn();
const connection = { generation: 1, request } as unknown as Connection;

function Harness({ composer, generation = 1, onUsagePress }: {
  composer: ComposerState; generation?: number; onUsagePress?: () => void;
}) {
  const attachments = useAttachments({ agentId: 'a1', connection, generation });
  const [menu, setMenu] = useState(false);
  const live = useLiveComposer({ composer, agentId: 'a1', connection, generation: 1 });
  return <>
    <AttachmentTray chips={attachments.chips} notice={attachments.notice} onRemove={attachments.remove} />
    <AttachSheet visible={menu} onClose={() => setMenu(false)}
      onPick={(source) => { setMenu(false); void attachments.attach(source); }} />
    <ContextMeter context={composer.context} onPress={() => live.setSheet('context')} />
    <ComposerBar model={composer.model?.name} effort={composer.thinkingLevels ? live.level : undefined}
      onAttach={() => setMenu(true)} attaching={attachments.picking}
      attachDisabled={attachments.unsupported}
      onModelPress={() => live.setSheet('model')} onEffortPress={() => live.setSheet('effort')} onUsagePress={onUsagePress}
      permission={<Text>Caller permission slot</Text>} send={<Text>Caller send slot</Text>} />
    <ModelSheet visible={live.sheet === 'model'} composer={composer} modelPending={live.modelPending}
      error={live.errorFor('model')} onSelectModel={live.selectModel} onClose={() => live.setSheet(null)} />
    <EffortSheet visible={live.sheet === 'effort'} levels={composer.thinkingLevels} level={live.level}
      error={live.errorFor('effort')} onSelectLevel={live.selectLevel} onClose={() => live.setSheet(null)} />
    <ContextSheet visible={live.sheet === 'context'} composer={composer} compacting={live.compacting}
      error={live.errorFor('context')} onCompact={() => void live.compact()} onClose={() => live.setSheet(null)} />
  </>;
}

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  root = createRoot({ textComponentTypes: ['Text'] });
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  // The desktop accepts every request.
  request.mockReset().mockResolvedValue({});
  jest.mocked(useReducedMotion).mockReturnValue(true);
});
afterEach(() => {
  act(() => root.unmount());
  jest.useRealTimers();
  setLanguage('es');
});

const render = (composer = desktop, generation = 1) =>
  act(() => root.render(<Harness composer={composer} generation={generation} />));
const settle = () => act(async () => {});
const labels = () => root.container.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''));
const press = (label: string) => {
  const target = root.container.queryAll((node) => node.type === 'Pressable' &&
    (node.props.accessibilityLabel === label || node.props.accessibilityLabel == null &&
      node.queryAll((child) => child.type === 'Text' && child.children.join('') === label).length > 0));
  expect(target).toHaveLength(1);
  act(() => { target[0].props.onPress(); });
};
const finishPreviewAction = () => act(async () => { await jest.runAllTimersAsync(); });

const radioStates = () => root.container.queryAll((node) => node.props.accessibilityRole === 'radio')
  .map(({ props }) => [props.accessibilityLabel, props.accessibilityState.checked]);
const adjustables = () => root.container.queryAll((node) => node.props.accessibilityRole === 'adjustable');
const sheetTitle = () => root.container.queryAll((node) => node.type === 'Modal')
  .flatMap((modal) => modal.queryAll((node) => node.type === 'Text' && node.props.accessibilityRole === 'header').slice(0, 1))
  .map((node) => node.children.join(''));
const modelList = () => root.container.queryAll((node) => node.props.testID === 'model-list')[0];
const modelHeaders = () => modelList().queryAll((node) => node.props.accessibilityRole === 'header')
  .map((node) => node.children.join(''));

test('the pill splits into a model button that opens the model sheet and an effort button that opens its own sheet', async () => {
  expect(language).toBe('es');
  render();
  expect(labels()).toEqual(expect.arrayContaining(['gpt-5.5', 'Medio', 'Caller send slot']));
  expect(labels()).not.toContain('Simulado');
  expect(buttonLabels()).toEqual(['Contexto: 43%', 'Adjuntar archivo', 'Modelo: gpt-5.5', 'Esfuerzo: Medio']);
  // The model part opens the model list only: no effort slider, no effort heading.
  press('Modelo: gpt-5.5');
  expect(sheetTitle()).toEqual(['Modelo']);
  expect(labels()).toEqual(expect.arrayContaining(['gpt-5.4-mini', 'claude-opus-4.7']));
  expect(labels()).not.toContain('Modelo y esfuerzo');
  expect(labels()).not.toContain('Esfuerzo');
  expect(adjustables()).toHaveLength(0);
  press('gpt-5.4-mini · openai-codex');
  expect(request).toHaveBeenLastCalledWith('set_model',
    { agentId: 'a1', model: 'gpt-5.4-mini', provider: 'openai-codex' }, { generation: 1 });
  await settle();
  // The model changes with the desktop's next state.
  render({ ...desktop, model: mini });
  press('Cerrar');
  // The effort part opens a separate effort sheet that sends the same request as before.
  press('Esfuerzo: Medio');
  expect(sheetTitle()).toEqual(['Esfuerzo']);
  expect(adjustables()).toHaveLength(1);
  expect(radioStates()).toEqual([]);
  press('alto');
  expect(request).toHaveBeenLastCalledWith('set_thinking_level', { agentId: 'a1', level: 'high' }, { generation: 1 });
  await settle();
  press('Cerrar');
  expect(labels()).toEqual(expect.arrayContaining(['gpt-5.4-mini', 'Alto']));
  expect(labels()).not.toContain('gpt-5.5');
  expect(buttonLabels()).toEqual(['Contexto: 43%', 'Adjuntar archivo', 'Modelo: gpt-5.4-mini', 'Esfuerzo: Alto']);
  setLanguage('en');
  render({ ...desktop, model: mini });
  press('Effort: Medium');
  expect(sheetTitle()).toEqual(['Effort']);
  press('Close');
  press('Model: gpt-5.4-mini');
  expect(sheetTitle()).toEqual(['Model']);
});

test('a model without effort shows only the model part', () => {
  render({ ...desktop, thinkingLevels: undefined, thinkingLevel: undefined });
  expect(buttonLabels()).toEqual(['Contexto: 43%', 'Adjuntar archivo', 'Modelo: gpt-5.5']);
  expect(labels()).not.toContain('Medio');
  expect(labels()).not.toContain('·');
});

test('model sections follow desktop provider metadata and preserve the exact selection route', async () => {
  const direct = { ...gpt, provider: 'openai' };
  const local = { id: 'local-id', name: 'Claude local', provider: 'My Provider' };
  const missing = { id: 'no-provider', name: 'GPT offline' };
  const later = { id: 'later', name: 'Claude alternate', provider: 'openai-codex' };
  const mixed = { ...desktop, models: [gpt, opus, local, direct, missing, later] };
  render(mixed);
  press('Modelo: gpt-5.5');
  expect(modelList().children.flatMap((node) => {
    if (typeof node === 'string') return [];
    if (node.props.accessibilityRole === 'header') return [node.children.join('')];
    return node.props.accessibilityRole === 'radio' ? [node.props.accessibilityLabel] : [];
  })).toEqual([
    'OpenAI', 'gpt-5.5 · openai-codex', 'gpt-5.5 · openai', 'Claude alternate · openai-codex',
    'Anthropic', 'claude-opus-4.7 · anthropic', 'My Provider', 'Claude local · My Provider',
    'Otros modelos', 'GPT offline',
  ]);
  expect(radioStates().filter(([, checked]) => checked)).toEqual([['gpt-5.5 · openai-codex', true]]);
  press('gpt-5.5 · openai');
  expect(request.mock.calls).toEqual([['set_model',
    { agentId: 'a1', model: 'gpt-5.5', provider: 'openai' }, { generation: 1 }]]);
  await settle();

  const search = root.container.queryAll((node) => node.type === 'TextInput')[0];
  act(() => search.props.onChangeText('claude'));
  expect(modelHeaders()).toEqual(['OpenAI', 'Anthropic', 'My Provider']);
  expect(radioStates()).toEqual([
    ['Claude alternate · openai-codex', false], ['claude-opus-4.7 · anthropic', false], ['Claude local · My Provider', false],
  ]);
  press('Borrar búsqueda');
  press('GPT offline');
  expect(request.mock.calls[1]).toEqual(['set_model', { agentId: 'a1', model: 'no-provider' }, { generation: 1 }]);
  await settle();
});

test('the model search filters by name, raw provider and section name, ignoring case, accents and spaces', () => {
  const nandu = { id: 'nandu', name: 'Ñandú Rápido', provider: 'Local' };
  const missing = { id: 'offline', name: 'Offline' };
  const direct = { id: 'direct', name: 'Direct', provider: 'openai' };
  const models = [gpt, mini, opus, nandu, missing, direct];
  render({ ...desktop, models });
  press('Modelo: gpt-5.5');
  const search = () => root.container.queryAll((node) => node.type === 'TextInput')[0];
  expect(search().props).toMatchObject({ placeholder: 'Buscar modelo', accessibilityLabel: 'Buscar modelo' });
  expect(search().props.autoFocus).toBeFalsy();
  // Taps on the list land while the keyboard is open.
  expect(root.container.queryAll((node) => node.type === 'ScrollView')[0].props.keyboardShouldPersistTaps).toBe('handled');
  const type = (text: string) => act(() => search().props.onChangeText(text));
  type('OPUS');
  expect(radioStates()).toEqual([['claude-opus-4.7 · anthropic', false]]);
  type('  ÓPENAI ');
  expect(radioStates()).toEqual([
    ['gpt-5.5 · openai-codex', true], ['gpt-5.4-mini · openai-codex', false], ['Direct · openai', false],
  ]);
  type('openai-codex');
  expect(radioStates()).toEqual([['gpt-5.5 · openai-codex', true], ['gpt-5.4-mini · openai-codex', false]]);
  type('  nandu rapido ');
  expect(radioStates()).toEqual([['Ñandú Rápido · Local', false]]);
  type('LÓCAL');
  expect(radioStates()).toEqual([['Ñandú Rápido · Local', false]]);
  expect(labels()).not.toContain('Sin resultados');
  type('  ÓTROS MODELOS ');
  expect(radioStates()).toEqual([['Offline', false]]);
  expect(modelHeaders()).toEqual(['Otros modelos']);
  type('xyz');
  expect(radioStates()).toEqual([]);
  expect(modelHeaders()).toEqual([]);
  expect(labels()).toContain('Sin resultados');
  press('Borrar búsqueda');
  expect(search().props.value).toBe('');
  expect(radioStates()).toHaveLength(6);
  expect(labels()).not.toContain('Sin resultados');
  // Without a query there is nothing to clear.
  expect(root.container.queryAll((node) => node.props.accessibilityLabel === 'Borrar búsqueda')).toHaveLength(0);
  press('Cerrar');
  setLanguage('en');
  render({ ...desktop, models });
  press('Model: gpt-5.5');
  expect(search().props.placeholder).toBe('Search models');
  type('Other models');
  expect(radioStates()).toEqual([['Offline', false]]);
  expect(modelHeaders()).toEqual(['Other models']);
  type('nothing');
  expect(labels()).toContain('No results');
  press('Clear search');
  expect(radioStates()).toHaveLength(6);
});

test('the model list scrolls in its own bounded box and brings the selected model into view', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({
    id: `m${i}`, name: `model-${i}`, provider: i < 15 ? 'openai' : 'anthropic',
  }));
  render({ ...desktop, models: many, model: many[20] });
  press('Modelo: model-20');
  const box = modelList();
  expect(box.type).toBe('ScrollView');
  expect(flat(box.props.style)).toMatchObject({ maxHeight: 360 });
  expect(flat(box.props.style).minHeight).toBeUndefined();
  expect(box.props).toMatchObject({ nestedScrollEnabled: true, keyboardShouldPersistTaps: 'handled' });
  // Every model lives in the box, under the search field; the selected one stays marked.
  expect(box.queryAll((node) => node.props.accessibilityRole === 'radio')).toHaveLength(30);
  expect(radioStates().filter(([, checked]) => checked)).toEqual([['model-20 · anthropic', true]]);
  expect(modelHeaders()).toEqual(['OpenAI', 'Anthropic']);
  const selected = box.queryAll((node) => node.props.accessibilityRole === 'radio' && node.props.accessibilityState.checked)[0];
  // Its layout offset must be relative to the whole scroll content, not a section wrapper.
  expect(selected.parent).toBe(box);
  act(() => selected.props.onLayout({ nativeEvent: { layout: { x: 0, y: 1000, width: 300, height: 44 } } }));
  expect(mockScrollTo).toHaveBeenCalledTimes(1);
  expect(mockScrollTo.mock.calls[0][0].testID).toBe('model-list');
  expect(mockScrollTo.mock.calls[0][1]).toEqual({ y: 1000 - 8, animated: false });
  // Later layouts (e.g. while searching) leave the scroll alone.
  act(() => selected.props.onLayout({ nativeEvent: { layout: { x: 0, y: 500, width: 300, height: 44 } } }));
  expect(mockScrollTo).toHaveBeenCalledTimes(1);
});

const slider = () => {
  const matches = root.container.queryAll((node) => node.props.accessibilityRole === 'adjustable');
  expect(matches).toHaveLength(1);
  return matches[0];
};
const openSlider = () => {
  render();
  press('Esfuerzo: Medio');
};
const layoutTrack = (width: number) => act(() => slider().props.onLayout({ nativeEvent: { layout: { width } } }));
const expectEffort = (label: string) => {
  expect(slider().props.accessibilityValue).toEqual({ text: label });
  expect(buttonLabels()).toContain(`Esfuerzo: ${label}`);
};

test('the effort sheet has six ordered slider stops and the model sheet keeps the models as radio chips', () => {
  setLanguage('en');
  render();
  press('Effort: Medium');
  expect(slider().props).toMatchObject({ accessibilityLabel: 'Effort', accessibilityValue: { text: 'Medium' } });
  const stops = ['off', 'min', 'low', 'med', 'high', 'xhigh'];
  expect(labels().filter((label) => stops.includes(label))).toEqual(stops);
  press('Close');
  press('Model: gpt-5.5');
  expect(root.container.queryAll((node) => node.props.accessibilityRole === 'radio')
    .map(({ props }) => props.accessibilityLabel)).toEqual([
    'gpt-5.5 · openai-codex', 'gpt-5.4-mini · openai-codex', 'claude-opus-4.7 · anthropic',
  ]);
});

test('a label and adjustable actions update the selected effort and the composer button', () => {
  openSlider();
  press('mín');
  expectEffort('Mínimo');
  const adjust = (actionName: string) => act(() => slider().props.onAccessibilityAction({ nativeEvent: { actionName } }));
  expect(slider().props.accessibilityActions).toEqual([{ name: 'increment' }, { name: 'decrement' }]);
  adjust('increment');
  expectEffort('Bajo');
  adjust('decrement');
  expectEffort('Mínimo');
  adjust('decrement');
  expectEffort('Desactivado');
  adjust('decrement');
  expectEffort('Desactivado');
  press('m.alto');
  adjust('increment');
  expectEffort('Muy alto');
});

test('the headline, detail and header icon follow the selected effort', () => {
  openSlider();
  const header = () => root.container.queryAll((node) => node.props.testID === 'effort-header')[0];
  const icon = () => header()?.queryAll((node) => node.type === 'Icon').map(({ props }) => props.name);
  expect(labels()).toEqual(expect.arrayContaining(['Equilibrado', 'Razona sin demorarse']));
  expect(icon()).toEqual(['brain']);
  press('no');
  expect(labels()).toEqual(expect.arrayContaining(['Sin razonamiento', 'Responde al instante: la opción más rápida y la que menos consume']));
  expect(labels()).not.toContain('Equilibrado');
  expect(icon()).toEqual(['moon']);
});

type Interpolation = { animated: { value: number }; config: { inputRange: number[]; outputRange: number[] } };
// Evaluates a mocked interpolation like Animated does with clamped extrapolation at both ends.
const valueOf = (node: unknown): number => {
  if (typeof node === 'number') return node;
  const { animated, config } = node as Interpolation;
  const { inputRange: inputs, outputRange: outputs } = config;
  const x = Math.min(inputs[inputs.length - 1], Math.max(inputs[0], animated.value));
  const i = Math.max(1, inputs.findIndex((input) => input >= x));
  const span = inputs[i] - inputs[i - 1];
  return span ? outputs[i - 1] + (outputs[i] - outputs[i - 1]) * (x - inputs[i - 1]) / span : outputs[i];
};
const byId = (id: string) => root.container.queryAll((node) => node.props.testID === id);
const flat = (style: unknown): Record<string, unknown> => Array.isArray(style)
  ? Object.assign({}, ...style.map(flat)) : (style ?? {}) as Record<string, unknown>;
const translateX = (id: string) => {
  const [node] = byId(id);
  return valueOf((flat(node.props.style).transform as { translateX: unknown }[])[0].translateX);
};
// Knob offset from its rest inset, the fill's shift and its counter-shifted gradient.
const geometry = () => ({ knob: translateX('effort-knob'), fill: translateX('effort-fill'), paint: translateX('effort-fill-paint') });
const header = () => root.container.queryAll((node) => node.props.testID === 'effort-header')[0]
  .queryAll((node) => node.type === 'Text').map((node) => node.children.join(''));
const drag = (from: number, moves: number[]) => {
  act(() => slider().props.onPanResponderGrant({ nativeEvent: { locationX: from } }));
  for (const x of moves) act(() => slider().props.onPanResponderMove({}, { dx: x - from }));
};
const release = (from: number, x: number) => act(() => slider().props.onPanResponderRelease({}, { dx: x - from }));
const springs = () => jest.mocked(Animated.spring).mock.calls.map(([, config]) => config);
const beats = () => ['surge-comet', 'surge-flare', 'surge-core', 'surge-hatch', 'surge-raccoon', 'surge-wink', 'effort-shake']
  .filter((id) => byId(id).some((node) => id !== 'effort-shake' || flat(node.props.style).transform));

// Track 300 wide: the knob travels 260 dp and the stops sit 52 dp apart, from x = 20 (off) to 280 (xhigh).
test('dragging moves the knob and fill with the finger and springs to the nearest stop on release', () => {
  jest.mocked(useReducedMotion).mockReturnValue(false);
  openSlider();
  layoutTrack(300);
  expect(geometry()).toEqual({ knob: 156, fill: -104, paint: 104 });
  drag(176, [126]);
  expect(geometry()).toEqual({ knob: 106, fill: -154, paint: 154 });
  expect(header()).toContain('Razonamiento ligero');
  expect(slider().props.accessibilityValue).toEqual({ text: 'Medio' });
  drag(176, [126, 102]);
  expect(geometry()).toEqual({ knob: 82, fill: -178, paint: 178 });
  expect(springs()).toEqual([]);
  release(176, 102);
  expectEffort('Bajo');
  expect(header()).toContain('Razonamiento ligero');
  expect(springs()).toEqual([expect.objectContaining({ toValue: 0.4, stiffness: 170, damping: 19.5, mass: 1, useNativeDriver: true })]);
  // The fill can't trail past the track's ends while the knob overshoots there.
  drag(176, [400]);
  expect(geometry()).toEqual({ knob: 260, fill: 0, paint: 0 });
});

test('touching the track or a stop label springs the knob and fill to that stop', () => {
  jest.mocked(useReducedMotion).mockReturnValue(false);
  openSlider();
  layoutTrack(300);
  drag(270, []);
  release(270, 270);
  expectEffort('Muy alto');
  press('mín');
  expectEffort('Mínimo');
  expect(springs().map(({ toValue }) => toValue)).toEqual([1, 0.2]);
  expect(jest.mocked(Animated.spring).mock.calls.every(([value]) => value === jest.mocked(Animated.spring).mock.calls[0][0])).toBe(true);
});

test('every slider and surge animation runs on the native driver and animates only transform or opacity', async () => {
  jest.mocked(useReducedMotion).mockReturnValue(false);
  openSlider();
  layoutTrack(300);
  drag(176, [240, 280]);
  release(176, 280);
  await settle();
  expect(beats()).toEqual(['surge-comet', 'surge-flare', 'surge-core', 'surge-hatch', 'surge-raccoon', 'effort-shake']);
  const configs = [Animated.spring, Animated.timing].flatMap((animate) => jest.mocked(animate).mock.calls.map(([, config]) => config));
  expect(configs.length).toBeGreaterThan(16);
  expect(configs.every(({ useNativeDriver }) => useNativeDriver === true)).toBe(true);
  const animated = (value: unknown) => typeof value === 'object' && value !== null && 'animated' in value;
  const views = slider().queryAll((node) => node.type === 'AnimatedView');
  expect(views.length).toBeGreaterThan(20);
  for (const view of views) {
    const props = Object.entries(flat(view.props.style)).filter(([, value]) => animated(value) ||
      Array.isArray(value) && value.some((entry) => Object.values(entry).some(animated)));
    for (const [prop] of props) expect(['opacity', 'transform']).toContain(prop);
  }
});

test('each accepted change plays its level surge, none for off, and a new change restarts it', async () => {
  jest.mocked(useReducedMotion).mockReturnValue(false);
  openSlider();
  layoutTrack(300);
  expect(beats()).toEqual([]);
  const cases = [
    ['mín', ['surge-comet'], 1100],
    ['bajo', ['surge-comet', 'surge-flare'], 2100],
    ['med', ['surge-comet', 'surge-flare', 'surge-core', 'effort-shake'], 2220],
    ['alto', ['surge-comet', 'surge-flare', 'surge-core', 'surge-hatch', 'effort-shake'], 3000],
    ['m.alto', ['surge-comet', 'surge-flare', 'surge-core', 'surge-hatch', 'surge-raccoon', 'effort-shake'], 3000],
  ] as const;
  let previous: { stop: jest.Mock } | undefined;
  let beatsBefore: readonly string[] = [];
  for (const [label, expected, duration] of cases) {
    beatsBefore = beats();
    const before = jest.mocked(Animated.timing).mock.results.length;
    press(label);
    // The surge waits for the desktop to accept the level.
    expect(beats()).toEqual(previous ? beatsBefore : []);
    await settle();
    expect(beats()).toEqual(expected);
    const runs = jest.mocked(Animated.timing).mock.calls.slice(before).map(([, config]) => config);
    expect(runs).toEqual([expect.objectContaining({ duration, useNativeDriver: true })]);
    if (previous) expect(previous.stop).toHaveBeenCalled();
    previous = jest.mocked(Animated.timing).mock.results[before].value;
  }
  press('no');
  expectEffort('Desactivado');
  await settle();
  expect(beats()).toEqual([]);
  // Max adds the wink to xhigh's show.
  expect(surgeLevel('off')).toBeNull();
  expect(surgeLevel('max')).toEqual({ ...surgeLevel('xhigh'), wink: true });
  act(() => root.render(<EffortSurge level={surgeLevel('max')!} clock={new Animated.Value(0)}
    track={{ width: 300, height: 40, top: 2 }} center={{ x: 150, y: 22 }} />));
  expect(beats()).toEqual(['surge-comet', 'surge-flare', 'surge-core', 'surge-hatch', 'surge-raccoon', 'surge-wink']);
});

test('reduced motion snaps instantly with no springs, surge or sparkle animations', () => {
  openSlider();
  layoutTrack(300);
  expect(geometry()).toEqual({ knob: 156, fill: -104, paint: 104 });
  drag(176, [240]);
  expect(geometry()).toEqual({ knob: 220, fill: -40, paint: 40 });
  release(176, 240);
  expectEffort('Alto');
  expect(geometry()).toEqual({ knob: 208, fill: -52, paint: 52 });
  press('no');
  expectEffort('Desactivado');
  expect(geometry()).toEqual({ knob: 0, fill: -260, paint: 260 });
  expect(beats()).toEqual([]);
  expect(Animated.spring).not.toHaveBeenCalled();
  expect(Animated.timing).not.toHaveBeenCalled();
  expect(Animated.loop).not.toHaveBeenCalled();
});

test('motion uses staggered native sparkle loops', () => {
  jest.mocked(useReducedMotion).mockReturnValue(false);
  openSlider();
  layoutTrack(300);
  expect(Animated.loop).toHaveBeenCalledTimes(16);
  const sparkleTimings = jest.mocked(Animated.timing).mock.calls.map(([, config]) => config);
  expect([...new Set(sparkleTimings.map(({ duration }) => duration))].sort())
    .toEqual([1400, 1660, 1920, 2180, 2440]);
  expect(sparkleTimings.every(({ useNativeDriver }) => useNativeDriver)).toBe(true);
  press('alto');
  expect(Animated.loop).toHaveBeenCalledTimes(16);
});

const buttonLabels = () => root.container.queryAll((node) => node.type === 'Pressable')
  .map((node) => node.props.accessibilityLabel);

test('the expanded composer renders the caller-owned permission and send slots', () => {
  render();
  expect(labels()).toEqual(expect.arrayContaining(['Caller permission slot', 'Caller send slot']));
});

test('context and the plan windows show the desktop percentages and the time left until each reset', () => {
  setLanguage('en');
  render();
  expect(labels()).toEqual(expect.arrayContaining(['43%']));
  press('Context: 43%');
  const tokens = new Intl.NumberFormat('en-US');
  expect(labels()).toEqual(expect.arrayContaining([
    'Context usage', 'Tokens used', 'Tokens available', 'Token limit',
    tokens.format(54_400), tokens.format(128_000 - 54_400), tokens.format(128_000),
    'Plan limits', 'plus', '5-hour limit', 'Weekly limit', '64%', '27%',
    'Resets in 2 h 5 min', 'Resets in 4 d 3 h',
  ]));
  expect(labels()).not.toContain('Simulated');
  act(() => { jest.advanceTimersByTime(60_000); });
  render();
  expect(labels()).toContain('Resets in 2 h 4 min');
});

test('compacting is opt-in, sends compact, and shows compacting until the desktop finishes', async () => {
  render();
  press('Contexto: 43%');
  press('Compactar conversación');
  expect(labels()).toContain('¿Compactar la conversación? El agente resumirá el historial en el escritorio.');
  press('Cancelar');
  expect(labels()).not.toContain('Confirmar compactación');
  expect(request).not.toHaveBeenCalled();
  press('Compactar conversación');
  press('Confirmar compactación');
  expect(request.mock.calls).toEqual([['compact', { agentId: 'a1' }, { generation: 1 }]]);
  const compacting = () => root.container.queryAll((node) => node.type === 'Pressable' &&
    node.queryAll((child) => child.type === 'Text' && child.children.join('') === 'Compactando…').length > 0);
  expect(compacting()).toHaveLength(1);
  expect(compacting()[0].props.disabled).toBe(true);
  await settle();
  render({ ...desktop, compacting: true });
  expect(compacting()[0].props.disabled).toBe(true);
  expect(labels()).toContain('43%');
  render({ ...desktop, context: { tokens: 8_960, window: 128_000, percent: 7 } });
  expect(compacting()).toHaveLength(0);
  expect(labels()).toContain('Compactar conversación');
  press('Cerrar');
  expect(labels()).toContain('7%');
  expect(labels()).not.toContain('Simulado');
});

// --- Attachments (docs/remote-protocol.md#uploads) ---

const fileBytes = (size: number) => Uint8Array.from({ length: size }, (_, index) => index % 251);
function pick(...files: { name: string; size: number; mimeType?: string }[]) {
  jest.mocked(pickFiles).mockResolvedValueOnce(files.map(({ name, mimeType }) => ({ uri: `file:///cache/${name}`, name, mimeType })));
  jest.mocked(openFile).mockImplementation((uri) => {
    const { size } = files.find(({ name }) => uri.endsWith(`/${name}`))!;
    return { size, read: async (offset, length) => fileBytes(Math.min(length, size - offset)), close: jest.fn() };
  });
}
// A desktop with 4-byte chunks whose chunk answers wait until `release` is called.
function uploadDesktop({ kind = 'image' as 'image' | 'file' } = {}) {
  let next = 0;
  const waiting: (() => void)[] = [];
  request.mockImplementation((method: string, params: Record<string, unknown>) => {
    if (method === 'upload_begin') return Promise.resolve({ uploadId: `u${++next}`, chunkSize: 4 });
    if (method === 'upload_chunk') return new Promise((resolve) => waiting.push(() =>
      resolve({ received: (params.offset as number) + atob(params.data as string).length })));
    if (method === 'upload_end') return Promise.resolve({ kind, name: `stored-${params.uploadId}`, size: 8 });
    return Promise.resolve({});
  });
  return { release: () => act(async () => { while (waiting.length) waiting.shift()!(); await Promise.resolve(); }) };
}
const attachFrom = async (source: string) => {
  press('Adjuntar archivo');
  expect(labels()).toEqual(expect.arrayContaining(['Adjuntar', 'Fotos', 'Cámara', 'Archivos']));
  press(source);
  await settle();
};
const calls = (method: string) => request.mock.calls.filter(([name]) => name === method);

test('a picked file uploads at once in chunks, shows its progress, then how the desktop will send it', async () => {
  const desktopUploads = uploadDesktop();
  render();
  pick({ name: 'foto.png', size: 8 });
  await attachFrom('Fotos');
  expect(pickFiles).toHaveBeenCalledWith('library');
  expect(calls('upload_begin')).toEqual([['upload_begin', { agentId: 'a1', name: 'foto.png', size: 8 }, { generation: 1 }]]);
  expect(labels()).toEqual(expect.arrayContaining(['foto.png', 'Subiendo 0%']));
  await desktopUploads.release();
  expect(labels()).toContain('Subiendo 50%');
  await desktopUploads.release();
  await settle();
  expect(calls('upload_chunk').map(([, params]) => [params.offset, atob(params.data).length])).toEqual([[0, 4], [4, 4]]);
  expect(calls('upload_end')).toEqual([['upload_end', { uploadId: 'u1' }, { generation: 1 }]]);
  // The chip takes the name the desktop stored and says it goes as an image.
  expect(labels()).toEqual(expect.arrayContaining(['stored-u1', 'Imagen']));
  expect(labels()).not.toContain('Simulado');
});

test("a desktop error stays on the chip with the desktop's message until it is removed", async () => {
  request.mockImplementation((method: string) => method === 'upload_begin'
    ? Promise.resolve({ uploadId: 'u1', chunkSize: 4 })
    : method === 'upload_chunk' ? Promise.reject(new RemoteError('bad_request', 'Upload u1 continues at offset 4'))
      : Promise.resolve({}));
  render();
  pick({ name: 'notas.txt', size: 8 });
  await attachFrom('Archivos');
  await settle();
  expect(pickFiles).toHaveBeenCalledWith('files');
  expect(labels()).toEqual(expect.arrayContaining(['notas.txt', 'Upload u1 continues at offset 4']));
  press('Quitar notas.txt');
  // The desktop still holds the half-sent upload: removing the chip cancels it there.
  expect(calls('upload_cancel')).toEqual([['upload_cancel', { uploadId: 'u1' }, { generation: 1 }]]);
  expect(labels()).not.toContain('notas.txt');
});

test('removing an uploading chip cancels the upload and sends no more chunks', async () => {
  const desktopUploads = uploadDesktop();
  render();
  pick({ name: 'foto.png', size: 8 });
  await attachFrom('Cámara');
  expect(pickFiles).toHaveBeenCalledWith('camera');
  press('Quitar foto.png');
  expect(calls('upload_cancel')).toEqual([['upload_cancel', { uploadId: 'u1' }, { generation: 1 }]]);
  await desktopUploads.release();
  await desktopUploads.release();
  expect(calls('upload_chunk')).toHaveLength(1);
  expect(calls('upload_end')).toHaveLength(0);
  expect(labels()).not.toContain('foto.png');
});

test('at most 8 attachments wait at a time and none over 100 MiB starts uploading', async () => {
  uploadDesktop();
  render();
  pick({ name: 'grande.bin', size: 104_857_601 }, { name: 'justo.bin', size: 104_857_600 });
  await attachFrom('Archivos');
  expect(labels()).toContain('grande.bin supera los 100 MiB.');
  expect(calls('upload_begin').map(([, params]) => params.name)).toEqual(['justo.bin']);

  pick(...Array.from({ length: 8 }, (_, index) => ({ name: `f${index}.txt`, size: 8 })));
  await attachFrom('Archivos');
  expect(root.container.queryAll((node) => node.props.testID === 'attachment-chip')).toHaveLength(8);
  expect(calls('upload_begin').map(([, params]) => params.name)).toEqual(
    ['justo.bin', 'f0.txt', 'f1.txt', 'f2.txt', 'f3.txt', 'f4.txt', 'f5.txt', 'f6.txt']);
  expect(labels()).toContain('Hasta 8 adjuntos a la vez.');
});

test('a desktop without uploads says so, keeps no chips and disables attaching', async () => {
  request.mockImplementation((method: string) => method === 'upload_begin'
    ? Promise.reject(new RemoteError('unknown_method', 'Unknown method upload_begin')) : Promise.resolve({}));
  render();
  pick({ name: 'foto.png', size: 8 });
  await attachFrom('Fotos');
  await settle();
  expect(labels()).toContain('Adjuntos no disponibles en este escritorio.');
  expect(labels()).not.toContain('foto.png');
  expect(root.container.queryAll((node) => node.props.testID === 'attachment-chip')).toHaveLength(0);
  const attach = root.container.queryAll((node) => node.type === 'Pressable' && node.props.accessibilityLabel === 'Adjuntar archivo');
  expect(attach[0].props.disabled).toBe(true);
});

test('a camera without permission explains it and uploads nothing', async () => {
  render();
  jest.mocked(pickFiles).mockResolvedValueOnce('denied');
  await attachFrom('Cámara');
  expect(labels()).toContain('Sin permiso para usar la cámara.');
  expect(request).not.toHaveBeenCalled();
});

test('after a reconnect the uploads of the old connection are dropped with a notice', async () => {
  const desktopUploads = uploadDesktop();
  render();
  pick({ name: 'foto.png', size: 8 });
  await attachFrom('Fotos');
  await desktopUploads.release();
  await desktopUploads.release();
  await settle();
  expect(labels()).toContain('stored-u1');
  render(desktop, 2);
  expect(labels()).not.toContain('stored-u1');
  expect(labels()).toContain('Se reconectó con el escritorio: vuelve a adjuntar los archivos.');
  // Nothing is sent on the new connection for an id that meant something only on the old one.
  expect(request.mock.calls.filter(([, , options]) => options?.generation === 2)).toEqual([]);
});

// --- Usage button, model pill and attachment previews ---

const bar = () => root.container.queryAll((node) => node.props.testID === 'composer-bar')[0];
const barLabels = () => bar().queryAll((node) => node.type === 'Pressable').map((node) => node.props.accessibilityLabel);

test('the usage button sits where the context ring was, only when the caller handles it, and calls it', () => {
  render();
  expect(barLabels()).toEqual(['Adjuntar archivo', 'Modelo: gpt-5.5', 'Esfuerzo: Medio']);
  const onUsagePress = jest.fn();
  act(() => root.render(<Harness composer={desktop} onUsagePress={onUsagePress} />));
  expect(barLabels()).toEqual(['Adjuntar archivo', 'Modelo: gpt-5.5', 'Esfuerzo: Medio', 'Consumo']);
  // Same ring icon as the context meter, with no percent text inside the bar.
  const usage = bar().queryAll((node) => node.type === 'Pressable' && node.props.accessibilityLabel === 'Consumo')[0];
  expect(usage.queryAll((node) => node.type === 'Svg')).toHaveLength(1);
  expect(bar().queryAll((node) => node.type === 'Text').map((node) => node.children.join(''))).not.toContain('43%');
  press('Consumo');
  expect(onUsagePress).toHaveBeenCalledTimes(1);
  expect(request).not.toHaveBeenCalled();
  setLanguage('en');
  act(() => root.render(<Harness composer={desktop} onUsagePress={onUsagePress} />));
  expect(barLabels()).toContain('Usage');
});

test('the usage ring draws the plan percent inside and fills to it; without one it stays empty', () => {
  const ring = (usagePercent?: number) => {
    act(() => root.render(<ComposerBar model="gpt-5.5" onAttach={jest.fn()} onModelPress={jest.fn()}
      onEffortPress={jest.fn()} onUsagePress={jest.fn()} usagePercent={usagePercent} />));
    // Attach, model, then usage: the last button in the bar.
    const usage = bar().queryAll((node) => node.type === 'Pressable').at(-1)!;
    return {
      label: usage.props.accessibilityLabel,
      texts: usage.queryAll((node) => node.type === 'Text').map((node) => node.children.join('')),
      arc: usage.queryAll((node) => node.type === 'Circle' && node.props.strokeDasharray)[0]?.props.strokeDasharray,
      text: usage.queryAll((node) => node.type === 'Text')[0],
    };
  };
  const arc = (percent: number) => `${2 * Math.PI * 13 * percent / 100} ${2 * Math.PI * 13}`;
  const shown = ring(68);
  expect(shown).toMatchObject({ label: 'Consumo: 68%', texts: ['68%'], arc: arc(68) });
  expect(flat(shown.text.props.style)).toMatchObject({ position: 'absolute', fontVariant: ['tabular-nums'] });
  expect(flat(shown.text.props.style).fontSize).toBeLessThanOrEqual(10);
  // Over the limit: the arc stops full, the number stays real.
  expect(ring(120)).toMatchObject({ label: 'Consumo: 120%', texts: ['120%'], arc: arc(100) });
  expect(ring(undefined)).toMatchObject({ label: 'Consumo', texts: [], arc: undefined });
  setLanguage('en');
  expect(ring(5).label).toBe('Usage: 5%');
});

test('the most-used plan window is the usage percent; no windows, no percent', () => {
  expect(planPercent(desktop.plan)).toBe(64);
  expect(planPercent({ windows: [{ label: 'A', percent: 3 }, { label: 'B', percent: 91 }] })).toBe(91);
  expect(planPercent({ windows: [] })).toBeUndefined();
  expect(planPercent(undefined)).toBeUndefined();
});

test('the context meter is just a ring and its percent', () => {
  render();
  const meter = root.container.queryAll((node) => node.props.testID === 'context-meter')[0];
  expect(meter.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''))).toEqual(['43%']);
  expect(meter.props.accessibilityLabel).toBe('Contexto: 43%');
});

test('a long model name stays on one line with an ellipsis and the bar never wraps', () => {
  const long = { id: 'long', name: 'claude-opus-4.7-extended-thinking-preview-20260715', provider: 'anthropic' };
  render({ ...desktop, models: [long], model: long });
  const [name] = bar().queryAll((node) => node.type === 'Text' && node.children.join('') === long.name);
  expect(name.props).toMatchObject({ numberOfLines: 1, ellipsizeMode: 'tail' });
  expect(flat(name.props.style)).toMatchObject({ flexShrink: 1 });
  // The full name stays in the accessibility label.
  expect(barLabels()).toEqual(expect.arrayContaining([`Modelo: ${long.name}`, 'Esfuerzo: Medio']));
  expect(flat(bar().props.style)).toMatchObject({ flexDirection: 'row', flexWrap: 'nowrap' });
  const effort = bar().queryAll((node) => node.type === 'Text' && node.children.join('') === 'Medio')[0];
  expect(effort.props.numberOfLines).toBeUndefined();
  // The effort part never shrinks; both parts are at least 44 dp tall targets.
  const part = (label: string) => bar().queryAll((node) => node.type === 'Pressable' && node.props.accessibilityLabel === label)[0];
  const partStyle = (label: string) => flat(part(label).props.style({ pressed: false }));
  expect(partStyle('Esfuerzo: Medio')).toMatchObject({ flexShrink: 0, minHeight: 44 });
  expect(partStyle(`Modelo: ${long.name}`)).toMatchObject({ flexShrink: 1, minHeight: 44 });
});

test('an image chip shows its thumbnail and opens full screen; back or Close returns', async () => {
  uploadDesktop();
  render();
  pick({ name: 'foto.png', size: 8, mimeType: 'image/png' });
  await attachFrom('Fotos');
  const thumbnail = () => root.container.queryAll((node) => node.type === 'Image' && node.props.testID === 'attachment-thumbnail');
  expect(thumbnail()).toHaveLength(1);
  expect(thumbnail()[0].props.source).toEqual({ uri: 'file:///cache/foto.png' });
  const full = () => root.container.queryAll((node) => node.props.testID === 'attachment-full-image');
  expect(full()).toHaveLength(0);
  press('Ver foto.png');
  expect(full()).toHaveLength(1);
  expect(full()[0].props).toMatchObject({ source: { uri: 'file:///cache/foto.png' }, resizeMode: 'contain' });
  // Android back closes the viewer.
  const viewer = () => root.container.queryAll((node) => node.type === 'Modal' &&
    node.queryAll((child) => child.props.testID === 'attachment-full-image').length > 0);
  act(() => viewer()[0].props.onRequestClose());
  expect(full()).toHaveLength(0);
  press('Ver foto.png');
  press('Cerrar');
  expect(full()).toHaveLength(0);
  // The remove button stays.
  press('Quitar foto.png');
  expect(thumbnail()).toHaveLength(0);
});

test('a file the desktop sends as an image gets a thumbnail; other files show an icon with their extension', async () => {
  const desktopUploads = uploadDesktop({ kind: 'file' });
  render();
  pick({ name: 'informe.pdf', size: 8, mimeType: 'application/pdf' }, { name: 'LEEME', size: 8 });
  await attachFrom('Archivos');
  const icons = () => root.container.queryAll((node) => node.props.testID === 'attachment-file-icon');
  expect(icons().map((icon) => icon.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''))))
    .toEqual([['PDF'], []]);
  await desktopUploads.release();
  await desktopUploads.release();
  await settle();
  expect(icons()).toHaveLength(2);
  expect(root.container.queryAll((node) => node.type === 'Image')).toHaveLength(0);

  const imageDesktop = uploadDesktop({ kind: 'image' });
  pick({ name: 'captura', size: 8 });
  await attachFrom('Archivos');
  await imageDesktop.release();
  await imageDesktop.release();
  await settle();
  expect(root.container.queryAll((node) => node.props.testID === 'attachment-thumbnail')
    .map((node) => node.props.source)).toEqual([{ uri: 'file:///cache/captura' }]);
});

const cues = () => jest.mocked(feedback).mock.calls.map(([kind]) => kind);
const levelRequests = () => request.mock.calls.filter(([method]) => method === 'set_thinking_level');

test('S1: the composer buttons and the model choice each give one tap; rendering and a disabled choice give none', async () => {
  render();
  expect(cues()).toEqual([]);
  press('Modelo: gpt-5.5');
  expect(cues()).toEqual(['tap']);
  press('gpt-5.4-mini · openai-codex');
  expect(cues()).toEqual(['tap', 'tap']);
  expect(request.mock.calls.filter(([method]) => method === 'set_model')).toHaveLength(1);
  const pending = root.container.queryAll((node) => node.props.accessibilityRole === 'radio' && node.props.disabled === true);
  expect(pending.length).toBeGreaterThan(0);
  act(() => pending[0].props.onPress());
  expect(cues()).toEqual(['tap', 'tap']);
  await settle();
  press('Cerrar');
  expect(cues()).toEqual(['tap', 'tap', 'tap']);
  press('Contexto: 43%');
  expect(cues()).toEqual(['tap', 'tap', 'tap', 'tap']);
});

test('S2: dragging across distinct stops cues each stop once, stronger as the level rises, and commits on release', async () => {
  openSlider();
  layoutTrack(300);
  jest.mocked(feedback).mockClear();
  request.mockClear();
  // Medium (x = 176) to low and further left inside low: one cue for the new stop, none for the same one.
  drag(176, [126, 102]);
  expect(header()).toContain('Razonamiento ligero');
  expect(cues()).toEqual(['effortMedium']);
  // The release lands on the stop already cued: no second buzz, one desktop request.
  release(176, 102);
  expectEffort('Bajo');
  expect(cues()).toEqual(['effortMedium']);
  expect(levelRequests()).toEqual([['set_thinking_level', { agentId: 'a1', level: 'low' }, { generation: 1 }]]);
  await settle();
  jest.mocked(feedback).mockClear();
  // From low (x = 124) up to xhigh, lingering on it: medium, high, xhigh, then nothing more.
  drag(124, [150, 200, 240, 280, 290]);
  expect(cues()).toEqual(['effortMedium', 'effortHeavy', 'effortHeavy']);
  release(124, 290);
  expect(cues()).toEqual(['effortMedium', 'effortHeavy', 'effortHeavy']);
  expectEffort('Muy alto');
  expect(levelRequests()).toHaveLength(2);
  await settle();
  // Back to the stop it started on: each preview cues, the unchanged release neither cues nor requests.
  jest.mocked(feedback).mockClear();
  drag(280, [228, 280]);
  release(280, 280);
  expect(cues()).toEqual(['effortHeavy', 'effortHeavy']);
  expect(levelRequests()).toHaveLength(2);
});

test('S2: a touch on the track, a stop label or an adjustable action cues only a changed stop', async () => {
  openSlider();
  layoutTrack(300);
  jest.mocked(feedback).mockClear();
  // A touch without movement jumps straight to its stop: one cue on the release.
  drag(270, []);
  expect(cues()).toEqual([]);
  release(270, 270);
  expect(cues()).toEqual(['effortHeavy']);
  await settle();
  // Touching the stop already shown: no cue.
  drag(280, []);
  release(280, 280);
  press('m.alto');
  expect(cues()).toEqual(['effortHeavy']);
  press('mín');
  expectEffort('Mínimo');
  const adjust = (actionName: string) => act(() => slider().props.onAccessibilityAction({ nativeEvent: { actionName } }));
  adjust('increment');
  adjust('increment');
  adjust('decrement');
  adjust('decrement');
  adjust('decrement');
  expectEffort('Desactivado');
  adjust('decrement');
  expectEffort('Desactivado');
  expect(cues()).toEqual(['effortHeavy', 'effortLight', 'effortMedium', 'effortMedium', 'effortMedium', 'effortLight', 'effortLight']);
  await settle();
  // A desktop patch changing the level only renders: no cue.
  jest.mocked(feedback).mockClear();
  act(() => root.render(<Harness composer={{ ...desktop, thinkingLevel: 'high' }} />));
  expect(cues()).toEqual([]);
});
