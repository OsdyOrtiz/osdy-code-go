import { act } from 'react';
import { Animated } from 'react-native';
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
      interpolate(config: object) { return { ...config, clock: this }; }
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

function show(theme: string, width = 390, height = 844) {
  setTheme(theme);
  act(() => root.render(<Backdrop />));
  const frame = root.container.queryAll((node) => typeof node.props.onLayout === 'function')[0];
  act(() => frame.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height } } }));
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

const layer = (name: string) => root.container.queryAll((node) => node.props.testID === `mapache-${name}`)[0];
const shapes = (node: { queryAll: Root['container']['queryAll'] }) =>
  node.queryAll((child) => child.type === 'Path').map((child) => [child.props.d, child.props.fill]);

test('Mapache Neon Tokyo draws a static Tokyo night city along the bottom, sized from the layout', () => {
  show('Mapache Neon Tokyo');
  expect(motifs().map((node) => node.props.testID)).toEqual(['motif-mapache']);
  const city = layer('city');
  const street = layer('street');
  for (const part of [city, street]) {
    // Static layers: plain views with no animated values, inside a low band at the bottom.
    expect(part.type).toBe('View');
    expect(part.queryAll((node) => node.type === 'AnimatedView')).toHaveLength(0);
    const { top, width, height, opacity, transform } = part.props.style;
    expect(width).toBeGreaterThanOrEqual(390);
    expect(top + height).toBe(844);
    // The skyline band plus the ground under the raised street line.
    expect(height).toBeLessThanOrEqual(844 * 0.22 + 120);
    expect(opacity).toBeUndefined();
    expect(transform).toBeUndefined();
  }
  // Far skyline, Skytree and Tokyo Tower, mid blocks; then the track, rooftops, ledge and power lines.
  expect(shapes(city).length).toBeGreaterThanOrEqual(10);
  expect(shapes(street).length).toBeGreaterThanOrEqual(8);
  expect(city.queryAll((node) => node.type === 'RadialGradient')).toHaveLength(1);
  // Drawn from fixed positions: the same layout draws the same city.
  const before = [shapes(city), shapes(street)];
  show('Mapache Neon Tokyo');
  expect([shapes(layer('city')), shapes(layer('street'))]).toEqual(before);
});

test('Mapache Neon Tokyo switches its windows in warm and cool groups and hums its neon signs', () => {
  show('Mapache Neon Tokyo');
  const windows = holding('mapache-windows');
  expect(windows).toHaveLength(6);
  const fills = windows.map((element) => element.queryAll((node) => node.props.testID === 'mapache-windows')[0].props.fill);
  expect(new Set(fills)).toEqual(new Set(['#ff9ecf', '#ff86e5', '#e0af68', '#7aa2f7', '#7dcfff', '#bb9af7']));
  const signs = holding('mapache-sign');
  expect(signs.length).toBeGreaterThanOrEqual(1);
  expect(signs.length).toBeLessThanOrEqual(3);
  for (const element of [...windows, ...signs]) {
    const opacity = outputs(element.props.style.opacity);
    expect(Math.min(...opacity)).toBeLessThan(Math.max(...opacity) / 2);
    expect(Math.min(...opacity)).toBeGreaterThan(0);
  }
  // Aircraft lights blink on the Skytree, Tokyo Tower and spires; AC lights pulse; the ledge trim glows pink.
  expect(holding('mapache-tip')).toHaveLength(2);
  expect(holding('mapache-ac')).toHaveLength(1);
  const [trim] = holding('mapache-trim');
  expect(trim.props.style.shadowColor).toBe(PINK);
});

test('Mapache Neon Tokyo runs a train across the elevated track, from offscreen left to offscreen right', () => {
  show('Mapache Neon Tokyo');
  const [train] = holding('mapache-train');
  const { left, top, width, height, transform } = train.props.style;
  const street = layer('street').props.style;
  expect(top).toBeGreaterThan(street.top);
  expect(top + height).toBeLessThanOrEqual(844 - 100);
  const across = outputs(transform[0].translateX);
  expect(left + Math.min(...across) + width).toBeLessThanOrEqual(0);
  expect(left + Math.max(...across)).toBeGreaterThanOrEqual(390);
});

type Interpolation = { inputRange: number[]; outputRange: number[] };
/** Moves up somewhere: a rising stretch of the clock with a falling value (equal inputs are offscreen jumps). */
const rises = ({ inputRange, outputRange }: Interpolation) =>
  inputRange.some((at, k) => k > 0 && at > inputRange[k - 1] && outputRange[k] < outputRange[k - 1]);
const verticals = (style: { transform?: Record<string, unknown>[] }) =>
  (style.transform ?? []).filter((step) => 'translateY' in step).map((step) => step.translateY);

test('Mapache Neon Tokyo keeps its comets, drops the hearts and rising motes, and nothing moves up', () => {
  show('Mapache Neon Tokyo');
  expect(root.container.queryAll((node) => /heart/.test(node.props.testID ?? ''))).toHaveLength(0);
  // No bare glow dots (the old rising motes) among its own elements.
  expect(elements().filter(({ props }) => !props.children)).toHaveLength(0);
  const comets = holding('mapache-comet');
  expect(comets).toHaveLength(2);
  for (const comet of comets) {
    const { opacity, transform } = comet.props.style;
    // Hidden for most of its clock, then a short bright crossing from offscreen left to offscreen right.
    expect(opacity.outputRange[0]).toBe(0);
    expect(Math.max(...opacity.outputRange)).toBe(1);
    expect(comet.props.style.left + Math.max(...transform[0].translateX.outputRange)).toBeGreaterThan(390);
    expect(comet.props.style.left + comet.props.style.width).toBeLessThanOrEqual(0);
  }
  for (const element of elements()) {
    for (const vertical of verticals(element.props.style)) expect(rises(vertical as Interpolation)).toBe(false);
  }
  // The generic particles stay in place: fewer of them, twinkling and swaying sideways only.
  const particles = root.container.queryAll((node) => node.props.testID === 'sky-particle');
  expect(particles).toHaveLength(28);
  for (const particle of particles) expect(verticals(Object.assign({}, ...particle.props.style))).toHaveLength(0);
});

/** The loop duration, in ms at the current speed, of the shared clock behind an interpolation. */
const period = (value: { clock: unknown }) =>
  (Animated.timing as unknown as jest.Mock).mock.calls.find(([clock]) => clock === value.clock)?.[1].duration;

test('Mapache Neon Tokyo shows each comet about once a minute, half a turn apart so they never meet', () => {
  show('Mapache Neon Tokyo');
  const windows = holding('mapache-comet').map((comet) => {
    const { opacity } = comet.props.style;
    // Each crosses once per turn of a clock of about a minute at normal speed.
    expect(period(opacity)).toBeGreaterThanOrEqual(55000);
    const lit = opacity.inputRange.filter((_: number, k: number) => opacity.outputRange[k] > 0);
    const [from, to] = [Math.min(...lit), Math.max(...lit)];
    expect(to - from).toBeLessThan(0.05);
    return { clock: opacity.clock, from, to };
  });
  expect(windows).toHaveLength(2);
  const [first, second] = [...windows].sort((a, b) => a.from - b.from);
  expect(first.clock).toBe(second.clock);
  expect(second.from - first.to).toBeGreaterThan(0.3);
});

test('Mapache Neon Tokyo hangs the static neon sakura from the top-right corner on a phone, clear of the titles', () => {
  show('Mapache Neon Tokyo', 390, 850);
  const trees = root.container.queryAll((node) => node.props.testID === 'mapache-sakura');
  expect(trees).toHaveLength(1);
  const [tree] = trees;
  expect(tree.type).toBe('View');
  expect(tree.queryAll((node) => node.type === 'AnimatedView')).toHaveLength(0);
  const { left, top, width } = tree.props.style;
  // Screen titles sit at the top-left: the canopy stays in the right half of the top band.
  expect(left).toBeGreaterThanOrEqual(390 / 2);
  expect(left + width).toBeGreaterThanOrEqual(390);
  expect(top).toBeLessThanOrEqual(0);
  // Branch, lobes, faces, rims and centers.
  expect(tree.queryAll((node) => node.type === 'Path')).toHaveLength(6);
  const glows = holding('mapache-blossom-glow');
  expect(glows).toHaveLength(1);
  expect(Math.min(...outputs(glows[0].props.style.opacity))).toBeGreaterThan(0);
});

test('Mapache Neon Tokyo drops bright neon petals that fall the whole height, turning as they go', () => {
  show('Mapache Neon Tokyo', 390, 850);
  const petals = holding('mapache-petal');
  // A light fall: about ten on a phone.
  expect(petals.length).toBeGreaterThanOrEqual(10);
  expect(petals.length).toBeLessThanOrEqual(11);
  for (const petal of petals) {
    const { style } = petal.props;
    expect(style.shadowColor).toBe('#ff007c');
    const fall = outputs(style.transform[0].translateY);
    expect(Math.max(...fall)).toBeGreaterThan(850);
    expect(rises(style.transform[0].translateY)).toBe(false);
    // Wind from the right-side sakura: every petal drifts left while it falls, never back right.
    const drift: Interpolation = style.transform[1].translateX;
    expect(Math.min(...drift.outputRange)).toBeLessThan(0);
    expect(rises({ inputRange: drift.inputRange, outputRange: drift.outputRange.map((x) => -x) })).toBe(false);
    expect(style.transform.some((step: Record<string, unknown>) => 'scaleX' in step)).toBe(true);
    const opacity = typeof style.opacity === 'number' ? style.opacity : Math.max(...outputs(style.opacity));
    expect(opacity).toBeGreaterThanOrEqual(0.5);
  }
  // Some break off a blossom and fade in there.
  expect(petals.filter(({ props }) => typeof props.style.opacity === 'object' && props.style.opacity.outputRange.includes(0)).length)
    .toBeGreaterThanOrEqual(1);
});

const composition = (width: number, height: number) => {
  act(() => root.unmount());
  root = createRoot();
  show('Mapache Neon Tokyo', width, height);
  const city = layer('city');
  const [, , cols] = city.queryAll((node) => node.type === 'Svg')[0].props.viewBox.split(' ').map(Number);
  const blocks = city.queryAll((node) => node.props.testID === 'mapache-blocks')[0].props.d.split('M').length - 1;
  const trees = root.container.queryAll((node) => node.props.testID === 'mapache-sakura').map((node) => node.props.style);
  const petalsX = holding('mapache-petal').map(({ props }) => props.style.left);
  const particles = root.container.queryAll((node) => node.props.testID === 'sky-particle').length;
  const [train] = holding('mapache-train');
  // Top-level scene layers in drawing order, back to front.
  const order = root.container.queryAll((node) => node.props.testID === 'mapache-sakura' || node.props.testID === 'mapache-street'
    || node === train).map((node) => node === train ? 'train' : node.props.testID);
  return { unit: city.props.style.width / cols, blocks, trees, petalsX, budget: particles + elements().length,
    city: city.props.style, train: train?.props.style, order };
};

test('Mapache Neon Tokyo re-composes for an unfolded wide screen instead of stretching the phone scene', () => {
  const phone = composition(390, 850);
  const wide = composition(880, 1000);
  // More buildings at the phone's pixel size, not the same buildings blown up.
  expect(wide.unit).toBe(phone.unit);
  expect(wide.blocks).toBeGreaterThan(phone.blocks * 1.5);
  expect(wide.city.top + wide.city.height).toBe(1000);
  expect(wide.city.height).toBeLessThanOrEqual(1000 * 0.22 + 120);
  // A second canopy rises from the bottom-left corner, framing the scene diagonally with the top-right one.
  expect(phone.trees).toHaveLength(1);
  expect(wide.trees).toHaveLength(2);
  const [upper, lower] = [...wide.trees].sort((a, b) => a.top - b.top);
  expect(upper.left).toBeGreaterThan(880 / 2);
  expect(upper.left + upper.width).toBeGreaterThanOrEqual(880);
  expect(lower.left).toBeLessThanOrEqual(0);
  expect(lower.left + lower.width).toBeLessThan(880 / 2);
  // It rises from behind the raised street, below the train.
  expect(lower.top + lower.height).toBeGreaterThan(wide.train.top + wide.train.height);
  expect(lower.top + lower.height).toBeLessThanOrEqual(1000);
  // Petals spread across the whole width, and a few more of them.
  expect(wide.petalsX.length).toBeGreaterThan(phone.petalsX.length);
  expect(wide.petalsX.length).toBeLessThanOrEqual(14);
  expect(Math.max(...wide.petalsX)).toBeGreaterThan(880 * 0.6);
  for (const { budget } of [phone, wide]) expect(budget).toBeLessThanOrEqual(70);
});

test('Mapache Neon Tokyo keeps the train on an unfolded screen, crossing the whole width in front of the low canopy', () => {
  const phone = composition(390, 850);
  const wide = composition(880, 1000);
  expect(wide.unit).toBe(4);
  // Same train at the same pixel size, on the track inside the city band.
  expect(wide.train.width).toBe(phone.train.width);
  expect(wide.train.height).toBe(phone.train.height);
  expect(wide.train.top).toBeGreaterThan(wide.city.top);
  expect(wide.train.top + wide.train.height).toBeLessThan(1000);
  const across = outputs(wide.train.transform[0].translateX);
  expect(wide.train.left + Math.min(...across) + wide.train.width).toBeLessThanOrEqual(0);
  expect(wide.train.left + Math.max(...across)).toBeGreaterThanOrEqual(880);
  // The low canopy grows behind the train and the street; the top canopy hangs in front of the sky.
  expect(wide.order).toEqual(['mapache-sakura', 'train', 'mapache-street', 'mapache-sakura']);
  expect(phone.order).toEqual(['train', 'mapache-street', 'mapache-sakura']);
});

test.each([[390, 850], [880, 1000]])('Mapache Neon Tokyo raises the street so the train passes above the bottom bars on %ix%i', (width, height) => {
  const scene = composition(width, height);
  // The train runs fully above the bottom 100 dp (tab bar or composer), the city still reaching the bottom edge.
  expect(scene.train.top).toBeGreaterThan(scene.city.top);
  expect(scene.train.top + scene.train.height).toBeLessThanOrEqual(height - 100);
  expect(scene.city.top + scene.city.height).toBe(height);
  // The sky keeps most of the screen.
  expect(scene.city.top).toBeGreaterThan(height * 0.6);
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
