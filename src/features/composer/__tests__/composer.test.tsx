import { act } from 'react';
import { Animated, Text } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import { language, setLanguage } from '../../../strings';
import { composerCapabilities } from '../../../preview/composer';
import { useReducedMotion } from '../../../ui/useReducedMotion';
import { AttachmentTray, ComposerBar, ContextSheet, ModelEffortSheet, useComposerPreview } from '..';
import { EffortSurge, surgeLevel } from '../EffortSurge';

jest.mock('react-native', () => {
  // A stand-in Animated value: setValue is observable and interpolations keep their config.
  class Value {
    value: number;
    constructor(value: number) { this.value = value; }
    setValue(value: number) { this.value = value; }
    interpolate(config: object) { return { animated: this, config }; }
  }
  const animation = () => ({ start: jest.fn(), stop: jest.fn() });
  return {
    Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View',
    StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
    Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392 }),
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

function Composer() {
  const preview = useComposerPreview();
  return <>
    <AttachmentTray attachments={preview.attachments} onRemove={preview.removeAttachment} />
    <ComposerBar model={preview.selection.model} effort={preview.selection.effort}
      context={preview.context} onAttach={preview.attach} attaching={preview.attaching}
      onModelPress={() => preview.setSheet('model')}
      onContextPress={() => preview.setSheet('context')}
      permission={<Text>Caller permission slot</Text>} send={<Text>Caller send slot</Text>} />
    <ModelEffortSheet visible={preview.sheet === 'model'} models={preview.models} efforts={preview.efforts}
      selection={preview.selection} onChange={preview.setSelection} onClose={() => preview.setSheet(null)} />
    <ContextSheet visible={preview.sheet === 'context'} context={preview.context} quota={preview.quota}
      onCompact={preview.compact} onClose={() => preview.setSheet(null)} />
  </>;
}

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  root = createRoot({ textComponentTypes: ['Text'] });
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(useReducedMotion).mockReturnValue(true);
});
afterEach(() => {
  act(() => root.unmount());
  jest.useRealTimers();
  setLanguage('es');
});

const render = () => act(() => root.render(<Composer />));
const labels = () => root.container.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''));
const press = (label: string) => {
  const target = root.container.queryAll((node) => node.type === 'Pressable' &&
    (node.props.accessibilityLabel === label || node.props.accessibilityLabel == null &&
      node.queryAll((child) => child.type === 'Text' && child.children.join('') === label).length > 0));
  expect(target).toHaveLength(1);
  act(() => { target[0].props.onPress(); });
};
const finishPreviewAction = () => act(async () => { await jest.runAllTimersAsync(); });

test('one merged button opens the model and effort sheet and reflects both selections', () => {
  expect(language).toBe('es');
  render();
  expect(labels()).toEqual(expect.arrayContaining(['gpt-5.5', 'Medio', 'Caller send slot']));
  expect(labels()).not.toContain('Simulado');
  expect(buttonLabels()).toEqual([
    'Adjuntar archivo (Simulado)', 'Modelo: gpt-5.5 · Medio', `Contexto: ${composerCapabilities.context.percent}%`,
  ]);
  press('Modelo: gpt-5.5 · Medio');
  expect(labels()).toEqual(expect.arrayContaining(['Modelo y esfuerzo', 'gpt-5.4-mini · Simulado', 'claude-opus-4.7 · Simulado']));
  press('gpt-5.4-mini · Simulado');
  press('alto');
  press('Cerrar');
  expect(labels()).toEqual(expect.arrayContaining(['gpt-5.4-mini', 'Alto']));
  expect(labels()).not.toContain('gpt-5.5');
  press('Modelo: gpt-5.4-mini · Alto');
  expect(labels()).toContain('Modelo y esfuerzo');
});

const slider = () => {
  const matches = root.container.queryAll((node) => node.props.accessibilityRole === 'adjustable');
  expect(matches).toHaveLength(1);
  return matches[0];
};
const openSlider = () => {
  render();
  press('Modelo: gpt-5.5 · Medio');
};
const layoutTrack = (width: number) => act(() => slider().props.onLayout({ nativeEvent: { layout: { width } } }));
const expectEffort = (label: string) => {
  expect(slider().props.accessibilityValue).toEqual({ text: label });
  expect(buttonLabels()).toContain(`Modelo: gpt-5.5 · ${label}`);
};

test('the sheet has six ordered slider stops and only models remain radio chips', () => {
  setLanguage('en');
  render();
  press('Model: gpt-5.5 · Medium');
  expect(slider().props).toMatchObject({ accessibilityLabel: 'Effort', accessibilityValue: { text: 'Medium' } });
  const stops = ['off', 'min', 'low', 'med', 'high', 'xhigh'];
  expect(labels().filter((label) => stops.includes(label))).toEqual(stops);
  expect(root.container.queryAll((node) => node.props.accessibilityRole === 'radio')
    .map(({ props }) => props.accessibilityLabel)).toEqual([
    'gpt-5.5 · Simulated', 'gpt-5.4-mini · Simulated', 'claude-opus-4.7 · Simulated',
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

test('every slider and surge animation runs on the native driver and animates only transform or opacity', () => {
  jest.mocked(useReducedMotion).mockReturnValue(false);
  openSlider();
  layoutTrack(300);
  drag(176, [240, 280]);
  release(176, 280);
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

test('each confirmed change plays its level surge, none for off, and a new change restarts it', () => {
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
  for (const [label, expected, duration] of cases) {
    const before = jest.mocked(Animated.timing).mock.results.length;
    press(label);
    expect(beats()).toEqual(expected);
    const runs = jest.mocked(Animated.timing).mock.calls.slice(before).map(([, config]) => config);
    expect(runs).toEqual([expect.objectContaining({ duration, useNativeDriver: true })]);
    if (previous) expect(previous.stop).toHaveBeenCalled();
    previous = jest.mocked(Animated.timing).mock.results[before].value;
  }
  press('no');
  expectEffort('Desactivado');
  expect(beats()).toEqual([]);
  // Max adds the wink to xhigh's show (no phone level offers it yet).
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

test('context and both quota windows show percentages and reset times from the preview source', () => {
  setLanguage('en');
  render();
  const { context, quota } = composerCapabilities;
  expect(labels()).toEqual(expect.arrayContaining([`${context.percent}%`]));
  press(`Context: ${context.percent}%`);
  const date = new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const tokens = new Intl.NumberFormat('en-US');
  expect(labels()).toEqual(expect.arrayContaining([
    'Context usage', 'Tokens used', 'Tokens available', 'Token limit',
    tokens.format(context.usedTokens), tokens.format(context.limitTokens - context.usedTokens), tokens.format(context.limitTokens),
    'Plan limits', '5-hour limit', 'Weekly limit', 'Simulated',
    `${quota.fiveHour.percent}%`, `${quota.weekly.percent}%`,
    `Resets ${date.format(new Date(quota.fiveHour.resetsAt))}`,
    `Resets ${date.format(new Date(quota.weekly.resetsAt))}`,
  ]));
});

test('compacting is opt-in, leaves context unchanged on cancel, and reports a simulated result', async () => {
  render();
  const initial = composerCapabilities.context.percent;
  press(`Contexto: ${initial}%`);
  press('Compactar conversación');
  expect(labels()).toContain('¿Simular la compactación? No se cambiará la conversación en el escritorio.');
  await finishPreviewAction();
  expect(labels()).toContain(`${initial}%`);
  press('Cancelar');
  expect(labels()).not.toContain('Confirmar compactación');
  expect(labels()).toContain(`${initial}%`);
  press('Compactar conversación');
  press('Confirmar compactación');
  expect(labels()).toContain('Simulando compactación…');
  expect(labels()).toContain(`${initial}%`);
  await finishPreviewAction();
  expect(labels()).toContain('Compactación simulada. No se modificó el escritorio.');
  expect(labels()).toContain('Simulado');
  expect(labels()).not.toContain(`${initial}%`);
  const { usedTokens, limitTokens } = composerCapabilities.context;
  const compacted = Math.round(Math.round(usedTokens / 2) / limitTokens * 100);
  expect(labels()).toContain(`${compacted}%`);
  press('Cerrar');
  expect(labels()).toContain(`${compacted}%`);
});

test('attaching adds a simulated sample chip that can be removed locally', async () => {
  render();
  press('Adjuntar archivo (Simulado)');
  await finishPreviewAction();
  expect(labels()).toContain('ejemplo.txt');
  expect(labels().filter((label) => label === 'Simulado')).toHaveLength(1);
  press('Quitar ejemplo.txt');
  expect(labels()).not.toContain('ejemplo.txt');
});
