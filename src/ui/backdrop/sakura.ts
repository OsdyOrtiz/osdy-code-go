import { mix } from '../palette';
import { noise } from './motion';

// The neon sakura of the desktop's Mapache Neon Tokyo scene (osdy-code-desktop
// themes/examples/mapache-neon-tokyo.json, sakuraCanopy): limbs from a screen corner and five-lobed blossom sprays,
// baked once into pixel rows of color letters.

const ROSE = '#ff007c';
const PINK = '#ff86e5';
const STORM = '#1f2335';

/** Pixel colors: branch, shaded and half-open lobes, open faces, their pale rim and magenta centers. */
export const SAKURA_COLORS: Record<string, string> = {
  b: mix(STORM, ROSE, 0.3), s: mix(ROSE, STORM, 0.35), p: mix(PINK, ROSE, 0.35), l: PINK, h: '#ffd6f6', c: ROSE,
};

const FACE = ['...hh', '...lll', 'hl.lll.ll', 'llllcllll', '.lllllll', '..lllll', '.lll.lll', '..ll.ll'];
const HALF = ['..ppp', '.pppp.pp', 'pppppppp', 'pppcppp', '.pppppp', '..pp.pp'];
const SHADE = ['...sss', '.sssss', 'ssssssss', 'ssssssss', '.ssssss', '..ss.ss'];
const BUD = ['.hh', 'ppp', '.s'];

type Limb = [number, number, number][];
type Spray = [number, number, number, boolean?];
export type Canopy = { width: number; height: number; rows: string[]; flowers: { x: number; y: number; lit: boolean }[] };

/** Art pixels measured inward from the attached top-left corner. */
function canopy(width: number, height: number, limbs: Limb[], sprays: Spray[]): Canopy {
  const rows = Array.from({ length: height }, () => '.'.repeat(width));
  const flowers: Canopy['flowers'] = [];
  const ink = (x: number, y: number, run: string) => {
    if (y < 0 || y >= height || x >= width) return;
    const visible = run.slice(Math.max(0, -x), width - x);
    if (!visible) return;
    const at = Math.max(0, x);
    rows[y] = rows[y].slice(0, at) + visible + rows[y].slice(at + visible.length);
  };
  for (const limb of limbs) {
    for (let j = 1; j < limb.length; j++) {
      const [x, y, thick] = limb[j - 1];
      const [x1, y1, thin] = limb[j];
      const steps = Math.max(Math.abs(x1 - x), Math.abs(y1 - y));
      for (let i = 0; i <= steps; i++) {
        const k = i / steps;
        const u = Math.round(x + (x1 - x) * k);
        const v = Math.round(y + (y1 - y) * k);
        const size = Math.round(thick + (thin - thick) * k);
        for (let r = 0; r < size; r++) ink(u, v + r, 'b'.repeat(size));
      }
    }
  }
  const stamp = (shape: string[], x: number, y: number) => shape.forEach((row, r) => {
    for (const run of row.matchAll(/[a-z]+/g)) ink(x + (run.index ?? 0), y + r, run[0]);
  });
  for (const [u, v, side] of sprays) {
    if (u >= 77 || v >= 46) continue;
    const tilt = (u + v) % 2 ? 1 : -1;
    stamp(SHADE, u - 4 - side * 6, v - 2 + tilt * 2);
    stamp(HALF, u - 4 + side * 6, v - 3 - tilt * 2);
  }
  for (const [u, v, side, glowing] of sprays) {
    const x = u + Math.round(6 * noise(u, v) - 3);
    stamp(FACE, x - 4, v - 3);
    if (glowing) stamp(BUD, x + 4 * side, v - 2);
    flowers.push({ x, y: v, lit: !!glowing });
  }
  return { width, height, rows, flowers };
}

/** The desktop's canopy hanging from a top corner (its second, rising canopy is not drawn on the phone). */
export const CANOPIES = {
  upper: canopy(93, 58, [
    [[1, -4, 4], [10, 6, 4], [23, 16, 4], [39, 20, 3], [57, 14, 2], [74, 15, 1], [87, 10, 1]],
    [[-2, 5, 4], [7, 13, 4], [12, 24, 3], [8, 38, 2], [14, 51, 1]],
    [[23, 17, 3], [31, 26, 2], [42, 30, 2], [56, 39, 1]], [[39, 20, 2], [47, 8, 2], [56, 0, 1]],
    [[9, 7, 2], [23, 5, 2], [32, 0, 1]], [[67, 15, 2], [73, 23, 1]],
  ], [[4, 7, -1], [23, 3, 1], [2, 19, -1], [12, 29, -1], [6, 41, 1], [13, 51, -1, true],
    [30, 20, -1], [46, 32, -1], [50, 7, 1], [65, 16, 1, true], [85, 12, 1]]),
};

/** One SVG path per color letter, merging each row's runs. */
export function canopyPaths({ rows }: Pick<Canopy, 'rows'>) {
  const paths: Record<string, string> = {};
  rows.forEach((row, y) => {
    for (const run of row.matchAll(/([a-z])\1*/g)) {
      paths[run[1]] = (paths[run[1]] ?? '') + `M${run.index ?? 0} ${y}h${run[0].length}v1h${-run[0].length}z`;
    }
  });
  return { paths };
}
