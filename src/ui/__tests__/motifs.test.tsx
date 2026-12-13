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
    expect(height).toBeLessThanOrEqual(844 * 0.22);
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

test('Mapache Neon Tokyo hangs the static neon sakura from the top-left corner on a phone', () => {
  show('Mapache Neon Tokyo', 390, 850);
  const trees = root.container.queryAll((node) => node.props.testID === 'mapache-sakura');
  expect(trees).toHaveLength(1);
  const [tree] = trees;
  expect(tree.type).toBe('View');
  expect(tree.queryAll((node) => node.type === 'AnimatedView')).toHaveLength(0);
  const { left, top, width } = tree.props.style;
  // From the top-left corner, within the left half of the top band.
  expect(left).toBeLessThanOrEqual(0);
  expect(left + width).toBeLessThanOrEqual(390 / 2);
  expect(top).toBeLessThanOrEqual(0);
  // Branch, lobes, faces, rims and centers.
  expect(tree.queryAll((node) => node.type === 'Path')).toHaveLength(6);
  const glows = holding('mapache-blossom-glow');
  expect(glows).toHaveLength(1);
  expect(Math.min(...outputs(glows[0].props.style.opacity))).toBeGreaterThan(0);
});

test.each([[390, 850], [880, 1000]])('Mapache Neon Tokyo spaces its petals out in time on %ix%i, never dropping them all at once', (width, height) => {
  show('Mapache Neon Tokyo', width, height);
  // Where each petal starts in its fall, from 0 (top) to 1 (bottom).
  const phases = holding('mapache-far-petal').map(({ props }) => {
    const { outputRange: [start, to, from] } = props.style.transform[0].translateY;
    return (start - from) / (to - from);
  }).sort((a, b) => a - b);
  const gaps = phases.slice(1).map((phase, i) => phase - phases[i]);
  expect(Math.min(...gaps)).toBeGreaterThan(0.1);
});

test('Mapache Neon Tokyo petals tumble like the desktop ones, drifting right with the wind', () => {
  show('Mapache Neon Tokyo', 390, 850);
  const petals = holding('mapache-far-petal');
  expect(petals.length).toBeGreaterThan(0);
  for (const petal of petals) {
    const { style } = petal.props;
    // The desktop tumble never rotates the petal: it swaps the open, half and edge-on frames, mirrored on the far side.
    expect(style.transform.some((step: Record<string, unknown>) => 'rotate' in step)).toBe(false);
    const mirror: Interpolation = style.transform.find((step: Record<string, unknown>) => 'scaleX' in step).scaleX;
    expect([...new Set(mirror.outputRange)].sort()).toEqual([-1, 1]);
    const frames = petal.queryAll((node) => node.props.testID === 'mapache-petal-frame');
    expect(frames).toHaveLength(3);
    const shown = frames.map((frame) => frame.props.style.opacity as Interpolation);
    // Every frame shows at some point, and exactly one shows at a time: jumps, no cross-fades.
    for (const frame of shown) expect([...new Set(frame.outputRange)].sort()).toEqual([0, 1]);
    for (let k = 0; k < shown[0].inputRange.length; k++) {
      expect(shown.map((frame) => frame.outputRange[k]).reduce((a, b) => a + b)).toBe(1);
      expect(shown.every((frame) => frame.inputRange[k] === shown[0].inputRange[k])).toBe(true);
    }
    expect(shown[0].inputRange.every((at, k) => k === 0 || at >= shown[0].inputRange[k - 1])).toBe(true);
    // Wind from the left-side sakura: every petal drifts right while it falls, never back left.
    const drift: Interpolation = style.transform[1].translateX;
    expect(Math.min(...drift.outputRange)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...drift.outputRange)).toBeGreaterThan(0);
    expect(rises(drift)).toBe(false);
  }
});

test.each([[390, 850], [880, 1000]])('Mapache Neon Tokyo sends every petal far back, behind the city, on %ix%i', (width, height) => {
  show('Mapache Neon Tokyo', width, height);
  const wide = width > 600;
  // None in front: all of them far back.
  expect(holding('mapache-petal')).toHaveLength(0);
  const far = holding('mapache-far-petal');
  expect(far).toHaveLength(wide ? 7 : 5);
  // Drawn before the city layers, so the skyline hides them.
  const order = root.container.queryAll((node) => node.props.testID === 'mapache-city' || far.includes(node));
  expect(order.slice(0, far.length)).toEqual(far);
  expect(order[far.length].props.testID).toBe('mapache-city');
  const opacity = (style: { opacity: number | Interpolation }) =>
    typeof style.opacity === 'number' ? style.opacity : Math.max(...outputs(style.opacity));
  // One (phone) or two (wide) are a bit brighter and no smaller than the rest.
  const levels = far.map(({ props }) => opacity(props.style));
  const dim = Math.min(...levels);
  const bright = far.filter(({ props }) => opacity(props.style) > dim);
  const rest = far.filter((petal) => !bright.includes(petal));
  expect(bright).toHaveLength(wide ? 2 : 1);
  const fill = (petal: (typeof far)[number]) => petal.queryAll((node) => node.props.testID === 'mapache-far-petal')[0].props.fill;
  for (const petal of bright) {
    expect(petal.props.style.width).toBeGreaterThan(Math.max(...rest.map(({ props }) => props.style.width)));
    expect(fill(petal)).not.toBe(fill(rest[0]));
  }
  // Small: under the smallest petal art at the old front petals' full size.
  const unit = Math.max(2, Math.round(Math.min(width, 600) / 130));
  const city = layer('city').props.style;
  for (const petal of far) {
    const { style } = petal.props;
    expect(style.width).toBeLessThan(3 * unit);
    expect(opacity(style)).toBeLessThan(0.7);
    // Unlit, tinted off the bright neon rose.
    expect(style.shadowColor).toBeUndefined();
    expect(fill(petal)).not.toBe('#ff007c');
    // Slower: the slowest clocks.
    expect(period(style.transform[0].translateY)).toBeGreaterThanOrEqual(55000);
    // They fall into the skyline and sink behind it, drifting right, never up.
    const fall: Interpolation = style.transform[0].translateY;
    expect(rises(fall)).toBe(false);
    expect(Math.max(...fall.outputRange)).toBeGreaterThan(city.top);
    expect(Math.max(...fall.outputRange)).toBeLessThan(height);
    const drift: Interpolation = style.transform[1].translateX;
    expect(Math.min(...drift.outputRange)).toBeGreaterThanOrEqual(0);
    expect(style.left).toBeGreaterThanOrEqual(0);
    expect(style.left + Math.max(...drift.outputRange) + style.width).toBeLessThanOrEqual(width);
  }
});

const composition = (width: number, height: number) => {
  act(() => root.unmount());
  root = createRoot();
  show('Mapache Neon Tokyo', width, height);
  const city = layer('city');
  const [, , cols] = city.queryAll((node) => node.type === 'Svg')[0].props.viewBox.split(' ').map(Number);
  const blocks = city.queryAll((node) => node.props.testID === 'mapache-blocks')[0].props.d.split('M').length - 1;
  const trees = root.container.queryAll((node) => node.props.testID === 'mapache-sakura').map((node) => node.props.style);
  const petalsX = holding('mapache-far-petal').map(({ props }) => props.style.left);
  const particles = root.container.queryAll((node) => node.props.testID === 'sky-particle').length;
  const [train] = holding('mapache-train');
  // Top-level scene layers in drawing order, back to front.
  const order = root.container.queryAll((node) => ['mapache-sakura', 'mapache-street', 'mapache-raccoon'].includes(node.props.testID)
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
  expect(wide.city.height).toBeLessThanOrEqual(1000 * 0.22);
  // Only the top-left canopy: the bottom-right corner belongs to the Mapache.
  expect(phone.trees).toHaveLength(1);
  expect(wide.trees).toHaveLength(1);
  const [upper] = wide.trees;
  expect(upper.left).toBeLessThanOrEqual(0);
  expect(upper.left + upper.width).toBeLessThan(880 / 2);
  expect(upper.top).toBeLessThanOrEqual(0);
  // The far petals spread across the whole width, and a few more of them.
  expect(wide.petalsX.length).toBeGreaterThan(phone.petalsX.length);
  expect(wide.petalsX).toHaveLength(7);
  // They start left of where the wind carries them, from near the left edge.
  expect(Math.min(...wide.petalsX)).toBeLessThan(880 * 0.4);
  // Spread over the whole unfolded width, not just one half.
  const starts = [...wide.petalsX].sort((a, b) => a - b);
  expect(starts[1] - starts[0]).toBeGreaterThan(880 / 10);
  expect(starts.at(-1)! - starts[0]).toBeGreaterThan(880 * 0.4);
  for (const { budget } of [phone, wide]) expect(budget).toBeLessThanOrEqual(70);
});

test('Mapache Neon Tokyo seats the Mapache\'s dark silhouette on the ledge at the bottom-right of an unfolded screen only', () => {
  show('Mapache Neon Tokyo', 390, 850);
  expect(layer('raccoon')).toBeUndefined();
  act(() => root.unmount());
  root = createRoot();
  show('Mapache Neon Tokyo', 880, 1000);
  const raccoons = root.container.queryAll((node) => node.props.testID === 'mapache-raccoon');
  expect(raccoons).toHaveLength(1);
  const [raccoon] = raccoons;
  // Static: a plain view, no animated values.
  expect(raccoon.type).toBe('View');
  expect(raccoon.queryAll((node) => node.type === 'AnimatedView')).toHaveLength(0);
  const { left, top, width, height } = raccoon.props.style;
  // In the bottom-right corner, some 10–14% of the screen tall, sitting on the ledge of the city band.
  expect(left).toBeGreaterThanOrEqual(880 * 0.76);
  expect(left).toBeLessThanOrEqual(880 * 0.8);
  expect(left + width).toBeLessThanOrEqual(880);
  // Still on the ledge, which starts 72% across.
  expect(left).toBeGreaterThanOrEqual(880 * 0.72);
  expect(height).toBeGreaterThanOrEqual(100);
  expect(height).toBeLessThanOrEqual(140);
  const city = layer('city').props.style;
  expect(top).toBeGreaterThan(city.top);
  expect(top + height).toBeLessThan(1000);
  expect(top + height).toBeGreaterThan(1000 - city.height * 0.3);
  // At the city's pixel size.
  const [, , cols, rows] = raccoon.queryAll((node) => node.type === 'Svg')[0].props.viewBox.split(' ').map(Number);
  const [, , cityCols] = layer('city').queryAll((node) => node.type === 'Svg')[0].props.viewBox.split(' ').map(Number);
  expect(width / cols).toBe(city.width / cityCols);
  expect(height / rows).toBe(city.width / cityCols);
  // A near-black body with a faint pink rim, nothing else.
  const [body] = raccoon.queryAll((node) => node.props.testID === 'mapache-raccoon-body');
  const [r, g, b] = [1, 3, 5].map((k) => parseInt(body.props.fill.slice(k, k + 2), 16));
  expect(Math.max(r, g, b)).toBeLessThan(0x20);
  const [rim] = raccoon.queryAll((node) => node.props.testID === 'mapache-raccoon-rim');
  expect(rim.props.fill).toBe('#ff86e5');
  expect(rim.props.fillOpacity).toBeLessThanOrEqual(0.35);
  expect(raccoon.queryAll((node) => node.type === 'Path')).toHaveLength(2);
  // The train still crosses the whole width; it only passes behind the Mapache at the far right.
  const [train] = holding('mapache-train');
  expect(train.props.style.left + Math.max(...outputs(train.props.style.transform[0].translateX))).toBeGreaterThanOrEqual(880);
});

test('Mapache Neon Tokyo lays a tiny fallen rose on the ledge just left of the Mapache, on an unfolded screen only', () => {
  const phone = composition(390, 850);
  expect(root.container.queryAll((node) => node.props.testID === 'mapache-rose')).toHaveLength(0);
  const wide = composition(880, 1000);
  const roses = root.container.queryAll((node) => node.props.testID === 'mapache-rose');
  expect(roses).toHaveLength(1);
  const [rose] = roses;
  // Static and outside the animated element budget.
  expect(rose.type).toBe('View');
  expect(rose.queryAll((node) => node.type === 'AnimatedView' || node.props.testID === 'motif-element')).toHaveLength(0);
  expect(wide.budget).toBeLessThanOrEqual(70);
  expect(phone.budget).toBeLessThanOrEqual(70);
  const [raccoon] = root.container.queryAll((node) => node.props.testID === 'mapache-raccoon');
  const { left, top, width, height } = rose.props.style;
  const seat = raccoon.props.style;
  // Just left of the Mapache, a few pixels apart, lying on the same ledge top.
  expect(left + width).toBeLessThan(seat.left);
  expect(seat.left - (left + width)).toBeLessThanOrEqual(4 * wide.unit);
  expect(left).toBeGreaterThanOrEqual(880 * 0.72);
  expect(top + height).toBe(seat.top + seat.height);
  // Tiny, lying flat: at most 3.5 city pixels tall, 6–9 long, at the city's pixel size.
  expect(height).toBeLessThanOrEqual(3.5 * wide.unit);
  expect(width).toBeGreaterThanOrEqual(6 * wide.unit);
  expect(width).toBeLessThanOrEqual(9 * wide.unit);
  const [, , cols, rows] = rose.queryAll((node) => node.type === 'Svg')[0].props.viewBox.split(' ').map(Number);
  expect(width / cols).toBe(wide.unit);
  expect(height / rows).toBe(wide.unit);
  // A neon pink bloom with a darker shade and a leaf.
  const fills = rose.queryAll((node) => node.type === 'Path').map((node) => node.props.fill);
  expect(fills).toContain(PINK);
  expect(fills.length).toBeGreaterThanOrEqual(3);
  // In front of the street, with the Mapache.
  const order = root.container.queryAll((node) => ['mapache-street', 'mapache-raccoon', 'mapache-rose'].includes(node.props.testID))
    .map((node) => node.props.testID);
  expect(order).toEqual(['mapache-street', 'mapache-raccoon', 'mapache-rose']);
});

test('Mapache Neon Tokyo keeps the train on an unfolded screen, crossing the whole width', () => {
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
  // The Mapache sits in front of the train and the street; the top canopy hangs in front of the sky.
  expect(wide.order).toEqual(['train', 'mapache-street', 'mapache-raccoon', 'mapache-sakura']);
  expect(phone.order).toEqual(['train', 'mapache-street', 'mapache-sakura']);
});

const OLED = 'Tokyo Night OLED';
const eclipse = (name: string) => root.container.queryAll((node) => node.props.testID === `eclipse-${name}`);
const stills = (node: { queryAll: Root['container']['queryAll'] }) => node.queryAll((child) => child.type === 'AnimatedView');

test('Tokyo Night OLED draws a midnight eclipse over Tokyo Bay in static layers on true black', () => {
  show(OLED);
  expect(motifs().map((node) => node.props.testID)).toEqual(['motif-eclipse']);
  const layers = ['sky', 'moon', 'bay'].map((name) => eclipse(name)[0]);
  for (const part of layers) {
    expect(part.type).toBe('View');
    expect(stills(part)).toHaveLength(0);
    expect(part.props.style).toMatchObject({ left: 0, top: 0, width: 390, height: 844 });
  }
  // A pure black disc with a luminous crescent, broken by black fractures, inside a violet and pink corona.
  const [disc] = eclipse('disc');
  expect(disc.props.fill).toBe('#000000');
  expect(disc.props.cx).toBeGreaterThan(390 / 2);
  expect(disc.props.cy).toBeLessThan(844 * 0.25);
  expect(eclipse('crescent')).toHaveLength(1);
  const fractures = eclipse('fracture');
  expect(fractures.length).toBeGreaterThanOrEqual(2);
  for (const fracture of fractures) expect(fracture.props.stroke).toBe('#000000');
  const corona = layers[0].queryAll((node) => node.props.id === 'eclipse-corona').flatMap((node) => node.queryAll((child) => child.type === 'Stop').map((stop) => stop.props.stopColor));
  expect(corona).toEqual(expect.arrayContaining(['#bb9af7', '#ff86e5']));
  // Tokyo Tower on the left of the bay, a cyan light trail across the sky, neon reflections below the horizon.
  const [tower] = eclipse('tower');
  expect(tower.props.d).toContain('Q');
  const [trail] = eclipse('trail');
  expect(trail.props.stroke).toBe('#7dcfff');
  expect(eclipse('reflection').length).toBeGreaterThanOrEqual(3);
  // Drawn from fixed positions: the same layout draws the same scene.
  const before = layers.map(shapes);
  show(OLED);
  expect(['sky', 'moon', 'bay'].map((name) => shapes(eclipse(name)[0]))).toEqual(before);
});

test('Tokyo Night OLED keeps the middle of the screen clear for content', () => {
  show(OLED);
  const [disc] = eclipse('disc');
  const [tower] = eclipse('tower-frame');
  const { left, top, width, height } = tower.props.style;
  // The eclipse in the upper right, the tower at the left, standing on the horizon of the bay at the bottom.
  expect(disc.props.cx - disc.props.r).toBeGreaterThan(390 * 0.45);
  expect(left + width).toBeLessThan(390 * 0.4);
  expect(top).toBeGreaterThan(844 * 0.45);
  expect(top + height).toBeGreaterThan(844 * 0.75);
  expect(top + height).toBeLessThan(844 * 0.9);
});

test('Tokyo Night OLED sends a glowing head along the cyan light trail from offscreen left to offscreen right', () => {
  show(OLED);
  const [head] = holding('eclipse-trail-head');
  const { opacity, transform } = head.props.style;
  const [across, down, turn] = transform;
  expect(head.props.style.left + Math.min(...outputs(across.translateX))).toBeLessThan(0);
  expect(head.props.style.left + Math.max(...outputs(across.translateX))).toBeGreaterThan(390);
  expect(Math.max(...outputs(down.translateY))).toBeLessThan(844 * 0.5);
  expect(turn.rotate.outputRange.every((angle: string) => /^-?\d+(\.\d+)?deg$/.test(angle))).toBe(true);
  expect(new Set(turn.rotate.outputRange).size).toBeGreaterThan(2);
  // Dark between crossings, bright while it flies.
  expect(Math.min(...outputs(opacity))).toBe(0);
  expect(Math.max(...outputs(opacity))).toBe(1);
  expect(head.props.style.shadowColor).toBe('#7dcfff');
});

test('Tokyo Night OLED turns its corona, flares a diamond ring bead and blinks the tower light', () => {
  show(OLED);
  const streamers = holding('eclipse-streamers');
  expect(streamers.map((element) => element.props.style.transform[0].rotate.outputRange)).toEqual([['0deg', '360deg'], ['0deg', '-360deg']]);
  const [bead] = holding('eclipse-bead');
  expect(Math.max(...outputs(bead.props.style.opacity))).toBe(1);
  expect(Math.min(...outputs(bead.props.style.opacity))).toBeLessThan(0.5);
  const [light] = holding('eclipse-tower-light');
  expect(light.props.style.shadowColor).toBe('#f7768e');
  expect(Math.min(...outputs(light.props.style.opacity))).toBeLessThan(Math.max(...outputs(light.props.style.opacity)) / 2);
});

test('Tokyo Night OLED shimmers sparse neon reflections on the water and sails a lantern boat across the bay', () => {
  show(OLED);
  const [disc] = eclipse('disc');
  const horizon = eclipse('horizon')[0].props.y;
  expect(horizon).toBeGreaterThan(844 * 0.75);
  const glints = holding('eclipse-glint');
  expect(glints.length).toBeGreaterThanOrEqual(8);
  expect(glints.length).toBeLessThanOrEqual(16);
  for (const glint of glints) {
    expect(glint.props.style.top).toBeGreaterThan(horizon);
    expect(glint.props.style.top).toBeLessThan(844);
    const scale = glint.props.style.transform.find((step: object) => 'scaleX' in step).scaleX;
    expect(Math.min(...outputs(scale))).toBeLessThan(Math.max(...outputs(scale)));
  }
  // Some glints mirror the eclipse straight below it.
  expect(glints.some(({ props }) => Math.abs(props.style.left + props.style.width / 2 - disc.props.cx) < 30)).toBe(true);
  const [boat] = holding('eclipse-boat');
  expect(boat.props.style.top).toBeGreaterThan(horizon);
  const sail = outputs(boat.props.style.transform[0].translateX);
  expect(boat.props.style.left + Math.min(...sail) + boat.props.style.width).toBeLessThanOrEqual(0);
  expect(boat.props.style.left + Math.max(...sail)).toBeGreaterThanOrEqual(390);
});

test('Tokyo Night OLED nothing rises and the generic particles stay in place as sparse stars', () => {
  show(OLED);
  for (const element of elements()) {
    for (const vertical of verticals(element.props.style)) {
      const { inputRange, outputRange } = vertical as Interpolation;
      // Only the trail head climbs, along its arc, never anything else.
      if (element.queryAll((node) => node.props.testID === 'eclipse-trail-head').length) continue;
      expect(rises({ inputRange, outputRange })).toBe(false);
    }
  }
  const particles = root.container.queryAll((node) => node.props.testID === 'sky-particle');
  expect(particles).toHaveLength(14);
  for (const particle of particles) expect(verticals(Object.assign({}, ...particle.props.style))).toHaveLength(0);
});

test('Tokyo Night OLED scales for an unfolded screen, keeping its composition and element count', () => {
  const measure = (width: number, height: number) => {
    act(() => root.unmount());
    root = createRoot();
    show(OLED, width, height);
    const [disc] = eclipse('disc');
    const frame = eclipse('tower-frame')[0].props.style;
    const particles = root.container.queryAll((node) => node.props.testID === 'sky-particle').length;
    return { disc: disc.props, frame, count: elements().length, budget: particles + elements().length,
      sky: eclipse('sky')[0].props.style };
  };
  const phone = measure(390, 850);
  const wide = measure(880, 1000);
  expect(wide.sky).toMatchObject({ width: 880, height: 1000 });
  expect(wide.disc.r).toBeGreaterThan(phone.disc.r);
  expect(wide.disc.r).toBeLessThanOrEqual(1000 * 0.12);
  expect(wide.disc.cx).toBeGreaterThan(880 / 2);
  expect(wide.frame.left + wide.frame.width).toBeLessThan(880 * 0.4);
  expect(wide.frame.height).toBeLessThanOrEqual(1000 * 0.35);
  expect(wide.count).toBe(phone.count);
  for (const { budget } of [phone, wide]) expect(budget).toBeLessThanOrEqual(70);
});

test('keeps every theme within the animated element budget', () => {
  for (const theme of ['Mapache Neon Tokyo', 'Tokyo Night OLED', 'Petals', 'Snow Cabin', 'Neon Rain', 'Moonlit', 'Koi Pond', 'Leasing Atlántida']) {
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

test.each(['Petals', 'Mapache Neon Tokyo', 'Tokyo Night OLED'])('reduced motion draws no motif for %s', (theme) => {
  mockMotion.reduced = true;
  show(theme);
  expect(motifs()).toHaveLength(0);
  expect(elements()).toHaveLength(0);
});

test.each(['Petals', 'Mapache Neon Tokyo', 'Tokyo Night OLED'])('background animations off draws no motif and no particles for %s', (theme) => {
  setBackgroundMotion('off');
  show(theme);
  expect(motifs()).toHaveLength(0);
  expect(elements()).toHaveLength(0);
  expect(all('AnimatedView')).toHaveLength(0);
});
