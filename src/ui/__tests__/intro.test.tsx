import { hideAsync, preventAutoHideAsync } from 'expo-splash-screen';
import { act } from 'react';
import { Animated, processColor, StyleSheet } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import { DesktopsScreen } from '../../screens/DesktopsScreen';
import { AnimatedBanner, AnimatedLogo } from '../Brand';
import { Intro } from '../Intro';
import { raccoon } from '../backdrop/raccoon';
import { DEFAULT_BACKGROUND_MOTION, setBackgroundMotion } from '../motionPreference';
import { useReducedMotion } from '../useReducedMotion';

const mockWindow = { width: 390, height: 844 };

jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), setItemAsync: jest.fn().mockResolvedValue(undefined) }));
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
    Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View',
    useWindowDimensions: () => mockWindow,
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
  jest.mocked(Animated.loop).mockReset().mockImplementation(() => ({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() }));
  jest.mocked(useReducedMotion).mockReturnValue(false);
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
});
afterEach(() => {
  act(() => root.unmount());
  setBackgroundMotion(DEFAULT_BACKGROUND_MOTION);
  mockWindow.width = 390;
  jest.useRealTimers();
});

function openIntro(language?: 'es' | 'en', fontsLoaded = true) {
  const onDone = jest.fn();
  // An omitted runtime value falls back to Spanish; typed callers supply the app's selected language.
  act(() => root.render(<Intro fontsLoaded={fontsLoaded} language={language!} onDone={onDone} />));
  return onDone;
}
const find = (type: string) => root.container.queryAll((node) => node.type === type);
const labels = () => find('Text').map((node) => node.children.join(''));
const paths = () => find('RNSVGPath').map((node) => node.props.d);
const introWordmark = () => find('View').find(({ props }) => props.accessibilityLabel === 'Osdy Code Go');
const baseWordmark = () => find('RNSVGSvgViewAndroid').find(({ props }) => props.minX === 4 && props.minY === 45);
const glyphInk = ['#7aa2f7', '#bb9af7', '#f7768e', '#7dcfff'].map(processColor);
const glitchInk = ['#ff405d', '#36f7ff'].map(processColor);
const wordmarkPaths = () => (introWordmark() ?? baseWordmark())?.queryAll(({ type }) => type === 'RNSVGPath') ?? [];
const introGlyphs = () => wordmarkPaths().filter(({ props }) => glyphInk.includes(props.fill?.payload));
const glitchGlyphs = () => wordmarkPaths().filter(({ props }) => glitchInk.includes(props.fill?.payload));
const cameoArt = raccoon(32);
const cameoPaths = () => wordmarkPaths().filter(({ props }) => props.d === cameoArt.body || props.d === cameoArt.rim);
const constellation = () => wordmarkPaths().find(({ props }) => props.testID === 'intro-go-constellation');
const expectNoGoExtras = () => {
  expect(glitchGlyphs()).toHaveLength(0);
  expect(cameoPaths()).toHaveLength(0);
  expect(constellation()).toBeUndefined();
};
const wordmarkParticles = () => introWordmark()?.queryAll(({ type, props }) =>
  type === 'RNSVGRect' && particleInk.includes(props.fill?.payload)) ?? [];
const sky = () => root.container.queryAll((node) => node.props.testID === 'intro-sky')[0];
const cometCore = () => find('View').find(({ props }) =>
  Array.isArray(props.style) && props.style[1]?.backgroundColor === '#fff');
const petals = () => sky()?.queryAll((node) => node.type === 'RNSVGPath') ?? [];
const sparks = () => sky()?.queryAll((node) => node.type === 'AnimatedView' &&
  StyleSheet.flatten(node.props.style)?.backgroundColor);
const orbs = () => sky()?.queryAll((node) => node.type === 'RNSVGSvgViewAndroid' && node.props.testID === 'intro-sky-orb');
const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
const layout = () => act(() => find('Pressable')[0].props.onLayout());
const press = () => act(() => find('Pressable')[0].props.onPress());
const particleInk = ['#bb9af7', '#7652a4', '#7dcfff', '#386b92'].map(processColor);
const particlePixels = () => find('RNSVGRect').filter(({ props }) => particleInk.includes(props.fill?.payload));
const particleColors = () => particlePixels().map(({ props }) => props.fill.payload);
const badgeButton = (language: 'es' | 'en') => find('Pressable').find(({ props }) => props.accessibilityLabel ===
  (language === 'es' ? 'Mapache: soltar huellitas y notas' : 'Raccoon: release paws and notes'));
const pressBadge = (language: 'es' | 'en') => act(() => badgeButton(language)!.props.onPress());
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

test('keeps the splash up until fonts are ready, with the existing deadline if they stall', () => {
  const onDone = openIntro('es', false);
  layout();
  advance(999);
  expect(hideAsync).not.toHaveBeenCalled();
  expect(labels()).not.toEqual(expect.arrayContaining(tagline));
  advance(1);
  expect(hideAsync).toHaveBeenCalledTimes(1);
  expect(onDone).not.toHaveBeenCalled();
});

test('font readiness releases the splash immediately if layout is already ready', () => {
  const onDone = openIntro('es', false);
  layout();
  expect(hideAsync).not.toHaveBeenCalled();
  act(() => root.render(<Intro fontsLoaded language="es" onDone={onDone} />));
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
  expect(introGlyphs()).toHaveLength(10);
  expect(wordmarkParticles()).toHaveLength(0);
  expectNoGoExtras();
  expect(find('Pressable')[0].props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Tocá para empezar' });
  advance(5000);
  expect(onDone).not.toHaveBeenCalled();
});

test('the sky adds 28 twinkling lights, five glow orbs and 16 petals with only neon pink ink', () => {
  openIntro();
  expect(sparks()).toHaveLength(28);
  expect(orbs()).toHaveLength(5);
  expect(petals()).toHaveLength(16);
  for (const { props } of petals()) {
    expect(props.d).toBe('M9 3C11 -1 17 1 17 6c0 6-8 11-15 11 0-6 1-14 5-15l2 1Z');
    expect(props.fill.payload).toBe(processColor('#f7768e'));
    expect(props.stroke.payload).toBe(processColor('#f7768e'));
  }
  expect(Animated.loop).toHaveBeenCalled();
});

test('the sky ignores taps and keeps animating until the stage fade unmounts it', () => {
  const onDone = openIntro('en');
  layout();
  expect(sky()?.props).toMatchObject({ pointerEvents: 'none', importantForAccessibility: 'no-hide-descendants' });
  const timing = jest.mocked(Animated.timing);
  // The long cycles belong to the falling petals and the drifting orbs.
  const longCycles = timing.mock.calls.flatMap(([, config], i) => {
    if ((config.duration ?? 0) < 12000) return [];
    expect(config).toMatchObject({ useNativeDriver: true, isInteraction: false });
    return [timing.mock.results[i].value];
  });
  expect(longCycles.length).toBeGreaterThan(0);
  const loops = jest.mocked(Animated.loop);
  const skyLoops = loops.mock.calls.flatMap(([animation], i) =>
    longCycles.includes(animation) ? [loops.mock.results[i].value] : []);
  expect(skyLoops).toHaveLength(longCycles.length);
  for (const loop of skyLoops) expect(loop.start).toHaveBeenCalledTimes(1);
  pressBadge('en');
  advance(120);
  expect(particleColors()).toEqual(expect.arrayContaining(particleInk));
  expect(labels()).not.toContain('Tap to start');
  expect(onDone).not.toHaveBeenCalled();

  press();
  expect(labels()).toContain('Tap to start');
  press();
  press();
  advance(599);
  expect(sky()).toBeDefined();
  for (const loop of skyLoops) expect(loop.stop).not.toHaveBeenCalled();
  expect(onDone).not.toHaveBeenCalled();
  advance(1);
  expect(sky()).toBeUndefined();
  for (const loop of skyLoops) expect(loop.stop).toHaveBeenCalledTimes(1);
  expect(onDone).toHaveBeenCalledTimes(1);
  advance(5000);
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('the first tap composes the finale and the second fades for 600 ms before completing once', () => {
  const onDone = openIntro('en');
  layout();
  expect(find('Pressable')[0].props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Skip intro' });
  expect(introGlyphs()).toHaveLength(0);
  press();
  expect(labels()).toEqual(expect.arrayContaining([...tagline, 'Tap to start']));
  expect(introGlyphs()).toHaveLength(10);
  expect(wordmarkParticles()).toHaveLength(0);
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

test('typing and landing emit SVG paw and note pixels instead of text glyphs', () => {
  openIntro();
  layout();
  advance(409);
  expect(particlePixels()).toHaveLength(0);
  advance(1);
  expect([...new Set(particleColors())]).toEqual(['#7652a4', '#bb9af7'].map(processColor));
  advance(320);
  expect(particleColors()).toEqual(expect.arrayContaining(particleInk));
  expect(labels().join('')).not.toMatch(/[🐾♪♫]/u);
  advance(769);
  const beforeBurst = particlePixels().length;
  advance(1);
  expect(particlePixels().length).toBeGreaterThan(beforeBurst);
  advance(400); // Mount the separate Go burst at its cue before advancing past its lifetime.
  advance(1299);
  expect(particlePixels().length).toBeGreaterThan(0);
  advance(1);
  expect(particlePixels()).toHaveLength(0);
});

test('skipping while the Go constellation floats removes the extras and still completes once', () => {
  const onDone = openIntro('en');
  layout();
  advance(1850);
  advance(800);
  expect(constellation()).toBeDefined();
  expect(cameoPaths()).toHaveLength(2);
  expect(find('Pressable')[0].props.accessibilityLabel).toBe('Skip intro');
  press();
  expectNoGoExtras();
  expect(wordmarkParticles()).toHaveLength(0);
  expect(introGlyphs()).toHaveLength(10);
  expect(find('Pressable')[0].props.accessibilityLabel).toBe('Tap to start');
  expect(onDone).not.toHaveBeenCalled();

  press();
  advance(599);
  expect(onDone).not.toHaveBeenCalled();
  advance(1);
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(introWordmark()).toBeUndefined();
  advance(5000);
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('the separate badge button releases a burst without skipping or starting, including on the finale', () => {
  const onDone = openIntro('en');
  layout();
  const badge = badgeButton('en');
  expect(badge?.props).toMatchObject({ accessible: true, accessibilityRole: 'button' });
  expect(find('Pressable')[0].children).toHaveLength(0);
  pressBadge('en');
  advance(120);
  expect(particleColors()).toEqual(expect.arrayContaining(particleInk));
  expect(labels()).not.toContain('Tap to start');
  expect(onDone).not.toHaveBeenCalled();

  press();
  expect(labels()).toContain('Tap to start');
  pressBadge('en');
  advance(120);
  expect(particleColors()).toEqual(expect.arrayContaining(particleInk));
  const beforeRestart = particlePixels().length;
  pressBadge('en');
  expect(particlePixels().length).toBeLessThan(beforeRestart);
  advance(120);
  expect(particleColors()).toEqual(expect.arrayContaining(particleInk));
  advance(1800);
  expect(particlePixels()).toHaveLength(0);
  expect(onDone).not.toHaveBeenCalled();
  press();
  advance(600);
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('the heart starts a native heartbeat loop after landing and keeps it through the final frame', () => {
  openIntro();
  layout();
  const beatTiming = () => jest.mocked(Animated.timing).mock.calls.findIndex(([, config]) => config.duration === 1200);
  advance(3649);
  expect(beatTiming()).toBe(-1);
  advance(1);
  const timingIndex = beatTiming();
  expect(timingIndex).toBeGreaterThanOrEqual(0);
  expect(jest.mocked(Animated.timing).mock.calls[timingIndex][1]).toMatchObject({ useNativeDriver: true });
  const loopIndex = jest.mocked(Animated.loop).mock.calls.findIndex(([animation]) =>
    animation === jest.mocked(Animated.timing).mock.results[timingIndex].value);
  expect(loopIndex).toBeGreaterThanOrEqual(0);
  const loop = jest.mocked(Animated.loop).mock.results[loopIndex].value;
  expect(loop.start).toHaveBeenCalledTimes(1);
  advance(950);
  expect(labels()).toContain('Tocá para empezar');
  advance(2400);
  expect(loop.stop).not.toHaveBeenCalled();
  press();
  advance(600);
  expect(loop.stop).toHaveBeenCalledTimes(1);
});

test('the comet stays mounted from the first frame through the finale with a landing flash', () => {
  openIntro();
  expect(cometCore()).toBeDefined();
  layout();
  advance(1450);
  expect(cometCore()).toBeDefined();
  expect(Animated.timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ duration: 900, useNativeDriver: true }));
  advance(3150);
  expect(labels()).toContain('Tocá para empezar');
  expect(cometCore()).toBeDefined();
});

test('reduced motion shows the static finale and hint until one tap completes it immediately', () => {
  jest.mocked(useReducedMotion).mockReturnValue(true);
  const onDone = openIntro();
  expect(introGlyphs()).toHaveLength(10);
  layout();
  expect(labels()).toEqual(expect.arrayContaining([...tagline, 'Tocá para empezar']));
  expectNoGoExtras();
  advance(5000);
  expectNoGoExtras();
  expect(onDone).not.toHaveBeenCalled();
  expect(petals()).toHaveLength(16);
  expect(sparks()).toHaveLength(28);
  expect(orbs()).toHaveLength(5);
  expect(Animated.timing).not.toHaveBeenCalled();
  expect(Animated.loop).not.toHaveBeenCalled();
  pressBadge('es');
  expect(particlePixels()).toHaveLength(0);
  expect(onDone).not.toHaveBeenCalled();
  press();
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(find('Pressable')).toEqual([]);
});

test('the app motion setting off also shows the final lockup immediately without animation', () => {
  setBackgroundMotion('off');
  const onDone = openIntro();
  expect(introGlyphs()).toHaveLength(10);
  expectNoGoExtras();
  layout();
  advance(2650);
  expectNoGoExtras();
  expect(Animated.timing).not.toHaveBeenCalled();
  expect(Animated.loop).not.toHaveBeenCalled();
  expect(find('Pressable')[0].props.accessibilityLabel).toBe('Tocá para empezar');
  press();
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(introWordmark()).toBeUndefined();
});

test('the intro exposes the lockup as Osdy Code Go to assistive technology', () => {
  openIntro();
  expect(introWordmark()?.props).toMatchObject({ accessible: true, accessibilityLabel: 'Osdy Code Go' });
});

test('Osdy Code holds fully typed before Go lands with a separate burst', () => {
  openIntro();
  layout();
  advance(1449);
  expect(introGlyphs()).toHaveLength(7);
  advance(1);
  const osdyCode = introGlyphs().map(({ props }) => props.d);
  expect(osdyCode).toHaveLength(8);
  advance(399);
  expect(introGlyphs()).toHaveLength(8);
  expect(wordmarkParticles()).toHaveLength(0);
  advance(1);
  const lockup = introGlyphs().map(({ props }) => props.d);
  expect(lockup.slice(0, 8)).toEqual(osdyCode);
  expect(lockup).toHaveLength(10);
  expect(new Set(lockup.slice(8)).size).toBe(2);
  expect(wordmarkParticles().map(({ props }) => props.fill.payload)).toEqual(expect.arrayContaining(particleInk));
  advance(2750);
  expect(introGlyphs().map(({ props }) => props.d)).toEqual(lockup);
  expect(wordmarkParticles()).toHaveLength(0);
});

test('Go splits into red and cyan copies on impact and then returns to the normal glyphs', () => {
  openIntro();
  layout();
  advance(1850);
  const lockup = introGlyphs().map(({ props }) => props.d);
  expect(glitchGlyphs()).toHaveLength(0);
  advance(120);
  for (const ink of glitchInk) {
    expect(glitchGlyphs().filter(({ props }) => props.fill.payload === ink).map(({ props }) => props.d))
      .toEqual(lockup.slice(-2));
  }
  advance(250);
  expect(glitchGlyphs()).toHaveLength(0);
  expect(introGlyphs().map(({ props }) => props.d)).toEqual(lockup);
});

test('the backdrop raccoon peeks behind Go after Osdy Code is fully typed and then hides', () => {
  openIntro();
  layout();
  advance(1450);
  expect(introGlyphs()).toHaveLength(8);
  expect(cameoPaths()).toHaveLength(0);
  advance(400);
  advance(120);
  expect(cameoPaths().map(({ props }) => props.d)).toEqual([cameoArt.body, cameoArt.rim]);
  advance(999);
  expect(cameoPaths()).toHaveLength(2);
  advance(1);
  expect(cameoPaths()).toHaveLength(0);
  expect(introGlyphs()).toHaveLength(10);
});

test('the existing paws and notes form a small line network after the burst and fade away', () => {
  openIntro();
  layout();
  advance(1850);
  const burstPixels = wordmarkParticles().length;
  expect(burstPixels).toBeGreaterThan(0);
  expect(constellation()).toBeUndefined();
  advance(719);
  expect(constellation()).toBeUndefined();
  advance(81);
  const lines = constellation();
  expect(lines?.props).toMatchObject({ strokeWidth: .75 });
  expect(lines?.props.d.match(/L/g)).toHaveLength(7);
  expect(wordmarkParticles()).toHaveLength(burstPixels);
  advance(500);
  expect(constellation()).toBeUndefined();
  expect(wordmarkParticles()).toHaveLength(0);
  expect(introGlyphs()).toHaveLength(10);
});

test('the complete lockup reserves a single line inside a narrow viewport', () => {
  mockWindow.width = 280;
  jest.mocked(useReducedMotion).mockReturnValue(true);
  openIntro();
  expect(introGlyphs()).toHaveLength(10);
  expect(baseWordmark()?.props.bbWidth).toBeLessThanOrEqual(248);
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

test('a compact logo shares one loop for orbit and bob, blinks, and winks without becoming a button', () => {
  act(() => root.render(<AnimatedLogo size={40} />));
  expect(find('RNSVGSvgViewAndroid')[0].props).toMatchObject({ accessible: false, bbWidth: 40, bbHeight: 40 });
  expect(cometCore()).toBeDefined();
  expect(Animated.loop).toHaveBeenCalledTimes(1);
  expect(find('Pressable')).toHaveLength(0);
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
});

function openPairingWelcome() {
  const onPair = jest.fn();
  const onOpen = jest.fn();
  const onForget = jest.fn();
  act(() => root.render(<DesktopsScreen desktops={[]} states={new Map()} loading={false} busy={false}
    notificationsOff={false} onPair={onPair} onOpen={onOpen} onForget={onForget} />));
  return { onPair, onOpen, onForget };
}

test('the pairing badge orbits, bursts and winks without navigating', () => {
  const navigation = openPairingWelcome();
  expect(badgeButton('es')?.props).toMatchObject({ accessibilityRole: 'button' });
  expect(cometCore()).toBeDefined();
  expect(particlePixels()).toHaveLength(0);
  pressBadge('es');
  expect(paths()).toContain('M135 219 H155');
  advance(120);
  expect(particleColors()).toEqual(expect.arrayContaining(particleInk));
  act(() => badgeButton('es')!.props.onPressOut());
  expect(paths()).toContain('M135 219 H155');
  advance(649);
  expect(paths()).toContain('M135 219 H155');
  advance(1);
  expect(paths()).not.toContain('M135 219 H155');
  advance(4080);
  expect(paths()).toContain('M135 213 H155 M228 213 H248');
  advance(150);
  expect(paths()).not.toContain('M135 213 H155 M228 213 H248');
  advance(4300);
  expect(paths()).toContain('M135 219 H155');
  expect(particlePixels()).toHaveLength(0);
  expect(cometCore()).toBeDefined();
  expect(labels()).toContain('Del escritorio al teléfono');
  for (const callback of Object.values(navigation)) expect(callback).not.toHaveBeenCalled();
});

const pairingCursor = () => find('AnimatedView').find((node) => node.queryAll(({ type, props }) =>
  type === 'RNSVGRect' && props.width === 98 && props.height === 17.45).length);

const banner = () => find('View').find(({ props }) => props.testID === 'animated-banner');
const bannerGlyphs = () => banner()?.queryAll(({ type }) => type === 'RNSVGPath').length;

test('AnimatedBanner keeps the default eight-glyph Osdy Code wordmark', () => {
  act(() => root.render(<AnimatedBanner width={240} />));
  advance(1200);
  expect(banner()?.props.accessibilityLabel).toBe('Osdy Code');
  expect(bannerGlyphs()).toBe(8);
  const svg = banner()?.queryAll(({ type }) => type === 'RNSVGSvgViewAndroid')[0];
  expect(svg?.props).toMatchObject({ bbWidth: 240, vbWidth: 1130 });
});

test('the pairing banner types once, then holds the complete glyphs with a blinking cursor', () => {
  openPairingWelcome();
  expect(banner()?.props.accessibilityLabel).toBe('Osdy Code');
  expect(bannerGlyphs()).toBe(0);
  advance(110);
  expect(bannerGlyphs()).toBe(1);
  advance(1000);
  expect(bannerGlyphs()).toBe(8);
  const timing = jest.mocked(Animated.timing);
  const index = timing.mock.calls.findIndex(([, config]) => config.duration === 1060);
  expect(index).toBeGreaterThanOrEqual(0);
  const phase = timing.mock.calls[index][0] as Animated.Value;
  expect(timing.mock.calls[index][1]).toMatchObject({ useNativeDriver: true, isInteraction: false });
  expect(Animated.loop).toHaveBeenCalledWith(timing.mock.results[index].value);
  const opacity = pairingCursor()?.props.style.opacity;
  expect(opacity.__getValue()).toBe(1);
  act(() => phase.setValue(.5));
  expect(opacity.__getValue()).toBe(0);
  advance(11000);
  expect(bannerGlyphs()).toBe(8);
});

test('the pairing badge and cursor stay static with reduced motion', () => {
  jest.mocked(useReducedMotion).mockReturnValue(true);
  openPairingWelcome();
  expect(badgeButton('es')).toBeDefined();
  pressBadge('es');
  act(() => badgeButton('es')!.props.onPressOut());
  advance(120);
  expect(particlePixels()).toHaveLength(0);
  expect(cometCore()).toBeUndefined();
  expect(paths()).not.toContain('M135 219 H155');
  expect(bannerGlyphs()).toBe(8);
  expect(pairingCursor()?.props.style.opacity).toBe(1);
  expect(Animated.loop).not.toHaveBeenCalled();
});

test('the raccoon winks when the badge is released, without starting the app', () => {
  const onDone = openIntro('es');
  layout();
  press();
  advance(1000);
  expect(paths()).not.toContain('M135 219 H155');
  act(() => badgeButton('es')!.props.onPressOut());
  expect(paths()).toContain('M135 219 H155');
  advance(650);
  expect(paths()).not.toContain('M135 219 H155');
  expect(onDone).not.toHaveBeenCalled();
});
