import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'test-renderer';
import type { Connection } from '../../connection';
import type { Agent, Item } from '../../protocol';
import { AgentScreen } from '../AgentScreen';
import type { Listen } from '../remoteEvents';
import { workingKind } from '../WorkingIndicator';

jest.mock('react-native', () => {
  const { createElement: mockCreate } = jest.requireActual<typeof import('react')>('react');
  return {
    // Renders its header so the working row's own props can be read.
    FlatList: ({ ListHeaderComponent }: { ListHeaderComponent?: ReactNode }) => mockCreate('FlatList', null, ListHeaderComponent),
    Image: 'Image', KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal', Pressable: 'Pressable',
    ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
    Platform: { OS: 'android', constants: {} }, useWindowDimensions: () => ({ width: 392, height: 800 }),
    AppState: { addEventListener: () => ({ remove: jest.fn() }) },
    Keyboard: { isVisible: () => false, addListener: jest.fn(() => ({ remove: jest.fn() })) },
    PanResponder: { create: (panHandlers: object) => ({ panHandlers }) },
    Animated: { View: 'AnimatedView', Value: class { setValue() {} interpolate() { return 0; } },
      createAnimatedComponent: (component: unknown) => component,
      timing: jest.fn(() => ({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() })),
      sequence: jest.fn(), loop: () => ({ start: jest.fn(), stop: jest.fn() }) },
    Easing: { sin: jest.fn(), cubic: jest.fn(), inOut: (value: unknown) => value, out: (value: unknown) => value },
    StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
  };
});
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'View', useSafeAreaInsets: () => ({ bottom: 12 }) }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', SvgXml: 'SvgXml', Path: 'Path', Ellipse: 'Ellipse',
  Rect: 'Rect', Circle: 'Circle', G: 'G', Defs: 'Defs', LinearGradient: 'LinearGradient', RadialGradient: 'RadialGradient', Stop: 'Stop' }));
jest.mock('../../ui/brand/Badge', () => ({ Badge: 'Badge' }));
jest.mock('../../ui/Spinner', () => ({ Spinner: 'Spinner' }));
jest.mock('../../ui/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../features/composer/pickers', () => ({ pickFiles: jest.fn(), openFile: jest.fn() }));
jest.mock('../WorkingIndicator', () => ({ ...jest.requireActual('../WorkingIndicator'), WorkingIndicator: 'WorkingIndicator' }));

const tool = (name: string, status: 'running' | 'done') =>
  ({ kind: 'tool', callId: '1', name, args: '{}', status, output: '' }) as unknown as Item;

test('the working word follows the newest wire item, like the desktop row', () => {
  expect(workingKind(undefined)).toBe('thinking');
  expect(workingKind([{ kind: 'user', text: 'hola' } as Item])).toBe('thinking');
  expect(workingKind([{ kind: 'assistant', blocks: [{ type: 'thinking', text: '…' }], streaming: true } as unknown as Item]))
    .toBe('thinking');
  expect(workingKind([tool('Read', 'running')])).toBe('read');
  expect(workingKind([tool('grep', 'running')])).toBe('search');
  expect(workingKind([tool('edit', 'running')])).toBe('edit');
  expect(workingKind([tool('bash', 'running')])).toBe('command');
  expect(workingKind([tool('web_search', 'running')])).toBe('web');
  expect(workingKind([tool('spawn_agent', 'running')])).toBe('subagent');
  expect(workingKind([{ kind: 'shell', command: 'npm test', status: 'running', output: '' } as unknown as Item])).toBe('command');
  expect(workingKind([tool('Read', 'done')])).toBe('other');
  expect(workingKind([{ kind: 'assistant', blocks: [{ type: 'text', text: 'ok' }], streaming: true } as unknown as Item]))
    .toBe('other');
});

test('the working row keeps the run start while the conversation hides and returns', () => {
  jest.useFakeTimers({ now: 1_000_000 });
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const connection = { generation: 3, request: jest.fn(() => new Promise(() => {})) } as unknown as Connection;
  const listen = jest.fn<ReturnType<Listen>, Parameters<Listen>>(() => () => {});
  const agent: Agent = { id: 'a', title: 'Agente', state: 'ready', running: true, light: 'working',
    mode: 'normal', cwd: '/w', dialogs: [] };
  const root: Root = createRoot({ textComponentTypes: ['Text'] });
  const render = (gone: boolean) => act(() => root.render(createElement(AgentScreen, { agentId: agent.id, agent,
    inventoryGeneration: 3, gone, status: 'connected', connection, listen, onDropDialog: jest.fn() })));
  const since = () => root.container.queryAll((node) => node.type === 'WorkingIndicator').map(({ props }) => props.since);
  try {
    render(false);
    expect(since()).toEqual([1_000_000]);
    act(() => { jest.advanceTimersByTime(60_000); });
    render(true);
    expect(since()).toEqual([]);
    render(false);
    expect(since()).toEqual([1_000_000]);
  } finally {
    act(() => root.unmount());
    jest.useRealTimers();
  }
});

test('each action keeps the desktop sprite color', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { actionColors } = require('../PawMorph') as typeof import('../PawMorph');
  expect(Object.keys(actionColors)).toEqual(['thinking', 'read', 'edit', 'command', 'search', 'web', 'subagent', 'other']);
  expect(new Set(Object.values(actionColors)).size).toBe(8);
});
