import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, useWindowDimensions } from 'react-native';
import { styles } from '../../screens/styles';
import { Backdrop } from '../Backdrop';
import { Wordmark } from '../Brand';
import { Button, IconButton } from '../Button';
import { Chip } from '../Chip';
import { Glass } from '../Glass';
import { Spinner } from '../Spinner';
import { useReducedMotion } from '../useReducedMotion';
import { useWideLayout } from '../useWideLayout';

jest.mock('react', () => ({ ...jest.requireActual('react'), useEffect: jest.fn(), useRef: jest.fn(), useState: jest.fn() }));
jest.mock('react-native', () => {
  const interpolation = { interpolate: jest.fn() };
  interpolation.interpolate.mockReturnValue(interpolation);
  return {
    AccessibilityInfo: { addEventListener: jest.fn(), isReduceMotionEnabled: jest.fn() },
    Animated: {
      Value: jest.fn(() => ({ setValue: jest.fn(), interpolate: interpolation.interpolate })),
      View: 'AnimatedView', Text: 'AnimatedText', loop: jest.fn(), sequence: jest.fn(), delay: jest.fn(), timing: jest.fn(),
    },
    Easing: { linear: jest.fn() },
    Platform: { OS: 'android' },
    Image: 'Image', Pressable: 'Pressable', Text: 'Text', View: 'View',
    StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 0.5 },
    useWindowDimensions: jest.fn(),
  };
});

beforeEach(() => jest.clearAllMocks());

test('shared screen styles expose the sky and put reading content on a pane', () => {
  expect(styles.app.backgroundColor).toBe('transparent');
  expect(styles.content.backgroundColor).toBe('rgba(21, 17, 43, 0.90)');
  expect(styles.row).toMatchObject({ backgroundColor: '#241f3d', borderRadius: 12 });
  expect(styles.input).toMatchObject({ backgroundColor: '#18142f', borderColor: '#373054', borderRadius: 12, minHeight: 44 });
  expect(styles.notice).toMatchObject({ color: '#e5c07b', backgroundColor: '#18142f' });
  expect(styles.error).toMatchObject({ color: '#e06c75', backgroundColor: '#18142f' });
  expect(styles.disclosure.color).toBe('#bb9af7');
  expect(styles.code.fontFamily).toBe('JetBrainsMono_400Regular');
});

test('muted text on glass stays AA even over a white scene pixel', () => {
  const rgba = /^rgba\((\d+), (\d+), (\d+), (0\.\d+)\)$/.exec(Glass({}).props.style[0].backgroundColor);
  expect(rgba).not.toBeNull();
  const [r, g, b, opacity] = rgba!.slice(1).map(Number);
  const backing = [r, g, b].map((channel) => channel * opacity + 255 * (1 - opacity));
  const ink = styles.code.color.slice(1).match(/../g)!.map((channel) => parseInt(channel, 16));
  const luminance = (rgb: number[]) => rgb.map((value) => value / 255).reduce((sum, value, index) =>
    sum + [0.2126, 0.7152, 0.0722][index] * (value <= 0.04045
      ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4), 0);
  expect((luminance(ink) + 0.05) / (luminance(backing) + 0.05)).toBeGreaterThanOrEqual(4.5);
});

test('a window switches to wide layout at exactly 600 dp, irrespective of height', () => {
  jest.mocked(useWindowDimensions).mockReturnValue({ width: 599, height: 400, scale: 1, fontScale: 1 });
  expect(useWideLayout()).toBe(false);
  jest.mocked(useWindowDimensions).mockReturnValue({ width: 600, height: 900, scale: 1, fontScale: 1 });
  expect(useWideLayout()).toBe(true);
});

test('motion is static until the OS preference is known, then tracks preference changes', async () => {
  const setReducedMotion = jest.fn();
  jest.mocked(useState).mockReturnValue([true, setReducedMotion]);
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  const remove = jest.fn();
  jest.mocked(AccessibilityInfo.addEventListener).mockReturnValue({ remove });

  expect(useReducedMotion()).toBe(true);
  expect(useState).toHaveBeenCalledWith(true);
  const cleanup = jest.mocked(useEffect).mock.calls[0][0]();
  await Promise.resolve();
  expect(setReducedMotion).toHaveBeenCalledWith(false);
  const [event, change] = jest.mocked(AccessibilityInfo.addEventListener).mock.calls[0];
  expect(event).toBe('reduceMotionChanged');
  change(true);
  expect(setReducedMotion).toHaveBeenLastCalledWith(true);
  cleanup?.();
  expect(remove).toHaveBeenCalledTimes(1);
});

test('buttons use 44 dp targets, a disabled state, and a named round icon control', () => {
  const onPress = jest.fn();
  const button = Button({ title: 'Allow', onPress, variant: 'primary', disabled: true });
  expect(button.props).toMatchObject({ accessibilityRole: 'button', accessibilityState: { disabled: true }, disabled: true });
  expect(button.props.style({ pressed: false })).toEqual(expect.arrayContaining([
    expect.objectContaining({ minWidth: 44, minHeight: 44 }),
    expect.objectContaining({ backgroundColor: '#bb9af7' }),
  ]));
  const icon = IconButton({ title: 'Stop', onPress, variant: 'stop', icon: () => '■' });
  expect(icon.props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Stop', onPress });
  expect(icon.props.style({ pressed: false })).toEqual(expect.arrayContaining([
    expect.objectContaining({ width: 44, height: 44, borderRadius: 999 }),
  ]));
});

test.each(['need', 'work', 'sub', 'jobs', 'ok', 'idle', 'danger'] as const)('chip %s pairs a dot with visible status text', (tone) => {
  const chip = Chip({ tone, label: 'Agent status' });
  const [dot, label] = chip.props.children;
  expect(dot.props).toMatchObject({ accessible: false, style: expect.arrayContaining([
    expect.objectContaining({ backgroundColor: expect.any(String) }),
  ]) });
  expect(label.props.children).toBe('Agent status');
});

test('the decorative backdrop uses the canvas base and bottom violet glow without scene text', () => {
  jest.mocked(useRef).mockImplementation((current) => ({ current }));
  jest.mocked(useState).mockReturnValue([true, jest.fn()]);
  jest.mocked(useWindowDimensions).mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 });
  const backdrop = Backdrop();
  expect(backdrop.props).toMatchObject({
    accessible: false, accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants', pointerEvents: 'none',
  });
  expect(backdrop.props.style[1]).toEqual({ backgroundColor: '#15112b' });
  const [defs] = backdrop.props.children.props.children;
  expect(defs.props.children.props).toMatchObject({ cx: '50%', cy: '115%', rx: '120%', ry: '55%' });
  expect(sceneText(backdrop)).toEqual([]);
});

test('glass panes retain their border and fill above the backdrop', () => {
  expect(Glass({}).props.style[0]).toEqual({
    backgroundColor: 'rgba(21, 17, 43, 0.90)', borderColor: 'rgba(192, 202, 245, 0.09)', borderRadius: 16, borderWidth: 0.5,
  });
});

function sceneText(node: unknown): string[] {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(sceneText);
  if (node && typeof node === 'object' && 'props' in node) {
    return sceneText((node.props as { children?: unknown }).children);
  }
  return [];
}

test.each([Wordmark, Spinner])('%p only starts its animation when reduced motion is off', (Component) => {
  const start = jest.fn();
  const stop = jest.fn();
  jest.mocked(Animated.loop).mockReturnValue({ start, stop, reset: jest.fn() });
  jest.mocked(useRef).mockImplementation((current) => ({ current }));
  const setReducedMotion = jest.fn();
  jest.mocked(useState).mockReturnValue([true, setReducedMotion]);
  Component({});
  jest.mocked(useEffect).mock.calls[1][0]();
  expect(Animated.loop).not.toHaveBeenCalled();

  jest.mocked(useState).mockReturnValue([false, setReducedMotion]);
  Component({});
  const cleanup = jest.mocked(useEffect).mock.calls[3][0]();
  expect(start).toHaveBeenCalledTimes(1);
  cleanup?.();
  expect(stop).toHaveBeenCalledTimes(1);
});

test('the wordmark exposes the brand without reading the cursor aloud', () => {
  jest.mocked(useState).mockReturnValue([true, jest.fn()]);
  const wordmark = Wordmark({});
  expect(wordmark.props.accessibilityLabel).toBe('Osdy Code');
  expect(wordmark.props.children.at(-1).props).toMatchObject({ accessible: false, children: '_' });
});
