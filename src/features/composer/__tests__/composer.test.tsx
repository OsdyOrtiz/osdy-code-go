import { act } from 'react';
import { Animated, Text } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import { language, setLanguage } from '../../../strings';
import { composerCapabilities } from '../../../preview/composer';
import { useReducedMotion } from '../../../ui/useReducedMotion';
import { AttachmentTray, ComposerBar, ContextSheet, ModelEffortSheet, useComposerPreview } from '..';

jest.mock('react-native', () => ({
  Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View',
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
  Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392 }),
  PanResponder: { create: (panHandlers: object) => ({ panHandlers }) },
  Animated: {
    View: 'AnimatedView', Value: class { setValue() {} interpolate() { return 0; } },
    timing: jest.fn(() => ({ start: jest.fn(), stop: jest.fn() })),
    loop: jest.fn(() => ({ start: jest.fn(), stop: jest.fn() })),
  },
  Easing: { linear: (n: number) => n },
}));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg',
  Circle: 'Circle', Defs: 'Defs', LinearGradient: 'LinearGradient', RadialGradient: 'RadialGradient', Rect: 'Rect', Stop: 'Stop' }));
jest.mock('../../../ui/Icon', () => ({ Icon: 'Icon' }));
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

test('touching a stop and dragging through the track zones selects the effort under the finger', () => {
  openSlider();
  layoutTrack(300);
  const tapX = 41;
  expect(slider().props.onStartShouldSetPanResponder()).toBe(true);
  act(() => slider().props.onPanResponderGrant({ nativeEvent: { locationX: tapX } }));
  expectEffort('Desactivado');
  for (const [x, label] of [[72, 'Mínimo'], [124, 'Bajo'], [176, 'Medio'], [228, 'Alto'], [280, 'Muy alto'], [123, 'Bajo']] as const) {
    act(() => slider().props.onPanResponderMove({}, { dx: x - tapX }));
    expectEffort(label);
  }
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

test('reduced motion applies effort changes without spring or sparkle animations', () => {
  openSlider();
  layoutTrack(300);
  const position = () => slider().queryAll((node) => node.type === 'AnimatedView' &&
    (node.props.style[1]?.transform || node.props.style[0].overflow === 'hidden'))
    .map(({ props }) => props.style[1].width ?? props.style[1].transform[0].translateX);
  expect(position()).toEqual([196, 156]);
  press('alto');
  expectEffort('Alto');
  expect(position()).toEqual([248, 208]);
  expect(Animated.timing).not.toHaveBeenCalled();
  expect(Animated.loop).not.toHaveBeenCalled();
});

test('motion uses staggered native sparkle loops and separates the fill and knob animations', () => {
  jest.mocked(useReducedMotion).mockReturnValue(false);
  openSlider();
  layoutTrack(300);
  expect(Animated.loop).toHaveBeenCalledTimes(16);
  const sparkleTimings = jest.mocked(Animated.timing).mock.calls.map(([, config]) => config);
  expect([...new Set(sparkleTimings.map(({ duration }) => duration))].sort())
    .toEqual([1400, 1660, 1920, 2180, 2440]);
  expect(sparkleTimings.every(({ useNativeDriver }) => useNativeDriver)).toBe(true);
  press('alto');
  expect(jest.mocked(Animated.timing).mock.calls.slice(-2).map(([, config]) => config)).toEqual([
    expect.objectContaining({ useNativeDriver: false, duration: 420 }),
    expect.objectContaining({ useNativeDriver: true, duration: 420 }),
  ]);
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
