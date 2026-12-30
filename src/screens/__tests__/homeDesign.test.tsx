import { act } from 'react';
import { createRoot, type Root, type TestInstance } from 'test-renderer';
import type { Connection } from '../../connection';
import type { Agent, Workspace } from '../../protocol';
import { setLanguage } from '../../strings';
import { colors, DEFAULT_THEME, setTheme } from '../../ui/theme';
import { DesktopScreen } from '../DesktopScreen';
import { HomeScreen } from '../HomeScreen';

jest.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: jest.fn() }) },
  BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
  Keyboard: { isVisible: () => false, addListener: () => ({ remove: jest.fn() }) },
  FlatList: 'FlatList', Image: 'Image', KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal',
  Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
  Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392, height: 800 }),
  PanResponder: { create: (panHandlers: object) => ({ panHandlers }) },
  Animated: { View: 'AnimatedView', Value: class { setValue() {} interpolate() { return 0; } },
    timing: () => ({ start: jest.fn(), stop: jest.fn() }), sequence: jest.fn(), loop: () => ({ start: jest.fn(), stop: jest.fn() }) },
  Easing: { sin: jest.fn(), cubic: jest.fn(), inOut: (value: unknown) => value, out: (value: unknown) => value },
  LayoutAnimation: { configureNext: jest.fn(), Presets: {} },
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Path: 'Path', Ellipse: 'Ellipse',
  Rect: 'Rect', Circle: 'Circle', G: 'G', Defs: 'Defs', LinearGradient: 'LinearGradient', RadialGradient: 'RadialGradient', Stop: 'Stop' }));
jest.mock('../../features/composer', () => ({
  AttachmentTray: 'AttachmentTray', AttachSheet: () => null, ComposerBar: 'ComposerBar', ContextMeter: 'ContextMeter',
  ContextSheet: () => null, EffortSheet: () => null, ModelSheet: () => null, planPercent: () => undefined,
  useAttachments: () => ({ chips: [], uploadIds: [] }),
  useLiveComposer: () => ({ setSheet: () => {}, errorFor: () => undefined }),
}));
jest.mock('../../ui/Brand', () => ({ AnimatedLogo: 'AnimatedLogo' }));
jest.mock('../../ui/Icon', () => ({ Icon: 'Icon' }));
jest.mock('../../ui/Spinner', () => ({ Spinner: 'Spinner' }));
jest.mock('../../ui/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../DialogCard', () => ({ DialogCard: 'DialogCard' }));
jest.mock('expo-local-authentication', () => ({}));
jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), getItemAsync: jest.fn(), setItemAsync: jest.fn() }));

const agent = (id: string, light: Agent['light']): Agent =>
  ({ id, title: `Agente ${id}`, state: 'ready', running: light !== 'idle', light, mode: 'normal', cwd: '/w', dialogs: [] });
const repo: Workspace = { id: 'w', name: 'Repo', root: '/w', tabs: [
  { id: 't1', title: 'Uno', started: true, agents: [agent('a1', 'working'), agent('a2', 'needs_you'), agent('a3', 'idle')] },
] };
const dialog = { kind: 'confirm', id: 'r1', title: '¿Continuar?', message: 'Ejecutar pruebas' } as const;

let root: Root;
let connection: Connection;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  setLanguage('es');
  root = createRoot({ textComponentTypes: ['Text'] });
  const request = jest.fn((method: string) => Promise.resolve(method === 'list_agents' ? { workspaces: [repo] }
    : method === 'list_sessions' ? { sessions: [{ id: 's1', title: 'Sesión s1', modified: new Date().toISOString() }] } : {}));
  connection = { generation: 3, request } as unknown as Connection;
});
afterEach(() => {
  act(() => root.unmount());
  act(() => setTheme(DEFAULT_THEME));
});

const textOf = (node: TestInstance | string): string =>
  typeof node === 'string' ? node : node.children.map(textOf).join('');
const flat = (style: unknown) => Object.assign({}, ...[typeof style === 'function' ? style({ pressed: false }) : style]
  .flat(Infinity).filter(Boolean));
const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const home = () => act(async () => root.render(<HomeScreen name="Mac" status="connected" connection={connection}
  listen={() => () => {}} loadFailed={false} workspaces={[repo]} workspace={repo}
  dialogs={new Map([['a2', [dialog]]])} dialogGeneration={3} onDropDialog={jest.fn()} onOpen={jest.fn()} />));

test('Inicio draws no sky of its own: the global scene shows through every full-height container', async () => {
  await act(async () => root.render(<DesktopScreen name="Mac" status="connected" connection={connection}
    listen={() => () => {}} dialogs={new Map()} onDropDialog={jest.fn()} onBack={jest.fn()} onOpen={jest.fn()} />));
  expect(nodes('Text').map(textOf)).toContain('En curso');
  expect(nodes('RadialGradient').some((node) => node.props.id === 'pairing-sky')).toBe(false);
  const fills: unknown[] = [flat(nodes('ScrollView')[0].props.contentContainerStyle).backgroundColor];
  for (let node: TestInstance | null = nodes('ScrollView')[0]; node && node !== root.container; node = node.parent) {
    fills.push(flat(node.props.style).backgroundColor);
  }
  expect(fills.filter((fill) => fill !== undefined && fill !== 'transparent')).toEqual([]);
});

test.each([DEFAULT_THEME, 'Studio Light'])('Inicio cards are solid and its scene text has the halo (%s)', async (theme) => {
  act(() => setTheme(theme));
  await home();
  const opaque = (node: TestInstance | null | undefined) => expect(flat(node?.props.style).backgroundColor).toBe(colors.surface);
  expect(colors.surface).toMatch(/^#[0-9a-f]{6}$/i);
  // Counters and the desktop status card.
  const labelled = nodes('View').filter((node) => node.props.accessible && typeof node.props.accessibilityLabel === 'string');
  expect(labelled.map((node) => node.props.accessibilityLabel)).toEqual(['En curso: 1', 'En espera: 1', 'Subagentes: 0',
    'Procesos: 0', 'Mac · Conectado']);
  labelled.forEach(opaque);
  // Every row sits in a solid grouped card and ends with a chevron.
  const rows = nodes('Pressable').filter((node) => node.props.accessibilityRole === 'button' &&
    node.props.accessibilityLabel === undefined && textOf(node) !== 'Ver');
  expect(rows.map((row) => row.queryAll((node) => node.type === 'Text').map(textOf)[0])).toEqual(['Agente a1', 'Agente a2',
    'Agente a1', 'Agente a2', 'Agente a3', 'Sesión s1']);
  for (const row of rows) {
    let card = row.parent;
    while (card && flat(card.props.style).backgroundColor === undefined) card = card.parent;
    opaque(card);
    expect(row.queryAll((node) => node.type === 'Icon').at(-1)?.props.name).toBe('right');
    expect(flat(row.props.style).minHeight).toBeGreaterThanOrEqual(44);
  }
  // The pending dialog card is solid too.
  opaque(nodes('DialogCard')[0].parent);
  const headers = nodes('Text').filter((node) => node.props.accessibilityRole === 'header');
  // The greeting sits straight on the scene: a strong shadow of the theme's background keeps it readable.
  expect(flat(headers[0].props.style)).toMatchObject({ textShadowColor: colors.bg, textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 10 });
  expect(headers.map(textOf).slice(1)).toEqual(['Necesita tu atención', 'En curso', 'Sesiones abiertas', 'Sesiones recientes']);
  // Section titles sit on a glass pill of the theme's background, so the city or the sakura never cross them.
  const { alpha } = jest.requireActual<typeof import('../../ui/palette')>('../../ui/palette');
  for (const header of headers.slice(1)) {
    expect(flat(header.props.style)).toMatchObject({ backgroundColor: alpha(colors.bg, 0.86), alignSelf: 'flex-start' });
  }
});
