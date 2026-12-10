import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { PairingSky } from '../brand/PairingArt';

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

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  Object.assign(mockMotion, { reduced: false, appState: 'active', listener: undefined });
  mockLoop.start.mockClear();
  mockLoop.stop.mockClear();
  root = createRoot();
});
afterEach(() => act(() => root.unmount()));

const particles = () => root.container.queryAll((node) => node.props.testID === 'sky-particle');

test('drifts subtle particles behind content while the app is active', () => {
  act(() => root.render(<PairingSky />));
  expect(particles().length).toBeGreaterThan(0);
  expect(mockLoop.start).toHaveBeenCalledTimes(1);
  for (const particle of particles()) expect(particle.props.pointerEvents).toBe('none');

  act(() => mockMotion.listener?.('background'));
  expect(mockLoop.stop).toHaveBeenCalledTimes(1);
  act(() => mockMotion.listener?.('active'));
  expect(mockLoop.start).toHaveBeenCalledTimes(2);
});

test('restarts a full particle cycle after backgrounding mid-cycle', () => {
  act(() => root.render(<PairingSky />));
  mockPhase = 0.75;
  act(() => mockMotion.listener?.('background'));
  act(() => mockMotion.listener?.('active'));
  expect(mockLoop.start.mock.results.map(({ value }) => value)).toEqual([0, 0]);
});

test('keeps the sky still and particle-free when reduce motion is on', () => {
  mockMotion.reduced = true;
  act(() => root.render(<PairingSky />));
  expect(particles()).toHaveLength(0);
  expect(mockLoop.start).not.toHaveBeenCalled();
});
