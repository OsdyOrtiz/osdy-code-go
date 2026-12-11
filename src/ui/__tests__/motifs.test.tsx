import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { Backdrop } from '../Backdrop';
import { DEFAULT_BACKGROUND_MOTION, setBackgroundMotion } from '../motionPreference';
import { DEFAULT_THEME, setTheme } from '../theme';

const mockMotion = { reduced: false };
const mockLoop = { start: jest.fn(), stop: jest.fn() };

jest.mock('react-native', () => ({
  Animated: {
    View: 'AnimatedView',
    Value: class {
      setValue() {}
      interpolate(config: unknown) { return config; }
    },
    loop: jest.fn(() => mockLoop),
    timing: jest.fn(() => ({})),
  },
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  Easing: { linear: 'linear' },
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: { position: 'absolute' } },
  View: 'View',
}));
jest.mock('../useReducedMotion', () => ({ useReducedMotion: () => mockMotion.reduced }));

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mockMotion.reduced = false;
  root = createRoot();
});
afterEach(() => {
  act(() => root.unmount());
  setTheme(DEFAULT_THEME);
  setBackgroundMotion(DEFAULT_BACKGROUND_MOTION);
});

function show(theme: string) {
  setTheme(theme);
  act(() => root.render(<Backdrop />));
  const frame = root.container.queryAll((node) => typeof node.props.onLayout === 'function')[0];
  act(() => frame.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } } }));
}
const motifs = () => root.container.queryAll((node) => /^motif-(?!element)/.test(node.props.testID ?? ''));
const elements = () => root.container.queryAll((node) => node.props.testID === 'motif-element');
const all = (type: string) => root.container.queryAll((node) => node.type === type);

test.each([
  ['Petals', 'motif-petals'],
  ['Snow Cabin', 'motif-snow'],
  ['Neon Rain', 'motif-rain'],
  ['Star Voyage', 'motif-voyage'],
])('%s adds its own animated elements', (theme, id) => {
  show(theme);
  expect(motifs().map((node) => node.props.testID)).toEqual([id]);
  expect(elements().length).toBeGreaterThanOrEqual(15);
  for (const element of elements()) {
    expect(element.props.pointerEvents).toBe('none');
    expect(element.props.style.transform.length).toBeGreaterThan(0);
  }
});

test('Petals draws petal shapes that fall from above the screen to below it', () => {
  show('Petals');
  expect(all('Path').length).toBeGreaterThanOrEqual(elements().length);
  const fall = elements()[0].props.style.transform[0].translateY;
  expect(Math.min(...fall.outputRange)).toBeLessThan(0);
  expect(Math.max(...fall.outputRange)).toBeGreaterThan(844);
});

const PINK = '#ff5fa2';
const holding = (testID: string) => elements().filter((element) => element.queryAll((node) => node.props.testID === testID).length > 0);
const outputs = (value: { outputRange: number[] }) => value.outputRange;

test('Mapache Neon Tokyo draws a static pixel skyline along the bottom, sized from the layout', () => {
  show('Mapache Neon Tokyo');
  expect(motifs().map((node) => node.props.testID)).toEqual(['motif-mapache']);
  const [skyline] = root.container.queryAll((node) => node.props.testID === 'mapache-skyline');
  expect(skyline.type).toBe('View');
  const { top, width, height } = skyline.props.style;
  expect(width).toBeGreaterThanOrEqual(390);
  expect(top + height).toBe(844);
  expect(height).toBeLessThanOrEqual(844 * 0.22);
  // Far and near rows of towers, drawn from fixed positions: the same layout draws the same city.
  const paths = skyline.queryAll((node) => node.type === 'Path').map((node) => node.props.d);
  expect(paths).toHaveLength(2);
  show('Mapache Neon Tokyo');
  const again = root.container.queryAll((node) => node.props.testID === 'mapache-skyline')[0];
  expect(again.queryAll((node) => node.type === 'Path').map((node) => node.props.d)).toEqual(paths);
});

test('Mapache Neon Tokyo flickers its windows in neon pink, cyan and violet and buzzes a rooftop sign', () => {
  show('Mapache Neon Tokyo');
  const windows = holding('mapache-windows');
  expect(windows.length).toBeGreaterThanOrEqual(3);
  const fills = windows.map((element) => element.queryAll((node) => node.props.testID === 'mapache-windows')[0].props.fill);
  expect(new Set(fills)).toEqual(new Set([PINK, '#7dcfff', '#bb9af7']));
  for (const element of [...windows, ...holding('mapache-sign')]) {
    const opacity = outputs(element.props.style.opacity);
    expect(Math.min(...opacity)).toBeLessThan(Math.max(...opacity) / 2);
  }
  expect(holding('mapache-sign').length).toBeGreaterThanOrEqual(1);
});

test('Mapache Neon Tokyo raises fading pixel hearts and sends a comet across the sky', () => {
  show('Mapache Neon Tokyo');
  const hearts = holding('mapache-heart');
  expect(hearts.length).toBeGreaterThanOrEqual(6);
  for (const heart of hearts) {
    expect(Math.min(...outputs(heart.props.style.opacity))).toBe(0);
    const rise = outputs(heart.props.style.transform[0].translateY);
    expect(Math.max(...rise) - Math.min(...rise)).toBeGreaterThan(844 * 0.25);
  }
  const comets = holding('mapache-comet');
  expect(comets.length).toBeGreaterThanOrEqual(1);
  for (const comet of comets) {
    const { opacity, transform } = comet.props.style;
    // Hidden for most of its clock, then a short bright crossing from offscreen left to offscreen right.
    expect(opacity.outputRange[0]).toBe(0);
    expect(Math.max(...opacity.outputRange)).toBe(1);
    expect(comet.props.style.left + Math.max(...transform[0].translateX.outputRange)).toBeGreaterThan(390);
    expect(comet.props.style.left + comet.props.style.width).toBeLessThanOrEqual(0);
  }
  const pink = elements().filter(({ props }) => [props.style.backgroundColor, props.style.shadowColor].includes(PINK));
  expect(pink.length).toBeGreaterThanOrEqual(10);
});

test('keeps every theme within the animated element budget', () => {
  for (const theme of ['Mapache Neon Tokyo', 'Petals', 'Snow Cabin', 'Neon Rain', 'Moonlit', 'Koi Pond', 'Leasing Atlántida']) {
    act(() => root.unmount());
    root = createRoot();
    show(theme);
    const particles = root.container.queryAll((node) => node.props.testID === 'sky-particle');
    expect(particles.length + elements().length).toBeLessThanOrEqual(70);
  }
});

test('a theme without a scene keeps only the generic particles', () => {
  show('Dracula');
  expect(motifs()).toHaveLength(0);
  expect(elements()).toHaveLength(0);
  expect(root.container.queryAll((node) => node.props.testID === 'sky-particle').length).toBeGreaterThan(0);
});

test.each(['Petals', 'Mapache Neon Tokyo'])('reduced motion draws no motif for %s', (theme) => {
  mockMotion.reduced = true;
  show(theme);
  expect(motifs()).toHaveLength(0);
  expect(elements()).toHaveLength(0);
});

test.each(['Petals', 'Mapache Neon Tokyo'])('background animations off draws no motif and no particles for %s', (theme) => {
  setBackgroundMotion('off');
  show(theme);
  expect(motifs()).toHaveLength(0);
  expect(elements()).toHaveLength(0);
  expect(all('AnimatedView')).toHaveLength(0);
});
