import { hideAsync, preventAutoHideAsync } from 'expo-splash-screen';
import { act } from 'react';
import { Animated, processColor, StyleSheet } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import { feedback, playIntroMusic } from '../../feedback';
import { DesktopsScreen } from '../../screens/DesktopsScreen';
import { AnimatedBanner, AnimatedLogo } from '../Brand';
import { Intro } from '../Intro';
import { raccoon } from '../backdrop/raccoon';
import { DEFAULT_INTRO, setIntroPreference } from '../introPreference';
import { DEFAULT_BACKGROUND_MOTION, setBackgroundMotion } from '../motionPreference';
import { useReducedMotion } from '../useReducedMotion';

const mockWindow = { width: 390, height: 844 };
const stopMusic = jest.fn();

jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), setItemAsync: jest.fn().mockResolvedValue(undefined) }));
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn().mockResolvedValue(true),
  hideAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.unmock('react-native-svg');
jest.mock('../useReducedMotion', () => ({ useReducedMotion: jest.fn() }));
jest.mock('../../feedback', () => ({ feedback: jest.fn(), playIntroMusic: jest.fn() }));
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
  jest.mocked(feedback).mockClear();
  stopMusic.mockClear();
  jest.mocked(playIntroMusic).mockReset().mockReturnValue(stopMusic);
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
});
afterEach(() => {
  act(() => root.unmount());
  setBackgroundMotion(DEFAULT_BACKGROUND_MOTION);
  setIntroPreference(DEFAULT_INTRO);
  mockWindow.width = 390;
  mockWindow.height = 844;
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
// The Pulso lockup (design/go-rojo/03-pulso.html) frames Osdy Code Go_ in one 1453 x 229 viewBox from y 45. Its ink runs
// from the first O (14 + 8.035156) to the Go underscore's end (1347 + 52 = 1399); minX leaves equal margins around it.
const lockupMinX = (22.035156 + 1399 - 1453) / 2;
const isLockupX = (x: number) => Math.abs(x - lockupMinX) < 1e-6;
const lockupSvgs = () => find('RNSVGSvgViewAndroid').filter(({ props }) =>
  isLockupX(props.minX) && props.minY === 45 && props.vbWidth === 1453 && props.vbHeight === 229);
const baseWordmark = () => lockupSvgs()[0];
// The intro lockup is the only svg in its wordmark whose frame starts at y 45; banners keep the one-line frame.
const lockupSvg = () => introWordmark()?.queryAll(({ type, props }) =>
  type === 'RNSVGSvgViewAndroid' && props.minY === 45)[0] ?? baseWordmark();
// Intro only: Osdy Code on line one, Go 1.5x larger on line two with a 104-wide underscore (twice the banners' 52).
// Line one's ink runs from the first O (14 + 8.035156) to the last e (906.14 + 105.839844).
const codeInk = [22.035156, 906.14 + 105.839844];
// Go's ink, in its own units, from the G (1068 + 8) to the long underscore's end (1347 + 104).
const goInk = [1076, 1451];
// The group that places and scales Go: [scale, 0, 0, scale, x, y] in lockup units.
const introGoMatrix = () => (introGlyphs()[8]?.parent?.parent?.props.matrix ?? []) as number[];
const amber = processColor('#e0af68');
const cyan = processColor('#74cbfd');
const glyphInk = ['#7aa2f7', '#bb9af7', '#e0af68'].map(processColor);
const wordmarkPaths = () => lockupSvg()?.queryAll(({ type }) => type === 'RNSVGPath') ?? [];
const introGlyphs = () => wordmarkPaths().filter(({ props }) => glyphInk.includes(props.fill?.payload));
const goTraces = () => wordmarkPaths().filter(({ props }) => props.stroke?.payload === cyan);
const pulseSlices = () => (introWordmark() ?? root.container).queryAll(({ type, props }) =>
  type === 'RNSVGSvgViewAndroid' && props.minX === 1068 && props.vbHeight < 229);
const signals = () => (introWordmark() ?? root.container).queryAll(({ type, props }) =>
  type === 'RNSVGCircle' && props.fill?.payload === cyan);
const cameoArt = raccoon(32);
const cameoPaths = () => wordmarkPaths().filter(({ props }) => props.d === cameoArt.body || props.d === cameoArt.rim);
const goShards = () => root.container.queryAll(({ type, props }) =>
  typeof type === 'string' && props.testID === 'intro-go-shard');
const expectNoGoExtras = () => {
  expect(goTraces()).toHaveLength(0);
  expect(pulseSlices()).toHaveLength(0);
  expect(signals()).toHaveLength(0);
  expect(goShards()).toHaveLength(0);
  expect(cameoPaths()).toHaveLength(0);
};
// The amber underscore is the only Rect of its size inside a lockup.
const lockupCursors = (scope = introWordmark()) => scope?.queryAll(({ type, props }) =>
  type === 'RNSVGRect' && props.width === 98 && props.height === 17.45) ?? [];
// After Go settles, every lockup holds a shorter amber underscore after the o, inside the lockup viewBox.
const goCursors = (scope = introWordmark()) => scope?.queryAll(({ type, props }) =>
  type === 'RNSVGRect' && props.x === 1347) ?? [];
const goCursorFrame = (scope = introWordmark()) => {
  let node = goCursors(scope)[0]?.parent;
  while (node && node.type !== 'AnimatedView') node = node.parent;
  return node;
};
// The blink is the shared cursor phase interpolation; a steady underscore has a plain opacity of 1.
const goCursorOpacity = (scope = introWordmark()) => StyleSheet.flatten(goCursorFrame(scope)?.props.style)?.opacity;
const goCursorBlinks = (scope = introWordmark()) => typeof goCursorOpacity(scope) === 'object';
const expectIntroGoCursor = () => {
  const cursors = goCursors();
  expect(cursors).toHaveLength(1);
  expect(cursors[0].props).toMatchObject({ x: 1347, y: 224.7, width: 104, height: 17.45 });
  expect(cursors[0].props.fill.payload).toBe(amber);
  const lockup = lockupSvg()!;
  const scale = lockup.props.bbWidth / lockup.props.vbWidth;
  const [s, , , , x, y] = introGoMatrix();
  expect(s).toBe(1.5);
  const frame = StyleSheet.flatten(goCursorFrame()!.parent!.props.style);
  expect(frame.position).toBe('absolute');
  expect(frame.left).toBeCloseTo((x + s * 1347 - lockup.props.minX) * scale, 6);
  expect(frame.top).toBeCloseTo((y + s * 224.7 - 45) * scale, 6);
  let svg = cursors[0].parent;
  while (svg && svg.type !== 'RNSVGSvgViewAndroid') svg = svg.parent;
  expect(svg!.props.bbWidth).toBeCloseTo(104 * s * scale, 6);
  expect(lockupCursors()).toHaveLength(0);
};
const expectGoCursor = (scope = introWordmark()) => {
  if (scope?.props.testID !== 'animated-banner') return expectIntroGoCursor();
  const cursors = goCursors(scope);
  expect(cursors).toHaveLength(1);
  expect(cursors[0].props).toMatchObject({ x: 1347, y: 224.7, width: 52, height: 17.45 });
  expect(cursors[0].props.fill.payload).toBe(amber);
  expect(cursors[0].props.x + cursors[0].props.width).toBeLessThanOrEqual(lockupMinX + 1453);
  const lockup = scope!.queryAll(({ type, props }) => type === 'RNSVGSvgViewAndroid' && isLockupX(props.minX))[0];
  const scale = lockup.props.bbWidth / 1453;
  expect(StyleSheet.flatten(goCursorFrame(scope)!.parent!.props.style)).toMatchObject({
    position: 'absolute', left: (1347 - lockupMinX) * scale, top: (224.7 - 45) * scale,
  });
  expect(lockupCursors(scope)).toHaveLength(0);
};
const fg = processColor('#c0caf5');
const taglineInks = () => [...find('Text'), ...find('AnimatedText')].filter(({ children }) => {
  const text = children.join('');
  return tagline.includes(text) || (text.length === 1 && [...tagline.join(''), '\u00a0'].includes(text));
}).map(({ props }) => processColor(StyleSheet.flatten(props.style).color));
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

test('the intro holds the Spanish finale after 3 seconds until tapped', () => {
  const onDone = openIntro();
  layout();
  advance(2999);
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

test('Voltaje lights the sky on the guitar bends and kicks the sparks out on drum hits only during playback', () => {
  openIntro();
  const clock = () => jest.mocked(Animated.timing).mock.calls.find(([, config]) => config.toValue === 3000);
  expect(clock()).toBeUndefined();
  layout();
  const playback = clock();
  expect(playback?.[1]).toMatchObject({ duration: 3000, useNativeDriver: true, isInteraction: false });
  const orb = sky()!.queryAll((node) => node.props.testID === 'intro-sky-orb')[0].parent!;
  const spark = sky()!.queryAll((node) => node.props.testID === 'intro-sky-spark')[0];
  const glow = () => StyleSheet.flatten(orb.props.style).opacity;
  const size = () => StyleSheet.flatten(spark.props.style).transform[0].scale;
  const sample = (ms: number, value: { __getValue(): number }) => {
    (playback![0] as Animated.Value).setValue(ms);
    return value.__getValue();
  };
  for (const hit of [596, 1745, 2400]) expect(sample(hit, glow())).toBeGreaterThan(sample(hit - 60, glow()));
  for (const hit of [300, 900, 1500, 2100, 2400]) expect(sample(hit, size())).toBeGreaterThan(sample(hit - 60, size()));
  press();
  expect(glow()).toBe(.15);
  expect(StyleSheet.flatten(spark.props.style).transform).toBeUndefined();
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
  advance(149);
  expect(particlePixels()).toHaveLength(0);
  advance(1);
  expect([...new Set(particleColors())]).toEqual(['#7652a4', '#bb9af7'].map(processColor));
  advance(200);
  expect(particleColors()).toEqual(expect.arrayContaining(particleInk));
  expect(labels().join('')).not.toMatch(/[🐾♪♫]/u);
  advance(349);
  const beforeBurst = particlePixels().length;
  advance(1);
  expect(particlePixels().length).toBeGreaterThan(beforeBurst);
  advance(400); // Mount the separate Go burst at its cue before advancing past its lifetime.
  advance(1299);
  expect(particlePixels().length).toBeGreaterThan(0);
  advance(1);
  expect(particlePixels()).toHaveLength(0);
});

test('skipping while the Go trace draws removes the extras and still completes once', () => {
  const onDone = openIntro('en');
  layout();
  advance(800);
  advance(400);
  expect(goTraces().length).toBeGreaterThan(0);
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
  advance(2849);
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
  advance(150);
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
  advance(650);
  expect(cometCore()).toBeDefined();
  expect(Animated.timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ duration: 900, useNativeDriver: true }));
  advance(2350);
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

// design/go-rojo/03-pulso.html, in intro time: the underscore charges at 800, the trace hands off at 920,
// draws G from 1010, the glitch pulses from 1980 for 420 ms and Go settles amber at 2400.
const gContour = 'M76 4 C34 4 8 -20 8 -57 C8 -104 43 -142 93 -142 C117 -142 137 -135 147 -122 L123 -101 C116 -109 106 -114 92 -114 C63 -114 43 -90 43 -61 C43 -39 57 -25 80 -25 C91 -25 100 -27 108 -31 L113 -54 H83 L88 -80 H149 L136 -13 C118 -2 98 4 76 4 Z';
const glyphOrigin = (path: { parent: { props: { matrix?: number[] } } | null }) => path.parent?.props.matrix?.slice(4);

test('S1: Osdy Code stays typed while the amber underscore becomes a cyan trace that draws Go at full size', () => {
  openIntro();
  layout();
  advance(649);
  expect(introGlyphs()).toHaveLength(7);
  advance(1);
  const osdyCode = introGlyphs().map(({ props }) => props.d);
  expect(osdyCode).toHaveLength(8);
  advance(150);
  advance(119);
  expect(introGlyphs().map(({ props }) => props.d)).toEqual(osdyCode);
  expect(goTraces()).toHaveLength(0);
  expect(lockupCursors().length).toBeGreaterThan(0);
  advance(1);
  // The handoff and the three Go contours mount undrawn; a cyan signal runs ahead of the trace.
  expect(goTraces()).toHaveLength(4);
  for (const { props } of goTraces()) expect(props.strokeDashoffset).toBeGreaterThan(0);
  expect(signals()).toHaveLength(1);
  advance(100);
  expect(lockupCursors()).toHaveLength(0);
  expect(introGlyphs().map(({ props }) => props.d)).toEqual(osdyCode);
  const g = goTraces().find(({ props }) => props.d === gContour);
  expect(g?.props).toMatchObject({ strokeWidth: 5.75 });
  expect(glyphOrigin(g!)).toEqual([1068, 210]);
  expect(glyphOrigin(introGlyphs()[0])).toEqual([14, 210]);
  advance(959);
  expect(introGlyphs().map(({ props }) => props.d)).toEqual(osdyCode);
  expect(goTraces()).toHaveLength(4);
  expect(wordmarkParticles()).toHaveLength(0);
  advance(1);
  expect(goTraces()).toHaveLength(0);
});

test('S1: Go glitches in horizontal slices with abrupt opposing offsets for 420 ms, then settles amber', () => {
  openIntro();
  layout();
  advance(800);
  advance(1179);
  const osdyCode = introGlyphs().map(({ props }) => props.d);
  expect(osdyCode).toHaveLength(8);
  expect(pulseSlices()).toHaveLength(0);
  advance(1);
  expect(goTraces()).toHaveLength(0);
  expect(introGlyphs().map(({ props }) => props.d)).toEqual(osdyCode);
  const bands = () => pulseSlices().map((slice) => ({
    y: slice.props.minY, height: slice.props.vbHeight, ink: slice.queryAll(({ type }) => type === 'RNSVGPath')[0].props.fill.payload,
    shift: Math.round(StyleSheet.flatten(slice.parent?.props.style).transform[0].translateX / slice.props.bbWidth * 280 * 100) / 100,
  }));
  expect(bands().map(({ y, height, ink }) => ({ y, height, ink }))).toEqual([
    { y: 68, height: 42, ink: cyan }, { y: 110, height: 48, ink: processColor('#bb9af7') }, { y: 158, height: 56, ink: cyan },
  ]);
  const steps = [[-49, 65, -54], [42, -51, 37], [-41.65, 55.25, -45.9], [26.46, -32.13, 23.31], [-23.52, 31.2, -25.92]];
  // Voltaje's kick, snare and two fill hits before the chord at 2400 ms.
  const cuts = [1980, 2022, 2100, 2238, 2313, 2400];
  for (const [i, step] of steps.entries()) {
    expect(bands().map(({ shift }) => shift)).toEqual(step);
    advance(cuts[i + 1] - cuts[i] - 1);
    expect(bands().map(({ shift }) => shift)).toEqual(step);
    advance(1);
  }
  expect(pulseSlices()).toHaveLength(0);
  const lockup = introGlyphs();
  expect(lockup.map(({ props }) => props.d).slice(0, 8)).toEqual(osdyCode);
  expect(lockup.slice(8).map(({ props }) => props.fill.payload)).toEqual([amber, amber]);
  // Go keeps its glyph art and baseline, drawn 1.5x larger on a second line below Osdy Code.
  expect(lockup.map((path) => glyphOrigin(path)?.[1])).toEqual(Array(10).fill(210));
  expect(lockup.slice(8).map(glyphOrigin)).toEqual([[1068, 210], [1224, 210]]);
  const [s, , , , , y] = introGoMatrix();
  expect(s).toBe(1.5);
  // The G's top (210 - 142) sits below line one's lowest ink, the y's descender at 210 + 47.04.
  expect(y + s * 68).toBeGreaterThan(257.04);
  advance(5000);
  expect(introGlyphs()).toHaveLength(10);
  expectNoGoExtras();
});

test('S1: Pulso has no ring, flare, shards or shake around Go', () => {
  openIntro();
  layout();
  const frame = () => introWordmark()?.queryAll(({ type }) => type === 'View' || type === 'AnimatedView')
    .map(({ props }) => StyleSheet.flatten(props.style) ?? {}) ?? [];
  let now = 0;
  for (const at of [800, 920, 1200, 1980, 2100, 2400]) {
    advance(at - now);
    now = at;
    expect(goShards()).toHaveLength(0);
    expect(introWordmark()?.queryAll(({ type }) => type === 'RNSVGRadialGradient')).toHaveLength(0);
    expect(frame().some((style) => style.borderWidth || style.borderRadius)).toBe(false);
    expect(frame().some((style) => style.transform?.some((t: object) => 'translateY' in t || 'scale' in t))).toBe(false);
  }
});

test('S1: reduced motion shows the static final lockup with amber Go, its steady underscore and no typing cursor or trace', () => {
  jest.mocked(useReducedMotion).mockReturnValue(true);
  openIntro();
  layout();
  expect(introGlyphs().slice(8).map(({ props }) => props.fill.payload)).toEqual([amber, amber]);
  expect(lockupCursors()).toHaveLength(0);
  expectGoCursor();
  expect(goCursorOpacity()).toBe(1);
  expectNoGoExtras();
  expect(Animated.timing).not.toHaveBeenCalled();
});

test('S7: the intro shows a blinking amber underscore after Go once Go settles, and keeps blinking while waiting', () => {
  const keys = () => jest.mocked(feedback).mock.calls.filter(([kind]) => kind === 'key').length;
  openIntro();
  layout();
  advance(800);
  advance(1599);
  expect(goCursors()).toHaveLength(0);
  const loops = jest.mocked(Animated.loop).mock.calls.length;
  advance(1);
  expectGoCursor();
  expect(goCursorBlinks()).toBe(true);
  expect(jest.mocked(Animated.loop).mock.calls.length).toBe(loops + 1);
  expect(jest.mocked(Animated.timing).mock.calls.at(-1)?.[1]).toMatchObject({ toValue: 1, duration: 530 });
  advance(600);
  expect(labels()).toContain('Tocá para empezar');
  expectGoCursor();
  expect(goCursorBlinks()).toBe(true);
  advance(5000);
  expectGoCursor();
  expect(goCursorBlinks()).toBe(true);
  // The blink plays no key sound and releases no paws or notes.
  expect(keys()).toBe(9);
  expect(particlePixels()).toHaveLength(0);
});

test('S7: skipping the intro blinks the Go underscore; turning motion off keeps it steady', () => {
  openIntro();
  layout();
  advance(1200);
  expect(goCursors()).toHaveLength(0);
  press();
  expectGoCursor();
  expect(goCursorBlinks()).toBe(true);
  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
  jest.mocked(Animated.loop).mockClear();
  setBackgroundMotion('off');
  openIntro();
  expectGoCursor();
  expect(goCursorOpacity()).toBe(1);
  expect(Animated.loop).not.toHaveBeenCalled();
});

test('the tagline is fg while Go stays amber, rising and composed', () => {
  openIntro();
  layout();
  advance(2460);
  expect(taglineInks()).toHaveLength([...tagline.join('')].length);
  expect(new Set(taglineInks())).toEqual(new Set([fg]));
  advance(540);
  expect(taglineInks()).toHaveLength(2);
  expect(new Set(taglineInks())).toEqual(new Set([fg]));
  expect(introGlyphs().slice(8).map(({ props }) => props.fill.payload)).toEqual([amber, amber]);
});

test('S5: the intro gives pulse feedback once when animated Go settles, never when skipped or static', () => {
  const pulseCount = () => jest.mocked(feedback).mock.calls.filter(([kind]) => kind === 'pulse').length;
  openIntro();
  layout();
  advance(800);
  advance(1599);
  expect(pulseCount()).toBe(0);
  advance(1);
  expect(pulseCount()).toBe(1);
  advance(5000);
  expect(pulseCount()).toBe(1);

  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
  jest.mocked(feedback).mockClear();
  openIntro('en');
  layout();
  advance(800);
  advance(800);
  press();
  advance(5000);
  expect(pulseCount()).toBe(0);

  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
  jest.mocked(useReducedMotion).mockReturnValue(true);
  openIntro();
  layout();
  advance(5000);
  expect(pulseCount()).toBe(0);
});

test('S5: each touch on the raccoon badge gives badge feedback once, also with reduced motion', () => {
  const touches = () => jest.mocked(feedback).mock.calls.filter(([kind]) => kind === 'badge').length;
  openIntro('en');
  layout();
  pressBadge('en');
  expect(touches()).toBe(1);
  act(() => badgeButton('en')!.props.onPressOut());
  expect(touches()).toBe(1);
  pressBadge('en');
  expect(touches()).toBe(2);
  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
  jest.mocked(feedback).mockClear();
  jest.mocked(useReducedMotion).mockReturnValue(true);
  openIntro('en');
  pressBadge('en');
  expect(touches()).toBe(1);
});

test('S5: each typed Osdy Code key gives key feedback once with its paws and notes, never for Go, skip, static or banners', () => {
  const keys = () => jest.mocked(feedback).mock.calls.filter(([kind]) => kind === 'key').length;
  openIntro();
  layout();
  let last = 0;
  for (const [i, at] of [150, 200, 250, 300, 350, 500, 550, 600, 650].entries()) {
    advance(at - last - 1);
    expect(keys()).toBe(i);
    advance(1);
    expect(keys()).toBe(i + 1);
    last = at;
  }
  advance(5000);
  expect(keys()).toBe(9);

  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
  jest.mocked(feedback).mockClear();
  openIntro('en');
  layout();
  advance(275);
  expect(keys()).toBe(3);
  press();
  advance(5000);
  expect(keys()).toBe(3);

  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
  jest.mocked(feedback).mockClear();
  act(() => root.render(<AnimatedBanner width={240} />));
  advance(5000);
  openPairingWelcome();
  advance(5000);
  expect(keys()).toBe(0);

  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
  jest.mocked(useReducedMotion).mockReturnValue(true);
  openIntro();
  layout();
  advance(5000);
  expect(keys()).toBe(0);
});

// The leftmost x of a path's ink, sampling each cubic segment (the paths use only absolute M, L, C and Z).
const pathMinX = (d: string) => {
  const tokens = d.match(/[MLCZ]|-?[\d.]+/g)!;
  let i = 0;
  let command = 'M';
  let x = 0;
  let min = Infinity;
  const next = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/[MLCZ]/.test(tokens[i])) command = tokens[i++];
    if (command === 'Z') continue;
    if (command !== 'C') {
      x = next();
      next();
      min = Math.min(min, x);
      continue;
    }
    const [a, b, , c, , end] = [x, next(), next(), next(), next(), next()];
    next();
    for (let k = 0; k <= 200; k++) {
      const u = k / 200;
      const v = 1 - u;
      min = Math.min(min, v ** 3 * a + 3 * v * v * u * b + 3 * v * u * u * c + u ** 3 * end);
    }
    x = end;
  }
  return min;
};
// Every svg's viewBox minX inside a scope; the lockup, its typing cursor and its Go underscore must agree on one frame.
const frameMinXs = (scope: NonNullable<ReturnType<typeof introWordmark>>) => scope.queryAll(({ type, props }) =>
  type === 'RNSVGSvgViewAndroid' && props.vbWidth === 1453).map(({ props }) => props.minX);

test('S6: the banner centres Osdy Code Go_ by its ink in one fixed one-line frame, at the same size, in every phase', () => {
  // Margins inside the lockup viewBox, from the first O's measured leftmost ink to the Go underscore's end.
  const marginGap = (scope: NonNullable<ReturnType<typeof introWordmark>>) => {
    const svg = scope.queryAll(({ type, props }) => type === 'RNSVGSvgViewAndroid' && props.vbWidth === 1453)[0];
    const first = svg.queryAll(({ type, props }) => type === 'RNSVGPath' && glyphInk.includes(props.fill?.payload))[0];
    const [cursor] = goCursors(scope);
    const inkLeft = glyphOrigin(first)![0] + pathMinX(first.props.d);
    const inkRight = cursor.props.x + cursor.props.width;
    expect(inkLeft).toBeCloseTo(22.035156, 3);
    expect(inkRight).toBe(1399);
    return Math.abs((inkLeft - svg.props.minX) - (svg.props.minX + 1453 - inkRight));
  };
  const underscoreLeft = (scope: ReturnType<typeof introWordmark>) => StyleSheet.flatten(goCursorFrame(scope)!.parent!.props.style).left;
  const minXs: number[] = [];
  act(() => root.render(<AnimatedBanner width={240} />));
  minXs.push(...frameMinXs(banner()!));
  advance(880);
  advance(150);
  advance(1600);
  expect(marginGap(banner()!)).toBeLessThan(.001);
  expect(underscoreLeft(banner())).toBeCloseTo((1347 - lockupMinX) * 240 / 1453, 6);
  expect(banner()!.queryAll(({ type, props }) => type === 'RNSVGSvgViewAndroid' && props.vbWidth === 1453)[0].props.bbWidth)
    .toBe(240);
  minXs.push(...frameMinXs(banner()!));

  expect(new Set(minXs)).toEqual(new Set([minXs[0]]));
  expect(minXs[0]).toBeCloseTo(lockupMinX, 6);
});

test('S6: the intro stacks Osdy Code over a larger Go_, each line centred by its ink in one fixed frame, in every phase', () => {
  const frames = new Set<string>();
  const frame = () => {
    const props = lockupSvg()!.props;
    frames.add(`${props.minX} ${props.minY} ${props.vbWidth} ${props.vbHeight}`);
    return props;
  };
  const expectCentred = () => {
    const { minX, vbWidth, vbHeight } = frame();
    const first = introGlyphs()[0];
    const left = glyphOrigin(first)![0] + pathMinX(first.props.d);
    expect(left).toBeCloseTo(codeInk[0], 3);
    expect(Math.abs((left - minX) - (minX + vbWidth - codeInk[1]))).toBeLessThan(.001);
    const [s, , , , x, y] = introGoMatrix();
    const [goLeft, goRight] = goInk.map((ink) => x + s * ink);
    expect(Math.abs((goLeft - minX) - (minX + vbWidth - goRight))).toBeLessThan(.001);
    expect(y + s * (224.7 + 17.45)).toBeLessThanOrEqual(45 + vbHeight);
    expectIntroGoCursor();
  };
  const typingCursorLeft = () => StyleSheet.flatten(lockupCursors()[0]?.parent?.parent?.parent?.parent?.props.style)?.left;
  const particleOrigins = () => find('RNSVGSvgViewAndroid').flatMap((svg) => {
    if (svg.parent?.type !== 'AnimatedView' || badgeButton('es')?.queryAll((node) => node === svg).length) return [];
    if (!svg.queryAll(({ type, props }) => type === 'RNSVGRect' && particleInk.includes(props.fill?.payload)).length) return [];
    return [StyleSheet.flatten(svg.parent.props.style).left + svg.props.bbWidth / 2];
  });
  openIntro();
  layout();
  frame();
  advance(150);
  const { minX, vbWidth } = frame();
  const scale = 358 / vbWidth;
  // The first key's typing cursor and its paws and notes share the lockup frame.
  expect(typingCursorLeft()).toBeCloseTo((181.19141 - minX) * scale, 6);
  expect(particleOrigins()[0]).toBeCloseTo((390 - 358) / 2 + (181.19141 + 49 - minX) * scale, 6);
  advance(500);
  // The last key's typing cursor still fits inside the frame.
  expect(typingCursorLeft()).toBeCloseTo((1021.97984 - minX) * scale, 6);
  expect(typingCursorLeft() + 98 * scale).toBeLessThanOrEqual(358 + 1e-6);
  advance(150);
  frame();
  advance(1600);
  expectCentred();
  advance(600);
  expectCentred();

  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
  openIntro();
  layout();
  advance(800);
  press();
  expectCentred();

  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
  jest.mocked(useReducedMotion).mockReturnValue(true);
  openIntro();
  expectCentred();
  // The intro lockup still spans 358 of the 390-wide window.
  expect(lockupSvg()?.props.bbWidth).toBe(358);
  expect(frames.size).toBe(1);
});

test('the tagline rises after the glitch with lines at 2430 and 2490 ms, the heart at 2560 ms', () => {
  openIntro();
  layout();
  const calls = jest.mocked(Animated.timing).mock.calls.map(([, config]) => config);
  const charRises = calls.filter(({ duration }) => duration === 300).map(({ delay }) => delay!);
  expect(charRises[0]).toBe(2430);
  expect(charRises[tagline[0].length]).toBe(2490);
  expect(Math.min(...charRises)).toBe(2430);
  expect(calls.filter(({ duration }) => duration === 290).map(({ delay }) => delay)).toEqual([2560]);
});

test('on a narrow viewport the intro keeps Go on its second line inside the window', () => {
  mockWindow.width = 280;
  jest.mocked(useReducedMotion).mockReturnValue(true);
  openIntro();
  expect(introGlyphs()).toHaveLength(10);
  expect(lockupSvg()?.props.bbWidth).toBeLessThanOrEqual(248);
  expectIntroGoCursor();
});

test('S3: paw and note particles rise only from the typed Osdy Code letters on line one, never from Go', () => {
  openIntro();
  layout();
  const lockup = () => lockupSvg()!.props;
  // The raccoon's own mouth burst lives inside its badge button and is not a wordmark particle.
  const origins = () => find('RNSVGSvgViewAndroid').flatMap((svg) => {
    if (svg.parent?.type !== 'AnimatedView' || badgeButton('es')?.queryAll((node) => node === svg).length) return [];
    if (!svg.queryAll(({ type, props }) => type === 'RNSVGRect' && particleInk.includes(props.fill?.payload)).length) return [];
    // Particles start inside the stage, below the 148 badge and the 18 gap.
    return [StyleSheet.flatten(svg.parent.props.style).top + svg.props.bbHeight / 2 - 148 - 18];
  });
  const ys = new Set<number>();
  let seen = 0;
  let emitted = 0;
  for (let at = 10; at <= 3000; at += 10) {
    advance(10);
    const live = origins();
    for (const y of live) ys.add(Math.round(y * 1e6) / 1e6);
    if (at > 800) expect(live.length).toBeLessThanOrEqual(seen);
    emitted = Math.max(emitted, live.length);
    seen = live.length;
  }
  expect(emitted).toBeGreaterThan(0);
  const scale = lockup().bbWidth / lockup().vbWidth;
  const [s, , , , , goY] = introGoMatrix();
  // Every particle leaves line one's typing cursor, above the G's top on line two.
  expect([...ys]).toEqual([Math.round((224.7 + 17.45 / 2 - 45) * scale * 1e6) / 1e6]);
  for (const y of ys) expect(y).toBeLessThan((goY + s * 68 - 45) * scale);
});

test('on a short viewport the stacked intro scales down so the badge, lockup, tagline and heart fit', () => {
  mockWindow.height = 480;
  jest.mocked(useReducedMotion).mockReturnValue(true);
  openIntro();
  const lockup = lockupSvg()!.props;
  expect(lockup.bbWidth).toBeLessThan(358);
  expect(lockup.bbHeight).toBeCloseTo(lockup.bbWidth * lockup.vbHeight / lockup.vbWidth, 6);
  expectIntroGoCursor();
  // The heart (44 x 40 at scale 1) gives the art scale shared by the badge and the tagline.
  const heart = find('RNSVGSvgViewAndroid').find(({ props }) => props.vbWidth === 11 && props.vbHeight === 10)!.props;
  const scale = heart.bbHeight / 40;
  // Badge, gap, lockup, finale gaps, two tagline lines, heart gap and heart, plus the stage's bottom padding.
  const stage = 148 * scale + 18 + lockup.bbHeight + 26 + 6 + 2 * 27.5 * scale + 14 + heart.bbHeight + 40;
  expect(stage).toBeLessThanOrEqual(480);
});

test('on a 640 x 360 landscape window the centred stage ends above the hint with a margin', () => {
  mockWindow.width = 640;
  mockWindow.height = 360;
  jest.mocked(useReducedMotion).mockReturnValue(true);
  openIntro('en');
  expect(labels()).toContain('Tap to start');
  const heart = find('RNSVGSvgViewAndroid').find(({ props }) => props.vbWidth === 11 && props.vbHeight === 10)!.props;
  const scale = heart.bbHeight / 40;
  // Badge (at least its 44 touch target), gaps, lockup, two tagline lines and the heart.
  const stage = Math.max(44, 148 * scale) + 18 + lockupSvg()!.props.bbHeight + 26 + 6 + 55 * scale + 14 + heart.bbHeight;
  // The overlay centres the stage above its 40 bottom padding; the 13-point hint sits 34 above the bottom.
  const bottom = (360 - 40 + stage) / 2;
  const hintTop = 360 - 34 - 13;
  expect(bottom).toBeLessThanOrEqual(hintTop - 8);
  expectIntroGoCursor();
});

test('S8: intro music starts with the animated intro and stops at 3 s, on skip, never with reduced motion', () => {
  openIntro();
  expect(playIntroMusic).not.toHaveBeenCalled();
  layout();
  expect(playIntroMusic).toHaveBeenCalledTimes(1);
  expect(playIntroMusic).toHaveBeenCalledWith('voltaje');
  advance(2999);
  expect(stopMusic).not.toHaveBeenCalled();
  advance(1);
  expect(stopMusic).toHaveBeenCalledTimes(1);
  advance(5000);
  expect(playIntroMusic).toHaveBeenCalledTimes(1);
  expect(stopMusic).toHaveBeenCalledTimes(1);

  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
  jest.mocked(playIntroMusic).mockClear();
  stopMusic.mockClear();
  openIntro('en');
  layout();
  advance(800);
  expect(stopMusic).not.toHaveBeenCalled();
  press();
  expect(stopMusic).toHaveBeenCalledTimes(1);
  advance(5000);
  expect(playIntroMusic).toHaveBeenCalledTimes(1);
  expect(stopMusic).toHaveBeenCalledTimes(1);

  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
  jest.mocked(playIntroMusic).mockClear();
  jest.mocked(useReducedMotion).mockReturnValue(true);
  const onDone = openIntro();
  layout();
  advance(5000);
  press();
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(playIntroMusic).not.toHaveBeenCalled();
});

const remount = () => {
  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
};
const keyCount = () => jest.mocked(feedback).mock.calls.filter(([kind]) => kind === 'key').length;
const pulseCount = () => jest.mocked(feedback).mock.calls.filter(([kind]) => kind === 'pulse').length;
const clockTo = (ms: number) => jest.mocked(Animated.timing).mock.calls.find(([, config]) => config.toValue === ms);
const bandShift = () => StyleSheet.flatten(pulseSlices()[0]?.parent?.props.style)?.transform[0].translateX;
// Glitch slice changes after the charge at goAt: every hold until the settle at goAt + 1600.
const expectGlitchCuts = (goAt: number, cuts: number[]) => {
  advance(goAt);
  advance(1180);
  let now = 1180;
  for (const cut of [...cuts, 1600]) {
    const shift = bandShift();
    expect(shift).toBeDefined();
    advance(cut - now - 1);
    expect(bandShift()).toBe(shift);
    advance(1);
    now = cut;
  }
  expect(pulseSlices()).toHaveLength(0);
};
const prismaSky = () => root.container.queryAll((node) => node.props.testID === 'prisma-sky')[0];
const rays = () => root.container.queryAll((node) => node.type === 'AnimatedView' && node.props.testID === 'prisma-ray');
const rayOpacity = (i: number) => StyleSheet.flatten(rays()[i].props.style).opacity;

test('S1: selector handoff keeps the current intro and plays the saved choice on the next launch', async () => {
  setIntroPreference('original');
  const onDone = openIntro();
  layout();
  expect(playIntroMusic).toHaveBeenCalledWith('original');
  const { setItemAsync } = jest.requireMock<typeof import('expo-secure-store')>('expo-secure-store');
  await act(async () => { setIntroPreference('prisma'); });
  expect(setItemAsync).toHaveBeenLastCalledWith('intro', 'prisma');
  act(() => root.render(<Intro fontsLoaded language="es" onDone={onDone} />));
  advance(2999);
  expect(prismaSky()).toBeUndefined();
  expect(sky()).toBeDefined();
  advance(1);
  expect(labels()).not.toContain('Tocá para empezar');
  expect(playIntroMusic).toHaveBeenCalledTimes(1);
  remount();
  openIntro();
  layout();
  expect(playIntroMusic).toHaveBeenCalledTimes(2);
  expect(playIntroMusic).toHaveBeenLastCalledWith('prisma');
  expect(prismaSky()).toBeDefined();
});

test('S2: Original replays the first intro: its track, 4.6 s keys, even glitch, tagline, heart and plain sky', () => {
  setIntroPreference('original');
  openIntro();
  layout();
  expect(playIntroMusic).toHaveBeenCalledWith('original');
  expect(clockTo(4600)).toBeUndefined();
  expect(clockTo(3000)).toBeUndefined();
  const spark = sky()!.queryAll((node) => node.props.testID === 'intro-sky-spark')[0];
  expect(StyleSheet.flatten(spark.props.style).transform).toBeUndefined();
  const calls = jest.mocked(Animated.timing).mock.calls.map(([, config]) => config);
  expect(calls.filter(({ duration, delay }) => duration === 350 && !delay)).toHaveLength(1);
  const rises = calls.filter(({ duration }) => duration === 500).map(({ delay }) => delay!);
  expect([rises[0], rises[1] - rises[0], rises[tagline[0].length]]).toEqual([3260, 25, 3380]);
  expect(calls.filter(({ duration }) => duration === 450).map(({ delay }) => delay)).toEqual([3500]);
  let last = 0;
  for (const [i, at] of [410, 505, 570, 640, 730, 1180, 1285, 1365, 1450].entries()) {
    advance(at - last - 1);
    expect(keyCount()).toBe(i);
    advance(1);
    last = at;
  }
  expect(keyCount()).toBe(9);
  advance(1600 - 1450);
  expectGlitchCuts(0, [1264, 1348, 1432, 1516]);
  expect(pulseCount()).toBe(1);
  advance(4599 - 3200);
  expect(stopMusic).not.toHaveBeenCalled();
  expect(labels()).not.toContain('Tocá para empezar');
  advance(1);
  expect(stopMusic).toHaveBeenCalledTimes(1);
  expect(labels()).toContain('Tocá para empezar');
});

test('S3: Voltaje stays the default with its drum-fill glitch', () => {
  openIntro();
  layout();
  expect(playIntroMusic).toHaveBeenCalledWith('voltaje');
  expect(prismaSky()).toBeUndefined();
  expectGlitchCuts(800, [1222, 1300, 1438, 1513]);
  expect(pulseCount()).toBe(1);
});

test('S4: Prisma splits a beam behind the logo into cyan, violet and amber rays that bloom on its chords', () => {
  setIntroPreference('prisma');
  const onDone = openIntro();
  expect(sky()).toBeUndefined();
  expect(prismaSky()?.props).toMatchObject({ pointerEvents: 'none', importantForAccessibility: 'no-hide-descendants' });
  expect(StyleSheet.flatten(prismaSky()!.props.style).backgroundColor).toBe('#000');
  // Before layout the first frame is dark, not the fully lit finale.
  expect(rays().map((_, i) => rayOpacity(i).__getValue())).toEqual([0, 0, 0]);
  expect(playIntroMusic).not.toHaveBeenCalled();
  // Each ray fades from its own ink at the logo.
  const rgb = (color: number) => color & 0xffffff;
  expect(rays().map((ray) => rgb(ray.queryAll(({ type }) => type === 'RNSVGLinearGradient')[0].props.gradient[1])))
    .toEqual(['#7dcfff', '#bb9af7', '#e0af68'].map((hex) => rgb(processColor(hex) as number)));
  layout();
  expect(playIntroMusic).toHaveBeenCalledWith('prisma');
  const playback = clockTo(3000);
  expect(playback?.[1]).toMatchObject({ duration: 3000, useNativeDriver: true, isInteraction: false });
  const sample = (ms: number, value: { __getValue(): number }) => {
    (playback![0] as Animated.Value).setValue(ms);
    return value.__getValue();
  };
  for (const [i, chord] of [800, 1600, 2400].entries()) {
    expect(sample(chord - 100, rayOpacity(i))).toBe(0);
    expect(sample(chord, rayOpacity(i))).toBeGreaterThan(sample(chord + 400, rayOpacity(i)));
    expect(sample(chord + 400, rayOpacity(i))).toBeGreaterThan(.5);
  }
  // The keys keep Voltaje's pace; the glitch keeps even holds on Prisma's own track.
  advance(650);
  expect(keyCount()).toBe(9);
  expectGlitchCuts(150, [1264, 1348, 1432, 1516]);
  advance(599);
  expect(stopMusic).not.toHaveBeenCalled();
  advance(1);
  expect(stopMusic).toHaveBeenCalledTimes(1);
  expect(labels()).toContain('Tocá para empezar');
  // Composed, the rays hold still.
  expect(typeof rayOpacity(0)).toBe('number');
  press();
  advance(600);
  expect(onDone).toHaveBeenCalledTimes(1);

  remount();
  stopMusic.mockClear();
  openIntro();
  layout();
  advance(1000);
  press();
  expect(stopMusic).toHaveBeenCalledTimes(1);
  expect(rays().map((_, i) => rayOpacity(i))).toEqual([.7, .7, .7]);
});

test.each([
  ['reduced motion', () => jest.mocked(useReducedMotion).mockReturnValue(true)],
  ['app motion off', () => setBackgroundMotion('off')],
])('S4: with %s Prisma shows its rays still, with no clock, loop or music', (_, disable) => {
  setIntroPreference('prisma');
  disable();
  const onDone = openIntro();
  layout();
  advance(5000);
  expect(rays().map((_, i) => rayOpacity(i))).toEqual([.7, .7, .7]);
  expect(Animated.timing).not.toHaveBeenCalled();
  expect(Animated.loop).not.toHaveBeenCalled();
  expect(playIntroMusic).not.toHaveBeenCalled();
  expect(labels()).toContain('Tocá para empezar');
  press();
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('the wordmark reveals one SVG glyph at each scheduled key except the space', () => {
  openIntro();
  layout();
  const basePathCount = paths().length;
  let glyphs = 0;
  let last = 0;
  for (const [i, at] of [150, 200, 250, 300, 350, 500, 550, 600, 650].entries()) {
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
    notificationsOff={false} onPair={onPair} onOpen={onOpen} onForget={onForget} onRename={jest.fn()} />));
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

const banner = () => find('View').find(({ props }) => props.testID === 'animated-banner');
const bannerPaths = () => banner()?.queryAll(({ type, props }) => type === 'RNSVGSvgViewAndroid' && isLockupX(props.minX))[0]
  ?.queryAll(({ type }) => type === 'RNSVGPath') ?? [];
const bannerGlyphs = () => bannerPaths().filter(({ props }) => glyphInk.includes(props.fill?.payload)).length;
const bannerTraces = () => bannerPaths().filter(({ props }) => props.stroke?.payload === cyan).length;

// Banner time: Osdy Code types by 880 ms, the underscore charges at 1030, the glitch pulses at 2210 and Go settles at 2630.
const pulses = () => jest.mocked(feedback).mock.calls.filter(([kind]) => kind === 'pulse').length;
const badgeTouches = () => jest.mocked(feedback).mock.calls.filter(([kind]) => kind === 'badge').length;

test('S2/S5: AnimatedBanner plays the same Pulso lockup and gives pulse feedback once when Go settles', () => {
  act(() => root.render(<AnimatedBanner width={240} />));
  expect(banner()?.props.accessibilityLabel).toBe('Osdy Code Go');
  const svg = banner()?.queryAll(({ type }) => type === 'RNSVGSvgViewAndroid')[0];
  expect(svg?.props).toMatchObject({ bbWidth: 240, minY: 45, vbWidth: 1453, vbHeight: 229 });
  expect(svg?.props.minX).toBeCloseTo(lockupMinX, 6);
  advance(880);
  expect(bannerGlyphs()).toBe(8);
  advance(150);
  expect(bannerTraces()).toBe(0);
  advance(120);
  expect(bannerGlyphs()).toBe(8);
  expect(bannerTraces()).toBe(4);
  advance(1060);
  const bands = () => banner()!.queryAll(({ type, props }) => type === 'RNSVGSvgViewAndroid' && props.minX === 1068);
  expect(bands()).toHaveLength(3);
  // The autonomous banner keeps its even 84 ms holds, independent of the intro's drum fill.
  const shift = () => StyleSheet.flatten(bands()[0].parent?.props.style).transform[0].translateX;
  const first = shift();
  advance(83);
  expect(shift()).toBe(first);
  advance(1);
  expect(shift()).not.toBe(first);
  advance(335);
  expect(pulses()).toBe(0);
  advance(1);
  expect(pulses()).toBe(1);
  expect(bannerGlyphs()).toBe(10);
  expect(bannerTraces()).toBe(0);
  expect(lockupCursors(banner())).toHaveLength(0);
  // S7: the underscore is part of every lockup and blinks after Go settles.
  expectGoCursor(banner());
  expect(goCursorBlinks(banner())).toBe(true);
  advance(10000);
  expectGoCursor(banner());
  expect(goCursorBlinks(banner())).toBe(true);
  expect(pulses()).toBe(1);
  expect(feedback).toHaveBeenCalledTimes(1);
  expect(bannerGlyphs()).toBe(10);
});

test('S2: the pairing banner types Osdy Code once and settles into the Pulso lockup', () => {
  openPairingWelcome();
  expect(banner()?.props.accessibilityLabel).toBe('Osdy Code Go');
  expect(bannerGlyphs()).toBe(0);
  advance(110);
  expect(bannerGlyphs()).toBe(1);
  advance(770);
  expect(bannerGlyphs()).toBe(8);
  advance(150);
  advance(1599);
  expect(bannerGlyphs()).toBe(8);
  advance(1);
  expect(bannerGlyphs()).toBe(10);
  expect(lockupCursors(banner())).toHaveLength(0);
  advance(11000);
  expect(bannerGlyphs()).toBe(10);
});

test('S3: the self-typing banner releases paws and notes from each typed Osdy Code letter, never from Go', () => {
  act(() => root.render(<AnimatedBanner width={240} />));
  const scale = 240 / 1453;
  const goInkLeft = (1068 + 8 - lockupMinX) * scale;
  const origins = () => banner()!.queryAll(({ type, props }) => type === 'RNSVGSvgViewAndroid' && props.minX === 0 &&
    props.vbWidth !== 98).filter((svg) => svg.parent?.type === 'AnimatedView' && svg.queryAll(({ type, props }) =>
    type === 'RNSVGRect' && particleInk.includes(props.fill?.payload)).length)
    .map((svg) => StyleSheet.flatten(svg.parent!.props.style).left + svg.props.bbWidth / 2);
  advance(109);
  expect(origins()).toHaveLength(0);
  advance(1);
  expect(origins()).toHaveLength(1);
  let emitted = 0;
  for (let at = 110; at < 2630; at += 10) {
    advance(10);
    const live = origins();
    for (const x of live) expect(x).toBeLessThan(goInkLeft);
    if (at >= 1030) expect(live.length).toBeLessThanOrEqual(emitted);
    emitted = live.length;
  }
  expect(origins()).toHaveLength(0);
});

test('the pairing badge and lockup stay static with reduced motion, without paws or pulse feedback', () => {
  jest.mocked(useReducedMotion).mockReturnValue(true);
  act(() => root.render(<AnimatedBanner width={240} />));
  expect(bannerGlyphs()).toBe(10);
  advance(5000);
  expect(particlePixels()).toHaveLength(0);
  expect(pulses()).toBe(0);
  openPairingWelcome();
  expect(badgeButton('es')).toBeDefined();
  pressBadge('es');
  expect(badgeTouches()).toBe(1);
  act(() => badgeButton('es')!.props.onPressOut());
  advance(120);
  expect(particlePixels()).toHaveLength(0);
  expect(cometCore()).toBeUndefined();
  expect(paths()).not.toContain('M135 219 H155');
  expect(bannerGlyphs()).toBe(10);
  expect(lockupCursors(banner())).toHaveLength(0);
  expectGoCursor(banner());
  expect(goCursorOpacity(banner())).toBe(1);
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

test('S1: each accepted press on skip or Tap to start gives one tap; ignored presses and the badge give none', () => {
  const taps = () => jest.mocked(feedback).mock.calls.filter(([kind]) => kind === 'tap').length;
  const onDone = openIntro('en');
  layout();
  advance(600);
  expect(taps()).toBe(0);
  expect(find('Pressable')[0].props.accessibilityLabel).toBe('Skip intro');
  press();
  expect(taps()).toBe(1);
  pressBadge('en');
  expect(taps()).toBe(1);
  expect(find('Pressable')[0].props.accessibilityLabel).toBe('Tap to start');
  press();
  expect(taps()).toBe(2);
  // While fading out the press is ignored.
  press();
  advance(600);
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(taps()).toBe(2);

  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
  jest.mocked(feedback).mockClear();
  // Before the typography is ready the press does nothing.
  openIntro('en', false);
  press();
  expect(taps()).toBe(0);

  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'AnimatedText'] });
  jest.mocked(useReducedMotion).mockReturnValue(true);
  const done = openIntro('en');
  press();
  expect(done).toHaveBeenCalledTimes(1);
  expect(taps()).toBe(1);
});
