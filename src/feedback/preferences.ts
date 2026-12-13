import { useSyncExternalStore } from 'react';

/** The two feedback channels, each with its own switch in Settings. */
export type FeedbackChannel = 'sound' | 'haptics';
export type FeedbackPreferences = Readonly<Record<FeedbackChannel, boolean>>;

/** The app starts silent; haptics are on. */
export const DEFAULT_FEEDBACK_PREFERENCES: FeedbackPreferences = { sound: false, haptics: true };
const KEYS: Record<FeedbackChannel, string> = { sound: 'feedbackSound', haptics: 'feedbackHaptics' };

let active: FeedbackPreferences = DEFAULT_FEEDBACK_PREFERENCES;
const listeners = new Set<() => void>();

// Required lazily, as the motion preference does: suites with hand-built React Native mocks cannot load the native store.
function secureStore(): typeof import('expo-secure-store') | undefined {
  try {
    return require('expo-secure-store') as typeof import('expo-secure-store');
  } catch {
    return undefined;
  }
}

// Read synchronously before any screen renders, so the first moment already follows the saved choice.
// Each switch on its own: a failed read keeps that one's default and the other's saved value.
const saved = (channel: FeedbackChannel) => {
  try {
    const value = secureStore()?.getItem(KEYS[channel]);
    return value === 'on' ? true : value === 'off' ? false : DEFAULT_FEEDBACK_PREFERENCES[channel];
  } catch {
    // No secure store (tests, web): keep the default.
    return DEFAULT_FEEDBACK_PREFERENCES[channel];
  }
};
active = { sound: saved('sound'), haptics: saved('haptics') };

export const feedbackPreferences = () => active;

export function subscribeFeedbackPreferences(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

let pendingWrite = Promise.resolve();
export function setFeedbackPreference(channel: FeedbackChannel, enabled: boolean) {
  if (!(channel in KEYS) || active[channel] === enabled) return;
  active = { ...active, [channel]: enabled };
  for (const listener of listeners) listener();
  // Keep rapid toggles in tap order.
  pendingWrite = pendingWrite.then(() => secureStore()?.setItemAsync(KEYS[channel], enabled ? 'on' : 'off')).catch(() => {});
}

export const useFeedbackPreferences = () => useSyncExternalStore(subscribeFeedbackPreferences, feedbackPreferences);
