import type { ReactNode } from 'react';
import { Animated, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { mix, type Palette } from '../palette';
import { along, between, noise, stepped, swing, travel, wave } from './motion';
import { raccoon } from './raccoon';
import { CANOPIES, SAKURA_COLORS, canopyPaths } from './sakura';
import { bay, bayLayer, moonLayer, NIGHT, skyLayer, TOWER_DECK, towerLayer } from './tokyo';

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

// The city follows the desktop's Mapache Neon Tokyo scene (osdy-code-desktop themes/examples/mapache-neon-tokyo.json):
// its Tokyo Night colors and layers, re-composed into a low band for a phone background.
const TOKYO = {
  far: '#2b2054', farRim: '#46307a', mid: ['#1c1638', '#221a44', '#271c4c'], midRim: '#3d2b6e', backing: '#241a48',
  near: '#130e26', nearBox: '#1a1333', nearRim: '#33265c', ledge: '#110c24', ledgeRim: '#3a2a66',
  pole: '#0f0a1f', wire: '#0c0818', pillar: '#160f2c', car: '#2a2552', carRim: '#46407a', glass: '#e6ecff',
  haze: '#8a2a8a', fg: '#c0caf5', red: '#f7768e', green: '#9ece6a', yellow: '#e0af68', vermilion: '#df5846',
  blue: '#7aa2f7', cyan: '#7dcfff', violet: '#bb9af7', rose: '#ff007c', pink: '#ff86e5',
} as const;
/** One color per window flicker group: three warm and three cool, like the desktop's lit windows. */
const WINDOW_TINTS = ['#ff9ecf', TOKYO.pink, TOKYO.yellow, TOKYO.blue, TOKYO.cyan, TOKYO.violet];
const SIGN_TINTS = [TOKYO.rose, TOKYO.cyan, TOKYO.violet, TOKYO.blue, TOKYO.pink];
const GLYPHS = 2;
const SIGN_HEIGHT = GLYPHS * 4 + 1;
const box = (x: number, y: number, width: number, height: number) => `M${x} ${y}h${width}v${height}h${-width}z`;
const centered = (x: number, y: number, width: number, height: number) => box(x - Math.floor(width / 2), y, width, height);
/** 0 at the middle of the screen, 1 at an edge: the city rises toward the edges so the middle stays calm. */
const edge = (x: number, cols: number) => Math.min(1, Math.abs(x / cols - 0.5) * 2) ** 2;

type Block = { x: number; top: number; width: number };
type Sign = { x: number; y: number; color: string; glyphs: string };

/** A sign's 3 × 3 glyphs stacked down a 5-wide frame, as runs of lit grid cells. */
function glyphs(seed: number) {
  let d = '';
  for (let k = 0; k < GLYPHS; k++) {
    let bits = Math.floor(noise(seed * 7 + k, 67) * 512);
    if (bits.toString(2).split('1').length < 5) bits |= 0b010111010; // keep every glyph readable
    for (let cell = 0; cell < 9; cell++) if (bits & (1 << cell)) d += box(1 + (cell % 3), 1 + k * 4 + Math.floor(cell / 3), 1, 1);
  }
  return d;
}

/**
 * The Tokyo night city in grid units, bottom band only: far skyline with spires, the Skytree and Tokyo Tower,
 * mid blocks with windows split into flicker groups and vertical neon signs, the elevated track, and the near
 * rooftops with water tanks, AC units, a ledge and power lines. `rows` is the skyline band; `floor`, its
 * bottom row, is the bottom of the screen.
 */
function tokyo(area: Area) {
  // The phone's pixel size everywhere: an unfolded screen gets more buildings, not bigger ones.
  const unit = Math.min(4, Math.max(3, Math.round(area.width / 96)));
  const cols = Math.ceil(area.width / unit);
  const rows = Math.floor(Math.min(area.height * 0.22, 200) / unit);
  const floor = rows;
  const track = rows - Math.round(rows * 0.28);
  const tips = ['', ''];

  let far = '';
  let farRim = '';
  const farLights = ['', ''];
  for (let x = -2, i = 0; x < cols; i++) {
    const width = Math.round(between(i, 21, 5, 13));
    const height = Math.round(track * (0.3 + 0.3 * noise(i, 22) + 0.3 * edge(x + width / 2, cols)));
    const top = track - height;
    far += box(x, top, width, floor - top);
    farRim += box(x, top, width, 1);
    if (noise(i, 23) > 0.78) {
      const spire = x + Math.floor(width / 2);
      farRim += box(spire, top - 3, 1, 3);
      tips[i % 2] += box(spire, top - 4, 1, 1);
    }
    for (let k = 0; k < 5; k++) {
      if (noise(i, 30 + k) < 0.55) continue;
      farLights[noise(i, 40 + k) > 0.5 ? 0 : 1] += box(x + 1 + Math.floor(noise(i, 50 + k) * (width - 2)),
        top + 2 + Math.floor(noise(i, 60 + k) * Math.max(1, height - 3)), 1, 1);
    }
    x += width + (noise(i, 24) > 0.8 ? 2 : 0);
  }

  // Skytree: needle, gallery, Tembo deck and a splayed base.
  const skyX = Math.round(cols * 0.24);
  const at = (part: number) => 1 + Math.round(part * (track - 1));
  let skytree = centered(skyX, at(0), 1, at(0.2) - at(0)) + centered(skyX, at(0.2), 3, at(0.3) - at(0.2))
    + centered(skyX, at(0.34), 3, at(0.48) - at(0.34));
  for (let y = at(0.54); y < track; y++) skytree += centered(skyX, y, 5 + 2 * Math.round((2 * (y - at(0.54))) / (track - at(0.54))), 1);
  const skytreeDecks = centered(skyX, at(0.3), 5, at(0.34) - at(0.3)) + centered(skyX, at(0.48), 7, at(0.54) - at(0.48));
  tips[0] += box(skyX, 0, 1, 1);

  // Tokyo Tower: aerial, two amber decks, an open lattice and two legs under an arch.
  const towerX = Math.round(cols * 0.67);
  const towerTop = track - Math.round(track * 0.85);
  const part = (share: number) => towerTop + Math.round(share * (track - towerTop));
  let tower = centered(towerX, part(0), 1, part(0.2) - part(0)) + centered(towerX, part(0.2), 3, part(0.38) - part(0.2));
  const towerDecks = centered(towerX, part(0.38), 5, 2) + centered(towerX, part(0.68), 9, 2);
  for (let y = part(0.38) + 2; y < part(0.68); y++) {
    const width = 3 + 2 * Math.round((2 * (y - part(0.38) - 2)) / Math.max(1, part(0.68) - part(0.38) - 2));
    const left = towerX - Math.floor(width / 2);
    tower += (y - part(0.38)) % 3 === 0 ? box(left, y, width, 1) : box(left, y, 1, 1) + box(left + width - 1, y, 1, 1);
  }
  for (let y = part(0.68) + 2; y < track; y++) {
    const width = 9 + 2 * Math.round((2 * (y - part(0.68) - 2)) / Math.max(1, track - part(0.68) - 2));
    const left = towerX - Math.floor(width / 2);
    tower += y === part(0.68) + 2 ? box(left, y, width, 1) : box(left, y, 2, 1) + box(left + width - 2, y, 2, 1);
  }
  tips[1] += box(towerX, towerTop - 1, 1, 1);

  const shades = TOKYO.mid.map(() => '');
  let midRim = '';
  const windows = WINDOW_TINTS.map(() => '');
  const blocks: Block[] = [];
  for (let x = -1, i = 0; x < cols; i++) {
    const width = Math.round(between(i, 61, 7, 14));
    const top = Math.max(4, rows - Math.round(rows * (0.32 + 0.2 * noise(i, 62) + 0.42 * edge(x + width / 2, cols))));
    shades[Math.floor(noise(i, 63) * shades.length)] += box(x, top, width, floor - top) + box(x + 1, top - 2, 3, 2);
    midRim += box(x, top, width, 1);
    blocks.push({ x, top, width });
    const warm = noise(i, 64) > 0.45;
    for (let row = top + 2; row < track; row += 2) {
      for (let col = x + 1; col < x + width - 1; col += 2) {
        const id = i * 1009 + col * 37 + row;
        if (noise(id, 1) > 0.45) continue; // not every slot is a lit window
        windows[(warm ? 0 : 3) + Math.floor(noise(id, 2) * 3)] += box(col, row, 1, 1);
      }
    }
    x += width + (noise(i, 71) > 0.85 ? 2 : 0);
  }

  // Vertical neon signs hang off up to three of the tallest blocks clear of the screen edges and the first pole,
  // always above the train: on a low block the sign rises past the roof.
  const signs: Sign[] = blocks
    .filter(({ x, top, width }) => x >= 10 && x + width <= cols - 6 && top <= track - 8)
    .sort((a, b) => a.top - b.top || a.x - b.x)
    .reduce<Block[]>((kept, block) => kept.length < 3 && kept.every(({ x }) => Math.abs(x - block.x) > 12) ? [...kept, block] : kept, [])
    .map((block, i) => ({
      x: noise(block.x, 68) > 0.5 ? block.x + block.width - 2 : block.x - 3, y: Math.min(block.top + 2, track - 5 - SIGN_HEIGHT),
      color: SIGN_TINTS[Math.floor(noise(block.x, 70) * SIGN_TINTS.length)], glyphs: glyphs(block.x + i),
    }));

  let pillars = '';
  for (let x = 2; x < cols; x += 12) pillars += box(x, track + 2, 2, floor - track - 2);
  const deck = box(-1, track, cols + 2, 2);
  const deckRim = box(-1, track, cols + 2, 1);

  let roofs = '';
  let roofRims = '';
  let boxes = '';
  let acLights = '';
  for (let x = -1, i = 0; x < cols * 0.72; i++) {
    const width = Math.round(between(i, 81, 9, 17));
    const left = x < cols * 0.32;
    const top = rows - Math.round(rows * (left ? between(i, 82, 0.13, 0.26) : between(i, 82, 0.05, 0.1)));
    roofs += box(x, top, width, floor - top);
    roofRims += box(x, top, width, 1);
    if (left && noise(i, 83) > 0.4) { // a water tank on legs
      roofs += box(x + 3, top - 3, 1, 3) + box(x + 7, top - 3, 1, 3);
      boxes += box(x + 2, top - 8, 7, 5) + box(x + 3, top - 9, 5, 1);
      roofRims += box(x + 2, top - 8, 7, 1);
    }
    if (noise(i, 84) > 0.35) { // an AC unit with a status light
      boxes += box(x + width - 6, top - 2, 4, 2);
      roofRims += box(x + width - 6, top - 2, 4, 1);
      acLights += box(x + width - 3, top - 1, 1, 1);
    }
    x += width;
  }
  const ledgeX = Math.round(cols * 0.72);
  const ledgeTop = rows - Math.round(rows * 0.24);
  const ledge = box(ledgeX, ledgeTop, cols - ledgeX + 1, floor - ledgeTop);
  const ledgeRim = box(ledgeX, ledgeTop, cols - ledgeX + 1, 1);
  const trim = box(ledgeX, ledgeTop + 1, cols - ledgeX + 1, 1);

  const poles = [[Math.round(cols * 0.05), track - Math.round(rows * 0.3)], [Math.round(cols * 0.36), track - Math.round(rows * 0.22)]];
  const [[x1, y1], [x2, y2]] = poles;
  const pole = poles.map(([x, y]) => box(x, y - 1, 1, floor - y + 1) + box(x - 2, y, 5, 1)).join('');
  const wires = [0, 1].map((k) => `M${x1 + 0.5} ${y1 + 0.5 + k * 1.5}Q${(x1 + x2) / 2 + 0.5} ${(y1 + y2) / 2 + rows * 0.08 + k * 1.5} ${x2 + 0.5} ${y2 + 0.5 + k * 1.5}`).join('');

  return {
    unit, cols, floor, track, tips, far, farRim, farLights, skytree, skytreeDecks, tower, towerDecks, shades, midRim,
    windows, signs, pillars, deck, deckRim, roofs, roofRims, boxes, acLights, ledgeTop, ledge, ledgeRim, trim, pole, wires,
  };
}

/** Lit most of the turn, then the group switches off for a while and back on with short fades. */
function switching(i: number, on: number) {
  const off = between(i, 62, 0.1, 0.45);
  const back = off + between(i, 63, 0.2, 0.4);
  return [[0, on], [off, on], [off + 0.04, on * 0.2], [back, on * 0.2], [back + 0.04, on], [1, on]] as const;
}

const PETAL_COLORS: Record<string, string> = { r: TOKYO.rose, h: TOKYO.pink, d: '#a3004f' };
/** The desktop's neon rose petals in three depths (far, mid, near), each in three tumble frames: open, half, edge-on. */
const PETAL_ART = [
  [['.rh', 'drr'], ['rrh'], ['rh']],
  [['..rh', '.rrh', 'rrr.', 'dr..'], ['.rrh', 'drr.'], ['rrh']],
  [['....rh.', '..rrrhh', '.rrrrh.', 'rrrrh..', 'drr....'], ['...rrh.', '.rrrrhh', 'ddrrr..'], ['..rrh', 'ddrr.']],
].map((frames) => frames.map((rows) => ({
  width: rows[0].length, height: rows.length, paths: canopyPaths({ rows }).paths,
})));
/** The desktop's tumble: the open face while |sin| > 0.66, half above 0.33, else edge-on; mirrored while sin < 0. */
const TUMBLE_EDGES = [0, 0.33, -0.33, 0.66, -0.66];
const tumbleFrame = (sine: number) => (Math.abs(sine) > 0.66 ? 0 : Math.abs(sine) > 0.33 ? 1 : 2);
const SAKURA_ORDER = ['b', 's', 'p', 'l', 'h', 'c'];

/** An unfolded Fold or a tablet: near-square or at least 600 dp wide. */
const isWide = (area: Area) => area.width >= 600 || area.width / area.height > 0.75;

/**
 * The desktop's neon sakura, static: one canopy hangs from the top-left corner. Its lit blossoms glow softly.
 */
function sakura({ clocks, area }: Scene, wide: boolean) {
  const unit = Math.min(4, Math.max(2, Math.round(Math.min(area.width, area.height) / 180)));
  const art = CANOPIES.upper;
  const x = Math.min(-unit, area.width * (wide ? 0.3 : 0.5) - art.width * unit);
  const y = -2 * unit;
  const { paths } = canopyPaths(art);
  const width = art.width * unit;
  const height = art.height * unit;
  const blossoms = art.flowers.map((flower) => ({ x: x + (flower.x + 0.5) * unit, y: y + (flower.y + 0.5) * unit, lit: flower.lit }))
    .filter(({ x: fx, y: fy }) => fx > 0 && fx < area.width && fy > 0 && fy < area.height);
  const lit = blossoms.filter((flower) => flower.lit);
  const tree = (
    <View key="sakura" testID="mapache-sakura" pointerEvents="none" style={{ position: 'absolute', left: x, top: y, width, height }}>
      <Svg width={width} height={height} viewBox={`0 0 ${art.width} ${art.height}`}>
        {SAKURA_ORDER.map((letter) => <Path key={letter} d={paths[letter]} fill={SAKURA_COLORS[letter]} />)}
      </Svg>
    </View>
  );
  if (!lit.length) return [tree];
  // A soft rose halo behind each lit blossom, breathing slowly.
  const halo = piece(800, {
    x: 0, y: 0, width: area.width, height: area.height,
    opacity: wave(clocks[5], noise(0, 103), 0.25, 0.65),
    transform: [],
    children: (
      <Svg width={area.width} height={area.height}>
        <Defs>
          <RadialGradient id="mapache-bloom-0" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={TOKYO.rose} stopOpacity={0.55} />
            <Stop offset="1" stopColor={TOKYO.rose} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        {lit.map((flower, k) => <Circle key={k} testID="mapache-blossom-glow" cx={flower.x} cy={flower.y} r={9 * unit}
          fill="url(#mapache-bloom-0)" />)}
      </Svg>
    ),
  });
  return [halo, tree];
}

/** The desktop tumble's open, half and edge-on frames, one shown at a time; the open frame's rose carries `testID`. */
function tumbling(frames: (typeof PETAL_ART)[number], unit: number, spin: Animated.Value, turn: number,
  colors: Record<string, string>, testID: string) {
  const [open] = frames;
  return frames.map((art, frame) => (
    // Centered on the open frame, so the tumble never shifts the petal sideways.
    <Animated.View key={frame} testID="mapache-petal-frame" style={{
      position: 'absolute', left: ((open.width - art.width) / 2) * unit, top: ((open.height - art.height) / 2) * unit,
      opacity: stepped(spin, turn, TUMBLE_EDGES, (sine) => (tumbleFrame(sine) === frame ? 1 : 0)),
    }}>
      <Svg width={art.width * unit} height={art.height * unit} viewBox={`0 0 ${art.width} ${art.height}`}>
        {Object.entries(art.paths).map(([letter, d]) => (
          <Path key={letter} testID={frame === 0 && letter === 'r' ? testID : undefined} d={d} fill={colors[letter]} />
        ))}
      </Svg>
    </Animated.View>
  ));
}

/** Far petals take on the violet of the night haze; the brighter ones less so. */
const haze = (share: number) =>
  Object.fromEntries(Object.entries(PETAL_COLORS).map(([letter, color]) => [letter, mix(color, TOKYO.violet, share)]));
const DISTANT_COLORS = haze(0.5);
const BRIGHT_COLORS = haze(0.25);

/**
 * Every petal falls far behind the city, for depth (5 on a phone, 7 on a wide screen), spread across the width: the
 * smallest art, small, dim, violet tinted, unlit, on the slowest clocks with a short drift and breeze. One (phone) or
 * two (wide) are a little larger, brighter and less tinted. Drawn before the city, they sink behind the skyline at
 * `horizon` instead of reaching the street.
 */
function distantPetals({ clocks, area }: Scene, wide: boolean, horizon: number) {
  const count = wide ? 7 : 5;
  const brightest = wide ? [1, 5] : [2];
  const base = Math.max(2, Math.round(Math.min(area.width, 600) / 130));
  const frames = PETAL_ART[0];
  const [open] = frames;
  const drift = 0.4 * Math.min(area.height * 0.25, area.width * 0.45);
  return range(count).map((k) => {
    const i = 10 + k;
    const bright = brightest.includes(k);
    const unit = (bright ? 0.9 : 0.75) * base;
    const width = open.width * unit;
    const height = open.height * unit;
    const clock = clocks[[3, 4][k % 2]];
    // Evenly spaced phases, shuffled across the width: a full 1/count of a fall apart, so they never drop together.
    const phase = (((k * 3) % count) + 0.5) / count;
    const sway = between(i, 98, 2, 4) * unit;
    const spin = clocks[pick([0, 1, 2] as const, i, 95)];
    const turn = noise(i, 99);
    const colors = bright ? BRIGHT_COLORS : DISTANT_COLORS;
    return piece(720 + k, {
      x: sway + (area.width - width - drift - 2 * sway) * ((k + 0.25 + 0.5 * noise(i, 94)) / count),
      y: 0, width, height, color: colors.r, opacity: bright ? 0.55 : 0.3,
      transform: [
        { translateY: travel(clock, phase, 1, -2 * height, horizon) },
        { translateX: travel(clock, phase, 1, 0, (drift * horizon) / area.height) },
        { translateX: wave(clocks[pick([5, 6, 10] as const, i, 97)], noise(i, 100), sway) },
        { scaleX: stepped(spin, turn, TUMBLE_EDGES, (sine) => (sine < 0 ? -1 : 1)) },
      ],
      children: tumbling(frames, unit, spin, turn, colors, 'mapache-far-petal'),
    });
  });
}

const CARS = 3;
const CAR = 14;

/**
 * Mapache Neon Tokyo: the desktop's Tokyo night city along the bottom (static layers), its windows switching in
 * warm and cool groups, humming vertical neon signs, blinking aircraft lights on the Skytree, Tokyo Tower and
 * spires, a train crossing the elevated track; the desktop's neon sakura with glowing blossoms, small neon petals
 * falling far behind the city with the wind from the left, one or two of them brighter, and an occasional comet; on wide
 * screens, the Mapache's silhouette on the ledge. The street line stands above the bottom bars
 * so the train stays in view. Nothing rises: the theme's generic particles stay in place (`stillParticles`).
 * Re-composed, not stretched, on wide screens. Within the shared animated element budget, on the shared clocks.
 */
function mapache(scene: Scene) {
  const { clocks, area, palette } = scene;
  const city = tokyo(area);
  const { unit, cols, floor, track } = city;
  const width = cols * unit;
  const height = floor * unit;
  const top = area.height - height;
  const grid = `0 0 ${cols} ${floor}`;
  const layer = (name: string, children: ReactNode) => (
    <View key={name} testID={`mapache-${name}`} pointerEvents="none" style={{ position: 'absolute', left: 0, top, width, height }}>
      <Svg width={width} height={height} viewBox={grid}>{children}</Svg>
    </View>
  );
  const overlay = (index: number, testID: string, d: string, fill: string, opacity: Piece['opacity'], glow?: number) =>
    piece(index, {
      x: 0, y: top, width, height, color: fill, glow, opacity, transform: [],
      children: <Svg width={width} height={height} viewBox={grid}><Path testID={testID} d={d} fill={fill} /></Svg>,
    });

  const back = layer('city', <>
    <Defs>
      {/* The city's own glow, rising from the street like the desktop's city haze. */}
      <RadialGradient id="mapache-haze" cx="50%" cy="100%" rx="75%" ry="100%">
        <Stop offset="0" stopColor={TOKYO.haze} stopOpacity={0.32} />
        <Stop offset="1" stopColor={TOKYO.haze} stopOpacity={0} />
      </RadialGradient>
    </Defs>
    <Rect x={0} y={0} width={cols} height={floor} fill="url(#mapache-haze)" />
    <Path d={city.far} fill={TOKYO.far} fillOpacity={0.75} />
    <Path d={city.farRim} fill={TOKYO.farRim} />
    <Path d={city.farLights[0]} fill={WINDOW_TINTS[0]} fillOpacity={0.35} />
    <Path d={city.farLights[1]} fill={TOKYO.blue} fillOpacity={0.35} />
    <Path d={city.skytree} fill={TOKYO.blue} fillOpacity={0.55} />
    <Path d={city.skytreeDecks} fill={TOKYO.cyan} fillOpacity={0.75} />
    <Path d={city.tower} fill={TOKYO.vermilion} fillOpacity={0.6} />
    <Path d={city.towerDecks} fill={TOKYO.yellow} fillOpacity={0.7} />
    {city.shades.map((d, i) => <Path key={i} d={d} fill={TOKYO.mid[i]} />)}
    <Path testID="mapache-blocks" d={city.midRim} fill={TOKYO.midRim} />
  </>);

  const tips = city.tips.map((d, i) => overlay(300 + i, 'mapache-tip', d, TOKYO.red, wave(clocks[i], noise(i, 64), 0.38, 0.6), 4));

  const windows = city.windows.map((d, i) =>
    overlay(200 + i, 'mapache-windows', d, WINDOW_TINTS[i], along(clocks[[5, 6, 7, 10, 11, 8][i]], noise(i, 61), switching(i, 0.7))));

  // Steady neon with an occasional slow dip, no strobe.
  const signs = city.signs.map((sign, i) => piece(310 + i, {
    x: sign.x * unit, y: top + sign.y * unit, width: 5 * unit, height: SIGN_HEIGHT * unit, color: sign.color, glow: 8,
    opacity: along(clocks[[5, 6, 7][i]], noise(i, 65), [[0, 0.9], [0.45, 0.9], [0.52, 0.3], [0.6, 0.35], [0.68, 0.9], [1, 0.9]]),
    transform: [],
    children: (
      <Svg width={5 * unit} height={SIGN_HEIGHT * unit} viewBox={`0 0 5 ${SIGN_HEIGHT}`}>
        <Rect width={5} height={SIGN_HEIGHT} fill={TOKYO.backing} fillOpacity={0.85} />
        <Path testID="mapache-sign" d={box(0, 0, 5, 1) + box(0, SIGN_HEIGHT - 1, 5, 1) + box(0, 1, 1, SIGN_HEIGHT - 2) + box(4, 1, 1, SIGN_HEIGHT - 2)}
          fill={sign.color} />
        <Path d={sign.glyphs} fill={TOKYO.fg} fillOpacity={0.9} />
      </Svg>
    ),
  }));

  // A train crosses the elevated track in about a third of its 26 s clock, then waits offscreen.
  const length = CARS * (CAR + 1) - 1;
  const cars = range(CARS).map((c) => c * (CAR + 1));
  const train = piece(400, {
    x: 0, y: top + (track - 5) * unit, width: length * unit, height: 5 * unit, opacity: 0.9,
    transform: [{ translateX: along(clocks[10], noise(0, 66), [[0, -length * unit], [0.35, area.width], [1, area.width]]) }],
    children: (
      <Svg width={length * unit} height={5 * unit} viewBox={`0 0 ${length} 5`}>
        <Path testID="mapache-train" d={cars.map((x) => box(x, 0, CAR, 5)).join('')} fill={TOKYO.car} />
        <Path d={cars.map((x) => box(x, 0, CAR, 1)).join('')} fill={TOKYO.carRim} />
        <Path d={cars.map((x) => range(4).map((w) => box(x + 1 + w * 3.5, 1.5, 2, 1.5)).join('')).join('')} fill={TOKYO.glass} fillOpacity={0.8} />
        <Path d={cars.map((x) => box(x, 3.6, CAR, 0.6)).join('')} fill={TOKYO.cyan} fillOpacity={0.85} />
        <Rect x={length - 1} y={2} width={1} height={1} fill={TOKYO.glass} />
      </Svg>
    ),
  });

  const front = layer('street', <>
    <Path d={city.pillars} fill={TOKYO.pillar} />
    <Path d={city.deck} fill={TOKYO.mid[0]} />
    <Path d={city.deckRim} fill={TOKYO.midRim} />
    <Path d={city.roofs} fill={TOKYO.near} />
    <Path d={city.boxes} fill={TOKYO.nearBox} />
    <Path d={city.roofRims} fill={TOKYO.nearRim} />
    <Path d={city.ledge} fill={TOKYO.ledge} />
    <Path d={city.ledgeRim} fill={TOKYO.ledgeRim} />
    <Path d={city.pole} fill={TOKYO.pole} />
    <Path d={city.wires} stroke={TOKYO.wire} strokeOpacity={0.9} strokeWidth={0.5} fill="none" />
  </>);

  const street = [
    overlay(600, 'mapache-ac', city.acLights, TOKYO.green, wave(clocks[2], 0.3, 0.3, 0.6)),
    overlay(601, 'mapache-trim', city.trim, NEON_PINK, wave(clocks[1], 0.5, 0.15, 0.45), 6),
  ];

  // Both comets share the slowest-but-one clock (57 s at normal speed), half a turn apart, so each crosses about
  // once a minute, in about 2.5 s, and they never meet.
  const comets = range(2).map((i) => {
    const clock = clocks[3];
    const at = [0.3, 0.8][i];
    const span = 0.045;
    const length = 72;
    const dx = area.width + 2 * length;
    const dy = dx * 0.3;
    const color = i ? palette.accent : NEON_PINK;
    return piece(500 + i, {
      x: -length * 1.5, y: between(i, 81, 0.06, 0.28) * area.height, width: length, height: 6, color, glow: 8,
      opacity: along(clock, 0, [[0, 0], [at, 0], [at + 0.004, 1], [at + 0.036, 0.8], [at + span, 0], [1, 0]]),
      transform: [
        { translateX: along(clock, 0, [[0, 0], [at, 0], [at + span, dx], [1, dx]]) },
        { translateY: along(clock, 0, [[0, 0], [at, 0], [at + span, dy], [1, dy]]) },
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

  const wide = isWide(area);
  // Far petals sink behind the city, a quarter of its band above the bottom, below the lowest mid block.
  return [...distantPetals(scene, wide, area.height - height * 0.25), back, ...tips, ...windows, ...signs, train, front, ...street, ...(wide ? mapacheOnLedge(scene, city) : []),
    ...sakura(scene, wide), ...comets];
}

/**
 * Wide screens: the desktop's Mapache sits on the ledge in the bottom-right corner, its left edge some 78% across, seen
 * from behind and looking out over the city, as a static near-black silhouette some 12% of the screen tall at the
 * city's pixel size, with a faint neon rim where the city glow catches its top and left edges. It stands in front of
 * the street, so the train passes briefly behind it. A tiny fallen rose lies on the ledge just left of it.
 */
function mapacheOnLedge({ area, palette }: Scene, { unit, cols, floor, ledgeTop }: ReturnType<typeof tokyo>) {
  const art = raccoon(Math.min(44, Math.max(20, Math.round((area.height * 0.12) / unit))));
  const width = art.width * unit;
  const height = art.height * unit;
  const left = (Math.round(cols * 0.83) - Math.floor(art.width / 2)) * unit;
  const top = area.height - (floor - ledgeTop) * unit - height;
  const rose = ROSE.rows[0].length;
  const roseHeight = ROSE.rows.length;
  return [
    <View key="raccoon" testID="mapache-raccoon" pointerEvents="none" style={{ position: 'absolute', left, top, width, height }}>
      <Svg width={width} height={height} viewBox={`0 0 ${art.width} ${art.height}`}>
        <Path testID="mapache-raccoon-body" d={art.body} fill={mix(palette.bg, '#000000', 0.5)} />
        <Path testID="mapache-raccoon-rim" d={art.rim} fill={TOKYO.pink} fillOpacity={0.3} />
      </Svg>
    </View>,
    <View key="rose" testID="mapache-rose" pointerEvents="none" style={{
      position: 'absolute', left: left - (2 + rose) * unit, top: top + height - roseHeight * unit,
      width: rose * unit, height: roseHeight * unit,
    }}>
      <Svg width={rose * unit} height={roseHeight * unit} viewBox={`0 0 ${rose} ${roseHeight}`}>
        {Object.entries(ROSE_PATHS).map(([letter, d]) => <Path key={letter} d={d} fill={ROSE_COLORS[letter]} />)}
      </Svg>
    </View>,
  ];
}

/** A fallen rose lying on its side: the bloom on the left, the stem flat along the ledge, one leaf. */
const ROSE = { rows: ['.hr..l..', 'drrd.ll.', 'ddrsssss'] };
const ROSE_PATHS = canopyPaths(ROSE).paths;
const ROSE_COLORS: Record<string, string> = { r: NEON_PINK, h: TOKYO.pink, d: '#b0174f', s: '#1d4a44', l: '#2a6b5e' };

const SPARKLE = 'M5 0L6.2 3.8L10 5L6.2 6.2L5 10L3.8 6.2L0 5L3.8 3.8Z';
const turning = (clock: Animated.Value, degrees: number) => clock.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${degrees}deg`] });

/**
 * Tokyo Night OLED: a midnight eclipse over Tokyo Bay on true black. A broken crescent burns inside a violet and pink
 * corona whose streamers turn slowly both ways, with a diamond ring bead flaring at its tip; a cyan light trail arcs
 * under it, its glowing head flying the arc now and then; Tokyo Tower stands in its warm landmark light on the left,
 * the Rainbow Bridge and a low skyline line the horizon, and sparse neon reflections shimmer on the black water
 * while a lantern boat crosses the bay. The static layers come from tokyo.tsx; the live pieces run on the shared
 * clocks. The middle of the screen stays dark for content, and the generic particles stay in place as sparse stars.
 */
function eclipse(scene: Scene) {
  const { clocks, area } = scene;
  const layout = bay(area);
  const { moon, r, horizon, tip, samples, tower } = layout;

  const halo = r * 2.4;
  const breath = piece(900, {
    x: moon.x - halo, y: moon.y - halo, width: 2 * halo, height: 2 * halo,
    opacity: wave(clocks[5], 0, 0.2, 0.5), transform: [{ scale: wave(clocks[6], 0.25, 0.05, 1) }],
    children: (
      <Svg width={2 * halo} height={2 * halo}>
        <Defs>
          <RadialGradient id="eclipse-halo" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0.4" stopColor={NIGHT.pink} stopOpacity={0.45} />
            <Stop offset="1" stopColor={NIGHT.pink} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={halo} cy={halo} r={halo} fill="url(#eclipse-halo)" />
      </Svg>
    ),
  });

  // Two rings of tapered streamers, one turning each way, so the corona never looks the same twice.
  const reach = r * 2.2;
  const streamers = range(2).map((ring) => {
    const rays = range(7).map((k) => {
      const angle = (2 * Math.PI * (k + noise(k, 241 + ring))) / 7;
      const length = r * between(k, 243 + ring, 1.35, 2.15);
      const spread = between(k, 245 + ring, 0.08, 0.16);
      const point = (a: number, radius: number) => `${(reach + radius * Math.cos(a)).toFixed(1)} ${(reach + radius * Math.sin(a)).toFixed(1)}`;
      return `M${point(angle - spread, r * 0.96)}Q${point(angle, r * 1.25)} ${point(angle, length)}Q${point(angle, r * 1.25)} ${point(angle + spread, r * 0.96)}Z`;
    });
    return piece(901 + ring, {
      x: moon.x - reach, y: moon.y - reach, width: 2 * reach, height: 2 * reach,
      opacity: wave(clocks[[7, 8][ring]], noise(ring, 247), 0.15, 0.6),
      transform: [{ rotate: turning(clocks[[4, 3][ring]], ring ? -360 : 360) }],
      children: (
        <Svg width={2 * reach} height={2 * reach}>
          <Path testID="eclipse-streamers" d={rays.join('')} fill={ring ? NIGHT.pink : NIGHT.violet} fillOpacity={0.3} />
        </Svg>
      ),
    });
  });

  // Baily's last bead: a diamond ring at the crescent's upper tip that flares once per turn.
  const flare = [[0, 0.3], [0.42, 0.3], [0.46, 1], [0.54, 0.45], [0.62, 0.3], [1, 0.3]] as const;
  const bead = piece(903, {
    x: tip.x - 8, y: tip.y - 8, width: 16, height: 16, color: NIGHT.pink, glow: 12,
    opacity: along(clocks[9], 0.2, flare),
    transform: [{ scale: along(clocks[9], 0.2, flare.map(([key, value]) => [key, 0.5 + value] as const)) }],
    children: <Svg width={16} height={16} viewBox="0 0 10 10"><Path testID="eclipse-bead" d={SPARKLE} fill="#ffffff" /></Svg>,
  });

  const twinkles = range(5).map((i) => {
    const size = between(i, 251, 5, 8);
    let x = between(i, 252, 0.04, 0.96) * area.width;
    const y = between(i, 253, 0.05, 0.55) * horizon;
    if (Math.hypot(x - moon.x, y - moon.y) < r * 1.4) x = area.width - x; // never inside the eclipse
    return piece(910 + i, {
      x, y, width: size, height: size, color: i % 2 ? NIGHT.cyan : NIGHT.fg, glow: 5,
      opacity: wave(clocks[i % 3], noise(i, 254), 0.35, 0.4, 1 + (i % 2)),
      transform: [{ scale: wave(clocks[(i + 1) % 3], noise(i, 255), 0.3, 0.8) }],
      children: <Svg width={size} height={size} viewBox="0 0 10 10"><Path d={SPARKLE} fill={i % 2 ? NIGHT.cyan : NIGHT.fg} /></Svg>,
    });
  });

  // The trail's head flies the whole arc in about a third of its 28 s clock, then the sky waits for the next pass.
  const flight = 0.36;
  const keys = samples.map((_, k) => (flight * k) / (samples.length - 1));
  const head = piece(920, {
    x: -13, y: -2, width: 26, height: 4, color: NIGHT.cyan, glow: 10,
    opacity: along(clocks[7], 0, [[0, 0], [0.02, 1], [flight - 0.04, 1], [flight, 0], [1, 0]]),
    transform: [
      { translateX: along(clocks[7], 0, [...samples.map(({ x }, k) => [keys[k], x] as const), [1, samples[samples.length - 1].x]]) },
      { translateY: along(clocks[7], 0, [...samples.map(({ y }, k) => [keys[k], y] as const), [1, samples[samples.length - 1].y]]) },
      { rotate: clocks[7].interpolate({
        inputRange: [...keys, 1], outputRange: [...samples, samples[samples.length - 1]].map(({ angle }) => `${angle.toFixed(1)}deg`),
      }) },
    ],
    children: (
      <Svg width={26} height={4} viewBox="0 0 26 4">
        {range(5).map((step) => (
          <Rect key={step} x={step * 4} y={step < 2 ? 1.5 : 1} width={4} height={step < 2 ? 1 : 2} fill={NIGHT.cyan} fillOpacity={0.15 + step * 0.17} />
        ))}
        <Rect testID="eclipse-trail-head" x={20} y={0.5} width={5} height={3} rx={1.5} fill="#ffffff" />
      </Svg>
    ),
  });

  const scale = tower.width / 100;
  const deck = piece(930, {
    x: tower.left + TOWER_DECK.x * scale, y: tower.top + TOWER_DECK.y * scale,
    width: TOWER_DECK.width * scale, height: TOWER_DECK.height * scale, color: NIGHT.amber, glow: 8,
    opacity: wave(clocks[6], 0.1, 0.2, 0.5), transform: [],
    children: (
      <Svg width={TOWER_DECK.width * scale} height={TOWER_DECK.height * scale}>
        <Rect testID="eclipse-deck" width={TOWER_DECK.width * scale} height={TOWER_DECK.height * scale} fill={NIGHT.lamp} fillOpacity={0.4} />
      </Svg>
    ),
  });
  const light = piece(931, {
    x: tower.left + tower.width / 2 - 2, y: tower.top - 2, width: 4, height: 4, color: NIGHT.red, glow: 6,
    opacity: along(clocks[0], 0, [[0, 0.1], [0.5, 0.1], [0.55, 1], [0.68, 1], [0.75, 0.1], [1, 0.1]]), transform: [],
    children: <Svg width={4} height={4}><Circle testID="eclipse-tower-light" cx={2} cy={2} r={2} fill={NIGHT.red} /></Svg>,
  });

  // Sparse glints shimmer on the water under the eclipse, the tower and the bridge, widening and dimming in place.
  const water = area.height - horizon;
  const columns = [
    ...range(6).map((k) => ({ x: moon.x + between(k, 261, -0.3, 0.3) * r, color: k % 2 ? NIGHT.violet : NIGHT.pink, span: r * 0.7 })),
    ...range(3).map((k) => ({ x: tower.left + tower.width * between(k, 262, 0.35, 0.65), color: k % 2 ? NIGHT.vermilion : NIGHT.amber, span: tower.width * 0.35 })),
    ...range(3).map((k) => ({ x: area.width * between(k, 263, 0.52, 0.95), color: k % 2 ? NIGHT.blue : NIGHT.cyan, span: 16 })),
  ];
  const glints = columns.map(({ x, color, span }, i) => {
    const width = between(i, 264, 8, Math.max(10, span));
    return piece(940 + i, {
      x: x - width / 2, y: horizon + between(i, 265, 0.08, 0.9) * water, width, height: 1.5, color, glow: 4,
      opacity: wave(clocks[i % 3], noise(i, 266), 0.3, 0.4, 1 + (i % 2)),
      transform: [
        { translateX: wave(clocks[[5, 6, 10][i % 3]], noise(i, 267), between(i, 268, 2, 7)) },
        { scaleX: wave(clocks[(i + 1) % 3], noise(i, 269), 0.35, 0.85) },
      ],
      children: <Svg width={width} height={1.5}><Rect testID="eclipse-glint" width={width} height={1.5} rx={0.75} fill={color} /></Svg>,
    });
  });

  // A yakatabune, its paper lanterns lit, drifts across the bay about once every 74 s, rocking gently.
  const size = Math.min(1.6, Math.max(1, Math.min(area.width, area.height) / 390));
  const [boatWidth, boatHeight] = [36 * size, 14 * size];
  const boat = piece(960, {
    x: 0, y: horizon + water * 0.42, width: boatWidth, height: boatHeight, opacity: 0.95,
    transform: [
      { translateX: travel(clocks[4], 0.3, 1, -boatWidth, area.width + boatWidth) },
      { rotate: swing(clocks[1], 0, 1.5) },
    ],
    children: (
      <Svg width={boatWidth} height={boatHeight} viewBox="0 0 36 14">
        <Path d="M4 4L8 2H28L32 4Z" fill={NIGHT.black} stroke={NIGHT.amber} strokeOpacity={0.45} strokeWidth={0.5} />
        <Rect x={6} y={4} width={24} height={4} fill={NIGHT.black} />
        <Rect x={7} y={5} width={22} height={2} fill={NIGHT.amber} fillOpacity={0.75} />
        <Path testID="eclipse-boat" d="M1 8H35L32 11H4Z" fill={NIGHT.black} stroke={NIGHT.amber} strokeOpacity={0.5} strokeWidth={0.5} />
        {[9, 15, 21, 27].map((x, k) => <Circle key={x} cx={x} cy={3.2} r={0.9} fill={k % 2 ? NIGHT.red : NIGHT.lamp} />)}
        <Path d="M6 12.4h6v0.6h-6zM15 12.6h7v0.5h-7zM25 12.4h5v0.6h-5z" fill={NIGHT.amber} fillOpacity={0.3} />
      </Svg>
    ),
  });

  return [skyLayer(layout), breath, ...streamers, moonLayer(layout), bead, ...twinkles, head, bayLayer(layout), towerLayer(layout),
    deck, light, ...glints, boat];
}

/** `stillParticles`: this theme keeps that many generic particles, twinkling and swaying in place, never drifting up. */
type Motif = { id: string; draw: (scene: Scene) => ReactNode[]; stillParticles?: number };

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
  'Mapache Neon Tokyo': { id: 'mapache', draw: mapache, stillParticles: 28 },
  'Tokyo Night OLED': { id: 'eclipse', draw: eclipse, stillParticles: 14 },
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
