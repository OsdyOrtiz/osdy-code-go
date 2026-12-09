import { hideAsync, preventAutoHideAsync } from 'expo-splash-screen';
import { act } from 'react';
import { Animated } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import { Badge, Wordmark } from '../Brand';
import { Intro } from '../Intro';
import { useReducedMotion } from '../useReducedMotion';

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn().mockResolvedValue(true),
  hideAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.unmock('react-native-svg');
jest.mock('../useReducedMotion', () => ({ useReducedMotion: jest.fn() }));
jest.mock('react-native', () => {
  const native = jest.requireActual<typeof import('react-native')>('react-native');
  const { Animated, Easing, StyleSheet } = native;
  return new Proxy({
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
    Pressable: 'Pressable', Text: 'Text', View: 'View',
    useWindowDimensions: () => ({ width: 390, height: 844 }),
  }, {
    get: (overrides, key) => key in overrides ? Reflect.get(overrides, key) : Reflect.get(native, key),
  });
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
const paths = () => find('RNSVGPath').map((node) => node.props.d);
const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
const layout = () => act(() => find('Pressable')[0].props.onLayout());
const press = () => act(() => find('Pressable')[0].props.onPress());
const title = 'Osdy Code:';
const tagline = ['Conocimiento de Senior,', 'Corazón de Junior'];

test('keeps the native splash until the mounted SVG badge has an intro layout', () => {
  openIntro();
  expect(preventAutoHideAsync).toHaveBeenCalledTimes(1);
  expect(hideAsync).not.toHaveBeenCalled();
  expect(find('AnimatedView')[0].props.accessibilityViewIsModal).toBe(true);
  layout();
  expect(hideAsync).toHaveBeenCalledTimes(1);
});

test('a missing layout event cannot hold the native splash indefinitely', () => {
  const onDone = openIntro();
  advance(999);
  expect(hideAsync).not.toHaveBeenCalled();
  advance(1);
  expect(hideAsync).toHaveBeenCalledTimes(1);
  layout();
  advance(10000);
  expect(hideAsync).toHaveBeenCalledTimes(1);
  expect(onDone).not.toHaveBeenCalled();
});

test('the intro holds the Spanish finale after 4.6 seconds until tapped', () => {
  const onDone = openIntro();
  layout();
  advance(4599);
  expect(labels()).not.toContain('Tocá para empezar');
  advance(1);
  expect(labels()).toEqual(expect.arrayContaining([...tagline, 'Tocá para empezar']));
  expect(labels()).not.toContain(title);
  expect(find('Pressable')[0].props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Tocá para empezar' });
  advance(5000);
  expect(onDone).not.toHaveBeenCalled();
});

test('the first tap composes the finale and the second fades for 600 ms before completing once', () => {
  const onDone = openIntro('en');
  layout();
  expect(find('Pressable')[0].props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Skip intro' });
  press();
  expect(labels()).toEqual(expect.arrayContaining([...tagline, 'Tap to start']));
  expect(onDone).not.toHaveBeenCalled();

  press();
  press();
  advance(599);
  expect(onDone).not.toHaveBeenCalled();
  advance(1);
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(find('Pressable')).toEqual([]);
  advance(5000);
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('reduced motion shows the static finale and hint until one tap completes it immediately', () => {
  jest.mocked(useReducedMotion).mockReturnValue(true);
  const onDone = openIntro();
  layout();
  expect(labels()).toEqual(expect.arrayContaining([...tagline, 'Tocá para empezar']));
  advance(5000);
  expect(onDone).not.toHaveBeenCalled();
  expect(Animated.timing).not.toHaveBeenCalled();
  press();
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(find('Pressable')).toEqual([]);
});

test('the wordmark reveals one SVG glyph at each scheduled key except the space', () => {
  openIntro();
  layout();
  const basePathCount = paths().length;
  let glyphs = 0;
  let last = 0;
  for (const [i, at] of [410, 505, 570, 640, 730, 1180, 1285, 1365, 1450].entries()) {
    advance(at - last - 1);
    expect(paths()).toHaveLength(basePathCount + glyphs);
    advance(1);
    if (i !== 4) glyphs++;
    expect(paths()).toHaveLength(basePathCount + glyphs);
    last = at;
  }
  advance(99);
  expect(paths()).not.toContain('M135 219 H155');
  advance(1);
  expect(paths()).toContain('M135 219 H155');
  advance(650);
  expect(paths()).not.toContain('M135 219 H155');
});

test('the ordinary badge reports readiness once, blinks, then winks at the end of its idle cycle', () => {
  const onLoadEnd = jest.fn();
  act(() => root.render(<Badge size={48} onLoadEnd={onLoadEnd} />));
  expect(find('RNSVGSvgViewAndroid')[0].props).toMatchObject({ accessible: false, bbWidth: 48, bbHeight: 48 });
  expect(onLoadEnd).toHaveBeenCalledTimes(1);
  advance(4849);
  expect(paths()).not.toContain('M135 213 H155 M228 213 H248');
  advance(1);
  expect(paths()).toContain('M135 213 H155 M228 213 H248');
  advance(150);
  expect(paths()).not.toContain('M135 213 H155 M228 213 H248');
  advance(4299);
  expect(paths()).not.toContain('M135 219 H155');
  advance(1);
  expect(paths()).toContain('M135 219 H155');
  advance(700);
  expect(paths()).not.toContain('M135 219 H155');
  expect(onLoadEnd).toHaveBeenCalledTimes(1);
});

test('the ordinary wordmark still renders both words and starts the cursor blink', () => {
  act(() => root.render(<Wordmark />));
  expect(labels()).toEqual(['Osdy ', 'Code']);
  expect(find('AnimatedText').map((node) => node.children.join(''))).toEqual(['_']);
  expect(jest.mocked(Animated.loop).mock.results.at(-1)?.value.start).toHaveBeenCalledTimes(1);
});
