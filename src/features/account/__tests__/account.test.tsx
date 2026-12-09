import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { setLanguage } from '../../../strings';
import { createAccountPreview } from '../../../preview/account';
import { AccountSettingsSheet, AccountSwitcher, RddToggle } from '..';

jest.mock('react-native', () => ({
  Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View',
  Platform: { OS: 'android' }, StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView' }));
jest.mock('../../../ui/Spinner', () => ({ Spinner: 'Spinner' }));

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  jest.useFakeTimers();
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
  jest.useRealTimers();
});

const find = (type: string) => root.container.queryAll((node) => node.type === type);
const texts = () => find('Text').map((node) => node.children.join(''));
const control = (label: string) => find('Pressable').find((node) =>
  node.props.accessibilityLabel === label || node.children.some((child) =>
    typeof child !== 'string' && child.type === 'Text' && child.children.join('') === label))!;
const press = (label: string) => act(() => { control(label).props.onPress(); });
const settleSwitch = () => act(async () => { await jest.runOnlyPendingTimersAsync(); });

// The current account, the picker and its quota are all visibly previews.
test('defaults to Spanish and shows the preview chip and quota in both account surfaces', () => {
  act(() => root.render(<AccountSwitcher source={createAccountPreview()} />));
  expect(texts()).toEqual(expect.arrayContaining(['Osdy-Personal', 'Simulado']));
  expect(texts()).not.toContain('Simulated');
  expect(control('Cambiar de perfil: Osdy-Personal, Simulado').props.accessibilityState.expanded).toBe(false);
  press('Cambiar de perfil: Osdy-Personal, Simulado');
  expect(control('Cambiar de perfil: Osdy-Personal, Simulado').props.accessibilityState.expanded).toBe(true);
  expect(texts()).toEqual(expect.arrayContaining(['Cuentas Osdy', 'o***@gmail.com · Plus', 'Cuota de la cuenta: 38 % usado']));
  expect(texts().filter((text) => text === 'Simulado')).toHaveLength(2);
  expect(find('View').some(({ props }) => props.accessibilityValue?.now === 38)).toBe(true);
});

test('switches the active preview account only after showing progress and reports simulated success', async () => {
  act(() => root.render(<AccountSwitcher source={createAccountPreview()} />));
  press('Cambiar de perfil: Osdy-Personal, Simulado');
  press('Cambiar a Osdy-Work');
  expect(texts()).toContain('Simulación: cambiando a Osdy-Work…');
  expect(control('Cambiar de perfil: Osdy-Personal, Simulado')).toBeDefined();
  expect(control('Cambiar a Osdy-Work').props.disabled).toBe(true);
  await settleSwitch();
  expect(texts()).toContain('Simulación: Se cambió a la cuenta Osdy-Work.');
  expect(texts()).not.toContain('Simulación: cambiando a Osdy-Work…');
  expect(control('Cambiar de perfil: Osdy-Work, Simulado')).toBeDefined();
  expect(control('Osdy-Work, Activa').props.accessibilityState.selected).toBe(true);
  expect(control('Cambiar a Osdy-Personal').props.accessibilityState.selected).toBe(false);
});

test('simulated failure leaves the previously selected account active', async () => {
  act(() => root.render(<AccountSwitcher source={createAccountPreview()} />));
  press('Cambiar de perfil: Osdy-Personal, Simulado');
  press('Cambiar a Osdy-Work');
  await settleSwitch();
  press('Cambiar a Osdy-Backup');
  await settleSwitch();
  expect(texts()).toContain('Simulación: No se pudo cambiar de cuenta.');
  expect(texts()).not.toContain('Simulación: Se cambió a la cuenta Osdy-Work.');
  expect(control('Cambiar de perfil: Osdy-Work, Simulado')).toBeDefined();
  expect(control('Osdy-Work, Activa').props.accessibilityState.selected).toBe(true);
  expect(control('Cambiar a Osdy-Backup').props.accessibilityState.selected).toBe(false);
  expect(texts().filter((text) => text === 'Activa')).toHaveLength(1);
});

test('RDD requires confirmation in both directions and cancel leaves it unchanged', () => {
  act(() => root.render(<RddToggle source={createAccountPreview()} />));
  const rdd = () => control('Modo de revisión (RDD)');
  expect(rdd().props).toMatchObject({ accessibilityRole: 'switch', accessibilityState: { checked: true } });
  expect(texts()).toContain('Simulado');
  press('Modo de revisión (RDD)');
  expect(texts()).toContain('¿Desactivar RDD?');
  expect(rdd().props.accessibilityState.checked).toBe(true);
  press('Cancelar');
  expect(rdd().props.accessibilityState.checked).toBe(true);
  expect(texts()).not.toContain('¿Desactivar RDD?');
  press('Modo de revisión (RDD)');
  press('Desactivar');
  expect(rdd().props.accessibilityState.checked).toBe(false);
  expect(texts()).toContain('Revisión desactivada');
  press('Modo de revisión (RDD)');
  expect(texts()).toContain('¿Activar RDD?');
  expect(rdd().props.accessibilityState.checked).toBe(false);
  press('Activar');
  expect(rdd().props.accessibilityState.checked).toBe(true);
  expect(texts()).toContain('Revisión activada');
});

test('the grouped sheet uses English when selected and exposes its close action', () => {
  setLanguage('en');
  const onClose = jest.fn();
  const source = createAccountPreview();
  act(() => root.render(<AccountSettingsSheet visible onClose={onClose} source={source} />));
  expect(texts()).toEqual(expect.arrayContaining(['Osdy Gentle', 'Osdy accounts', 'Review mode (RDD)', 'Simulated']));
  expect(texts()).not.toContain('Simulado');
  press('Close');
  expect(onClose).toHaveBeenCalledTimes(1);
  act(() => root.render(<AccountSettingsSheet visible={false} onClose={onClose} source={source} />));
  expect(texts()).not.toContain('Review mode (RDD)');
});
