import { act } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import { Backdrop } from '../Backdrop';
import { PairingSky } from '../brand/PairingArt';
import { colors } from '../theme';

jest.mock('react-native', () => ({
  Animated: { View: 'AnimatedView', Value: class {} },
  StyleSheet: { create: (styles: unknown) => styles,
    absoluteFill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
    flatten: (styles: object[]) => Object.assign({}, ...styles) },
  View: 'View',
}));
jest.mock('../useReducedMotion', () => ({ useReducedMotion: () => true }));

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  root = createRoot();
});
afterEach(() => act(() => root.unmount()));

const find = (type: string) => root.container.queryAll((node) => node.type === type);

test.each([
  ['Backdrop', <Backdrop key="Backdrop" />, 'View'],
  ['PairingSky', <PairingSky key="PairingSky" breathing />, 'AnimatedView'],
] as const)('%s fills the Fold after starting on the cover screen', (name, background, container) => {
  act(() => root.render(background));
  const frame = find(container)[0];
  expect(frame.props.pointerEvents).toBe('none');
  expect(StyleSheet.flatten(frame.props.style)).toMatchObject(StyleSheet.absoluteFill);
  if (name === 'Backdrop') {
    expect(StyleSheet.flatten(frame.props.style).backgroundColor).toBe(colors.bg);
  }
  // Reduced motion: the global backdrop keeps its glow without drifting motes.
  expect(root.container.queryAll((node) => node.props.testID === 'sky-particle')).toHaveLength(0);

  for (const layout of [{ width: 344, height: 882 }, { width: 673, height: 841 }]) {
    // Simulate the native layout events from the cover and inner viewport.
    act(() => frame.props.onLayout?.({ nativeEvent: { layout: { x: 0, y: 0, ...layout } } }));
    expect(find('Svg')).toHaveLength(1);
    expect(find('Svg')[0].props).toMatchObject(layout);
  }
});
