/** The launch sequences: the first one, the current one and Prisma. */
export const intros = ['original', 'voltaje', 'prisma'] as const;
export type IntroId = (typeof intros)[number];

export const DEFAULT_INTRO: IntroId = 'voltaje';
const INTRO_KEY = 'intro';

const isIntro = (value: unknown): value is IntroId => intros.includes(value as IntroId);
let active: IntroId = DEFAULT_INTRO;
const listeners = new Set<() => void>();

// Required lazily: suites with hand-built React Native mocks cannot load the native store.
function secureStore(): typeof import('expo-secure-store') | undefined {
  try {
    return require('expo-secure-store') as typeof import('expo-secure-store');
  } catch {
    return undefined;
  }
}

// Read synchronously before the intro mounts, so the launch plays the saved sequence.
try {
  const saved = secureStore()?.getItem(INTRO_KEY);
  if (isIntro(saved)) active = saved;
} catch {
  // No secure store (tests, web): keep the default.
}

export const introPreference = (): IntroId => active;

export function subscribeIntroPreference(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

let pendingWrite = Promise.resolve();
export function setIntroPreference(next: IntroId) {
  if (!isIntro(next) || next === active) return;
  active = next;
  for (const listener of listeners) listener();
  // Keep rapid selections in tap order.
  pendingWrite = pendingWrite.then(() => secureStore()?.setItemAsync(INTRO_KEY, next)).catch(() => {});
}
