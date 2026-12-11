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

test('Mapache Neon Tokyo adds many neon pink elements', () => {
  show('Mapache Neon Tokyo');
  expect(motifs().map((node) => node.props.testID)).toEqual(['motif-mapache']);
  const pink = elements().filter(({ props }) => ['#ff5fa2', '#f7768e'].includes(props.style.backgroundColor));
  expect(pink.length).toBeGreaterThanOrEqual(15);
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

test('reduced motion draws no motif', () => {
  mockMotion.reduced = true;
  show('Petals');
  expect(motifs()).toHaveLength(0);
  expect(elements()).toHaveLength(0);
});

test('background animations off draws no motif and no particles', () => {
  setBackgroundMotion('off');
  show('Petals');
  expect(motifs()).toHaveLength(0);
  expect(elements()).toHaveLength(0);
  expect(all('AnimatedView')).toHaveLength(0);
});
