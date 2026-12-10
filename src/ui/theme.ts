import { StyleSheet } from 'react-native';
import { paletteOf, type Palette } from './palette';
import { themeCatalog } from './themeCatalog';

/** Mapache Neon Tokyo, the desktop's default theme, exactly as the Neon Console artboard draws it. */
const neonConsole: Palette = {
  bg: '#15112b',
  fg: '#c0caf5',
  accent: '#bb9af7',
  brand: '#739bfd',
  amber: '#e0af68',
  teal: '#7dcfff',
  magenta: '#d698e0',
  wordmarkOsdy: '#7aa2f7',
  ok: '#8ccf7e',
  warn: '#e5c07b',
  danger: '#e06c75',
  // Neon Console artboard color-mix(in srgb, ...), rounded to 8-bit channels.
  window: '#1a1731',
  panel: '#1d1834',
  screen: '#1e1a36',
  popover: '#201b38',
  surface: '#241f3d',
  raised: '#2e2849',
  hover: '#3a3358',
  well: '#18142f',
  border: '#373054',
  muted: '#9096bc',
  faint: '#6e7194',
  onAccent: '#221c3b',
  glass: 'rgba(21, 17, 43, 0.90)',
  glassBorder: 'rgba(192, 202, 245, 0.09)',
  sky: ['#0c0a22', '#1a1240', '#2a1a52', '#45206a', '#6a2a78'],
};

export const DEFAULT_THEME = 'Mapache Neon Tokyo';
const THEME_KEY = 'theme';

export const themes = themeCatalog.map((source) => ({
  name: source.name,
  light: source.light,
  palette: source.name === DEFAULT_THEME ? neonConsole : paletteOf(source),
}));
export type Theme = (typeof themes)[number];

const byName = (name: string | null | undefined) => themes.find((theme) => theme.name === name);
let active: Theme = byName(DEFAULT_THEME)!;
let version = 0;
const listeners = new Set<() => void>();

// Required lazily: suites with hand-built React Native mocks cannot load the native store.
function secureStore(): typeof import('expo-secure-store') | undefined {
  try {
    return require('expo-secure-store') as typeof import('expo-secure-store');
  } catch {
    return undefined;
  }
}

// Read synchronously before any screen renders, so the first frame already uses the saved theme.
try {
  active = byName(secureStore()?.getItem(THEME_KEY)) ?? active;
} catch {
  // No secure store (tests, web): keep the default.
}

/** The active theme's colors. Read them at render time or inside `themedStyles`. */
export const colors = {} as Readonly<Palette>;
for (const key of Object.keys(neonConsole) as (keyof Palette)[]) {
  Object.defineProperty(colors, key, { enumerable: true, get: () => active.palette[key] });
}

export const currentTheme = () => active;

export function subscribeTheme(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

let pendingWrite = Promise.resolve();
export function setTheme(name: string) {
  const next = byName(name);
  if (!next || next === active) return;
  active = next;
  version += 1;
  for (const listener of listeners) listener();
  // Keep rapid selections in tap order.
  pendingWrite = pendingWrite.then(() => secureStore()?.setItemAsync(THEME_KEY, name)).catch(() => {});
}

/** A value built from `colors`, rebuilt when the theme changes. */
export function themed<T extends object>(build: () => T): T {
  let built: T | undefined;
  let at = -1;
  const current = () => {
    if (!built || at !== version) {
      built = build();
      at = version;
    }
    return built;
  };
  return new Proxy({} as T, {
    get: (_, key) => current()[key as keyof T],
    has: (_, key) => key in current(),
    ownKeys: () => Reflect.ownKeys(current()),
    getOwnPropertyDescriptor: (_, key) => {
      const descriptor = Reflect.getOwnPropertyDescriptor(current(), key);
      return descriptor && { ...descriptor, configurable: true };
    },
  });
}

/** A style sheet rebuilt from `colors` when the theme changes. */
type Styles = Parameters<typeof StyleSheet.create>[0];
export function themedStyles<T extends Styles>(build: () => T & Styles): Readonly<T> {
  return themed(() => StyleSheet.create(build()));
}

export const radii = { xs: 6, well: 8, card: 12, pane: 16, island: 18, pill: 999 } as const;
export const spacing = { xs: 4, sm: 6, md: 8, lg: 12, xl: 16, xxl: 20 } as const;
export const typeSize = { caption: 12, small: 13, label: 14, body: 16, title: 18, heading: 26 } as const;
// Explicit families keep the chosen weights even when Android's system font is customized.
export const font = {
  regular: { fontFamily: 'Inter_400Regular' },
  medium: { fontFamily: 'Inter_500Medium' },
  semibold: { fontFamily: 'Inter_600SemiBold' },
  bold: { fontFamily: 'Inter_700Bold' },
  extrabold: { fontFamily: 'Inter_800ExtraBold' },
  italic: { fontFamily: 'Inter_400Regular_Italic' },
  extraboldItalic: { fontFamily: 'Inter_800ExtraBold_Italic' },
  mono: { fontFamily: 'JetBrainsMono_400Regular' },
  monoBold: { fontFamily: 'JetBrainsMono_700Bold' },
} as const;
