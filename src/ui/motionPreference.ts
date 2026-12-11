/** How fast the background particles and theme motifs move; `off` draws none of them. */
export const backgroundMotions = ['off', 'slow', 'normal', 'fast'] as const;
export type BackgroundMotion = (typeof backgroundMotions)[number];

/** Clock speed per setting: loop periods are divided by it. `normal` is the original speed. */
export const motionSpeed: Record<BackgroundMotion, number> = { off: 0, slow: 0.5, normal: 1, fast: 1.6 };

export const DEFAULT_BACKGROUND_MOTION: BackgroundMotion = 'normal';
const MOTION_KEY = 'backgroundMotion';

const isMotion = (value: unknown): value is BackgroundMotion => backgroundMotions.includes(value as BackgroundMotion);
let active: BackgroundMotion = DEFAULT_BACKGROUND_MOTION;
const listeners = new Set<() => void>();

// Required lazily: suites with hand-built React Native mocks cannot load the native store.
function secureStore(): typeof import('expo-secure-store') | undefined {
  try {
    return require('expo-secure-store') as typeof import('expo-secure-store');
  } catch {
    return undefined;
  }
}

// Read synchronously before any screen renders, so the first frame already moves at the saved speed.
try {
  const saved = secureStore()?.getItem(MOTION_KEY);
  if (isMotion(saved)) active = saved;
} catch {
  // No secure store (tests, web): keep the default.
}

export const backgroundMotion = () => active;

export function subscribeBackgroundMotion(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

let pendingWrite = Promise.resolve();
export function setBackgroundMotion(next: BackgroundMotion) {
  if (!isMotion(next) || next === active) return;
  active = next;
  for (const listener of listeners) listener();
  // Keep rapid selections in tap order.
  pendingWrite = pendingWrite.then(() => secureStore()?.setItemAsync(MOTION_KEY, next)).catch(() => {});
}
