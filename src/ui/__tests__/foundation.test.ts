import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, useWindowDimensions } from 'react-native';
import { styles } from '../../screens/styles';
import { Backdrop } from '../Backdrop';
import { Badge, Wordmark } from '../Brand';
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
    AppState: { currentState: 'active', addEventListener: jest.fn() },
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
  expect(styles.code.fontFamily).toBe('monospace');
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

test('the decorative backdrop uses the artboard gradient and scales the skyline to the window', () => {
  jest.mocked(useRef).mockImplementation((current) => ({ current }));
  jest.mocked(useState).mockReturnValue([true, jest.fn()]);
  for (const width of [390, 880]) {
    jest.mocked(useWindowDimensions).mockReturnValue({ width, height: 850, scale: 1, fontScale: 1 });
    const backdrop = Backdrop();
    expect(backdrop.props).toMatchObject({ accessible: false, pointerEvents: 'none' });
    expect(backdrop.props.style[1].backgroundImage).toBe(
      'linear-gradient(180deg, #0c0a22 0%, #1a1240 38%, #2a1a52 64%, #45206a 86%, #6a2a78 100%)',
    );
    const skyline = backdrop.props.children.find((child: { key?: string }) => child.key === 'skyline');
    const lastBuilding = skyline.props.children.flat().at(-1);
    expect(lastBuilding.props.style[1]).toMatchObject({ left: 142 * (width / 156), width: 14 * (width / 156) });
    expect(lastBuilding.props.style[1].left + lastBuilding.props.style[1].width).toBeCloseTo(width);
  }
  expect(Glass({}).props.style[0]).toEqual({
    backgroundColor: 'rgba(21, 17, 43, 0.90)', borderColor: 'rgba(192, 202, 245, 0.09)', borderRadius: 16, borderWidth: 0.5,
  });
});

function renderBackdrop(language?: 'es' | 'en', reduced = true) {
  jest.mocked(useWindowDimensions).mockReturnValue({ width: 390, height: 850, scale: 1, fontScale: 1 });
  jest.mocked(useState).mockReturnValue([reduced, jest.fn()]);
  jest.mocked(useRef).mockImplementation((current) => ({ current }));
  const remove = jest.fn();
  jest.mocked(AppState.addEventListener).mockReturnValue({ remove });
  const backdrop = language === undefined ? Backdrop() : Backdrop({ language });
  const cleanups = jest.mocked(useEffect).mock.calls.map(([effect]) => effect());
  return { backdrop, remove, unmount: () => cleanups.forEach((cleanup) => cleanup?.()) };
}

function sceneText(node: unknown): string[] {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(sceneText);
  if (node && typeof node === 'object' && 'props' in node) {
    return sceneText((node.props as { children?: unknown }).children);
  }
  return [];
}

test('the backdrop poses a static frame when motion is reduced', () => {
  const { unmount } = renderBackdrop();
  expect(Animated.loop).not.toHaveBeenCalled();
  expect(Animated.timing).not.toHaveBeenCalled();
  unmount();
});

test('the backdrop starts only while active, stops all loops in background, and resumes', () => {
  AppState.currentState = 'background';
  const start = jest.fn();
  const stop = jest.fn();
  jest.mocked(Animated.loop).mockReturnValue({ start, stop, reset: jest.fn() });
  const { remove, unmount } = renderBackdrop(undefined, false);
  try {
    expect(start).not.toHaveBeenCalled();
    expect(AppState.addEventListener).toHaveBeenCalledTimes(1);
    const [event, change] = jest.mocked(AppState.addEventListener).mock.calls[0];
    expect(event).toBe('change');
    change('active');
    const count = start.mock.calls.length;
    expect(count).toBeGreaterThan(0);
    for (const [, config] of jest.mocked(Animated.timing).mock.calls) {
      expect(config).toMatchObject({ useNativeDriver: true, isInteraction: false });
    }
    change('background');
    expect(stop).toHaveBeenCalledTimes(count);
    change('active');
    expect(start).toHaveBeenCalledTimes(2 * count);
    unmount();
    expect(stop).toHaveBeenCalledTimes(2 * count);
    expect(remove).toHaveBeenCalledTimes(1);
  } finally {
    AppState.currentState = 'active';
  }
});

test.each([
  [undefined, 'Te damos la bienvenida a Osdy Code Desktop.', 'Ya está todo listo.', 'Conocimiento de Senior, Corazón de Junior'],
  ['en', 'Welcome to Osdy Code Desktop.', "You're ready.", 'Senior knowledge, Junior heart'],
] as const)('decorative welcome signs use %s copy (default Spanish)', (language, welcome, ready, tagline) => {
  const { backdrop, unmount } = renderBackdrop(language);
  expect(backdrop.props).toMatchObject({ accessible: false, accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants', pointerEvents: 'none' });
  expect(sceneText(backdrop)).toEqual([welcome, ready, 'Osdy Code:', tagline]);
  unmount();
});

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

test('the mascot and wordmark expose the brand without reading the cursor aloud', () => {
  jest.mocked(useState).mockReturnValue([true, jest.fn()]);
  expect(Badge({ size: 24 }).props).toMatchObject({ accessible: false, source: expect.anything(),
    style: expect.arrayContaining([expect.objectContaining({ width: 24, height: 24 })]),
  });
  const wordmark = Wordmark({});
  expect(wordmark.props.accessibilityLabel).toBe('Osdy Code');
  expect(wordmark.props.children.at(-1).props).toMatchObject({ accessible: false, children: '_' });
});
