import { useEffect } from 'react';
import { AppState, Keyboard, type AppStateStatus } from 'react-native';
import { authenticateDevice, pendingAuthentication } from './screens/biometrics';
import { strings } from './strings';

const LOCK_KEY = 'app-lock';
type LockState = { enabled: boolean; locked: boolean; /** The last unlock found no screen lock on the phone. */ noScreenLock: boolean };

// Required lazily: suites with hand-built React Native mocks cannot load the native store.
const secureStore = () => require('expo-secure-store') as typeof import('expo-secure-store');

/** Read synchronously, before anything renders. An unreadable setting locks: it must not open the app. */
function savedLock(): boolean {
  try {
    return secureStore().getItem(LOCK_KEY) === 'on';
  } catch {
    return true;
  }
}

const saved = savedLock();
let state: LockState = { enabled: saved, locked: saved, noScreenLock: false };
// One automatic prompt per return to the app: after a cancelled one, the person taps Unlock.
let promptDue = saved;
const listeners = new Set<() => void>();

function update(next: Partial<LockState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export const appLock = (): LockState => state;

export function subscribeAppLock(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function lock() {
  if (!state.enabled) return;
  promptDue = true;
  if (state.locked) return;
  Keyboard.dismiss();
  update({ locked: true, noScreenLock: false });
}

export async function unlock(): Promise<void> {
  const result = await authenticateDevice(strings.appLock.prompt);
  if (result === 'approved') update({ locked: false, noScreenLock: false });
  else update({ noScreenLock: result === 'none' });
}

/** Turning it on or off asks for the phone's own authentication first; the change applies once it is saved. */
export async function setAppLock(enabled: boolean): Promise<'done' | 'failed' | 'none' | 'saveFailed'> {
  const result = await authenticateDevice(strings.appLock.changePrompt);
  if (result !== 'approved') return result;
  const before = state.enabled;
  // On at once, so leaving the app during the write already locks; off only once it is saved.
  if (enabled) update({ enabled });
  try {
    await secureStore().setItemAsync(LOCK_KEY, enabled ? 'on' : 'off');
  } catch {
    update({ enabled: before, locked: before && state.locked });
    return 'saveFailed';
  }
  if (!enabled) update({ enabled, locked: false });
  return 'done';
}

function askIfDue() {
  // The answer may come before or after the app is back.
  if (!promptDue || !state.locked || pendingAuthentication() || AppState.currentState !== 'active') return;
  promptDue = false;
  void unlock();
}

function onAppState(next: AppStateStatus) {
  if (next === 'background') {
    // The phone's PIN screen also sends the app to the background: approving it opens the app again.
    const pending = pendingAuthentication();
    if (pending && state.locked) return;
    lock();
    void pending?.then((approved) => {
      if (!approved) return askIfDue();
      promptDue = false;
      update({ locked: false });
    });
  } else if (next === 'active') askIfDue();
}

/** Locks when the app leaves the screen and asks to unlock at launch and on every return. */
export function useAppLock() {
  useEffect(() => {
    const subscription = AppState.addEventListener('change', onAppState);
    askIfDue();
    return () => subscription.remove();
  }, []);
}
