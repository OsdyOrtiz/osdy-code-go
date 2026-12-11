/** One desktop theme as the phone stores it: its own colors, the rest is derived. */
export type ThemeSource = {
  name: string;
  light: boolean;
  bg: string;
  fg: string;
  accent: string;
  info: string;
  success: string;
  danger: string;
  warning: string;
  amber: string;
  teal: string;
  magenta: string;
  muted?: string;
  faint?: string;
  raised?: string;
  border?: string;
  /** A scene theme's backdrop colors. */
  sky?: readonly string[];
};

export type Palette = {
  bg: string;
  fg: string;
  accent: string;
  brand: string;
  amber: string;
  teal: string;
  magenta: string;
  wordmarkOsdy: string;
  ok: string;
  warn: string;
  danger: string;
  window: string;
  panel: string;
  screen: string;
  popover: string;
  surface: string;
  raised: string;
  hover: string;
  well: string;
  border: string;
  muted: string;
  faint: string;
  onAccent: string;
  glass: string;
  glassBorder: string;
  /** Five stops, darkest first. */
  sky: readonly [string, string, string, string, string];
};

const rgb = (hex: string) => {
  const value = parseInt(hex.slice(1, 7), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255] as const;
};
const toHex = (channels: readonly number[]) =>
  `#${channels.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`;

/** Linear blend like the desktop's `mix`: `t = 0` is `a`, `t = 1` is `b`. */
export function mix(a: string, b: string, t: number) {
  const x = rgb(a);
  const y = rgb(b);
  return toHex(x.map((c, i) => c + (y[i] - c) * t));
}

export function luminance(hex: string) {
  const [r, g, b] = rgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

export const alpha = (hex: string, opacity: number) => `rgba(${rgb(hex).join(', ')}, ${opacity})`;

function skyOf(source: ThemeSource): Palette['sky'] {
  const { bg, accent, sky } = source;
  if (!sky?.length) {
    return [mix(bg, '#000000', 0.4), mix(bg, accent, 0.06), mix(bg, accent, 0.14), mix(bg, accent, 0.26), mix(bg, accent, 0.4)];
  }
  const stops = [...sky].sort((a, b) => luminance(a) - luminance(b));
  const at = (i: number) => {
    const position = (i / 4) * (stops.length - 1);
    const low = Math.floor(position);
    return mix(stops[low], stops[Math.min(low + 1, stops.length - 1)], position - low);
  };
  return [at(0), at(1), at(2), at(3), at(4)];
}

/** The phone's color roles from a desktop theme, mixed the way the Neon Console artboard derives them. */
export function paletteOf(source: ThemeSource): Palette {
  const { bg, fg, accent } = source;
  const tint = mix(fg, accent, 0.5);
  const darker = luminance(bg) < luminance(fg) ? bg : fg;
  return {
    bg, fg, accent,
    brand: source.info,
    amber: source.amber,
    teal: source.teal,
    magenta: source.magenta,
    wordmarkOsdy: source.info,
    ok: source.success,
    warn: source.warning,
    danger: source.danger,
    window: mix(bg, tint, 0.03),
    panel: mix(bg, tint, 0.047),
    screen: mix(bg, tint, 0.053),
    popover: mix(bg, tint, 0.064),
    surface: mix(bg, tint, 0.09),
    raised: source.raised ?? mix(bg, tint, 0.15),
    hover: mix(bg, tint, 0.22),
    well: mix(bg, tint, 0.02),
    border: source.border ?? mix(bg, tint, 0.19),
    muted: source.muted ?? mix(fg, bg, 0.3),
    faint: source.faint ?? mix(fg, bg, 0.5),
    onAccent: luminance(accent) > 0.45 ? mix(darker, '#000000', 0.1) : '#ffffff',
    glass: alpha(bg, 0.9),
    glassBorder: alpha(fg, 0.09),
    sky: skyOf(source),
  };
}
