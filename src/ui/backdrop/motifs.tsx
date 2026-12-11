import type { ReactNode } from 'react';
import { Animated, View } from 'react-native';
import Svg, { Defs, Ellipse, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { mix, type Palette } from '../palette';
import { along, between, noise, swing, travel, wave } from './motion';

type Clocks = readonly Animated.Value[];
type Area = { width: number; height: number };
type Scene = { clocks: Clocks; area: Area; palette: Palette };

// Clock periods at normal speed come from useSceneMotion: 0 4.6 s, 1 6.8 s, 2 9.2 s, 3 57 s, 4 74 s, 5 19 s,
// 6 23 s, 7 28 s, 8 33 s, 9 39 s, 10 26 s, 11 34 s.
const slow = [5, 6, 7, 10] as const;
const slower = [8, 9, 11] as const;
const drifting = [3, 4, 9, 11] as const;
const pick = <T,>(list: readonly T[], index: number, salt: number) => list[Math.floor(noise(index, salt) * list.length)];

const NEON_PINK = '#ff5fa2';
const NEON_ROSE = '#f7768e';

type Piece = {
  x: number; y: number; width: number; height: number; color?: string; glow?: number;
  opacity?: Animated.AnimatedInterpolation<number> | number;
  transform: object[]; round?: boolean; ring?: boolean; children?: ReactNode;
};

function piece(index: number, { x, y, width, height, color, glow, opacity, transform, round, ring, children }: Piece) {
  return (
    <Animated.View key={index} testID="motif-element" pointerEvents="none" style={{
      position: 'absolute', left: x, top: y, width, height,
      ...(children ? {} : ring
        ? { borderRadius: width, borderWidth: 1, borderColor: color }
        : { backgroundColor: color, borderRadius: round ? width : width / 2 }),
      ...(glow ? { shadowColor: color, shadowOpacity: 0.9, shadowRadius: glow, shadowOffset: { width: 0, height: 0 } } : {}),
      opacity, transform,
    }}>{children}</Animated.View>
  );
}

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/** Petals (or sakura) falling, swaying and turning. */
function petals(count: number, tints: string[], glow: number) {
  return ({ clocks, area }: Scene) => range(count).map((i) => {
    const size = between(i, 1, 7, 14);
    const color = tints[i % tints.length];
    return piece(i, {
      x: between(i, 2, 0, area.width), y: 0, width: size, height: size * 1.3, color, glow,
      opacity: wave(clocks[2], noise(i, 3), 0.15, 0.7),
      transform: [
        { translateY: travel(clocks[pick(slow, i, 4)], noise(i, 5), 1, -size * 2, area.height + size * 2) },
        { translateX: wave(clocks[pick([1, 2] as const, i, 6)], noise(i, 7), between(i, 8, 14, 36)) },
        { rotate: swing(clocks[2], noise(i, 9), between(i, 10, 30, 70)) },
      ],
      children: (
        <Svg width={size} height={size * 1.3} viewBox="0 0 12 16">
          <Path d="M6 0C10.5 4 10.5 11 6 16C1.5 11 1.5 4 6 0Z" fill={color} />
          <Path d="M6 2.5V13" stroke="#ffffff" strokeOpacity={0.35} strokeWidth={0.8} fill="none" />
        </Svg>
      ),
    });
  });
}

function snow({ clocks, area, palette }: Scene) {
  return range(30).map((i) => {
    const flake = i % 4 === 0;
    const size = flake ? between(i, 1, 8, 12) : between(i, 1, 2, 5);
    const color = i % 5 === 0 ? palette.teal : palette.fg;
    return piece(i, {
      x: between(i, 2, 0, area.width), y: 0, width: size, height: size, color, round: true,
      opacity: between(i, 3, 0.45, 0.9),
      transform: [
        { translateY: travel(clocks[pick(slow, i, 4)], noise(i, 5), size > 3.5 ? 2 : 1, -size * 2, area.height + size * 2) },
        { translateX: wave(clocks[2], noise(i, 7), between(i, 8, 4, 14)) },
        ...(flake ? [{ rotate: swing(clocks[7], noise(i, 9), 180) }] : []),
      ],
      children: flake ? (
        <Svg width={size} height={size} viewBox="0 0 12 12">
          <Path d="M6 0V12M0.8 3L11.2 9M0.8 9L11.2 3" stroke={color} strokeWidth={1.2} strokeLinecap="round" fill="none" />
        </Svg>
      ) : undefined,
    });
  });
}

function rain({ clocks, area, palette }: Scene) {
  const tints = [palette.teal, palette.accent, palette.magenta];
  return range(28).map((i) => {
    const length = between(i, 1, 14, 30);
    return piece(i, {
      x: between(i, 2, 0, area.width + 40), y: 0, width: 1.5, height: length, color: tints[i % 3], glow: 4,
      opacity: between(i, 3, 0.35, 0.8),
      transform: [
        { translateY: travel(clocks[0], noise(i, 5), pick([2, 3] as const, i, 4), -length * 2, area.height + length) },
        { translateX: travel(clocks[0], noise(i, 5), pick([2, 3] as const, i, 4), 0, -area.height * 0.18) },
        { rotate: '10deg' },
      ],
    });
  });
}

function fireflies({ clocks, area, palette }: Scene) {
  const tints = [palette.accent, palette.ok, palette.warn];
  return range(20).map((i) => {
    const size = between(i, 1, 3, 5.5);
    return piece(i, {
      x: between(i, 2, 0.05, 0.95) * area.width, y: between(i, 3, 0.15, 0.95) * area.height,
      width: size, height: size, color: tints[i % 3], glow: 8, round: true,
      opacity: wave(clocks[pick([0, 1] as const, i, 4)], noise(i, 5), 0.45, 0.5, pick([1, 2] as const, i, 6)),
      transform: [
        { translateX: wave(clocks[pick(slow, i, 7)], noise(i, 8), between(i, 9, 20, 60)) },
        { translateY: wave(clocks[pick(slower, i, 10)], noise(i, 11), between(i, 12, 20, 50)) },
      ],
    });
  });
}

function lanterns({ clocks, area, palette }: Scene) {
  const tints = [palette.amber, palette.danger, palette.warn];
  return range(12).map((i) => {
    const size = between(i, 1, 10, 18);
    const color = tints[i % 3];
    return piece(i, {
      x: between(i, 2, 0, area.width - size), y: 0, width: size, height: size * 1.35, color, glow: 10,
      opacity: wave(clocks[1], noise(i, 3), 0.12, 0.78),
      transform: [
        { translateY: travel(clocks[pick(drifting, i, 4)], noise(i, 5), 1, area.height + size * 2, -size * 3) },
        { translateX: wave(clocks[5], noise(i, 7), between(i, 8, 6, 16)) },
        { rotate: swing(clocks[2], noise(i, 9), 6) },
      ],
      children: (
        <Svg width={size} height={size * 1.35} viewBox="0 0 12 16">
          <Rect x={3} y={0} width={6} height={1.6} fill={color} />
          <Rect x={1} y={1.6} width={10} height={12.4} rx={4} fill={color} />
          <Rect x={3} y={4} width={6} height={7.6} rx={2.5} fill={palette.warn} fillOpacity={0.7} />
          <Rect x={3} y={14} width={6} height={1.6} fill={color} />
        </Svg>
      ),
    });
  });
}

function bubbles(count: number) {
  return ({ clocks, area, palette }: Scene) => range(count).map((i) => {
    const size = between(i, 1, 4, 12);
    return piece(i, {
      x: between(i, 2, 0, area.width), y: 0, width: size, height: size,
      color: i % 3 === 0 ? palette.fg : palette.teal, ring: true,
      opacity: between(i, 3, 0.3, 0.65),
      transform: [
        { translateY: travel(clocks[pick(slow, i, 4)], noise(i, 5), pick([1, 2] as const, i, 6), area.height + size, -size * 2) },
        { translateX: wave(clocks[1], noise(i, 7), between(i, 8, 3, 9), 0, 2) },
      ],
    });
  });
}

function koi(scene: Scene) {
  const { clocks, area, palette } = scene;
  const glints = range(8).map((i) => {
    const size = between(i, 21, 10, 18);
    return piece(100 + i, {
      x: 0, y: between(i, 22, 0.2, 0.9) * area.height, width: size, height: size * 0.45,
      color: i % 2 ? palette.accent : palette.amber, glow: 6,
      opacity: wave(clocks[1], noise(i, 23), 0.2, 0.55),
      transform: [
        { translateX: travel(clocks[pick(drifting, i, 24)], noise(i, 25), 1, -size * 2, area.width + size * 2) },
        { translateY: wave(clocks[5], noise(i, 26), between(i, 27, 10, 26)) },
      ],
    });
  });
  return [...bubbles(18)(scene), ...glints];
}

function jellyfish({ clocks, area, palette }: Scene) {
  const tints = [palette.magenta, palette.teal, palette.accent];
  return range(10).map((i) => {
    const size = between(i, 1, 14, 24);
    const color = tints[i % 3];
    return piece(i, {
      x: between(i, 2, 0, area.width - size), y: 0, width: size, height: size * 1.25, color, glow: 8,
      opacity: wave(clocks[2], noise(i, 3), 0.12, 0.55),
      transform: [
        { translateY: travel(clocks[pick(drifting, i, 4)], noise(i, 5), 1, area.height + size * 2, -size * 3) },
        { translateX: wave(clocks[6], noise(i, 7), between(i, 8, 8, 20)) },
        { scaleY: wave(clocks[1], noise(i, 9), 0.08, 0.96, 2) },
      ],
      children: (
        <Svg width={size} height={size * 1.25} viewBox="0 0 16 20">
          <Path d="M1 8A7 7 0 0 1 15 8Q8 10.5 1 8Z" fill={color} fillOpacity={0.7} />
          <Path d="M4 9Q3 13 4.5 18M8 9.5Q9 14 8 19.5M12 9Q13 13 11.5 18" stroke={color} strokeOpacity={0.6}
            strokeWidth={1} fill="none" />
        </Svg>
      ),
    });
  });
}

function stars(count: number) {
  return ({ clocks, area, palette }: Scene) => range(count).map((i) => {
    const sparkle = i % 4 === 0;
    const size = sparkle ? between(i, 1, 7, 11) : between(i, 1, 1.5, 3.5);
    const color = i % 6 === 0 ? palette.teal : i % 7 === 0 ? palette.amber : palette.fg;
    return piece(i, {
      x: between(i, 2, 0, area.width), y: between(i, 3, 0, 0.85) * area.height,
      width: size, height: size, color, glow: sparkle ? 6 : 3, round: true,
      opacity: wave(clocks[pick([0, 1, 2] as const, i, 4)], noise(i, 5), 0.38, 0.55, pick([1, 2] as const, i, 6)),
      transform: [{ scale: wave(clocks[1], noise(i, 7), sparkle ? 0.25 : 0.1, 1) }],
      children: sparkle ? (
        <Svg width={size} height={size} viewBox="0 0 10 10">
          <Path d="M5 0L6.2 3.8L10 5L6.2 6.2L5 10L3.8 6.2L0 5L3.8 3.8Z" fill={color} />
        </Svg>
      ) : undefined,
    });
  });
}

function voyage(scene: Scene) {
  const { clocks, area, palette } = scene;
  const shooting = range(3).map((i) => {
    const clock = clocks[[7, 8, 9][i]];
    const start = [0.2, 0.55, 0.8][i];
    const span = area.width * 0.6;
    const window = [0, start, start + 0.012, start + 0.05, start + 0.06, 1];
    return piece(100 + i, {
      x: between(i, 31, 0.4, 1) * area.width, y: between(i, 32, 0.05, 0.4) * area.height,
      width: 56, height: 1.5, color: palette.fg, glow: 6,
      opacity: clock.interpolate({ inputRange: window, outputRange: [0, 0, 1, 0.6, 0, 0] }),
      transform: [
        { translateX: clock.interpolate({ inputRange: [0, start, start + 0.06, 1], outputRange: [0, 0, -span, -span] }) },
        { translateY: clock.interpolate({ inputRange: [0, start, start + 0.06, 1], outputRange: [0, 0, span * 0.45, span * 0.45] }) },
        { rotate: '-24deg' },
      ],
    });
  });
  return [...stars(24)(scene), ...shooting];
}

function aurora({ clocks, area, palette }: Scene) {
  const tints = [palette.accent, palette.teal, palette.magenta, palette.accent, palette.teal];
  return range(5).map((i) => {
    const width = area.width * 1.5;
    const height = area.height * between(i, 1, 0.12, 0.22);
    return piece(i, {
      x: -area.width * 0.25, y: area.height * (0.06 + i * 0.09), width, height,
      opacity: wave(clocks[pick(slow, i, 3)], noise(i, 4), 0.15, 0.4),
      transform: [
        { translateX: wave(clocks[pick(drifting, i, 5)], noise(i, 6), area.width * 0.15) },
        { rotate: swing(clocks[6], noise(i, 7), 5) },
        { scaleY: wave(clocks[2], noise(i, 8), 0.2, 1) },
      ],
      children: (
        <Svg width={width} height={height}>
          <Defs>
            <RadialGradient id={`aurora-band-${i}`} cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor={tints[i]} stopOpacity={0.55} />
              <Stop offset="1" stopColor={tints[i]} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse cx={width / 2} cy={height / 2} rx={width / 2} ry={height / 2} fill={`url(#aurora-band-${i})`} />
        </Svg>
      ),
    });
  });
}

function clouds({ clocks, area, palette }: Scene) {
  return range(7).map((i) => {
    const width = between(i, 1, 70, 140);
    return piece(i, {
      x: 0, y: between(i, 2, 0.04, 0.7) * area.height, width, height: width * 0.4,
      opacity: between(i, 3, 0.1, 0.22),
      transform: [
        { translateX: travel(clocks[pick(drifting, i, 4)], noise(i, 5), 1, -width, area.width + width) },
        { translateY: wave(clocks[6], noise(i, 6), 6) },
      ],
      children: (
        <Svg width={width} height={width * 0.4} viewBox="0 0 60 24">
          <Ellipse cx={18} cy={15} rx={14} ry={8} fill={palette.fg} />
          <Ellipse cx={32} cy={10} rx={14} ry={10} fill={palette.fg} />
          <Ellipse cx={44} cy={15} rx={13} ry={8} fill={palette.fg} />
        </Svg>
      ),
    });
  });
}

function sparks(count: number, tints: (palette: Palette) => string[]) {
  return ({ clocks, area, palette }: Scene) => range(count).map((i) => {
    const size = between(i, 1, 2, 4.5);
    return piece(i, {
      x: between(i, 2, 0, area.width), y: 0, width: size, height: size, color: tints(palette)[i % tints(palette).length],
      glow: 6, round: true,
      opacity: wave(clocks[pick([0, 1] as const, i, 3)], noise(i, 4), 0.3, 0.6, 2),
      transform: [
        { translateY: travel(clocks[pick(slow, i, 5)], noise(i, 6), pick([1, 2] as const, i, 7), area.height + size, -size * 2) },
        { translateX: wave(clocks[1], noise(i, 8), between(i, 9, 6, 16)) },
      ],
    });
  });
}

// The brand's pixel heart (src/ui/brand/PairingArt.tsx), on a 9 × 9 grid.
const PIXEL_HEART = 'M1 1h2v1h1v1h1V2h1V1h2v1h1v3H8v1H7v1H6v1H3V7H2V6H1V5H0V2h1z';
const box = (x: number, y: number, width: number, height: number) => `M${x} ${y}h${width}v${height}h${-width}z`;
const WINDOW_GROUPS = 6;

/** A pixel-art Tokyo skyline in grid units: a far row of towers, a near row with lit windows split into flicker groups. */
function skyline(area: Area) {
  const unit = Math.max(3, Math.round(area.width / 96));
  const cols = Math.ceil(area.width / unit);
  const rows = Math.floor(Math.min(area.height * 0.22, 200) / unit);
  let far = '';
  for (let x = 0, i = 0; x < cols; i++) {
    const width = Math.round(between(i, 51, 5, 12));
    const height = Math.round(between(i, 52, 0.45, 0.95) * rows);
    far += box(x, rows - height, width, height);
    // A stepped crown on some towers.
    if (noise(i, 53) > 0.6) far += box(x + Math.floor(width / 3), rows - height - 2, Math.ceil(width / 3), 2);
    x += width;
  }
  let near = '';
  const windows: string[] = Array.from({ length: WINDOW_GROUPS }, () => '');
  const roofs: { x: number; top: number; width: number }[] = [];
  let slot = 0;
  for (let x = Math.round(between(0, 54, -3, 0)), i = 0; x < cols; i++) {
    const width = Math.round(between(i, 55, 5, 10));
    const top = rows - Math.round(between(i, 56, 0.25, 0.62) * rows);
    near += box(x, top, width, rows - top);
    if (noise(i, 57) > 0.65) near += box(x + Math.floor(width / 2), top - 4, 1, 4);
    roofs.push({ x, top, width });
    for (let row = top + 2; row < rows - 2; row += 2) {
      for (let col = x + 1; col < x + width - 1; col += 2, slot++) {
        if (noise(slot, 58) > 0.62) windows[Math.floor(noise(slot, 59) * WINDOW_GROUPS)] += box(col, row, 1, 1);
      }
    }
    x += width + (noise(i, 60) > 0.7 ? 1 : 0);
  }
  // Signs go on the two tallest roofs that sit fully on screen.
  const [tallest, second] = roofs.filter(({ x, width }) => x >= 3 && x + width <= cols - 1).sort((a, b) => a.top - b.top);
  return { unit, cols, rows, far, near, windows, tallest, second };
}

/** On for most of the turn, with a buzzing double blink and a longer dim spell somewhere along it. */
function flicker(i: number, on: number) {
  const at = between(i, 62, 0.15, 0.7);
  return [
    [0, on], [at, on], [at + 0.01, on * 0.15], [at + 0.02, on], [at + 0.035, on * 0.3], [at + 0.05, on],
    [at + 0.2, on], [at + 0.22, on * 0.4], [at + 0.26, on * 0.4], [at + 0.28, on], [1, on],
  ] as const;
}

/**
 * Mapache Neon Tokyo: a pixel-art Tokyo skyline at night along the bottom (static), its windows flickering in
 * neon pink, cyan and violet, a buzzing pixel-heart sign and a vertical sign on the rooftops, pixel hearts
 * rising and fading, pink glow motes and an occasional comet. 26 animated elements on the shared clocks.
 */
function mapache(scene: Scene) {
  const { clocks, area, palette } = scene;
  const city = skyline(area);
  const { unit, cols, rows, tallest, second } = city;
  const width = cols * unit;
  const height = rows * unit;
  const top = area.height - height;
  const grid = `0 0 ${cols} ${rows}`;
  const pole = tallest ? Math.floor(tallest.x + tallest.width / 2) : 0;

  const silhouette = (
    <View key="skyline" testID="mapache-skyline" pointerEvents="none"
      style={{ position: 'absolute', left: 0, top, width, height }}>
      <Svg width={width} height={height} viewBox={grid}>
        <Path d={city.far} fill={palette.sky[2]} fillOpacity={0.5} />
        <Path d={city.near + (tallest ? box(pole, tallest.top - 2, 1, 2) : '')}
          fill={mix(palette.sky[0], '#000000', 0.35)} fillOpacity={0.88}
          stroke={NEON_PINK} strokeOpacity={0.22} strokeWidth={0.25} />
      </Svg>
    </View>
  );

  const tints = [NEON_PINK, palette.teal, palette.accent];
  const windows = city.windows.map((d, i) => piece(200 + i, {
    x: 0, y: top, width, height,
    opacity: along(clocks[[1, 2, 5, 6, 0, 7][i]], noise(i, 61), flicker(i, 0.6)),
    transform: [],
    children: (
      <Svg width={width} height={height} viewBox={grid}>
        <Path testID="mapache-windows" d={d} fill={tints[i % tints.length]} />
      </Svg>
    ),
  }));

  const signs = [];
  if (tallest) {
    const size = 5 * unit;
    signs.push(piece(300, {
      x: (pole + 0.5) * unit - size / 2, y: top + (tallest.top - 2) * unit - size, width: size, height: size,
      color: NEON_PINK, glow: 10,
      opacity: along(clocks[0], 0.3, flicker(7, 0.95)),
      transform: [{ scale: wave(clocks[1], 0, 0.05, 1, 2) }],
      children: (
        <Svg width={size} height={size} viewBox="0 0 9 9">
          <Path testID="mapache-sign" d={PIXEL_HEART} fill={NEON_PINK} />
        </Svg>
      ),
    }));
  }
  if (second) {
    signs.push(piece(301, {
      x: (second.x - 2) * unit, y: top + (second.top + 2) * unit, width: 2 * unit, height: 7 * unit,
      color: palette.teal, glow: 8,
      opacity: along(clocks[2], 0.6, flicker(8, 0.85)),
      transform: [],
      children: (
        <Svg width={2 * unit} height={7 * unit} viewBox="0 0 4 14">
          <Rect testID="mapache-sign" x={0.5} y={0.5} width={3} height={13} fill={palette.sky[0]} fillOpacity={0.7}
            stroke={palette.teal} strokeWidth={0.6} />
          {[2, 6, 10].map((y) => <Rect key={y} x={1.5} y={y} width={1} height={2} fill={palette.teal} />)}
        </Svg>
      ),
    }));
  }

  const hearts = range(8).map((i) => {
    const size = between(i, 71, 9, 15);
    const rise = clocks[pick([5, 6, 7, 10] as const, i, 72)];
    const phase = noise(i, 73);
    const from = top + between(i, 74, 0.1, 0.5) * height;
    return piece(400 + i, {
      x: between(i, 75, 0.05, 0.95) * area.width, y: 0, width: size, height: size, color: NEON_PINK, glow: 6,
      opacity: along(rise, phase, [[0, 0], [0.12, 0.65], [0.6, 0.4], [1, 0]]),
      transform: [
        { translateY: along(rise, phase, [[0, from], [1, from - area.height * between(i, 76, 0.3, 0.5)]]) },
        { translateX: wave(clocks[pick([1, 2] as const, i, 77)], noise(i, 78), between(i, 79, 5, 14)) },
        { scale: along(rise, phase, [[0, 0.5], [0.3, 1], [1, 0.8]]) },
      ],
      children: (
        <Svg width={size} height={size} viewBox="0 0 9 9">
          <Path testID="mapache-heart" d={PIXEL_HEART} fill={i % 3 === 2 ? palette.magenta : NEON_PINK} />
        </Svg>
      ),
    });
  });

  const motes = sparks(8, (p) => [NEON_PINK, NEON_ROSE, p.magenta])(scene);

  // Each comet crosses once per turn of its slow clock, in about 7.5 % of it.
  const comets = range(2).map((i) => {
    const clock = clocks[[8, 11][i]];
    const at = [0.35, 0.8][i];
    const length = 72;
    const dx = area.width + 2 * length;
    const dy = dx * 0.3;
    const color = i ? palette.accent : NEON_PINK;
    return piece(500 + i, {
      x: -length * 1.5, y: between(i, 81, 0.06, 0.28) * area.height, width: length, height: 6, color, glow: 8,
      opacity: along(clock, 0, [[0, 0], [at, 0], [at + 0.006, 1], [at + 0.06, 0.8], [at + 0.075, 0], [1, 0]]),
      transform: [
        { translateX: along(clock, 0, [[0, 0], [at, 0], [at + 0.075, dx], [1, dx]]) },
        { translateY: along(clock, 0, [[0, 0], [at, 0], [at + 0.075, dy], [1, dy]]) },
        { rotate: `${((Math.atan2(dy, dx) * 180) / Math.PI).toFixed(1)}deg` },
      ],
      children: (
        <Svg width={length} height={6} viewBox={`0 0 ${length} 6`}>
          {/* A pixel trail: fainter and thinner segments behind the head. */}
          {range(6).map((step) => (
            <Rect key={step} testID={step === 5 ? 'mapache-comet' : undefined} x={step * 11} y={step < 3 ? 2.5 : 2}
              width={11} height={step < 3 ? 1 : 2} fill={color} fillOpacity={0.15 + step * 0.15} />
          ))}
          <Rect x={length - 6} y={1} width={4} height={4} fill={palette.fg} />
        </Svg>
      ),
    });
  });

  return [silhouette, ...windows, ...signs, ...hearts, ...motes, ...comets];
}

type Motif = { id: string; draw: (scene: Scene) => ReactNode[] };

/** Themed elements per scene theme; any other theme keeps only the generic particles. */
export const motifs: Record<string, Motif> = {
  'Petals': { id: 'petals', draw: (scene) => petals(24, [scene.palette.magenta, scene.palette.accent, NEON_PINK], 8)(scene) },
  'Sakura Dusk': { id: 'sakura', draw: (scene) => petals(22, [scene.palette.accent, scene.palette.magenta, scene.palette.fg], 3)(scene) },
  'Snow Cabin': { id: 'snow', draw: snow },
  'Neon Rain': { id: 'rain', draw: rain },
  'Fireflies': { id: 'fireflies', draw: fireflies },
  'Lantern Night': { id: 'lanterns', draw: lanterns },
  'Honu Lagoon': { id: 'bubbles', draw: bubbles(22) },
  'Koi Pond': { id: 'koi', draw: koi },
  'Jellyfish': { id: 'jellyfish', draw: jellyfish },
  'Moonlit': { id: 'stars', draw: stars(28) },
  'Star Voyage': { id: 'voyage', draw: voyage },
  'Aurora': { id: 'aurora', draw: aurora },
  'Cloud Drift': { id: 'clouds', draw: clouds },
  'Leasing Atlántida': { id: 'sparks', draw: sparks(26, (p) => [p.accent, p.danger, p.amber]) },
  'Mapache Neon Tokyo': { id: 'mapache', draw: mapache },
};

export function Motif({ name, ...scene }: Scene & { name: string }) {
  const motif = motifs[name];
  if (!motif) return null;
  return (
    <View testID={`motif-${motif.id}`} pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden' }}>
      {motif.draw(scene)}
    </View>
  );
}
