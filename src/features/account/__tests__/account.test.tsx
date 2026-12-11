import { setItemAsync } from 'expo-secure-store';
import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError, type Connection } from '../../../connection';
import type { Accounts } from '../../../protocol';
import type { Listen, RemoteFrame } from '../../../screens/remoteEvents';
import { setLanguage } from '../../../strings';
import { backgroundMotion, DEFAULT_BACKGROUND_MOTION, setBackgroundMotion } from '../../../ui/motionPreference';
import { currentTheme, DEFAULT_THEME, setTheme, themes } from '../../../ui/theme';
import { AccountScreen } from '..';

jest.mock('react-native', () => ({
  Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View',
  Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392, height: 800 }), StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView' }));
jest.mock('../../../ui/Spinner', () => ({ Spinner: 'Spinner' }));
jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), setItemAsync: jest.fn(() => Promise.resolve()) }));

const agentId = 'a3';
const generation = 4;
const request = jest.fn();
const connection = { generation, request } as unknown as Connection;
let listeners: Set<(frame: RemoteFrame) => void>;
const listen: Listen = (_, listener) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const feed: Accounts = { active: 'Work account', accounts: [
  { name: 'Work account', active: true, binding: 'Daily', usage: '5h 68% left · weekly 91% left' },
  { name: 'Personal', active: false },
] };

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  listeners = new Set();
  request.mockReset();
  request.mockResolvedValue({});
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
  setBackgroundMotion(DEFAULT_BACKGROUND_MOTION);
});

const find = (type: string) => root.container.queryAll((node) => node.type === type);
const texts = () => find('Text').map((node) => node.children.join(''));
const control = (label: string) => {
  const matches = find('Pressable').filter((node) => node.props.accessibilityLabel === label ||
    (!node.props.accessibilityLabel && node.queryAll((child) => child.type === 'Text' && child.children.join('') === label).length > 0));
  expect(matches).toHaveLength(1);
  return matches[0];
};
const press = (label: string) => act(async () => { control(label).props.onPress(); });
const emit = (frame: object) => act(() => { for (const listener of listeners) listener(frame as RemoteFrame); });
const snapshot = (fields: object) => emit({ event: 'snapshot', data: { agentId, epoch: 1, omitted: 0, items: [], ...fields } });
const patch = (fields: object) => emit({ event: 'patch', data: { agentId, epoch: 1, from: 0, items: [], running: false, ...fields } });
const render = (props: { agentId?: string; dialog?: boolean } = { agentId }) => act(() => root.render(
  <AccountScreen agentId={props.agentId} status="connected" connection={connection} listen={listen}
    dialog={props.dialog ? <></> : undefined} />));
const calls = () => request.mock.calls.filter(([method]) => method !== 'subscribe' && method !== 'unsubscribe');

test('without an open chat it asks to open one and requests nothing', () => {
  render({});
  expect(texts()).toContain('Abrí un chat para ver tus cuentas.');
  expect(texts()).not.toContain('Simulado');
  expect(request).not.toHaveBeenCalled();
});

test('shows the real accounts of the agent: name, active marker, binding and the usage text', () => {
  render();
  expect(request.mock.calls).toEqual([['subscribe', { agentId }, { generation }]]);
  expect(texts()).toContain('Cargando cuentas…');
  snapshot({ accounts: feed });
  expect(texts()).toEqual(expect.arrayContaining(['Cuentas Osdy', 'Work account', 'Activa', 'Perfil: Daily',
    '5h 68% left · weekly 91% left', 'Personal', 'Sin datos de uso']));
  expect(texts().filter((text) => text === 'Activa')).toHaveLength(1);
  // No invented emails, plans, bars or percentages and no simulated marks.
  for (const absent of ['Simulado', 'Cargando cuentas…', 'Osdy-Personal']) expect(texts()).not.toContain(absent);
  expect(find('View').some(({ props }) => props.accessibilityRole === 'progressbar')).toBe(false);
  // Only the inactive account offers to switch.
  expect(control('Usar esta cuenta: Personal').props.disabled).not.toBe(true);
  expect(find('Pressable').some(({ props }) => props.accessibilityLabel === 'Usar esta cuenta: Work account')).toBe(false);
  act(() => root.unmount());
  expect(request.mock.calls.at(-1)).toEqual(['unsubscribe', { agentId }, { generation }]);
  root = createRoot({ textComponentTypes: ['Text'] });
});

test('a feed-less snapshot, or a patch that removes the feed, shows it as not available', () => {
  render();
  snapshot({});
  expect(texts()).toContain('Cuentas Osdy no disponibles en este escritorio.');
  expect(find('Pressable').some(({ props }) => props.accessibilityLabel === 'Actualizar uso')).toBe(false);
  patch({ accounts: feed });
  expect(texts()).toContain('Work account');
  patch({});
  expect(texts()).toContain('Work account');
  patch({ accounts: null });
  expect(texts()).toContain('Cuentas Osdy no disponibles en este escritorio.');
  expect(texts()).not.toContain('Work account');
});

test('a truncated feed shows a short note', () => {
  setLanguage('en');
  render();
  snapshot({ accounts: { ...feed, truncated: true } });
  expect(texts()).toEqual(expect.arrayContaining(['Osdy accounts', 'Active', 'Profile: Daily', 'No usage yet',
    'Some accounts or texts were cut.']));
});

test('refresh asks the desktop for every account or for one; failures are shown', async () => {
  render();
  snapshot({ accounts: feed });
  await press('Actualizar uso');
  await press('Actualizar uso: Personal');
  expect(calls()).toEqual([
    ['account_usage', { agentId }, { generation }],
    ['account_usage', { agentId, name: 'Personal' }, { generation }],
  ]);
  request.mockRejectedValueOnce(new RemoteError('not_ready', 'The Osdy Gentle extension is not available'));
  await press('Actualizar uso: Work account');
  expect(texts()).toContain('La extensión Osdy Gentle no está disponible.');
  // The usage text comes in a later patch.
  patch({ accounts: { ...feed, accounts: [feed.accounts[0], { ...feed.accounts[1], usage: '5h 12% left' }] } });
  expect(texts()).toContain('5h 12% left');
});

test('switching stays pending until the patch shows the account active', async () => {
  render();
  snapshot({ accounts: feed });
  let resolve!: (value: object) => void;
  request.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
  await press('Usar esta cuenta: Personal');
  expect(calls()).toEqual([['switch_account', { agentId, name: 'Personal' }, { generation }]]);
  expect(texts()).toContain('Cambiando a Personal…');
  expect(control('Usar esta cuenta: Personal').props.disabled).toBe(true);
  await act(async () => resolve({}));
  // The desktop accepted; the extension's confirmation is an ordinary dialog. Still pending.
  expect(texts()).toContain('Cambiando a Personal…');
  patch({ accounts: { active: 'Personal', accounts: [
    { ...feed.accounts[0], active: false }, { name: 'Personal', active: true },
  ] } });
  expect(texts()).not.toContain('Cambiando a Personal…');
  expect(find('Pressable').some(({ props }) => props.accessibilityLabel === 'Usar esta cuenta: Personal')).toBe(false);
  expect(control('Usar esta cuenta: Work account').props.disabled).not.toBe(true);
});

test('declining the extension dialog ends the pending switch without changing the active account', async () => {
  render();
  snapshot({ accounts: feed });
  await press('Usar esta cuenta: Personal');
  render({ agentId, dialog: true });
  expect(texts()).toContain('Cambiando a Personal…');
  render();
  expect(texts()).not.toContain('Cambiando a Personal…');
  expect(texts().filter((text) => text === 'Activa')).toHaveLength(1);
  expect(control('Usar esta cuenta: Personal').props.disabled).not.toBe(true);
});

test.each([
  ['bad_request', 'Unknown account "Personal"', 'Esa cuenta ya no está en la lista.'],
  ['not_ready', 'The Osdy Gentle extension is not available', 'La extensión Osdy Gentle no está disponible.'],
  ['timeout', 'No answer from the desktop', 'No se pudo cambiar de cuenta.'],
  // Only the protocol's extension message means the extension is missing.
  ['not_ready', 'The desktop did not answer in time', 'No se pudo cambiar de cuenta.'],
])('a %s switch error is shown and the active account stays', async (code, message, shown) => {
  render();
  snapshot({ accounts: feed });
  request.mockRejectedValueOnce(new RemoteError(code, message));
  await press('Usar esta cuenta: Personal');
  expect(texts()).toContain(shown);
  expect(texts()).not.toContain('Cambiando a Personal…');
  expect(texts().filter((text) => text === 'Activa')).toHaveLength(1);
  await press('Usar esta cuenta: Personal');
  expect(calls().map(([method]) => method)).toEqual(['switch_account', 'switch_account']);
});

test('a switch error while the extension dialog is open leaves the dialog to decide, with no error', async () => {
  render();
  snapshot({ accounts: feed });
  let reject!: (error: Error) => void;
  request.mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
  await press('Usar esta cuenta: Personal');
  render({ agentId, dialog: true });
  // The desktop stops waiting while the confirmation is still open.
  await act(async () => reject(new RemoteError('not_ready', 'The desktop did not answer in time')));
  expect(texts()).toContain('Cambiando a Personal…');
  expect(texts()).not.toContain('La extensión Osdy Gentle no está disponible.');
  expect(texts()).not.toContain('No se pudo cambiar de cuenta.');
  render();
  expect(texts()).not.toContain('Cambiando a Personal…');
  expect(texts()).not.toContain('No se pudo cambiar de cuenta.');
  expect(control('Usar esta cuenta: Personal').props.disabled).not.toBe(true);
});

test('a malformed accounts feed drops the frame and keeps the last one', () => {
  render();
  snapshot({ accounts: feed });
  patch({ accounts: { ...feed, accounts: [{ name: 'Work account', active: 'yes' }] } });
  patch({ accounts: { active: 'x', accounts: Array.from({ length: 51 }, (_, i) => ({ name: `n${i}`, active: false })) } });
  expect(texts()).toEqual(expect.arrayContaining(['Work account', 'Personal', '5h 68% left · weekly 91% left']));
});

test('Temas lists the desktop themes as dark and light radios and applies the pressed one', async () => {
  try {
    render();
    await press('Temas');
    expect(texts()).toEqual(expect.arrayContaining(['Oscuros', 'Claros',
      'Los colores de Osdy Code Desktop. Los temas con escena usan sus colores y las partículas de la app.']));
    expect(texts()).not.toContain('Cuentas Osdy');
    const radios = find('Pressable').filter(({ props }) => props.accessibilityRole === 'radio');
    expect(radios.map(({ props }) => props.accessibilityLabel)).toEqual([
      ...themes.filter(({ light }) => !light), ...themes.filter(({ light }) => light)].map(({ name }) => name));
    expect(radios).toHaveLength(37);
    for (const radio of radios) expect(radio.props.style({ pressed: false })[0].minHeight).toBeGreaterThanOrEqual(44);
    expect(control('Mapache Neon Tokyo').props.accessibilityState).toEqual({ selected: true, checked: true });
    await press('Dracula');
    expect(currentTheme().name).toBe('Dracula');
    expect(control('Dracula').props.accessibilityState).toEqual({ selected: true, checked: true });
    expect(control('Mapache Neon Tokyo').props.accessibilityState).toEqual({ selected: false, checked: false });
    expect(setItemAsync).toHaveBeenLastCalledWith('theme', 'Dracula');
    // The theme change remounts the app: Ajustes reopens on Temas once, then starts on Cuentas again.
    const selectedTab = () => find('Pressable').find(({ props }) => props.accessibilityRole === 'tab'
      && props.accessibilityState.selected && ['Cuentas', 'Idioma', 'Temas'].includes(props.accessibilityLabel))
      ?.props.accessibilityLabel;
    act(() => root.unmount());
    root = createRoot({ textComponentTypes: ['Text'] });
    render();
    expect(selectedTab()).toBe('Temas');
    act(() => root.unmount());
    root = createRoot({ textComponentTypes: ['Text'] });
    render();
    expect(selectedTab()).toBe('Cuentas');
  } finally {
    act(() => setTheme(DEFAULT_THEME));
  }
});

test('Temas controls the background animations above the theme grid and saves the choice', async () => {
  render();
  await press('Temas');
  const group = root.container.queryAll((node) => node.props.accessibilityLabel === 'Animaciones del fondo'
    && node.props.accessibilityRole === 'tablist');
  expect(group).toHaveLength(1);
  const options = group[0].queryAll((node) => node.type === 'Pressable');
  expect(options.map(({ props }) => props.accessibilityLabel)).toEqual(['Apagadas', 'Lentas', 'Normales', 'Rápidas']);
  for (const option of options) {
    expect(option.props.accessibilityRole).toBe('tab');
    const style = Object.assign({}, ...option.props.style({ pressed: false }).filter(Boolean));
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
  }
  // Above the theme grid: the header comes before the first theme group.
  expect(texts().indexOf('Animaciones del fondo')).toBeLessThan(texts().indexOf('Oscuros'));
  expect(control('Normales').props.accessibilityState).toEqual({ selected: true });
  await press('Apagadas');
  expect(backgroundMotion()).toBe('off');
  expect(control('Apagadas').props.accessibilityState).toEqual({ selected: true });
  expect(control('Normales').props.accessibilityState).toEqual({ selected: false });
  await press('Rápidas');
  expect(backgroundMotion()).toBe('fast');
  expect(setItemAsync).toHaveBeenLastCalledWith('backgroundMotion', 'fast');
});

test('the background animation options read in English too', async () => {
  setLanguage('en');
  render();
  await press('Themes');
  expect(texts()).toEqual(expect.arrayContaining(['Background animations', 'Off', 'Slow', 'Normal', 'Fast']));
});
