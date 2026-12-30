import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import type { Connection } from '../connection';
import type { Agent } from '../protocol';
import { setLanguage } from '../strings';
import { AgentScreen } from './AgentScreen';
import type { Listen } from './remoteEvents';

jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), getItemAsync: jest.fn(), setItemAsync: jest.fn() }));
jest.mock('expo-font', () => ({ useFonts: jest.fn() }));
jest.mock('expo-local-authentication', () => ({}));

let mockReducedMotion = true;
const mockScrollToIndex = jest.fn();
const mockScrollToOffset = jest.fn();
jest.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: jest.fn() }) },
  BackHandler: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  Keyboard: { isVisible: () => false, addListener: jest.fn(() => ({ remove: jest.fn() })) },
  // Host node for inspecting the list configuration and spying on its scroll methods.
  FlatList: jest.requireActual<typeof import('react')>('react').forwardRef(function MockFlatList(props: object, ref) {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useImperativeHandle(ref, () => ({ scrollToIndex: mockScrollToIndex, scrollToOffset: mockScrollToOffset }));
    return React.createElement('FlatList', props);
  }), Image: 'Image', KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal',
  Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
  Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392 }),
  PanResponder: { create: (panHandlers: object) => ({ panHandlers }) },
  Animated: { View: 'AnimatedView', Value: class { setValue() {} interpolate() { return 0; } },
    createAnimatedComponent: (component: unknown) => component,
    timing: jest.fn(() => ({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() })),
    sequence: jest.fn(), loop: () => ({ start: jest.fn(), stop: jest.fn() }) },
  Easing: { sin: jest.fn(), cubic: jest.fn(), inOut: (value: unknown) => value, out: (value: unknown) => value },
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'View', SafeAreaView: 'View',
  useSafeAreaInsets: () => ({ bottom: 12 }) }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Path: 'Path', Ellipse: 'Ellipse',
  Rect: 'Rect', Circle: 'Circle', G: 'G', Defs: 'Defs', LinearGradient: 'LinearGradient', RadialGradient: 'RadialGradient', Stop: 'Stop' }));
jest.mock('../ui/brand/Badge', () => ({ Badge: 'Badge' }));
jest.mock('../ui/Spinner', () => ({ Spinner: 'Spinner' }));
jest.mock('../ui/useReducedMotion', () => ({ useReducedMotion: () => mockReducedMotion }));
jest.mock('../features/composer/pickers', () => ({ pickFiles: jest.fn(), openFile: jest.fn() }));

const generation = 3;
const request = jest.fn();
const connection = { generation, request } as unknown as Connection;
const listen = jest.fn<ReturnType<Listen>, Parameters<Listen>>(() => jest.fn());
const agent: Agent = {
  id: 'active', title: 'Agente activo', state: 'ready', running: false, light: 'idle',
  mode: 'normal', cwd: '/workspace', dialogs: [],
};
const items = [
  { kind: 'user', text: 'Please read the file' },
  { kind: 'message', text: 'Reply' },
  { kind: 'user', text: '  Second\n prompt  ' },
  { kind: 'message', text: 'Another reply' },
  { kind: 'user', text: 'uno dos tres cuatro cinco seis siete ocho' },
  { kind: 'message', text: 'Last reply' },
];

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  jest.useFakeTimers();
  jest.clearAllMocks();
  request.mockReturnValue(new Promise(() => {}));
  mockReducedMotion = true;
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
  jest.useRealTimers();
});

function renderChat() {
  act(() => root.render(<AgentScreen agentId={agent.id} agent={agent} inventoryGeneration={generation} gone={false}
    status="connected" connection={connection} listen={listen} onDropDialog={jest.fn()} />));
  const [, receive] = listen.mock.calls.at(-1) as unknown as [Connection, (frame: object) => void];
  act(() => receive({ event: 'snapshot', data: { agentId: agent.id, epoch: 1, omitted: 0, items } }));
}
const marks = () => root.container.queryAll((node) => node.type === 'Pressable' &&
  typeof node.props.accessibilityLabel === 'string' && /^(Ir al mensaje|Go to message) /.test(node.props.accessibilityLabel));
const flat = () => root.container.queryAll((node) => node.type === 'FlatList')[0].props;

test('the rail has one pressable mark per user message with a 44 dp target and a spoken label', () => {
  renderChat();
  expect(marks().map((mark) => mark.props.accessibilityLabel)).toEqual([
    'Ir al mensaje 1: Please read the file',
    'Ir al mensaje 2: Second prompt',
    'Ir al mensaje 3: uno dos tres cuatro cinco seis…',
  ]);
  for (const mark of marks()) {
    expect(mark.props.accessibilityRole).toBe('button');
    const style = Object.assign({}, ...[mark.props.style].flat());
    const slop = mark.props.hitSlop ?? {};
    expect(style.height + (slop.top ?? 0) + (slop.bottom ?? 0)).toBeGreaterThanOrEqual(44);
    expect(style.width + (slop.left ?? 0) + (slop.right ?? 0)).toBeGreaterThanOrEqual(44);
  }
  act(() => setLanguage('en'));
  renderChat();
  expect(marks()[1].props.accessibilityLabel).toBe('Go to message 2: Second prompt');
});

test('pressing a mark scrolls the inverted list so that user message sits at the top', () => {
  renderChat();
  // newestFirst: items index 2 is list index 5 - 2 = 3.
  act(() => marks()[1].props.onPress());
  expect(mockScrollToIndex).toHaveBeenLastCalledWith({ index: 3, viewPosition: 1, animated: false });
  mockReducedMotion = false;
  renderChat();
  act(() => marks()[0].props.onPress());
  expect(mockScrollToIndex).toHaveBeenLastCalledWith({ index: 5, viewPosition: 1, animated: true });
});

test('a mark whose row is not rendered yet jumps to an estimated offset and retries', async () => {
  renderChat();
  act(() => marks()[0].props.onPress());
  expect(mockScrollToIndex).toHaveBeenCalledTimes(1);
  act(() => flat().onScrollToIndexFailed({ index: 5, highestMeasuredFrameIndex: 2, averageItemLength: 80 }));
  expect(mockScrollToOffset).toHaveBeenCalledWith({ offset: 400, animated: false });
  await act(async () => { await jest.advanceTimersByTimeAsync(100); });
  expect(mockScrollToIndex).toHaveBeenCalledTimes(2);
  expect(mockScrollToIndex).toHaveBeenLastCalledWith({ index: 5, viewPosition: 1, animated: false });
});

const toEnd = () => root.container.queryAll((node) => node.type === 'Pressable' &&
  ['Ir al final del chat', 'Jump to the end of the chat'].includes(node.props.accessibilityLabel));
const scrollTo = (y: number) => act(() => flat().onScroll({ nativeEvent: { contentOffset: { x: 0, y } } }));

test('a jump-to-end button appears once the reader scrolls up and takes the chat back to its end', () => {
  renderChat();
  // At the end (offset zero in the inverted list) there is no button.
  expect(toEnd()).toHaveLength(0);
  scrollTo(120);
  expect(toEnd()).toHaveLength(0);
  scrollTo(600);
  const [button] = toEnd();
  expect(button.props.accessibilityRole).toBe('button');
  const style = Object.assign({}, ...[button.props.style({ pressed: false })].flat());
  expect(style.width).toBeGreaterThanOrEqual(44);
  expect(style.height).toBeGreaterThanOrEqual(44);
  act(() => button.props.onPress());
  expect(mockScrollToOffset).toHaveBeenLastCalledWith({ offset: 0, animated: false });
  // Back at the end, it hides again.
  scrollTo(0);
  expect(toEnd()).toHaveLength(0);
  mockReducedMotion = false;
  act(() => setLanguage('en'));
  renderChat();
  scrollTo(600);
  expect(toEnd()[0].props.accessibilityLabel).toBe('Jump to the end of the chat');
  act(() => toEnd()[0].props.onPress());
  expect(mockScrollToOffset).toHaveBeenLastCalledWith({ offset: 0, animated: true });
});
