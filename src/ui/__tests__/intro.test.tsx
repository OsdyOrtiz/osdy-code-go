import { hideAsync, preventAutoHideAsync } from 'expo-splash-screen';
import { act } from 'react';
import { Animated } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import { Wordmark } from '../Brand';
import { Intro } from '../Intro';
import { useReducedMotion } from '../useReducedMotion';

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn().mockResolvedValue(true),
  hideAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../useReducedMotion', () => ({ useReducedMotion: jest.fn() }));
jest.mock('react-native', () => {
  const { Animated, Easing, StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Animated: {
      ...Animated,
      View: 'AnimatedView', Text: 'AnimatedText', loop: jest.fn(),
      timing: jest.fn((_value, { delay = 0, duration = 0 }) => {
        let timer: ReturnType<typeof setTimeout>;
        return {
          start: (end?: (result: { finished: boolean }) => void) => {
            timer = setTimeout(() => end?.({ finished: true }), delay + duration);
          },
          stop: () => clearTimeout(timer),
        };
      }),
    },
    Easing, StyleSheet, Platform: { OS: 'android' },
    Image: 'Image', Pressable: 'Pressable', Text: 'Text', View: 'View',
  };
});

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  jest.useFakeTimers();
  jest.mocked(hideAsync).mockClear();
  jest.mocked(Animated.timing).mockClear();
  jest.mocked(Animated.loop).mockReturnValue({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() });
  jest.mocked(useReducedMotion).mockReturnValue(false);
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
});
afterEach(() => {
  act(() => root.unmount());
  jest.useRealTimers();
});

function openIntro(language?: 'es' | 'en') {
  const onDone = jest.fn();
  // An omitted runtime value falls back to Spanish; typed callers supply the app's selected language.
  act(() => root.render(<Intro language={language!} onDone={onDone} />));
  return onDone;
}
const find = (type: string) => root.container.queryAll((node) => node.type === type);
const labels = () => find('Text').map((node) => node.children.join(''));
const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
const layout = () => act(() => find('Pressable')[0].props.onLayout());
const loadBadge = () => act(() => find('Image')[0].props.onLoadEnd());

const slogan = 'Conocimiento de Senior, Corazón de Junior';

test('keeps the native splash until the intro has both laid out and loaded the badge', () => {
  openIntro();
  expect(preventAutoHideAsync).toHaveBeenCalledTimes(1);
  expect(hideAsync).not.toHaveBeenCalled();
  layout();
  expect(hideAsync).not.toHaveBeenCalled();
  expect(Animated.timing).not.toHaveBeenCalled();
  loadBadge();
  expect(hideAsync).toHaveBeenCalledTimes(1);
});

test('Android badge failure cannot hold the splash or complete the intro twice', () => {
  const onDone = openIntro();
  layout();
  const image = find('Image')[0];
  act(() => image.props.onError?.({ nativeEvent: { error: 'Badge failed to load' } }));
  expect(hideAsync).toHaveBeenCalledTimes(1);
  advance(10000);
  expect(hideAsync).toHaveBeenCalledTimes(1);
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(find('Pressable')).toEqual([]);
});

test('a missing layout or image event cannot hold the native splash indefinitely', () => {
  const onDone = openIntro();
  const onLayout = find('Pressable')[0].props.onLayout;
  const onLoadEnd = find('Image')[0].props.onLoadEnd;
  advance(1000);
  expect(hideAsync).toHaveBeenCalledTimes(1);
  act(() => { onLayout(); onLoadEnd(); });
  advance(10000);
  expect(hideAsync).toHaveBeenCalledTimes(1);
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('types the desktop wordmark, shows the Spanish finale by default, and completes the dissolve once', () => {
  const onDone = openIntro();
  expect(find('Pressable')[0].props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Saltar intro' });
  layout();
  loadBadge();
  advance(259);
  expect(labels()).not.toContain('O');
  advance(1);
  expect(labels()).toContain('O');
  advance(320);
  expect(labels()).toContain('Osdy ');
  expect(labels()).not.toContain('C');
  advance(450);
  expect(labels()).toContain('C');
  advance(270);
  expect(labels()).toContain('Code');
  expect(labels()).not.toContain(slogan);
  advance(900);
  expect(labels()).toEqual(expect.arrayContaining(['Osdy Code:', slogan, '♥']));
  advance(879);
  expect(onDone).not.toHaveBeenCalled();
  advance(1);
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(find('Pressable')).toEqual([]);
  advance(5000);
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('uses the English skip label but retains the desktop Spanish slogan, and skip wins over the pending fade', () => {
  const onDone = openIntro('en');
  layout();
  loadBadge();
  advance(2700);
  expect(labels()).toContain(slogan);
  const { onPress } = find('Pressable')[0].props;
  expect(find('Pressable')[0].props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Skip intro' });
  act(() => { onPress(); onPress(); });
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(find('Pressable')).toEqual([]);
  advance(5000);
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('reduced motion shows only a static badge and full wordmark for 600 ms', () => {
  jest.mocked(useReducedMotion).mockReturnValue(true);
  const onDone = openIntro();
  layout();
  loadBadge();
  expect(find('Image')).toHaveLength(1);
  expect(labels()).toEqual(['Osdy ', 'Code']);
  expect(find('AnimatedText').map((node) => node.children.join(''))).toEqual(['_']);
  advance(599);
  expect(onDone).not.toHaveBeenCalled();
  advance(1);
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(find('Pressable')).toEqual([]);
  advance(5000);
  expect(Animated.timing).not.toHaveBeenCalled();
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('the ordinary wordmark still renders both words and starts the cursor blink', () => {
  act(() => root.render(<Wordmark />));
  expect(labels()).toEqual(['Osdy ', 'Code']);
  expect(find('AnimatedText').map((node) => node.children.join(''))).toEqual(['_']);
  expect(jest.mocked(Animated.loop).mock.results.at(-1)?.value.start).toHaveBeenCalledTimes(1);
});
