import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { feedback } from '../../feedback';
import { strings } from '../../strings';
import { Button, IconButton } from '../Button';
import { TabBar } from '../TabBar';

jest.mock('react-native', () => ({
  Pressable: 'Pressable', Text: 'Text', View: 'View',
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('../Icon', () => ({ Icon: 'Icon' }));
jest.mock('../../feedback', () => ({ feedback: jest.fn() }));

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  jest.clearAllMocks();
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => act(() => root.unmount()));

const pressables = () => root.container.queryAll((node) => node.type === 'Pressable');
const control = (label: string) => {
  const matches = pressables().filter((node) => node.props.accessibilityLabel === label ||
    node.queryAll((child) => child.type === 'Text' && child.children.join('') === label).length > 0);
  expect(matches).toHaveLength(1);
  return matches[0];
};
// Calls the handler even when disabled, as a stray event would, to prove no tap follows.
const press = (label: string) => act(() => control(label).props.onPress?.());
const cues = () => jest.mocked(feedback).mock.calls;

test('S1: an enabled Button runs its action, then gives one light tap; rendering gives none', () => {
  const order: string[] = [];
  const onPress = jest.fn(() => { order.push('action'); });
  jest.mocked(feedback).mockImplementation((kind) => { order.push(kind); });
  act(() => root.render(<Button title="Guardar" onPress={onPress} />));
  expect(cues()).toEqual([]);
  press('Guardar');
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(order).toEqual(['action', 'tap']);
  expect(control('Guardar').props).toMatchObject({ accessibilityRole: 'button', accessibilityState: { disabled: false } });
});

test('S1: a disabled Button gives no tap', () => {
  act(() => root.render(<Button title="Guardar" onPress={jest.fn()} disabled />));
  expect(control('Guardar').props.disabled).toBe(true);
  press('Guardar');
  expect(cues()).toEqual([]);
});

test('S1: the stop IconButton taps; the send IconButton leaves its cue to the accepted send', () => {
  const stop = jest.fn();
  const send = jest.fn();
  act(() => root.render(<>
    <IconButton title="Detener" variant="stop" icon={() => null} onPress={stop} />
    <IconButton title="Enviar" variant="send" icon={() => null} onPress={send} />
    <IconButton title="Parado" variant="stop" icon={() => null} onPress={jest.fn()} disabled />
  </>));
  press('Detener');
  expect(stop).toHaveBeenCalledTimes(1);
  expect(cues()).toEqual([['tap']]);
  press('Enviar');
  expect(send).toHaveBeenCalledTimes(1);
  press('Parado');
  expect(cues()).toEqual([['tap']]);
});

test('S1: each bottom tab and the enabled + give one tap and still navigate; the disabled + gives none', () => {
  const onSelect = jest.fn();
  const onNewSession = jest.fn();
  act(() => root.render(<TabBar active="home" onSelect={onSelect} onNewSession={onNewSession} />));
  expect(cues()).toEqual([]);
  press(strings.history);
  expect(onSelect).toHaveBeenLastCalledWith('history');
  press(strings.account);
  expect(onSelect).toHaveBeenLastCalledWith('account');
  press(strings.newSession);
  expect(onNewSession).toHaveBeenCalledTimes(1);
  expect(cues()).toEqual([['tap'], ['tap'], ['tap']]);
  act(() => root.render(<TabBar active="home" onSelect={onSelect} onNewSession={onNewSession} newSessionPending />));
  expect(control(strings.newSession).props.disabled).toBe(true);
  press(strings.newSession);
  act(() => root.render(<TabBar active="home" onSelect={onSelect} />));
  press(strings.newSession);
  expect(cues()).toEqual([['tap'], ['tap'], ['tap']]);
});
