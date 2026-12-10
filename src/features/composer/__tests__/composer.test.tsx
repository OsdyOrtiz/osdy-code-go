import { act } from 'react';
import { Text } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import { language, setLanguage } from '../../../strings';
import { composerCapabilities } from '../../../preview/composer';
import { AttachmentTray, ComposerBar, ComposerCapsule, ContextSheet, ModelEffortSheet, useComposerPreview } from '..';

jest.mock('react-native', () => ({
  Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View',
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
  Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392 }),
}));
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
  press('Alto');
  press('Cerrar');
  expect(labels()).toEqual(expect.arrayContaining(['gpt-5.4-mini', 'Alto']));
  expect(labels()).not.toContain('gpt-5.5');
  press('Modelo: gpt-5.4-mini · Alto');
  expect(labels()).toContain('Modelo y esfuerzo');
});

const buttonLabels = () => root.container.queryAll((node) => node.type === 'Pressable')
  .map((node) => node.props.accessibilityLabel);

test('the capsule only offers attach, model and effort, and an area to expand', () => {
  const onAttach = jest.fn();
  const onModelPress = jest.fn();
  const onExpand = jest.fn();
  act(() => root.render(<ComposerCapsule model="gpt-5.5" effort="medium" placeholder="Escribí un mensaje"
    onAttach={onAttach} onModelPress={onModelPress} onExpand={onExpand} />));
  expect(buttonLabels().sort()).toEqual(['Adjuntar archivo (Simulado)', 'Escribí un mensaje', 'Modelo: gpt-5.5 · Medio']);
  expect(labels()).toContain('Escribí un mensaje');
  press('Adjuntar archivo (Simulado)');
  press('Modelo: gpt-5.5 · Medio');
  expect(onAttach).toHaveBeenCalledTimes(1);
  expect(onModelPress).toHaveBeenCalledTimes(1);
  expect(onExpand).not.toHaveBeenCalled();
  press('Escribí un mensaje');
  expect(onExpand).toHaveBeenCalledTimes(1);
});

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
