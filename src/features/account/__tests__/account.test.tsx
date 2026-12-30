import { setItemAsync } from 'expo-secure-store';
import { act } from 'react';
import { Animated, BackHandler, Linking } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError, type Connection, type ConnectionStatus } from '../../../connection';
import { DEFAULT_FEEDBACK_PREFERENCES, feedback, feedbackPreferences, setFeedbackPreference } from '../../../feedback';
import type { Accounts, DesktopInfo, Dialog } from '../../../protocol';
import { AgentScreen } from '../../../screens/AgentScreen';
import type { Listen, RemoteFrame } from '../../../screens/remoteEvents';
import { setLanguage, strings } from '../../../strings';
import { DEFAULT_INTRO, introPreference, setIntroPreference } from '../../../ui/introPreference';
import { backgroundMotion, DEFAULT_BACKGROUND_MOTION, setBackgroundMotion } from '../../../ui/motionPreference';
import { currentTheme, DEFAULT_THEME, setTheme, themes } from '../../../ui/theme';
import { themeCatalog } from '../../../ui/themeCatalog';
import { AccountScreen, AppSettingsProvider } from '..';

jest.mock('react-native', () => ({
  Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View',
  FlatList: 'FlatList', KeyboardAvoidingView: 'KeyboardAvoidingView', TextInput: 'TextInput',
  Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392, height: 800 }), StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  BackHandler: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  Linking: { openURL: jest.fn() },
  // The bar's handlers land on its host node, so tests can drive a drag directly.
  PanResponder: { create: (panHandlers: object) => ({ panHandlers }) },
  Animated: { View: 'AnimatedView', Value: class { setValue() {} interpolate() { return 0; } },
    timing: jest.fn(() => ({ start: jest.fn(), stop: jest.fn() })), spring: () => ({ start: jest.fn() }),
    sequence: jest.fn(), loop: jest.fn(() => ({ start: jest.fn(), stop: jest.fn() })) },
  Easing: { cubic: jest.fn(), out: (value: unknown) => value, inOut: (value: unknown) => value, linear: jest.fn() },
}));
jest.mock('../../../ui/useReducedMotion', () => ({ useReducedMotion: () => mockReducedMotion }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('../../../ui/Brand', () => ({ AnimatedLogo: 'AnimatedLogo' }));
jest.mock('../../../ui/brand/BadgeArt', () => ({ BadgeArt: 'BadgeArt' }));
jest.mock('../../../ui/brand/PairingArt', () => ({ PairingSky: 'PairingSky', PulseRing: 'PulseRing' }));
jest.mock('expo-file-system', () => ({}));
jest.mock('expo-local-authentication', () => ({ SecurityLevel: { NONE: 0 }, getEnrolledLevelAsync: jest.fn(), authenticateAsync: jest.fn() }));
jest.mock('../../composer/pickers', () => ({ pickFiles: jest.fn(), openFile: jest.fn() }));
jest.mock('../../../ui/Spinner', () => ({ Spinner: 'Spinner' }));
jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), setItemAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('../../../feedback', () => ({ ...jest.requireActual('../../../feedback'), feedback: jest.fn() }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { get expoConfig() { return mockExpoConfig; } } }));

let mockExpoConfig: { version: string; android?: { versionCode: number } } | null;
let mockReducedMotion: boolean;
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
  mockExpoConfig = { version: '2.3.4', android: { versionCode: 42 } };
  mockReducedMotion = true;
  jest.mocked(Animated.timing).mockClear();
  jest.mocked(Animated.loop).mockClear();
  jest.mocked(Linking.openURL).mockReset().mockResolvedValue(undefined);
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
  setBackgroundMotion(DEFAULT_BACKGROUND_MOTION);
  setIntroPreference(DEFAULT_INTRO);
  setFeedbackPreference('sound', DEFAULT_FEEDBACK_PREFERENCES.sound);
  setFeedbackPreference('haptics', DEFAULT_FEEDBACK_PREFERENCES.haptics);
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
const render = (props: { desktop?: DesktopInfo; status?: ConnectionStatus } = {}) =>
  act(() => root.render(<AccountScreen status={props.status ?? 'connected'} connection={connection} desktop={props.desktop} />));
const confirmation = { id: 'request', kind: 'confirm', title: '¿Cambiar de cuenta?', message: 'Osdy Gentle' } as const;
const renderAgent = (dialog?: Dialog) =>
  act(() => root.render(<AgentScreen agentId={agentId} gone={false} status="connected" connection={connection}
    listen={listen} dialog={dialog} dialogGeneration={generation} onDropDialog={jest.fn()} />));
const openAccounts = async (label = 'Cuentas') => {
  renderAgent();
  await press(strings.openAgentPanel);
  await press(label);
};
const heading = () => find('Text').filter(({ props }) => props.accessibilityRole === 'header')
  .map(({ children }) => children.join(''))[0];
/** The hardware back listeners still registered, newest first (the order Android asks them). */
const backListeners = () => {
  const listener = jest.mocked(BackHandler.addEventListener);
  return listener.mock.calls.filter((_, index) => !jest.mocked(listener.mock.results[index].value.remove).mock.calls.length)
    .map(([, handler]) => handler).reverse();
};
const calls = () => request.mock.calls.filter(([method]) => method !== 'subscribe' && method !== 'unsubscribe');

test('shows the real accounts of the agent: name, active marker, binding and the usage text', async () => {
  await openAccounts();
  expect(request.mock.calls).toEqual([['subscribe', { agentId }, { generation }]]);
  expect(texts()).toContain('Cargando cuentas…');
  snapshot({ accounts: feed });
  expect(texts()).toEqual(expect.arrayContaining(['Cuentas Osdy', 'Work account', 'Activa', 'Perfil: Daily',
    '5h 68% left · weekly 91% left', 'Personal', 'Sin datos de uso']));
  expect(texts().filter((text) => text === 'Activa')).toHaveLength(1);
  // An older desktop, or no Claude account yet: no provider headers.
  for (const absent of ['Codex', 'Claude']) expect(texts()).not.toContain(absent);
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

test('a feed-less snapshot, or a patch that removes the feed, shows it as not available', async () => {
  await openAccounts();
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

test('a truncated feed shows a short note', async () => {
  setLanguage('en');
  await openAccounts('Accounts');
  snapshot({ accounts: { ...feed, truncated: true } });
  expect(texts()).toEqual(expect.arrayContaining(['Osdy accounts', 'Active', 'Profile: Daily', 'No usage yet',
    'Some accounts or texts were cut.']));
});

test('refresh asks the desktop for every account or for one; failures are shown', async () => {
  await openAccounts();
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
  await openAccounts();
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
  await openAccounts();
  snapshot({ accounts: feed });
  await press('Usar esta cuenta: Personal');
  renderAgent(confirmation);
  expect(find('Modal')).toHaveLength(1);
  expect(texts()).toContain('Cambiando a Personal…');
  await press('No');
  expect(calls().at(-1)).toEqual(['answer', { agentId, requestId: confirmation.id, confirmed: false }, { generation }]);
  renderAgent();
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
  await openAccounts();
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
  await openAccounts();
  snapshot({ accounts: feed });
  let reject!: (error: Error) => void;
  request.mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
  await press('Usar esta cuenta: Personal');
  renderAgent(confirmation);
  // The desktop stops waiting while the confirmation is still open.
  await act(async () => reject(new RemoteError('not_ready', 'The desktop did not answer in time')));
  expect(texts()).toContain('Cambiando a Personal…');
  expect(texts()).not.toContain('La extensión Osdy Gentle no está disponible.');
  expect(texts()).not.toContain('No se pudo cambiar de cuenta.');
  renderAgent();
  expect(texts()).not.toContain('Cambiando a Personal…');
  expect(texts()).not.toContain('No se pudo cambiar de cuenta.');
  expect(control('Usar esta cuenta: Personal').props.disabled).not.toBe(true);
});

test('a malformed accounts feed drops the frame and keeps the last one', async () => {
  await openAccounts();
  snapshot({ accounts: feed });
  patch({ accounts: { ...feed, accounts: [{ name: 'Work account', active: 'yes' }] } });
  patch({ accounts: { active: 'x', accounts: Array.from({ length: 51 }, (_, i) => ({ name: `n${i}`, active: false })) } });
  patch({ accounts: { ...feed, claudeAccounts: [{ name: 'Lab', active: 'yes' }] } });
  patch({ accounts: { ...feed, claudeAccounts: Array.from({ length: 49 }, (_, i) => ({ name: `c${i}`, active: false })) } });
  expect(texts()).toEqual(expect.arrayContaining(['Work account', 'Personal', '5h 68% left · weekly 91% left']));
});

const originalNames = [
  'Studio Light', 'Clay Light', 'Mapache Neon Tokyo', 'Tokyo Night OLED', 'Aurora', 'Petals', 'Moonlit', 'Koi Pond',
  'Sakura Dusk', 'Neon Rain', 'Jellyfish', 'Lantern Night', 'Fireflies', 'Snow Cabin', 'Star Voyage', 'Honu Lagoon',
  'Cloud Drift', 'Leasing Atlántida', 'OLED Black',
];
const classicNames = [
  'Dracula', 'Nord', 'Tokyo Night', 'Catppuccin Mocha', 'Catppuccin Macchiato', 'Gruvbox Dark', 'One Dark',
  'Solarized Dark', 'Rosé Pine', 'Kanagawa', 'Everforest', 'Monokai', 'Ayu Dark', 'Night Owl', 'GitHub Dark',
  'Material', "Synthwave '84", 'GitHub Light', 'Catppuccin Latte',
];
const themeGroups = () => find('View').filter(({ props }) => props.accessibilityRole === 'radiogroup');
const themeNamesIn = (group: ReturnType<typeof themeGroups>[number]) => group.queryAll((node) =>
  node.props.accessibilityRole === 'radio').map(({ props }) => props.accessibilityLabel);

test.each([
  ['es', 'Temas', 'Animaciones del fondo', 'Originales de Osdy Code', 'Clásicos', 'Claro', 'Oscuro'],
  ['en', 'Themes', 'Background animations', 'Osdy Code originals', 'Classics', 'Light', 'Dark'],
] as const)('%s theme picker shows originals then classics with light/dark marks',
  async (locale, picker, motion, originals, classics, light, dark) => {
    setLanguage(locale);
    render();
    await press(picker);
    expect(find('Text').filter(({ props }) => props.accessibilityRole === 'header')
      .map(({ children }) => children.join(''))).toEqual([picker, motion, originals, classics]);
    expect(themeGroups().map(({ props }) => props.accessibilityLabel)).toEqual([originals, classics]);
    for (const { name, light: isLight } of themeCatalog) {
      const radio = control(name);
      const tone = isLight ? light : dark;
      expect(radio.props.accessibilityValue).toEqual({ text: tone });
      expect(radio.queryAll((node) => node.type === 'Text').map(({ children }) => children.join(''))).toContain(tone);
    }
  });

test('the two theme groups contain all S15 originals and classics in catalog order', async () => {
  render();
  await press('Temas');
  expect(themeGroups().map(themeNamesIn)).toEqual([originalNames, classicNames]);
});

test('the originals and classics cover the catalog once, keeping previews and touch targets', async () => {
  render();
  await press('Temas');
  expect(texts()).toContain('Los colores de Osdy Code Desktop. Los temas con escena usan sus colores y las partículas de la app.');
  expect(texts()).not.toContain('Cuentas Osdy');
  const names = themeGroups().filter(({ props }) => ['Originales de Osdy Code', 'Clásicos'].includes(props.accessibilityLabel))
    .flatMap(themeNamesIn);
  expect(names).toHaveLength(find('Pressable').filter(({ props }) => props.accessibilityRole === 'radio').length);
  expect(new Set(names).size).toBe(names.length);
  expect(names.sort()).toEqual(themeCatalog.map(({ name }) => name).sort());
  for (const { name, palette } of themes) {
    const radio = control(name);
    expect(radio.props.style({ pressed: false })[0].minHeight).toBeGreaterThanOrEqual(44);
    expect(radio.queryAll(({ type, props }) => type === 'View' && props.accessible === false &&
      props.style?.[1]?.backgroundColor === palette.bg && props.style?.[1]?.borderColor === palette.border)).toHaveLength(1);
  }
});

test('selecting a theme from either group applies it, saves it, and keeps Settings on Temas', async () => {
  try {
    render();
    await press('Temas');
    const selectedGroup = (name: string) => themeGroups().find((group) => group.queryAll(({ props }) =>
      props.accessibilityRole === 'radio' && props.accessibilityLabel === name && props.accessibilityState.selected).length > 0)
      ?.props.accessibilityLabel;
    expect(control(DEFAULT_THEME).props.accessibilityState).toEqual({ selected: true, checked: true });
    await press('Studio Light');
    expect(currentTheme().name).toBe('Studio Light');
    expect(control('Studio Light').props.accessibilityState).toEqual({ selected: true, checked: true });
    expect(control(DEFAULT_THEME).props.accessibilityState).toEqual({ selected: false, checked: false });
    expect(setItemAsync).toHaveBeenLastCalledWith('theme', 'Studio Light');
    const original = selectedGroup('Studio Light');
    await press('Dracula');
    expect(currentTheme().name).toBe('Dracula');
    expect(control('Dracula').props.accessibilityState).toEqual({ selected: true, checked: true });
    expect(control('Studio Light').props.accessibilityState).toEqual({ selected: false, checked: false });
    expect(setItemAsync).toHaveBeenLastCalledWith('theme', 'Dracula');
    expect([original, selectedGroup('Dracula')]).toEqual(['Originales de Osdy Code', 'Clásicos']);
    // The theme change remounts the app: Ajustes reopens on Temas once, then a fresh visit starts on the list.
    act(() => root.unmount());
    root = createRoot({ textComponentTypes: ['Text'] });
    render();
    expect(heading()).toBe('Temas');
    expect(control('Dracula').props.accessibilityState).toEqual({ selected: true, checked: true });
    act(() => root.unmount());
    root = createRoot({ textComponentTypes: ['Text'] });
    render();
    expect(heading()).toBe('Ajustes');
    expect(control('Temas').props.accessibilityValue).toEqual({ text: 'Dracula · Animaciones normales' });
  } finally {
    act(() => setTheme(DEFAULT_THEME));
  }
});

const bar = () => {
  const matches = root.container.queryAll((node) => node.props.accessibilityRole === 'adjustable');
  expect(matches).toHaveLength(1);
  return matches[0];
};
const motionAction = (actionName: string) => act(() => bar().props.onAccessibilityAction({ nativeEvent: { actionName } }));

test('Temas shows the background animations as a four-step bar above the theme grid', async () => {
  render();
  await press('Temas');
  expect(bar().props).toEqual(expect.objectContaining({ accessible: true, accessibilityLabel: 'Animaciones del fondo',
    accessibilityValue: { text: 'Normales' }, accessibilityActions: [{ name: 'increment' }, { name: 'decrement' }] }));
  expect(bar().props.style.height).toBeGreaterThanOrEqual(44);
  // No segmented buttons any more: the steps are labels under the bar.
  expect(root.container.queryAll((node) => node.props.accessibilityRole === 'tablist')).toHaveLength(0);
  expect(texts()).toEqual(expect.arrayContaining(['Apagadas', 'Lentas', 'Rápidas']));
  // The current level above the bar and under it.
  expect(texts().filter((text) => text === 'Normales')).toHaveLength(2);
  expect(texts().indexOf('Animaciones del fondo')).toBeLessThan(texts().indexOf('Originales de Osdy Code'));
  for (const step of ['Apagadas', 'Lentas', 'Normales', 'Rápidas']) {
    expect(control(step).props.style[0].height).toBeGreaterThanOrEqual(44);
  }
});

test('tapping a step of the bar selects it and saves it', async () => {
  render();
  await press('Temas');
  act(() => bar().props.onLayout({ nativeEvent: { layout: { width: 328 } } }));
  await press('Apagadas');
  expect(backgroundMotion()).toBe('off');
  expect(setItemAsync).toHaveBeenLastCalledWith('backgroundMotion', 'off');
  expect(bar().props.accessibilityValue).toEqual({ text: 'Apagadas' });
  // A tap on the track snaps to the nearest step: 300 of 328 is the last one.
  act(() => {
    bar().props.onPanResponderGrant({ nativeEvent: { locationX: 300 } });
    bar().props.onPanResponderRelease({}, { dx: 0 });
  });
  expect(backgroundMotion()).toBe('fast');
  expect(bar().props.accessibilityValue).toEqual({ text: 'Rápidas' });
  await act(async () => {});
  expect(setItemAsync).toHaveBeenLastCalledWith('backgroundMotion', 'fast');
});

test('dragging the thumb previews the step under the finger and commits the nearest one on release', async () => {
  render();
  await press('Temas');
  act(() => bar().props.onLayout({ nativeEvent: { layout: { width: 328 } } }));
  // Thumb 28 wide: the steps sit at 14, 114, 214 and 314.
  act(() => {
    bar().props.onPanResponderGrant({ nativeEvent: { locationX: 214 } });
    bar().props.onPanResponderMove({}, { dx: -120 });
  });
  expect(texts().filter((text) => text === 'Lentas')).toHaveLength(2);
  expect(backgroundMotion()).toBe('normal');
  act(() => bar().props.onPanResponderRelease({}, { dx: -140 }));
  expect(backgroundMotion()).toBe('slow');
});

test('the bar answers the accessibility increment and decrement actions and stops at its ends', async () => {
  render();
  await press('Temas');
  motionAction('increment');
  expect(backgroundMotion()).toBe('fast');
  expect(bar().props.accessibilityValue).toEqual({ text: 'Rápidas' });
  motionAction('increment');
  expect(backgroundMotion()).toBe('fast');
  for (const expected of ['normal', 'slow', 'off', 'off']) {
    motionAction('decrement');
    expect(backgroundMotion()).toBe(expected);
  }
  await act(async () => {});
  expect(setItemAsync).toHaveBeenLastCalledWith('backgroundMotion', 'off');
  // The list row shows the new level.
  await press('Volver a Ajustes');
  expect(control('Temas').props.accessibilityValue).toEqual({ text: 'Mapache Neon Tokyo · Animaciones apagadas' });
});

test('Ajustes lists preferences, including Osdy Pal, without making desktop requests', () => {
  render();
  expect(heading()).toBe('Ajustes');
  const rows = find('Pressable').filter(({ props }) => props.accessibilityRole === 'button');
  expect(rows.map(({ props }) => [props.accessibilityLabel, props.accessibilityValue.text])).toEqual([
    ['Idioma', 'Español'], ['Temas', 'Mapache Neon Tokyo · Animaciones normales'], ['Intros', 'Voltaje'],
    ['Osdy Pal', 'Cambia el Pal elegido en tu escritorio.'], ['Acerca de', 'Información del proyecto']]);
  for (const row of rows) expect(row.props.style({ pressed: false })[0].minHeight).toBeGreaterThanOrEqual(44);
  expect(texts()).toEqual(expect.arrayContaining(['Preferencias', 'Español']));
  for (const absent of ['Cuentas y modelos', 'Cuentas Osdy', 'Personal', 'Originales de Osdy Code', 'Clásicos',
    'Animaciones del fondo', 'Osdy Code Go']) {
    expect(texts()).not.toContain(absent);
  }
  expect(request).not.toHaveBeenCalled();
});

const toggle = (label: string) => {
  const matches = find('Pressable').filter(({ props }) => props.accessibilityRole === 'switch' && props.accessibilityLabel === label);
  expect(matches).toHaveLength(1);
  return matches[0];
};
const checked = (label: string) => toggle(label).props.accessibilityState.checked;

test('Ajustes has a Sonidos switch, off, and a Vibración switch, on, each saved on its own', async () => {
  render();
  expect(texts().filter(text => ['Sonido y vibración', 'Sonidos', 'Vibración', 'Acerca de'].includes(text)))
    .toEqual(['Sonido y vibración', 'Sonidos', 'Vibración', 'Acerca de']);
  expect(find('Pressable').at(-1)?.props.accessibilityLabel).toBe('Acerca de');
  expect([checked('Sonidos'), checked('Vibración')]).toEqual([false, true]);
  for (const label of ['Sonidos', 'Vibración']) {
    expect(toggle(label).props.style({ pressed: false })[0].minHeight).toBeGreaterThanOrEqual(44);
  }
  await press('Sonidos');
  expect([checked('Sonidos'), checked('Vibración')]).toEqual([true, true]);
  expect(feedbackPreferences()).toEqual({ sound: true, haptics: true });
  expect(setItemAsync).toHaveBeenLastCalledWith('feedbackSound', 'on');
  await press('Vibración');
  expect([checked('Sonidos'), checked('Vibración')]).toEqual([true, false]);
  expect(feedbackPreferences()).toEqual({ sound: true, haptics: false });
  expect(setItemAsync).toHaveBeenLastCalledWith('feedbackHaptics', 'off');
  // Still on the list: a switch does not open a screen.
  expect(heading()).toBe('Ajustes');
  expect(request).not.toHaveBeenCalled();
});

test('the sound and vibration switches read in English too', () => {
  setLanguage('en');
  render();
  expect(texts()).toEqual(expect.arrayContaining(['Sound and vibration', 'Sounds', 'Vibration']));
  expect([checked('Sounds'), checked('Vibration')]).toEqual([false, true]);
});

test('Acerca de shows the app, build, license, author and connected desktop', async () => {
  const desktop = { name: 'Osdy Code Desktop · Mac', version: '0.8.1' };
  render({ desktop });
  await press('Acerca de');
  expect(heading()).toBe('Acerca de');
  expect(texts()).toEqual(expect.arrayContaining([
    'Osdy Code Go', 'App para Android y iOS que acompaña a Osdy Code Desktop.',
    'Versión', '2.3.4 (compilación 42)', 'Licencia', 'MIT', 'Autor', 'Osdy Ortiz',
    'Escritorio conectado', 'Osdy Code Desktop · Mac 0.8.1',
    'Líder de Desarrollo e Innovación · Desarrollador Full-Stack · Ingeniero de software de IA',
    'Conocimiento de Senior, Corazón de Junior', 'Licencias de terceros',
    'Los paquetes npm incluidos en la app conservan sus propias licencias.',
  ]));
  expect(texts()).not.toContain('Créditos');
  expect(texts()).not.toContain('Cuentas Osdy');
  expect(request).not.toHaveBeenCalled();
  render({ desktop, status: 'waiting' });
  expect(texts()).toContain('No conectado');
  expect(texts()).not.toContain('Osdy Code Desktop · Mac 0.8.1');
});

test('the branded About screen retains every existing detail and link', async () => {
  setLanguage('en');
  render({ desktop: { name: 'Osdy Code Desktop · Mac', version: '0.8.1' } });
  await press('About');
  expect(texts()).toEqual(expect.arrayContaining([
    'Osdy Code Go', 'Android and iOS companion app for Osdy Code Desktop.',
    'Version', '2.3.4 (build 42)', 'License', 'MIT', 'Author', 'Osdy Ortiz',
    'Connected desktop', 'Osdy Code Desktop · Mac 0.8.1',
    'Head of Development and Innovation · Full-Stack Developer · AI Software Engineer',
    'Conocimiento de Senior, Corazón de Junior', 'Third-party licenses',
    'The npm packages built into the app keep their own licenses.',
  ]));
  const links = find('Pressable').filter(({ props }) => props.accessibilityRole === 'link');
  expect(links.map((link) => link.queryAll((node) => node.type === 'Text')
    .map(({ children }) => children.join('')).join(''))).toEqual([
    'Repository', 'Issues', 'License', 'Website', 'Osdy Code Desktop', 'package.json',
  ]);
  for (const { props } of links) expect(props.style({ pressed: false })[0].minHeight).toBeGreaterThanOrEqual(44);
  expect(find('BadgeArt')).toHaveLength(1);
});

test('About keeps the brand art visible when background animations are turned off', async () => {
  mockReducedMotion = false;
  setBackgroundMotion('off');
  render();
  await press('Acerca de');
  expect(find('AnimatedLogo')).toHaveLength(0);
  expect(find('BadgeArt')).toHaveLength(1);
  expect(jest.mocked(Animated.loop)).not.toHaveBeenCalled();
  expect(texts()).toContain('Osdy Code Go');
  act(() => setBackgroundMotion('normal'));
  expect(find('AnimatedLogo')).toHaveLength(1);
  expect(find('BadgeArt')).toHaveLength(0);
});

test('the About glow follows the playback speed and stops for OS Reduce Motion', async () => {
  mockReducedMotion = false;
  setBackgroundMotion('slow');
  render();
  await press('Acerca de');
  const fadeOutDuration = () => jest.mocked(Animated.timing).mock.calls
    .filter(([, config]) => config.toValue === 0).at(-1)?.[1].duration;
  const loops = jest.mocked(Animated.loop);
  expect(loops).toHaveBeenCalledTimes(1);
  const slowLoop = loops.mock.results[0].value;
  const slowDuration = fadeOutDuration();
  expect(slowLoop.start).toHaveBeenCalledTimes(1);
  expect(slowDuration).toBeGreaterThan(0);

  act(() => setBackgroundMotion('fast'));
  expect(slowLoop.stop).toHaveBeenCalledTimes(1);
  expect(fadeOutDuration()).toBeCloseTo(slowDuration! / 3.2);
  expect(loops).toHaveBeenCalledTimes(2);
  const fastLoop = loops.mock.results[1].value;
  expect(fastLoop.start).toHaveBeenCalledTimes(1);

  mockReducedMotion = true;
  render();
  expect(fastLoop.stop).toHaveBeenCalledTimes(1);
  expect(loops).toHaveBeenCalledTimes(2);
  expect(find('AnimatedLogo')).toHaveLength(0);
  expect(find('BadgeArt')).toHaveLength(1);
  expect(texts()).toContain('Osdy Code Go');
});

test('About shows a version without a build and says Not connected without desktop info', async () => {
  mockExpoConfig = { version: '2.3.4' };
  setLanguage('en');
  render({});
  await press('About');
  expect(heading()).toBe('About');
  expect(texts()).toEqual(expect.arrayContaining([
    'Android and iOS companion app for Osdy Code Desktop.', 'Version', '2.3.4', 'License', 'Author',
    'Connected desktop', 'Not connected',
    'Head of Development and Innovation · Full-Stack Developer · AI Software Engineer',
    'Conocimiento de Senior, Corazón de Junior', 'Third-party licenses',
    'The npm packages built into the app keep their own licenses.',
  ]));
  expect(texts()).not.toContain('2.3.4 (build 42)');
});

test('About shows an unavailable version when Expo config is missing', async () => {
  mockExpoConfig = null;
  render({});
  await press('Acerca de');
  expect(texts()).toEqual(expect.arrayContaining(['Versión', 'No disponible', 'MIT']));
});

test.each([
  ['Repository', 'https://github.com/OsdyOrtiz/osdy-code-go'],
  ['Issues', 'https://github.com/OsdyOrtiz/osdy-code-go/issues'],
  ['License', 'https://github.com/OsdyOrtiz/osdy-code-go/blob/main/LICENSE'],
  ['Website', 'https://landing-osdy.vercel.app/'],
  ['Osdy Code Desktop', 'https://github.com/OsdyOrtiz/osdy-code-desktop'],
  ['package.json', 'https://github.com/OsdyOrtiz/osdy-code-go/blob/main/package.json'],
])('About opens the %s link', async (label, url) => {
  setLanguage('en');
  render({});
  await press('About');
  expect(control(label).props.accessibilityRole).toBe('link');
  await press(label);
  expect(jest.mocked(Linking.openURL).mock.calls).toEqual([[url]]);
});

test('About stays open if a link cannot be opened', async () => {
  jest.mocked(Linking.openURL).mockRejectedValueOnce(new Error('No browser'));
  render({});
  await press('Acerca de');
  await press('Repositorio');
  expect(Linking.openURL).toHaveBeenCalledTimes(1);
  expect(heading()).toBe('Acerca de');
});

test('About returns to settings via the back button and Android hardware back', async () => {
  render({});
  await press('Acerca de');
  await press('Volver a Ajustes');
  expect(heading()).toBe('Ajustes');
  expect(texts()).not.toContain('Osdy Code Go');
  expect(backListeners()).toHaveLength(0);

  await press('Acerca de');
  expect(backListeners()).toHaveLength(1);
  let handled: boolean | null | undefined;
  act(() => { handled = backListeners()[0]({ type: 'hardwareBackPress', timeStamp: 0 }); });
  expect(handled).toBe(true);
  expect(heading()).toBe('Ajustes');
  expect(texts()).not.toContain('Osdy Code Go');
  expect(backListeners()).toHaveLength(0);
});

test('titles and labels drawn on the backdrop keep a strong shadow', async () => {
  render();
  const style = (label: string) => {
    const [text] = find('Text').filter((node) => node.children.join('') === label);
    return Object.assign({}, ...[text.props.style].flat());
  };
  const halo = { textShadowColor: '#15112b', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 10 };
  expect(style('Ajustes')).toMatchObject(halo);
  expect(style('Preferencias')).toMatchObject({ ...halo, color: '#9096bc' });
  await press('Temas');
  for (const label of ['Temas', 'Animaciones del fondo', 'Originales de Osdy Code', 'Clásicos']) {
    expect(style(label)).toMatchObject(halo);
  }
});

test('a setting opens on its own screen; the back button returns to the list', async () => {
  render();
  await press('Temas');
  expect(heading()).toBe('Temas');
  expect(find('Pressable').some(({ props }) => props.accessibilityLabel === 'Acerca de')).toBe(false);
  const back = control('Volver a Ajustes');
  expect(back.props.accessibilityRole).toBe('button');
  expect(back.props.style({ pressed: false })[0]).toEqual(expect.objectContaining({ minHeight: 44, minWidth: 44 }));
  expect(back.queryAll((node) => node.type === 'Text').map(({ children }) => children.join(''))).toEqual(['Ajustes']);
  await press('Volver a Ajustes');
  expect(heading()).toBe('Ajustes');
  expect(texts()).not.toContain('Cuentas Osdy');
  await press('Idioma');
  expect(heading()).toBe('Idioma');
});

test('Android back on a setting returns to the list and is consumed; on the list it is left to the app', async () => {
  render();
  expect(backListeners()).toHaveLength(0);
  await press('Temas');
  expect(backListeners()).toHaveLength(1);
  let handled: boolean | null | undefined;
  act(() => { handled = backListeners()[0]({ type: 'hardwareBackPress', timeStamp: 0 }); });
  expect(handled).toBe(true);
  expect(heading()).toBe('Ajustes');
  expect(backListeners()).toHaveLength(0);
  await press('Idioma');
  expect(backListeners()).toHaveLength(1);
  await press('Volver a Ajustes');
  expect(backListeners()).toHaveLength(0);
});

test('the background animation options read in English too', async () => {
  setLanguage('en');
  render();
  await press('Themes');
  expect(texts()).toEqual(expect.arrayContaining(['Background animations', 'Off', 'Slow', 'Normal', 'Fast']));
  expect(control('Back to Settings').queryAll((node) => node.type === 'Text').map(({ children }) => children.join('')))
    .toEqual(['Settings']);
  await press('Back to Settings');
  expect(control('Themes').props.accessibilityValue).toEqual({ text: 'Mapache Neon Tokyo · Normal animations' });
  expect(control('Language').props.accessibilityValue).toEqual({ text: 'English' });
});

const introRadios = () => find('Pressable').filter(({ props }) => props.accessibilityRole === 'radio');
const introStates = () => introRadios().map(({ props }) => [props.accessibilityLabel, props.accessibilityState.checked]);

test.each([
  ['es', 'Intros', 'Intro al abrir la app', 'Se aplica la próxima vez que abras la app.', '4,6 s', 'Volver a Ajustes'],
  ['en', 'Intros', 'Intro when the app opens', 'Applies the next time you open the app.', '4.6 s', 'Back to Settings'],
] as const)('%s Intros offers Original, Voltaje and Prisma as radio choices, Voltaje by default',
  async (locale, title, group, hint, original, back) => {
    setLanguage(locale);
    render();
    await press(title);
    expect(heading()).toBe(title);
    const groups = find('View').filter(({ props }) => props.accessibilityRole === 'radiogroup');
    expect(groups.map(({ props }) => props.accessibilityLabel)).toEqual([group]);
    expect(introRadios().map(({ props }) => [props.accessibilityLabel, props.accessibilityValue.text]))
      .toEqual([['Original', original], ['Voltaje', '3 s'], ['Prisma', '3 s']]);
    expect(introStates()).toEqual([['Original', false], ['Voltaje', true], ['Prisma', false]]);
    for (const radio of introRadios()) expect(radio.props.style({ pressed: false })[0].minHeight).toBeGreaterThanOrEqual(44);
    expect(texts()).toEqual(expect.arrayContaining(['Original', original, 'Voltaje', 'Prisma', '3 s', hint]));
    expect(control(back).props.accessibilityRole).toBe('button');
  });

test('choosing an intro selects and saves it, and the list shows it after back and Android back', async () => {
  render();
  await press('Intros');
  jest.mocked(setItemAsync).mockClear();
  await press('Prisma');
  expect(introPreference()).toBe('prisma');
  expect(introStates()).toEqual([['Original', false], ['Voltaje', false], ['Prisma', true]]);
  expect(control('Prisma').props.accessibilityState).toEqual({ selected: true, checked: true });
  expect(heading()).toBe('Intros');
  await act(async () => {});
  expect(jest.mocked(setItemAsync).mock.calls).toEqual([['intro', 'prisma']]);
  await press('Volver a Ajustes');
  expect(heading()).toBe('Ajustes');
  expect(control('Intros').props.accessibilityValue).toEqual({ text: 'Prisma' });
  await press('Intros');
  await press('Original');
  expect(introPreference()).toBe('original');
  let handled: boolean | null | undefined;
  act(() => { handled = backListeners()[0]({ type: 'hardwareBackPress', timeStamp: 0 }); });
  expect(handled).toBe(true);
  expect(heading()).toBe('Ajustes');
  expect(control('Intros').props.accessibilityValue).toEqual({ text: 'Original' });
  await act(async () => {});
  expect(setItemAsync).toHaveBeenLastCalledWith('intro', 'original');
});

const mixed: Accounts = { ...feed, claudeAccounts: [{ name: 'Studio', active: true }, { name: 'Lab', active: false }] };

test('Claude accounts appear under their own header, without usage, as in the desktop picker', async () => {
  await openAccounts();
  snapshot({ accounts: mixed });
  const shown = texts();
  expect(shown).toEqual(expect.arrayContaining(['Codex', 'Claude', 'Work account', 'Personal', 'Studio', 'Lab']));
  expect(shown.indexOf('Codex')).toBeLessThan(shown.indexOf('Work account'));
  expect(shown.indexOf('Personal')).toBeLessThan(shown.indexOf('Claude'));
  expect(shown.indexOf('Claude')).toBeLessThan(shown.indexOf('Studio'));
  // Each provider has its own active account.
  expect(shown.filter((text) => text === 'Activa')).toHaveLength(2);
  // Claude has no usage lookup: no usage line and no refresh for its rows.
  expect(shown.filter((text) => text === 'Sin datos de uso')).toHaveLength(1);
  for (const label of ['Actualizar uso: Studio', 'Actualizar uso: Lab', 'Usar esta cuenta: Studio']) {
    expect(find('Pressable').some(({ props }) => props.accessibilityLabel === label)).toBe(false);
  }
  expect(control('Usar esta cuenta: Lab').props.disabled).not.toBe(true);
});

test('only Claude accounts still list them without a refresh action', async () => {
  await openAccounts();
  snapshot({ accounts: { active: null, accounts: [], claudeAccounts: [{ name: 'Studio', active: true }] } });
  expect(texts()).toEqual(expect.arrayContaining(['Claude', 'Studio', 'Activa']));
  expect(texts()).not.toContain('No hay cuentas Osdy.');
  expect(find('Pressable').some(({ props }) => props.accessibilityLabel === 'Actualizar uso')).toBe(false);
});

test('switching to a Claude account stays pending until its own row is active', async () => {
  await openAccounts();
  snapshot({ accounts: mixed });
  await press('Usar esta cuenta: Lab');
  expect(calls()).toEqual([['switch_account', { agentId, name: 'Lab' }, { generation }]]);
  expect(texts()).toContain('Cambiando a Lab…');
  // The Codex `active` never names a Claude account.
  patch({ accounts: { ...mixed, claudeAccounts: [{ name: 'Studio', active: false }, { name: 'Lab', active: true }] } });
  expect(texts()).not.toContain('Cambiando a Lab…');
  expect(control('Usar esta cuenta: Studio').props.disabled).not.toBe(true);
});

test('S1: settings rows, back, language and theme choices each give one tap; rendering gives none', async () => {
  jest.mocked(feedback).mockClear();
  const onLanguageChange = jest.fn();
  act(() => root.render(<AppSettingsProvider language="es" onLanguageChange={onLanguageChange}>
    <AccountScreen status="connected" connection={connection} />
  </AppSettingsProvider>));
  expect(feedback).not.toHaveBeenCalled();
  await press('Idioma');
  expect(heading()).toBe('Idioma');
  await press(strings.languageName.en);
  expect(onLanguageChange).toHaveBeenCalledWith('en');
  await press('Volver a Ajustes');
  expect(heading()).toBe('Ajustes');
  await press('Temas');
  try {
    await press('Dracula');
    expect(currentTheme().name).toBe('Dracula');
  } finally {
    act(() => setTheme(DEFAULT_THEME));
  }
  expect(jest.mocked(feedback).mock.calls).toEqual([['tap'], ['tap'], ['tap'], ['tap'], ['tap']]);
});

test('S1: each feedback switch taps after it changes, so turning Vibración off never vibrates', async () => {
  // What the channels are when the tap plays: feedback() only vibrates while haptics are on.
  const channels: object[] = [];
  jest.mocked(feedback).mockReset().mockImplementation(() => { channels.push(feedbackPreferences()); });
  render();
  expect(channels).toEqual([]);
  await press('Sonidos');
  await press('Vibración');
  expect(feedbackPreferences()).toEqual({ sound: true, haptics: false });
  await press('Vibración');
  expect(jest.mocked(feedback).mock.calls).toEqual([['tap'], ['tap'], ['tap']]);
  expect(channels).toEqual([{ sound: true, haptics: true }, { sound: true, haptics: false }, { sound: true, haptics: true }]);
  jest.mocked(feedback).mockReset();
});

test('S1: choosing a background motion step taps once per change, by label, track or accessibility action', async () => {
  render();
  await press('Temas');
  act(() => bar().props.onLayout({ nativeEvent: { layout: { width: 328 } } }));
  jest.mocked(feedback).mockClear();
  await press('Apagadas');
  // The step already chosen: nothing changes, nothing taps.
  await press('Apagadas');
  expect(jest.mocked(feedback).mock.calls).toEqual([['tap']]);
  act(() => {
    bar().props.onPanResponderGrant({ nativeEvent: { locationX: 300 } });
    bar().props.onPanResponderRelease({}, { dx: 0 });
  });
  expect(backgroundMotion()).toBe('fast');
  motionAction('increment');
  motionAction('decrement');
  expect(backgroundMotion()).toBe('normal');
  expect(jest.mocked(feedback).mock.calls).toEqual([['tap'], ['tap'], ['tap']]);
});

test('Ajustes turns the app lock on after authenticating, and says when the phone has no screen lock', async () => {
  const auth = jest.requireMock('expo-local-authentication') as { getEnrolledLevelAsync: jest.Mock; authenticateAsync: jest.Mock };
  const label = 'Bloquear con huella o PIN';
  const checked = () => control(label).props.accessibilityState.checked;
  render();
  expect(checked()).toBe(false);
  auth.getEnrolledLevelAsync.mockResolvedValue(0);
  await press(label);
  expect(checked()).toBe(false);
  expect(texts()).toContain('Primero configurá un bloqueo de pantalla en el teléfono.');
  auth.getEnrolledLevelAsync.mockResolvedValue(1);
  auth.authenticateAsync.mockResolvedValue({ success: true });
  await press(label);
  expect(checked()).toBe(true);
  expect(texts()).toContain('La pide al abrir la app y cada vez que volvés a ella.');
  await press(label);
  expect(checked()).toBe(false);
});
