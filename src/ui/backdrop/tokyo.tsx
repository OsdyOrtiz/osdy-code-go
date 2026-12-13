import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { between, noise } from './motion';

// Tokyo Night OLED's own scene: a midnight eclipse over Tokyo Bay. Everything here is static geometry and static
// layers, laid out from the screen size; motifs.tsx animates the few live pieces on the shared clocks.

type Area = { width: number; height: number };
type Point = { x: number; y: number };

/** Tokyo Night colors over true black. */
export const NIGHT = {
  black: '#000000', fg: '#c0caf5', blue: '#7aa2f7', cyan: '#7dcfff', violet: '#bb9af7', pink: '#ff86e5',
  red: '#f7768e', amber: '#e0af68', vermilion: '#df5846', rim: '#24283b', moonlight: '#e4e8ff', lamp: '#ffd9a0',
} as const;

const range = (count: number) => Array.from({ length: count }, (_, index) => index);
const dash = (x: number, y: number, width: number, height: number) => `M${x.toFixed(1)} ${y.toFixed(1)}h${width.toFixed(1)}v${height}h${(-width).toFixed(1)}z`;
const polar = ({ x, y }: Point, angle: number, radius: number): Point => ({ x: x + radius * Math.cos(angle), y: y + radius * Math.sin(angle) });
const at = ({ x, y }: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`;

/** Tokyo Tower in a 100 × 240 frame: aerial, top deck, tapering shaft, main deck, and splayed legs under an arch. */
const TOWER = 'M49.5 0H50.5V40H52V70H56V76H54L59 130H64V142H62Q70 200 92 240H70Q60 190 50 186Q40 190 30 240H8'
  + 'Q30 200 38 142H36V130H41L46 76H44V70H48V40H49.5Z';
const TOWER_BOX = { width: 100, height: 240 };
export const TOWER_DECK = { x: 36, y: 130, width: 28, height: 12 };

/** The lattice: ribs and cross bracing in the shaft, then the legs, each side between the arch and the outer edge. */
function lattice() {
  let d = '';
  const shaft = (y: number) => 4 + ((y - 76) / 54) * 5;
  for (let y = 76; y < 130; y += 9) {
    const [a, b] = [shaft(y), shaft(y + 9)];
    d += `M${50 - a} ${y}L${50 + b} ${y + 9}M${50 + a} ${y}L${50 - b} ${y + 9}M${50 - a} ${y}H${50 + a}`;
  }
  const outer = (y: number) => 12 + 30 * ((y - 142) / 98) ** 1.6;
  for (let y = 142; y < 186; y += 11) {
    const [a, b] = [outer(y), outer(y + 11)];
    d += `M${50 - a} ${y}L${50 + b} ${y + 11}M${50 + a} ${y}L${50 - b} ${y + 11}M${50 - a} ${y}H${50 + a}`;
  }
  const inner = (y: number) => 20 * Math.sqrt((y - 186) / 54);
  for (let y = 186; y < 240; y += 13.5) {
    const next = Math.min(240, y + 13.5);
    for (const side of [-1, 1]) {
      d += `M${50 + side * inner(y)} ${y}L${50 + side * outer(next)} ${next}M${50 + side * outer(y)} ${y}L${50 + side * inner(next)} ${next}`;
    }
  }
  return d;
}

/** An unfolded Fold or a tablet: near-square or at least 600 dp wide. */
const isWide = (area: Area) => area.width >= 600 || area.width / area.height > 0.75;
/** 0 in the middle of the screen, 1 at an edge: the skyline rises toward the edges so the middle stays calm. */
const edge = (x: number, width: number) => Math.min(1, Math.abs(x / width - 0.5) * 2) ** 2;

/**
 * The scene laid out for one screen. The eclipse sits high on the right, Tokyo Tower stands on the left of the bay,
 * and the light trail arcs between them under the eclipse, so the middle of the screen stays dark for content.
 * Sizes follow the shorter side, capped, so an unfolded screen gets a bigger sky rather than a blown-up phone.
 */
export function bay(area: Area) {
  const { width, height } = area;
  const wide = isWide(area);
  const short = Math.min(width, height);
  const r = Math.max(40, Math.min(short * 0.15, height * 0.12, 120));
  const moon = { x: width * 0.7, y: Math.max(height * 0.15, r * 1.6) };
  const horizon = height * (wide ? 0.8 : 0.83);

  // The broken crescent: the moon's disc minus a copy shifted toward the upper right, lit along the lower left.
  const toward = -Math.PI / 4;
  const shift = r * 0.16;
  const middle = polar(moon, toward, shift / 2);
  const reach = Math.sqrt(r * r - (shift / 2) ** 2);
  const across = toward + Math.PI / 2;
  const tip = polar(middle, across, -reach);
  const tail = polar(middle, across, reach);
  const crescent = `M${at(tip)}A${r} ${r} 0 1 0 ${at(tail)}A${r} ${r} 0 0 1 ${at(tip)}Z`;
  const lit = toward + Math.PI;
  const fractures = [-0.5, 0.15, 0.62].map((turn) =>
    `M${at(polar(moon, lit + turn, r * 0.7))}L${at(polar(moon, lit + turn, r * 1.06))}`);

  // The light trail: a quadratic arc from offscreen left, up under the eclipse, out past the right edge.
  const end = { x: width * 1.08, y: moon.y + r * 2.1 };
  const start = { x: -width * 0.08, y: Math.min(height * 0.46, end.y + height * 0.12) };
  const bend = { x: width * 0.42, y: moon.y - r * 0.2 };
  const arc = (drop: number) => `M${at({ ...start, y: start.y + drop })}Q${at({ ...bend, y: bend.y + drop })} ${at({ ...end, y: end.y + drop })}`;
  const trail = arc(0);
  const rail = arc(3);
  const samples = range(17).map((k) => {
    const t = k / 16;
    const u = 1 - t;
    const point = { x: u * u * start.x + 2 * u * t * bend.x + t * t * end.x, y: u * u * start.y + 2 * u * t * bend.y + t * t * end.y };
    const dx = 2 * u * (bend.x - start.x) + 2 * t * (end.x - bend.x);
    const dy = 2 * u * (bend.y - start.y) + 2 * t * (end.y - bend.y);
    return { ...point, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
  });

  const towerHeight = Math.min(height * 0.3, width * 0.62, 320);
  const towerWidth = (towerHeight * TOWER_BOX.width) / TOWER_BOX.height;
  const tower = { left: width * (wide ? 0.16 : 0.17) - towerWidth / 2, top: horizon - towerHeight, width: towerWidth, height: towerHeight };

  return { area, r, moon, horizon, tip, crescent, fractures, trail, rail, samples, tower };
}

export type Bay = ReturnType<typeof bay>;

const full = (key: string, { width, height }: Area, children: ReactNode) => (
  <View key={key} testID={`eclipse-${key}`} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height }}>
    <Svg width={width} height={height}>{children}</Svg>
  </View>
);

/** Sparse stars, the corona's static glow and the light trail's long exposure, behind everything else. */
export function skyLayer({ area, moon, r, horizon, trail, rail }: Bay) {
  const stars = range(30).map((i) => ({
    x: between(i, 201, 0, area.width), y: between(i, 202, 0.02, 0.9) * horizon * 0.8,
    size: between(i, 203, 0.4, 1.1), opacity: between(i, 204, 0.15, 0.55),
    color: i % 7 === 0 ? NIGHT.cyan : i % 5 === 0 ? NIGHT.violet : NIGHT.fg,
  }));
  const corona = r * 2.6;
  return full('sky', area, <>
    <Defs>
      <RadialGradient id="eclipse-corona" cx="50%" cy="50%" rx="50%" ry="50%">
        <Stop offset="0.34" stopColor={NIGHT.violet} stopOpacity={0.6} />
        <Stop offset="0.5" stopColor={NIGHT.pink} stopOpacity={0.26} />
        <Stop offset="0.72" stopColor={NIGHT.violet} stopOpacity={0.07} />
        <Stop offset="1" stopColor={NIGHT.violet} stopOpacity={0} />
      </RadialGradient>
    </Defs>
    {stars.map((star, i) => <Circle key={i} cx={star.x} cy={star.y} r={star.size} fill={star.color} fillOpacity={star.opacity} />)}
    <Circle cx={moon.x} cy={moon.y} r={corona} fill="url(#eclipse-corona)" />
    {/* A wide faint glow, then a thin core, with a violet rail beside it like a long exposure. */}
    <Path d={trail} stroke={NIGHT.cyan} strokeOpacity={0.07} strokeWidth={7} fill="none" />
    <Path d={rail} stroke={NIGHT.violet} strokeOpacity={0.14} strokeWidth={0.8} fill="none" />
    <Path testID="eclipse-trail" d={trail} stroke={NIGHT.cyan} strokeOpacity={0.38} strokeWidth={1.1} fill="none" />
  </>);
}

/** The moon's pure black disc, its luminous crescent and the black fractures that break it. */
export function moonLayer({ area, moon, r, crescent, fractures }: Bay) {
  return full('moon', area, <>
    <Circle testID="eclipse-disc" cx={moon.x} cy={moon.y} r={r} fill={NIGHT.black} />
    <Circle cx={moon.x} cy={moon.y} r={r} stroke={NIGHT.violet} strokeOpacity={0.22} strokeWidth={0.8} fill="none" />
    <Path d={crescent} stroke={NIGHT.violet} strokeOpacity={0.14} strokeWidth={r * 0.22} fill="none" />
    <Path d={crescent} stroke={NIGHT.pink} strokeOpacity={0.3} strokeWidth={r * 0.09} fill="none" />
    <Path testID="eclipse-crescent" d={crescent} fill={NIGHT.moonlight} />
    {fractures.map((d, i) => <Path key={i} testID="eclipse-fracture" d={d} stroke={NIGHT.black} strokeWidth={Math.max(1.5, r * 0.045)} fill="none" />)}
  </>);
}

/** The skyline along the horizon, the Rainbow Bridge on the right, and the bay's still neon reflections. */
export function bayLayer({ area, moon, r, horizon, tower }: Bay) {
  const { width, height } = area;
  let skyline = '';
  let rims = '';
  const lights = ['', '', ''];
  for (let x = -4, i = 0; x < width; i++) {
    const w = Math.round(between(i, 211, 6, 18));
    const h = height * (0.008 + 0.018 * noise(i, 212) + 0.035 * edge(x + w / 2, width));
    skyline += dash(x, horizon - h, w, h);
    rims += dash(x, horizon - h, w, 0.8);
    for (let k = 0; k < 3; k++) {
      if (noise(i, 213 + k) < 0.62) continue;
      lights[Math.floor(noise(i, 216 + k) * 3)] += dash(x + 1 + noise(i, 219 + k) * (w - 3), horizon - h + 2 + noise(i, 222 + k) * Math.max(1, h - 4), 1.2, 1.2);
    }
    x += w + (noise(i, 225) > 0.8 ? 3 : 0);
  }

  // The Rainbow Bridge: two pylons, a cable that dips between them, and a dotted line of deck lights.
  const [anchorA, pylonA, pylonB, anchorB] = [0.5, 0.6, 0.88, 0.98].map((share) => width * share);
  const deck = horizon - Math.max(6, height * 0.012);
  const peak = horizon - height * 0.055;
  const pylons = dash(pylonA - 1.2, peak, 2.4, horizon - peak) + dash(pylonB - 1.2, peak, 2.4, horizon - peak);
  const cable = `M${anchorA} ${deck}Q${(anchorA + pylonA) / 2} ${deck - (deck - peak) * 0.2} ${pylonA} ${peak}`
    + `Q${(pylonA + pylonB) / 2} ${deck - 4} ${pylonB} ${peak}Q${(pylonB + anchorB) / 2} ${deck - (deck - peak) * 0.2} ${anchorB} ${deck}`;

  const water = height - horizon;
  const column = (count: number, center: number, span: number, salt: number) => range(count).map((k) => {
    const y = horizon + 3 + (water - 8) * (k / (count - 1)) ** 1.3;
    const w = span * (1.3 - (0.9 * k) / count) * (0.55 + 0.45 * noise(k, salt));
    return dash(center - w / 2 + (noise(k, salt + 1) - 0.5) * span * 0.3, y, w, 1.2);
  });
  const eclipse = column(9, moon.x, r, 231);
  const towerX = tower.left + tower.width / 2;
  const landmark = column(8, towerX, tower.width * 0.4, 233);
  const bridge = [pylonA, pylonB].flatMap((x, side) => column(5, x, 6, 235 + side * 2));
  return full('bay', area, <>
    <Defs>
      <RadialGradient id="eclipse-mist" cx="50%" cy="50%" rx="50%" ry="50%">
        <Stop offset="0" stopColor={NIGHT.violet} stopOpacity={0.12} />
        <Stop offset="1" stopColor={NIGHT.violet} stopOpacity={0} />
      </RadialGradient>
    </Defs>
    <Ellipse cx={width / 2} cy={horizon} rx={width * 0.7} ry={height * 0.05} fill="url(#eclipse-mist)" />
    <Path d={skyline} fill={NIGHT.black} />
    <Path d={rims} fill={NIGHT.rim} />
    <Path d={lights[0]} fill={NIGHT.amber} fillOpacity={0.45} />
    <Path d={lights[1]} fill={NIGHT.blue} fillOpacity={0.45} />
    <Path d={lights[2]} fill={NIGHT.violet} fillOpacity={0.45} />
    <Path d={pylons} fill={NIGHT.black} stroke={NIGHT.fg} strokeOpacity={0.25} strokeWidth={0.6} />
    <Path d={cable} stroke={NIGHT.fg} strokeOpacity={0.3} strokeWidth={0.7} fill="none" />
    <Path d={`M${anchorA} ${deck}H${anchorB}`} stroke={NIGHT.fg} strokeOpacity={0.5} strokeWidth={1} strokeDasharray="1.2 5" fill="none" />
    <Circle cx={pylonA} cy={peak - 1} r={1} fill={NIGHT.red} />
    <Circle cx={pylonB} cy={peak - 1} r={1} fill={NIGHT.red} />
    <Rect testID="eclipse-horizon" x={0} y={horizon} width={width} height={1} fill={NIGHT.violet} fillOpacity={0.28} />
    <Path testID="eclipse-reflection" d={eclipse.filter((_, k) => k % 2 === 0).join('')} fill={NIGHT.pink} fillOpacity={0.3} />
    <Path testID="eclipse-reflection" d={eclipse.filter((_, k) => k % 2 === 1).join('')} fill={NIGHT.violet} fillOpacity={0.24} />
    <Path testID="eclipse-reflection" d={landmark.join('')} fill={NIGHT.amber} fillOpacity={0.26} />
    <Path testID="eclipse-reflection" d={bridge.join('')} fill={NIGHT.cyan} fillOpacity={0.2} />
  </>);
}

/** Tokyo Tower in its warm landmark lighting: a black silhouette with an amber outline and vermilion lattice. */
export function towerLayer({ tower }: Bay) {
  const { left, top, width, height } = tower;
  return (
    <View key="tower" testID="eclipse-tower-frame" pointerEvents="none" style={{ position: 'absolute', left, top, width, height }}>
      <Svg width={width} height={height} viewBox={`0 0 ${TOWER_BOX.width} ${TOWER_BOX.height}`}>
        <Defs>
          <RadialGradient id="eclipse-landmark" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={NIGHT.amber} stopOpacity={0.14} />
            <Stop offset="1" stopColor={NIGHT.amber} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={50} cy={150} rx={50} ry={95} fill="url(#eclipse-landmark)" />
        <Path testID="eclipse-tower" d={TOWER} fill={NIGHT.black} stroke={NIGHT.amber} strokeOpacity={0.6} strokeWidth={0.9} />
        <Path d={lattice()} stroke={NIGHT.vermilion} strokeOpacity={0.5} strokeWidth={0.6} fill="none" />
        <Rect x={44} y={70} width={12} height={6} fill={NIGHT.amber} fillOpacity={0.65} />
        <Rect x={45} y={72} width={10} height={1.4} fill={NIGHT.lamp} />
        <Rect {...TOWER_DECK} fill={NIGHT.amber} fillOpacity={0.55} />
        <Rect x={37} y={132} width={26} height={2} fill={NIGHT.lamp} fillOpacity={0.9} />
        <Rect x={37} y={138} width={26} height={2} fill={NIGHT.lamp} fillOpacity={0.7} />
        <Path d="M50 0V40" stroke={NIGHT.fg} strokeOpacity={0.6} strokeWidth={0.8} />
      </Svg>
    </View>
  );
}
