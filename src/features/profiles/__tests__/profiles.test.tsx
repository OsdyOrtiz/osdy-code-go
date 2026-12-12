import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError, type Connection } from '../../../connection';
import type { Profiles } from '../../../protocol';
import type { Listen, RemoteFrame } from '../../../screens/remoteEvents';
import { setLanguage } from '../../../strings';
import { AccountScreen } from '../../account';
import { pickProfileText, shareProfileExport } from '../files';

jest.mock('react-native', () => ({
  Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
  Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392, height: 800 }),
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1, absoluteFill: {} },
  BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
  PanResponder: { create: (panHandlers: object) => ({ panHandlers }) },
  Animated: { View: 'AnimatedView', Value: class { setValue() {} interpolate() { return 0; } },
    timing: () => ({ start: jest.fn(), stop: jest.fn() }), spring: () => ({ start: jest.fn() }) },
  Easing: { cubic: jest.fn(), out: (value: unknown) => value, linear: jest.fn() },
}));
jest.mock('../../../ui/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView' }));
jest.mock('../../../ui/Spinner', () => ({ Spinner: 'Spinner' }));
jest.mock('../files', () => ({ pickProfileText: jest.fn(), shareProfileExport: jest.fn() }));

const agentId = 'a3';
const generation = 4;
const request = jest.fn();
const connection = { generation, request } as unknown as Connection;
const listen: Listen = (_, listener: (frame: RemoteFrame) => void) => { void listener; return () => {}; };

// docs/remote-protocol.md, Model profiles example; `future` fields are ignored.
const state: Profiles & { future: string } = {
  future: 'ignored',
  profiles: [
    { name: 'balanced', roles: 2, default: true, session: false, pinned: false, declared: false, mode: 'organic',
      controlledEngineering: false, routes: [
        { row: 'orchestrator', model: 'openai/gpt-6-sol', thinking: 'high', tier: 'fast' },
        { row: 'gentle-ai-worker', model: 'anthropic/haiku', thinking: 'off' },
        { row: 'gentle-ai-explore', thinking: 'low' },
      ], notes: [] },
    { name: 'cheap', roles: 0, default: false, session: true, pinned: true, declared: false, mode: 'full-delegation',
      controlledEngineering: true, routes: [], notes: [] },
  ],
  agents: ['gentle-ai-explore', 'gentle-ai-worker'],
  models: [{ id: 'openai/gpt-6-sol', name: 'GPT-6 Sol', reasoning: true, fast: true },
    { id: 'anthropic/haiku', name: 'Haiku', reasoning: false, fast: false }],
  thinkingLevels: ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
  default: 'balanced', session: 'cheap', pin: { local: 'cheap', declaration: null, winner: 'cheap' }, shown: 'cheap',
  piDefault: { model: 'openai/gpt-6-sol', thinking: 'high' },
  notices: ['This repository pins "cheap".'],
};

let actionResults: (object | Error)[];
let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  jest.clearAllMocks();
  actionResults = [];
  request.mockImplementation(async (method: string) => {
    if (method === 'get_profiles') return state;
    if (method === 'profile_action') {
      const next = actionResults.shift() ?? { state };
      if (next instanceof Error) throw next;
      return next;
    }
    return {};
  });
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
});

const find = (type: string) => root.container.queryAll((node) => node.type === type);
const texts = () => find('Text').map((node) => node.children.join(''));
const controls = (label: string) => find('Pressable').filter((node) => node.props.accessibilityLabel === label ||
  (!node.props.accessibilityLabel && node.queryAll((child) => child.type === 'Text' && child.children.join('') === label).length > 0));
const control = (label: string) => {
  const matches = controls(label);
  expect(matches).toHaveLength(1);
  return matches[0];
};
const press = (label: string) => act(async () => { control(label).props.onPress(); });
const type = (label: string, text: string) => act(() => {
  find('TextInput').find((node) => node.props.accessibilityLabel === label)!.props.onChangeText(text);
});
const render = (id: string | null = agentId) => act(() => root.render(
  <AccountScreen agentId={id ?? undefined} status="connected" connection={connection} listen={listen} />));
const actions = () => request.mock.calls.filter(([method]) => method === 'profile_action');
const reads = () => request.mock.calls.filter(([method]) => method === 'get_profiles');
const openProfiles = async () => {
  render();
  await press('Perfiles de modelo');
};

test('Ajustes lists Cuentas and Perfiles de modelo as their own screens; profiles load only when opened', async () => {
  render();
  const rows = () => find('Pressable').filter(({ props }) => props.accessibilityRole === 'button')
    .map(({ props }) => props.accessibilityLabel);
  const accountsHeader = () => find('Text').some(({ props, children }) =>
    props.accessibilityRole === 'header' && children.join('') === 'Cuentas Osdy');
  expect(rows()).toEqual(['Cuentas', 'Perfiles de modelo', 'Idioma', 'Temas', 'Acerca de']);
  expect(accountsHeader()).toBe(false);
  expect(reads()).toEqual([]);
  await press('Perfiles de modelo');
  expect(reads()).toEqual([['get_profiles', { agentId }, { generation }]]);
  expect(accountsHeader()).toBe(false);
  await press('Volver a Ajustes');
  await press('Cuentas');
  expect(accountsHeader()).toBe(true);
  expect(reads()).toHaveLength(1);
});

test('without an open chat the profiles ask to open one and request nothing', async () => {
  render(null);
  await press('Perfiles de modelo');
  expect(texts()).toContain('Abrí un chat para ver sus perfiles de modelo.');
  expect(reads()).toEqual([]);
});

test('the list shows each profile with its roles and badges, the global default and the repository pin', async () => {
  await openProfiles();
  expect(texts()).toEqual(expect.arrayContaining(['balanced', '2 roles', 'Predeterminado', 'cheap', '0 roles',
    'Sesión', 'Fijado', 'Predeterminado global: balanced', 'Repositorio: local cheap · declarado —',
    'Perfil de esta sesión: cheap', 'This repository pins "cheap".']));
  expect(texts()).not.toContain('Declarado');
  expect(control('Abrir perfil: balanced')).toBeTruthy();
});

test('the detail shows the mode, controlled engineering and the assignments with the efforts each row allows',
  async () => {
    await openProfiles();
    await press('Abrir perfil: balanced');
    expect(control('Orquestador: Orgánico').props.accessibilityState.checked).toBe(true);
    expect(control('Orquestador: Delegación total').props.accessibilityState.checked).toBe(false);
    expect(control('Ingeniería controlada: Desactivado').props.accessibilityState.checked).toBe(true);
    expect(texts()).toEqual(expect.arrayContaining(['Asignaciones', 'Orquestador', 'Todos los agentes',
      'gentle-ai-explore', 'gentle-ai-worker', 'GPT-6 Sol', 'Haiku', 'Todos en modo rápido']));
    // The orchestrator's model offers Fast; Haiku does not and the all row never does.
    expect(control('Rápido · Orquestador').props.accessibilityState.checked).toBe(true);
    expect(controls('Rápido · gentle-ai-worker')).toHaveLength(0);
    expect(controls('Rápido · Todos los agentes')).toHaveLength(0);
    // Haiku doesn't reason: only off, as on the desktop; the all row then only off too.
    await press('Esfuerzo · gentle-ai-worker');
    const radios = () => find('Pressable').filter(({ props }) => props.accessibilityRole === 'radio' &&
      ['Heredar', 'Desactivado', 'Bajo', 'Muy alto'].includes(props.accessibilityLabel));
    expect(radios().map(({ props }) => props.accessibilityLabel)).toEqual(['Heredar', 'Desactivado']);
    await press('Cerrar');
    await press('Esfuerzo · gentle-ai-explore');
    expect(radios().map(({ props }) => props.accessibilityLabel)).toEqual(['Heredar', 'Desactivado', 'Bajo', 'Muy alto']);
    await press('Cerrar');
    await press('Esfuerzo · Todos los agentes');
    expect(radios().map(({ props }) => props.accessibilityLabel)).toEqual(['Heredar', 'Desactivado']);
  });

test('edits stay local until Guardar sends them in order with save', async () => {
  await openProfiles();
  await press('Abrir perfil: balanced');
  await press('Modelo · Todos los agentes');
  await act(() => find('TextInput').find((node) => node.props.accessibilityLabel === 'Buscar modelo')!
    .props.onChangeText('haik'));
  expect(controls('GPT-6 Sol')).toHaveLength(0);
  await press('Haiku');
  await press('Esfuerzo · Orquestador');
  await press('Muy alto');
  await press('Orquestador: Delegación total');
  expect(actions()).toEqual([]);
  expect(texts()).toContain('Cambios sin guardar');
  expect(control('Orquestador: Delegación total').props.accessibilityState.checked).toBe(true);
  actionResults.push({ state, message: 'Saved "balanced".' });
  await press('Guardar');
  expect(actions()).toEqual([['profile_action', { agentId, op: 'save', profile: 'balanced', edits: [
    { kind: 'model', row: 'all', model: 'anthropic/haiku' },
    { kind: 'thinking', row: 'orchestrator', level: 'xhigh' },
    { kind: 'mode', mode: 'full-delegation' },
  ] }, { generation }]]);
  expect(texts()).toContain('Saved "balanced".');
  expect(texts()).not.toContain('Cambios sin guardar');
});

test('tier, all fast and controlled engineering are edits too, and discarding drops them', async () => {
  await openProfiles();
  await press('Abrir perfil: balanced');
  await press('Estándar · Orquestador');
  await press('Todos en modo rápido');
  await press('Ingeniería controlada: Activado');
  await press('Descartar cambios');
  expect(texts()).not.toContain('Cambios sin guardar');
  await press('Estándar · Orquestador');
  await press('Todos en modo rápido');
  await press('Ingeniería controlada: Activado');
  await press('Guardar');
  expect(actions()).toEqual([['profile_action', { agentId, op: 'save', profile: 'balanced', edits: [
    { kind: 'tier', row: 'orchestrator', tier: 'standard' },
    { kind: 'allFast' },
    { kind: 'controlledEngineering', enabled: true },
  ] }, { generation }]]);
});

test('a desktop confirmation is shown; Cancelar sends nothing and Confirmar sends its token', async () => {
  await openProfiles();
  await press('Abrir perfil: cheap');
  actionResults.push({ state, confirm: { text: 'Make "cheap" the default?\n\nIt applies globally.', token: 'p7' } });
  await press('Establecer como predeterminado');
  expect(actions()).toEqual([['profile_action', { agentId, op: 'make_default', profile: 'cheap' }, { generation }]]);
  expect(texts()).toContain('Make "cheap" the default?\n\nIt applies globally.');
  await press('Cancelar');
  expect(texts()).not.toContain('Make "cheap" the default?\n\nIt applies globally.');
  expect(actions()).toHaveLength(1);
  actionResults.push({ state, confirm: { text: 'Make "cheap" the default?', token: 'p8' } },
    { state: { ...state, default: 'cheap' }, message: 'Default is now "cheap".' });
  await press('Establecer como predeterminado');
  await press('Confirmar');
  expect(actions().slice(1)).toEqual([
    ['profile_action', { agentId, op: 'make_default', profile: 'cheap' }, { generation }],
    ['profile_action', { agentId, op: 'confirm', token: 'p8' }, { generation }],
  ]);
  expect(texts()).toContain('Default is now "cheap".');
  expect(texts()).not.toContain('Make "cheap" the default?');
});

test('Eliminar asks on the phone first; cancelling sends nothing; a refusal shows the desktop message', async () => {
  await openProfiles();
  await press('Abrir perfil: balanced');
  await press('Eliminar');
  expect(texts()).toContain('¿Eliminar el perfil balanced? No se puede deshacer.');
  await press('Cancelar');
  expect(actions()).toEqual([]);
  await press('Eliminar');
  actionResults.push(new RemoteError('bad_request', 'Profile balanced is active. Apply another profile before deleting it.'));
  await press('Confirmar');
  expect(actions()).toEqual([['profile_action', { agentId, op: 'delete', profile: 'balanced' }, { generation }]]);
  expect(texts()).toContain('Profile balanced is active. Apply another profile before deleting it.');
  // A delete that goes through returns to the list.
  await press('Eliminar');
  actionResults.push({ state: { ...state, profiles: [state.profiles[1]] }, message: 'Deleted "balanced".' });
  await press('Confirmar');
  expect(texts()).toContain('Deleted "balanced".');
  expect(controls('Abrir perfil: balanced')).toHaveLength(0);
  expect(control('Abrir perfil: cheap')).toBeTruthy();
});

test('the session and repository actions send their op with the profile', async () => {
  await openProfiles();
  await press('Desvincular perfil de la sesión');
  await press('Abrir perfil: cheap');
  await press('Usar en esta sesión');
  // cheap is the clone pin already: the same op removes it.
  await press('Quitar de este repositorio');
  await press('Publicar en el repositorio');
  expect(actions().map(([, params]) => params)).toEqual([
    { agentId, op: 'unlink' },
    { agentId, op: 'use_in_session', profile: 'cheap' },
    { agentId, op: 'use_in_repository', profile: 'cheap' },
    { agentId, op: 'publish', profile: 'cheap' },
  ]);
});

test('outside a Git worktree the repository actions are not offered', async () => {
  request.mockImplementation(async (method: string) => method === 'get_profiles' ? { ...state, pin: null } : {});
  await openProfiles();
  expect(texts()).toContain('Fuera de un repositorio Git: no se puede fijar un perfil.');
  await press('Abrir perfil: cheap');
  expect(controls('Usar en este repositorio')).toHaveLength(0);
  expect(controls('Quitar de este repositorio')).toHaveLength(0);
  expect(controls('Publicar en el repositorio')).toHaveLength(0);
});

test('Nuevo, Duplicar and Renombrar ask for a name and open the profile the desktop shows', async () => {
  await openProfiles();
  await press('Nuevo');
  expect(control('Aceptar').props.disabled).toBe(true);
  await type('Nombre del perfil', '  fast  ');
  const created = { ...state.profiles[1], name: 'fast', session: false, pinned: false };
  actionResults.push({ state: { ...state, profiles: [...state.profiles, created], shown: 'fast' } });
  await press('Aceptar');
  expect(actions().at(-1)).toEqual(['profile_action', { agentId, op: 'create', name: 'fast' }, { generation }]);
  expect(control('Volver a los perfiles')).toBeTruthy();
  expect(texts()).toContain('fast');
  await press('Volver a los perfiles');
  await press('Abrir perfil: cheap');
  await press('Duplicar');
  await press('Aceptar');
  expect(actions().at(-1)).toEqual(['profile_action', { agentId, op: 'duplicate', profile: 'cheap' }, { generation }]);
  await press('Renombrar');
  await type('Nombre del perfil', 'thrifty');
  await press('Aceptar');
  expect(actions().at(-1)).toEqual(['profile_action', { agentId, op: 'rename', profile: 'cheap', name: 'thrifty' },
    { generation }]);
});

test('Exportar shares the returned file and Importar sends the picked text', async () => {
  await openProfiles();
  await press('Abrir perfil: cheap');
  const file = { fileName: 'profiles.export.json', text: '{\n  "name": "cheap"\n}\n' };
  actionResults.push({ state, export: file });
  await press('Exportar');
  expect(actions().at(-1)).toEqual(['profile_action', { agentId, op: 'export', profile: 'cheap' }, { generation }]);
  expect(shareProfileExport).toHaveBeenCalledWith(file);
  await press('Volver a los perfiles');
  jest.mocked(pickProfileText).mockResolvedValueOnce(null);
  await press('Importar');
  expect(actions()).toHaveLength(1);
  jest.mocked(pickProfileText).mockResolvedValueOnce('{"name":"cheap"}');
  await press('Importar');
  expect(actions().at(-1)).toEqual(['profile_action', { agentId, op: 'import', text: '{"name":"cheap"}' }, { generation }]);
  // The desktop shows the imported profile.
  await press('Volver a los perfiles');
  jest.mocked(pickProfileText).mockRejectedValueOnce(new Error('unreadable'));
  await press('Importar');
  expect(actions()).toHaveLength(2);
  expect(texts()).toContain('No se pudo leer el archivo.');
});

test('an older desktop without get_profiles says to update it', async () => {
  request.mockImplementation(async (method: string) => {
    if (method === 'get_profiles') throw new RemoteError('unknown_method', 'Unknown method');
    return {};
  });
  await openProfiles();
  expect(texts()).toContain('Actualiza Osdy Code Desktop para gestionar los perfiles de modelo.');
  expect(controls('Nuevo')).toHaveLength(0);
});

test('a busy desktop shows its message in place and the profiles are read again', async () => {
  await openProfiles();
  await press('Abrir perfil: cheap');
  actionResults.push(new RemoteError('not_ready', 'The Profiles screen is open on the desktop.'));
  await press('Usar en esta sesión');
  expect(texts()).toContain('The Profiles screen is open on the desktop.');
  expect(reads()).toHaveLength(2);
});

test('a malformed answer is not shown as profiles', async () => {
  request.mockImplementation(async (method: string) => method === 'get_profiles'
    ? { ...state, profiles: [{ ...state.profiles[0], mode: 'turbo' }] } : {});
  await openProfiles();
  expect(texts()).toContain('No se pudieron cargar los perfiles.');
  expect(controls('Abrir perfil: balanced')).toHaveLength(0);
  expect(control('Reintentar')).toBeTruthy();
});

test('English copy', async () => {
  setLanguage('en');
  render();
  await press('Model profiles');
  expect(texts()).toEqual(expect.arrayContaining(['Default', 'Session', 'Pinned', 'Global default: balanced',
    'Repository: local cheap · declared —']));
});
