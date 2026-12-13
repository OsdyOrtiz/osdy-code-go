import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError, type Connection } from '../../../connection';
import type { Profiles } from '../../../protocol';
import type { Listen, RemoteFrame } from '../../../screens/remoteEvents';
import { setLanguage, strings } from '../../../strings';
import { AgentScreen } from '../../../screens/AgentScreen';
import { pickProfileText, shareProfileExport } from '../files';

jest.mock('react-native', () => ({
  Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
  FlatList: 'FlatList', KeyboardAvoidingView: 'KeyboardAvoidingView',
  Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392, height: 800 }),
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1, absoluteFill: {} },
  BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
  PanResponder: { create: (panHandlers: object) => ({ panHandlers }) },
  Animated: { View: 'AnimatedView', Value: class { setValue() {} interpolate() { return 0; } },
    timing: () => ({ start: jest.fn(), stop: jest.fn() }), spring: () => ({ start: jest.fn() }) },
  Easing: { cubic: jest.fn(), out: (value: unknown) => value, linear: jest.fn() },
}));
jest.mock('../../../ui/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('../../../ui/Brand', () => ({ AnimatedLogo: 'AnimatedLogo' }));
jest.mock('../../../ui/brand/BadgeArt', () => ({ BadgeArt: 'BadgeArt' }));
jest.mock('../../../ui/brand/PairingArt', () => ({ PairingSky: 'PairingSky', PulseRing: 'PulseRing' }));
jest.mock('expo-file-system', () => ({}));
jest.mock('expo-local-authentication', () => ({}));
jest.mock('../../composer/pickers', () => ({ pickFiles: jest.fn(), openFile: jest.fn() }));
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
const render = () => act(() => root.render(
  <AgentScreen agentId={agentId} gone={false} status="connected" connection={connection} listen={listen}
    onDropDialog={jest.fn()} />));
const actions = () => request.mock.calls.filter(([method]) => method === 'profile_action');
const reads = () => request.mock.calls.filter(([method]) => method === 'get_profiles');
const openProfiles = async (label = 'Perfiles de modelo') => {
  render();
  await press(strings.openAgentPanel);
  await press(label);
};

test('the profiles panel only loads profiles when its tab is selected', async () => {
  render();
  expect(reads()).toEqual([]);
  await press('Abrir panel del agente');
  expect(reads()).toEqual([]);
  await press('Perfiles de modelo');
  expect(reads()).toEqual([['get_profiles', { agentId }, { generation }]]);
  expect(texts()).not.toContain('Cuentas Osdy');
  await press('Cuentas');
  expect(texts()).toContain('Cuentas Osdy');
  expect(reads()).toHaveLength(1);
});

test('the list shows each profile with its roles and badges, the global default and the repository pin', async () => {
  await openProfiles();
  expect(texts()).toEqual(expect.arrayContaining(['balanced', '2 roles', 'Predeterminado', 'cheap', '0 roles',
    'En esta sesión', 'Fijado en este repositorio', 'Predeterminado global: balanced',
    'Repositorio: fijado cheap · publicado ninguno', 'Perfil de esta sesión: cheap', 'This repository pins "cheap".']));
  expect(texts()).not.toContain('Publicado en el repositorio');
  expect(control('Abrir perfil: balanced')).toBeTruthy();
});

test('the detail shows the mode, controlled engineering and the assignments with the efforts each row allows',
  async () => {
    await openProfiles();
    await press('Abrir perfil: balanced');
    expect(control('Orquestador: Orgánico').props.accessibilityState.checked).toBe(true);
    expect(control('Orquestador: Delegación total').props.accessibilityState.checked).toBe(false);
    expect(control('Ingeniería controlada: Desactivado').props.accessibilityState.checked).toBe(true);
    expect(texts()).toEqual(expect.arrayContaining(['Ajustes por agente', 'Orquestador', 'Todos los agentes',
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
  expect(texts()).toContain('3 cambios sin guardar en balanced.');
  expect(control('Orquestador: Delegación total').props.accessibilityState.checked).toBe(true);
  actionResults.push({ state, message: 'Saved "balanced".' });
  await press('Guardar cambios');
  expect(actions()).toEqual([['profile_action', { agentId, op: 'save', profile: 'balanced', edits: [
    { kind: 'model', row: 'all', model: 'anthropic/haiku' },
    { kind: 'thinking', row: 'orchestrator', level: 'xhigh' },
    { kind: 'mode', mode: 'full-delegation' },
  ] }, { generation }]]);
  expect(texts()).toContain('Saved "balanced".');
  expect(texts()).not.toContain('3 cambios sin guardar en balanced.');
});

test('tier, all fast and controlled engineering are edits too, and discarding drops them', async () => {
  await openProfiles();
  await press('Abrir perfil: balanced');
  await press('Estándar · Orquestador');
  await press('Todos en modo rápido');
  await press('Ingeniería controlada: Activado');
  await press('Descartar cambios');
  expect(texts()).not.toContain('3 cambios sin guardar en balanced.');
  await press('Estándar · Orquestador');
  await press('Todos en modo rápido');
  await press('Ingeniería controlada: Activado');
  await press('Guardar cambios');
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
  await press('Eliminar perfil');
  expect(texts()).toContain('¿Eliminar el perfil balanced? No se puede deshacer.');
  await press('Cancelar');
  expect(actions()).toEqual([]);
  await press('Eliminar perfil');
  actionResults.push(new RemoteError('bad_request', 'Profile balanced is active. Apply another profile before deleting it.'));
  await press('Confirmar');
  expect(actions()).toEqual([['profile_action', { agentId, op: 'delete', profile: 'balanced' }, { generation }]]);
  expect(texts()).toContain('Profile balanced is active. Apply another profile before deleting it.');
  // A delete that goes through returns to the list.
  await press('Eliminar perfil');
  actionResults.push({ state: { ...state, profiles: [state.profiles[1]] }, message: 'Deleted "balanced".' });
  await press('Confirmar');
  expect(texts()).toContain('Deleted "balanced".');
  expect(controls('Abrir perfil: balanced')).toHaveLength(0);
  expect(control('Abrir perfil: cheap')).toBeTruthy();
});

test('the session and repository actions send their op with the profile', async () => {
  await openProfiles();
  await press('Desvincular perfil de la sesión');
  expect(texts()).toContain('Se desvinculó cheap de esta sesión.');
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
  expect(controls('Fijar en este repositorio')).toHaveLength(0);
  expect(controls('Quitar de este repositorio')).toHaveLength(0);
  expect(controls('Publicar en el repositorio')).toHaveLength(0);
});

test('Nuevo perfil, Duplicar and Renombrar ask for a name and open the profile the desktop shows', async () => {
  await openProfiles();
  await press('Nuevo perfil');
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
  await press('Duplicar perfil');
  await press('Aceptar');
  expect(actions().at(-1)).toEqual(['profile_action', { agentId, op: 'duplicate', profile: 'cheap' }, { generation }]);
  await press('Renombrar perfil');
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
  await press('Exportar perfil');
  expect(actions().at(-1)).toEqual(['profile_action', { agentId, op: 'export', profile: 'cheap' }, { generation }]);
  expect(shareProfileExport).toHaveBeenCalledWith(file);
  await press('Volver a los perfiles');
  jest.mocked(pickProfileText).mockResolvedValueOnce(null);
  await press('Importar perfil');
  expect(actions()).toHaveLength(1);
  jest.mocked(pickProfileText).mockResolvedValueOnce('{"name":"cheap"}');
  await press('Importar perfil');
  expect(actions().at(-1)).toEqual(['profile_action', { agentId, op: 'import', text: '{"name":"cheap"}' }, { generation }]);
  // The desktop shows the imported profile.
  await press('Volver a los perfiles');
  jest.mocked(pickProfileText).mockRejectedValueOnce(new Error('unreadable'));
  await press('Importar perfil');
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
  expect(controls('Nuevo perfil')).toHaveLength(0);
});

test('a busy desktop shows its message in place and the profiles are read again', async () => {
  await openProfiles();
  await press('Abrir perfil: cheap');
  actionResults.push(new RemoteError('not_ready', 'The Profiles screen is open on the desktop.'));
  await press('Usar en esta sesión');
  expect(texts()).toContain('The Profiles screen is open on the desktop.');
  expect(texts()).toContain('La operación puede seguir en curso. Revisa el estado en el escritorio antes de repetirla.');
  expect(texts()).not.toContain('Vuelve a intentarlo.');
  expect(alerts()).toHaveLength(0);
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
  await openProfiles('Model profiles');
  expect(texts()).toEqual(expect.arrayContaining(['Default', 'In this session', 'Pinned to this repository',
    'Global default: balanced', 'Repository: pinned cheap · published none', 'Saved profiles']));
});

/** A request answer the test settles by hand, to see what shows while an operation runs. */
function deferred() {
  let settle!: (value: object) => void;
  let fail!: (error: Error) => void;
  const promise = new Promise<object>((resolve, reject) => { settle = resolve; fail = reject; });
  return { promise, settle: (value: object) => act(async () => { settle(value); }),
    fail: (error: Error) => act(async () => { fail(error); }) };
}
/** The next `method` request answers `answer` instead; every other request as before. */
function once(method: string, answer: () => Promise<object>) {
  const base = request.getMockImplementation()!;
  let used = false;
  request.mockImplementation((name: string, ...rest: unknown[]) => {
    if (name !== method || used) return base(name, ...rest);
    used = true;
    return answer();
  });
}
const alerts = () => find('Text').filter((node) => node.props.accessibilityRole === 'alert');

test('the list tells roles, default and repository apart, with its actions and where each profile applies', async () => {
  await openProfiles();
  expect(texts()).toEqual(expect.arrayContaining(['Dónde se aplica', 'Perfiles guardados']));
  expect(control('Nuevo perfil')).toBeTruthy();
  expect(control('Importar perfil')).toBeTruthy();
  expect(control('Desvincular perfil de la sesión')).toBeTruthy();
  expect(control('Abrir perfil: cheap').props.accessibilityHint)
    .toBe('0 roles · En esta sesión · Fijado en este repositorio');
  expect(control('Abrir perfil: balanced').props.accessibilityHint).toBe('2 roles · Predeterminado');
  // Long messages wrap instead of being cut: only the composer's model chip, outside the panel, is one line.
  expect(find('Text').filter((node) => node.props.numberOfLines !== undefined)
    .map((node) => node.children.join(''))).toEqual(['Modelo']);
});

test('the detail names the profile, groups its settings and says how to save or discard the pending ones', async () => {
  await openProfiles();
  await press('Abrir perfil: balanced');
  expect(texts()).toEqual(expect.arrayContaining(['Editando el perfil', 'Configuración general', 'Modo rápido',
    'Pone en Rápido cada asignación cuyo modelo lo admite.', 'Ajustes por agente',
    'Modelo, esfuerzo y nivel de servicio de cada agente.']));
  expect(find('View').some((node) => node.props.accessibilityRole === 'radiogroup' &&
    node.props.accessibilityLabel === 'Nivel de servicio')).toBe(true);
  expect(texts()).not.toContain('Guarda para aplicarlos o descártalos.');
  await press('Orquestador: Delegación total');
  expect(texts()).toEqual(expect.arrayContaining(['1 cambio sin guardar en balanced.',
    'Guarda para aplicarlos o descártalos.',
    'Las acciones de abajo usan el perfil guardado, sin los cambios pendientes.']));
  await press('Todos en modo rápido');
  expect(texts()).toContain('2 cambios sin guardar en balanced.');
});

test('using in the session, making default and pinning to the repository are told apart', async () => {
  await openProfiles();
  await press('Abrir perfil: balanced');
  expect(texts()).toEqual(expect.arrayContaining(['Aplicar este perfil', 'Solo el chat de este agente.',
    'Todos los chats sin otro perfil.', 'Solo en este clon del repositorio.', 'Gestionar perfil',
    'Se guarda en el repositorio y lo comparte con quien lo clone.']));
  expect(control('Usar en esta sesión')).toBeTruthy();
  expect(control('Establecer como predeterminado')).toBeTruthy();
  expect(control('Fijar en este repositorio')).toBeTruthy();
  for (const label of ['Publicar en el repositorio', 'Duplicar perfil', 'Renombrar perfil', 'Exportar perfil',
    'Eliminar perfil']) expect(control(label)).toBeTruthy();
});

test('an operation shows while it runs, then what changed in which profile', async () => {
  const save = deferred();
  await openProfiles();
  await press('Abrir perfil: balanced');
  await press('Orquestador: Delegación total');
  once('profile_action', () => save.promise);
  await press('Guardar cambios');
  expect(texts()).toContain('Guardando los cambios de balanced…');
  expect(control('Guardar cambios').props.disabled).toBe(true);
  await save.settle({ state, message: 'Saved "balanced".' });
  expect(texts()).toEqual(expect.arrayContaining(['Se guardaron los cambios de balanced.', 'Saved "balanced".']));
  expect(texts()).not.toContain('Guardando los cambios de balanced…');
  expect(alerts()).toEqual([]);
  // A desktop confirmation names the profile and that nothing changed yet; confirming reports the original operation.
  await press('Volver a los perfiles');
  await press('Abrir perfil: cheap');
  actionResults.push({ state, confirm: { text: 'Make "cheap" the default?', token: 'p8' } },
    { state: { ...state, default: 'cheap' } });
  await press('Establecer como predeterminado');
  expect(texts()).toEqual(expect.arrayContaining(['El escritorio pide confirmar · perfil cheap',
    'No cambia nada hasta que confirmes.', 'Make "cheap" the default?']));
  expect(texts()).not.toContain('cheap es el perfil predeterminado.');
  await press('Confirmar');
  expect(texts()).toContain('cheap es el perfil predeterminado.');
  // Pinning and withdrawing say which way it went.
  await press('Quitar de este repositorio');
  expect(texts()).toContain('cheap ya no está fijado en este repositorio.');
});

test('cancelling is reported as neither success nor error', async () => {
  await openProfiles();
  await press('Abrir perfil: cheap');
  actionResults.push({ state, message: 'Review the plan.', confirm: { text: 'Make "cheap" the default?', token: 'p8' } });
  await press('Establecer como predeterminado');
  await press('Cancelar');
  expect(texts()).toContain('Cancelado: no se cambió cheap.');
  expect(texts()).not.toContain('Review the plan.');
  expect(alerts()).toEqual([]);
  await press('Eliminar perfil');
  await press('Cancelar');
  expect(texts()).toContain('Cancelado: no se cambió cheap.');
  expect(actions()).toHaveLength(1);
  actionResults.push({ state, export: { fileName: 'profiles.export.json', text: '{}' } });
  jest.mocked(shareProfileExport).mockResolvedValueOnce(false);
  await press('Exportar perfil');
  expect(texts()).toContain('Cancelado: no se compartió la exportación de cheap.');
  expect(texts()).not.toContain('Se exportó cheap.');
  expect(alerts()).toEqual([]);
  jest.mocked(shareProfileExport).mockResolvedValueOnce(true);
  actionResults.push({ state, export: { fileName: 'profiles.export.json', text: '{}' } });
  await press('Exportar perfil');
  expect(texts()).toContain('Se exportó cheap.');
  await press('Volver a los perfiles');
  jest.mocked(pickProfileText).mockResolvedValueOnce(null);
  await press('Importar perfil');
  expect(texts()).toContain('Cancelado: no se cambió nada.');
  expect(alerts()).toEqual([]);
});

test('a failure says what could not be done and how to go on', async () => {
  await openProfiles();
  await press('Abrir perfil: cheap');
  await press('Renombrar perfil');
  // The same name or none is not a rename.
  expect(control('Aceptar').props.disabled).toBe(true);
  await type('Nombre del perfil', ' ');
  expect(texts()).toContain('Escribe un nombre.');
  await type('Nombre del perfil', 'bad/name');
  actionResults.push(new RemoteError('bad_request', 'Invalid profile name "bad/name".'));
  await press('Aceptar');
  expect(alerts().map((node) => node.children.join(''))).toEqual(['No se pudo renombrar cheap.']);
  expect(texts()).toEqual(expect.arrayContaining(['Invalid profile name "bad/name".',
    'Revisa el nombre y vuelve a intentarlo.']));
  // The name stays to correct it.
  expect(find('TextInput').find((node) => node.props.accessibilityLabel === 'Nombre del perfil')!.props.value)
    .toBe('bad/name');
  await press('Cancelar');
  actionResults.push(new Error('socket closed'));
  await press('Usar en esta sesión');
  expect(alerts().map((node) => node.children.join(''))).toEqual(['No se pudo usar cheap en esta sesión.']);
  expect(texts()).toContain('Revisa la conexión con el escritorio y vuelve a intentarlo.');
  actionResults.push({ state, export: { fileName: 'profiles.export.json', text: '{}' } });
  jest.mocked(shareProfileExport).mockRejectedValueOnce(new Error('share failed'));
  await press('Exportar perfil');
  expect(alerts().map((node) => node.children.join(''))).toEqual(['No se pudo compartir la exportación de cheap.']);
  expect(texts()).toContain('Vuelve a intentarlo.');
  await press('Volver a los perfiles');
  jest.mocked(pickProfileText).mockRejectedValueOnce(new Error('unreadable'));
  await press('Importar perfil');
  expect(texts()).toEqual(expect.arrayContaining(['No se pudo leer el archivo.',
    'Elige un archivo exportado desde Perfiles y vuelve a intentarlo.']));
  jest.mocked(pickProfileText).mockResolvedValueOnce('not json');
  actionResults.push(new RemoteError('bad_request', 'Not a profile export.'));
  await press('Importar perfil');
  expect(alerts().map((node) => node.children.join(''))).toEqual(['No se pudo importar el perfil.']);
  expect(texts()).toEqual(expect.arrayContaining(['Not a profile export.',
    'Elige un archivo exportado desde Perfiles y vuelve a intentarlo.']));
});

test('loading, an empty list, no connection and a failed load are told apart; a failed load can be retried', async () => {
  const load = deferred();
  once('get_profiles', () => load.promise);
  await openProfiles();
  expect(texts()).toContain('Cargando perfiles…');
  await load.settle({ ...state, profiles: [], session: null, notices: [] });
  expect(texts()).toContain('No hay perfiles de modelo. Crea uno con «Nuevo perfil» o importa una exportación.');
  expect(control('Nuevo perfil')).toBeTruthy();
  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text'] });
  request.mockClear();
  act(() => root.render(<AgentScreen agentId={agentId} gone={false} status="closed" connection={connection}
    listen={listen} onDropDialog={jest.fn()} />));
  await press(strings.openAgentPanel);
  await press('Perfiles de modelo');
  expect(texts()).toEqual(expect.arrayContaining(['Sin conexión',
    'Los perfiles se muestran cuando el escritorio está conectado.']));
  expect(reads()).toEqual([]);
  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text'] });
  once('get_profiles', async () => { throw new Error('socket closed'); });
  await openProfiles();
  expect(texts()).toContain('No se pudieron cargar los perfiles.');
  await press('Reintentar');
  expect(control('Abrir perfil: cheap')).toBeTruthy();
});
