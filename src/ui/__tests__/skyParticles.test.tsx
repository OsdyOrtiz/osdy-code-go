import { act } from 'react';
import { Animated } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import { Backdrop } from '../Backdrop';
import { PairingSky } from '../brand/PairingArt';
import { DEFAULT_BACKGROUND_MOTION, setBackgroundMotion } from '../motionPreference';
import { colors, DEFAULT_THEME, setTheme } from '../theme';

const mockMotion = { reduced: false, appState: 'active', listener: undefined as undefined | ((state: string) => void) };
let mockPhase = 0;
const mockLoop = { start: jest.fn(() => mockPhase), stop: jest.fn() };

jest.mock('react-native', () => ({
  Animated: {
    View: 'AnimatedView',
    Value: class {
      constructor(initial: number) { mockPhase = initial; }
      setValue(value: number) { mockPhase = value; }
      interpolate(config: unknown) { return config; }
    },
    loop: jest.fn(() => mockLoop),
    timing: jest.fn(() => ({})),
    sequence: jest.fn(() => ({})),
  },
  AppState: {
    get currentState() { return mockMotion.appState; },
    addEventListener: (_: string, listener: (state: string) => void) => {
      mockMotion.listener = listener;
      return { remove: () => { mockMotion.listener = undefined; } };
    },
  },
  Easing: { linear: 'linear', sin: 'sin', inOut: (easing: unknown) => easing },
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: { position: 'absolute' } },
  View: 'View',
}));
jest.mock('../useReducedMotion', () => ({ useReducedMotion: () => mockMotion.reduced }));
jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), setItemAsync: jest.fn(() => Promise.resolve()) }));

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  Object.assign(mockMotion, { reduced: false, appState: 'active', listener: undefined });
  mockLoop.start.mockClear();
  mockLoop.stop.mockClear();
  jest.mocked(Animated.timing).mockClear();
  root = createRoot();
});
afterEach(() => {
  act(() => root.unmount());
  setBackgroundMotion(DEFAULT_BACKGROUND_MOTION);
  setTheme(DEFAULT_THEME);
});

const particles = () => root.container.queryAll((node) => node.props.testID === 'sky-particle');

const flat = (style: unknown): Record<string, unknown> =>
  Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : (style as Record<string, unknown>) ?? {};

test('drifts many motes in several theme colors behind every screen', () => {
  setTheme('Dracula');
  act(() => root.render(<Backdrop />));
  expect(particles().length).toBeGreaterThanOrEqual(40);
  const palette = new Set(Object.values(colors).flat());
  const used = particles().map((particle) => flat(particle.props.style).backgroundColor);
  expect(new Set(used).size).toBeGreaterThan(3);
  for (const color of used) expect(palette).toContain(color);
});

test('a theme without its own scene drifts its motes up and down as well as sideways', () => {
  setTheme('Dracula');
  act(() => root.render(<Backdrop />));
  expect(particles()).toHaveLength(40);
  for (const particle of particles()) {
    expect(flat(particle.props.style).transform).toEqual([
      { translateY: expect.any(Object) }, { translateX: expect.any(Object) },
    ]);
  }
});

test('Mapache Neon Tokyo keeps fewer motes that twinkle and sway in place, never drifting up', () => {
  setTheme('Mapache Neon Tokyo');
  act(() => root.render(<Backdrop />));
  expect(particles()).toHaveLength(28);
  for (const particle of particles()) {
    const { transform } = flat(particle.props.style) as { transform: Record<string, unknown>[] };
    expect(transform.map((step) => Object.keys(step)[0])).toEqual(['scale', 'translateX']);
  }
});

test('leaves the motes to the global backdrop so PairingSky does not draw them twice', () => {
  act(() => root.render(<PairingSky />));
  expect(particles()).toHaveLength(0);
});

test('drifts subtle particles behind content while the app is active', () => {
  act(() => root.render(<Backdrop />));
  expect(particles().length).toBeGreaterThan(0);
  const loops = mockLoop.start.mock.calls.length;
  // A few shared clocks drive every mote, all on the native driver.
  expect(loops).toBeGreaterThan(0);
  expect(loops).toBeLessThanOrEqual(12);
  for (const [, config] of jest.mocked(Animated.timing).mock.calls) expect(config).toMatchObject({ useNativeDriver: true });
  for (const particle of particles()) expect(particle.props.pointerEvents).toBe('none');

  act(() => mockMotion.listener?.('background'));
  expect(mockLoop.stop).toHaveBeenCalledTimes(loops);
  act(() => mockMotion.listener?.('active'));
  expect(mockLoop.start).toHaveBeenCalledTimes(2 * loops);
});

test('gives the motes varied sizes and twinkles them as well as drifting', () => {
  act(() => root.render(<Backdrop />));
  const styles = particles().map((particle) => flat(particle.props.style));
  expect(new Set(styles.map(({ width }) => width)).size).toBeGreaterThan(10);
  for (const style of styles) {
    expect(style.opacity).toMatchObject({ inputRange: expect.any(Array), outputRange: expect.any(Array) });
    expect(style.transform).toHaveLength(2);
  }
});

test('restarts a full particle cycle after backgrounding mid-cycle', () => {
  act(() => root.render(<Backdrop />));
  mockPhase = 0.75;
  act(() => mockMotion.listener?.('background'));
  act(() => mockMotion.listener?.('active'));
  expect(new Set(mockLoop.start.mock.results.map(({ value }) => value))).toEqual(new Set([0]));
});

test('keeps the sky still and particle-free when reduce motion is on', () => {
  mockMotion.reduced = true;
  act(() => root.render(<Backdrop />));
  expect(particles()).toHaveLength(0);
  expect(mockLoop.start).not.toHaveBeenCalled();
});

const durations = () => jest.mocked(Animated.timing).mock.calls.map(([, config]) => config.duration as number);

test('the Ajustes setting scales every loop: slow takes twice as long, fast 1/1.6 of normal', () => {
  act(() => root.render(<Backdrop />));
  const normal = durations();
  expect(normal).toEqual([4600, 6800, 9200, 57000, 74000, 19000, 23000, 28000, 33000, 39000, 26000, 34000]);
  for (const [motion, factor] of [['slow', 0.5], ['fast', 1.6]] as const) {
    jest.mocked(Animated.timing).mockClear();
    const stops = mockLoop.stop.mock.calls.length;
    // Takes effect at once: the running loops stop and restart at the new speed.
    act(() => setBackgroundMotion(motion));
    expect(mockLoop.stop.mock.calls.length - stops).toBe(normal.length);
    expect(durations()).toEqual(normal.map((period) => Math.round(period / factor)));
  }
  expect(particles().length).toBeGreaterThan(0);
});

test('off keeps only the static glow: no particles, no loops, and it comes back live', () => {
  act(() => setBackgroundMotion('off'));
  act(() => root.render(<Backdrop />));
  expect(particles()).toHaveLength(0);
  expect(root.container.queryAll((node) => node.type === 'AnimatedView')).toHaveLength(0);
  expect(root.container.queryAll((node) => node.type === 'Rect')).toHaveLength(1);
  expect(mockLoop.start).not.toHaveBeenCalled();
  act(() => setBackgroundMotion('normal'));
  expect(particles().length).toBeGreaterThan(0);
  expect(mockLoop.start).toHaveBeenCalled();
  act(() => setBackgroundMotion('off'));
  expect(particles()).toHaveLength(0);
});

test('reduced motion still wins over a fast setting', () => {
  mockMotion.reduced = true;
  act(() => setBackgroundMotion('fast'));
  act(() => root.render(<Backdrop />));
  expect(particles()).toHaveLength(0);
  expect(mockLoop.start).not.toHaveBeenCalled();
});
