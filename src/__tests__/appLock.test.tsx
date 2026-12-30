import { act, useState } from 'react';
import type { AppStateStatus } from 'react-native';
import { createRoot, type Root } from 'test-renderer';

let mockSaved: string | null | Error;
let mockLevel: number;
let mockOnAppState: (state: AppStateStatus) => void;
const mockAuthenticate = jest.fn<Promise<{ success: boolean }>, [object]>();
const mockSave = jest.fn<Promise<void>, [string, string]>();
const mockExit = jest.fn();
const mockDismiss = jest.fn();

jest.mock('expo-secure-store', () => ({
  getItem: () => { if (mockSaved instanceof Error) throw mockSaved; return mockSaved; },
  setItemAsync: mockSave,
}));
jest.mock('expo-local-authentication', () => ({
  SecurityLevel: { NONE: 0, SECRET: 1 }, getEnrolledLevelAsync: async () => mockLevel, authenticateAsync: mockAuthenticate,
}));
jest.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: (_: string, listener: typeof mockOnAppState) => {
    mockOnAppState = listener;
    return { remove: jest.fn() };
  } },
  BackHandler: { addEventListener: () => ({ remove: jest.fn() }), exitApp: mockExit },
  Keyboard: { dismiss: mockDismiss }, Platform: { OS: 'android' },
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
  Modal: 'Modal', Pressable: 'Pressable', Text: 'Text', View: 'View',
}));

let root: Root;
let lock: typeof import('../appLock');
/** The system prompts still open, oldest first. */
let prompts: ((success: boolean) => void)[];

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mockSaved = 'on';
  mockLevel = 1;
  prompts = [];
  mockAuthenticate.mockReset().mockImplementation(() => new Promise((resolve) => {
    prompts.push((success) => resolve({ success }));
  }));
  mockSave.mockReset().mockResolvedValue(undefined);
  mockExit.mockReset();
  mockDismiss.mockReset();
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => act(() => root.unmount()));

const find = (type: string) => root.container.queryAll((node) => node.type === type);
const covers = () => root.container.queryAll((node) => node.props.testID === 'app-lock').length;
const texts = () => find('Text').map((node) => node.children.join(''));
const go = (...states: AppStateStatus[]) => act(async () => { for (const state of states) mockOnAppState(state); });
const answer = (success: boolean) => act(async () => { prompts.shift()!(success); });

let setDraft: (text: string) => void;
/** Launches the app with a modal open over its screen. */
async function launch() {
  jest.resetModules();
  // The same React as the renderer, with the lock's modules read again as a fresh launch.
  jest.doMock('react', () => mockReact);
  const { AppLock } = require('../ui/LockCover') as typeof import('../ui/LockCover');
  const { AppModal } = require('../ui/AppModal') as typeof import('../ui/AppModal');
  lock = require('../appLock') as typeof import('../appLock');
  const { Text } = require('react-native') as typeof import('react-native');
  function Draft() {
    const [text, set] = useState('');
    setDraft = set;
    return <Text>{`draft:${text}`}</Text>;
  }
  await act(async () => root.render(<><AppModal onRequestClose={onClose}><Draft /></AppModal><AppLock /></>));
}
const mockReact = jest.requireActual<typeof import('react')>('react');
const onClose = jest.fn();

test('off, it never covers nor asks', async () => {
  mockSaved = null;
  await launch();
  await go('background', 'active');
  expect(covers()).toBe(0);
  expect(mockAuthenticate).not.toHaveBeenCalled();
});

test('at launch it covers the screen and its modals, and opens once approved', async () => {
  await launch();
  expect(covers()).toBe(2);
  expect(mockAuthenticate).toHaveBeenCalledTimes(1);
  expect(mockAuthenticate.mock.calls[0][0]).toMatchObject({ disableDeviceFallback: false });
  // Back leaves the app instead of closing the modal under the cover.
  act(() => find('Modal')[0].props.onRequestClose());
  expect(mockExit).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
  await answer(true);
  expect(covers()).toBe(0);
});

test('every return asks again, and what was being written stays', async () => {
  await launch();
  await answer(true);
  act(() => setDraft('hola'));
  await go('background');
  expect(covers()).toBe(2);
  expect(mockDismiss).toHaveBeenCalledTimes(1);
  expect(mockAuthenticate).toHaveBeenCalledTimes(1);
  await go('active');
  expect(mockAuthenticate).toHaveBeenCalledTimes(2);
  await answer(true);
  expect(covers()).toBe(0);
  expect(texts()).toContain('draft:hola');
  await go('background', 'active');
  expect(covers()).toBe(2);
  expect(mockAuthenticate).toHaveBeenCalledTimes(3);
});

test('cancelled it stays locked without asking in a loop; Unlock asks again', async () => {
  await launch();
  // The PIN screen sends the app to the background and back.
  await go('background');
  await answer(false);
  await go('active');
  expect(covers()).toBe(2);
  expect(mockAuthenticate).toHaveBeenCalledTimes(1);
  await act(async () => { find('Pressable')[0].props.onPress(); });
  expect(mockAuthenticate).toHaveBeenCalledTimes(2);
  await answer(true);
  expect(covers()).toBe(0);
});

test('unlocking with the PIN screen does not lock again', async () => {
  await launch();
  await go('background');
  await answer(true);
  await go('active');
  expect(covers()).toBe(0);
  expect(mockAuthenticate).toHaveBeenCalledTimes(1);
});

test('leaving while another prompt is open locks, unless that prompt is approved', async () => {
  await launch();
  await answer(true);
  const { authenticateDevice } = require('../screens/biometrics') as typeof import('../screens/biometrics');
  for (const approved of [true, false]) {
    await act(async () => { void authenticateDevice('terminal'); });
    await go('background');
    expect(covers()).toBe(2);
    await answer(approved);
    expect(covers()).toBe(approved ? 0 : 2);
  }
});

test('an unreadable setting locks', async () => {
  mockSaved = new Error('keystore');
  await launch();
  expect(covers()).toBe(2);
});

test('a phone left without a screen lock stays locked and says why', async () => {
  mockLevel = 0;
  await launch();
  expect(covers()).toBe(2);
  expect(mockAuthenticate).not.toHaveBeenCalled();
  expect(texts().some((text) => text.startsWith('Este teléfono ya no tiene bloqueo'))).toBe(true);
});

test('turning it on or off needs authentication, and applies only once saved', async () => {
  mockSaved = null;
  await launch();
  const change = async (on: boolean, approved?: boolean) => {
    let result: Promise<string>;
    await act(async () => { result = lock.setAppLock(on); });
    if (approved !== undefined) await answer(approved);
    return result!;
  };
  expect(await change(true, false)).toBe('failed');
  mockLevel = 0;
  expect(await change(true)).toBe('none');
  mockLevel = 1;
  expect(mockSave).not.toHaveBeenCalled();
  mockSave.mockRejectedValueOnce(new Error('full'));
  expect(await change(true, true)).toBe('saveFailed');
  expect(lock.appLock().enabled).toBe(false);
  expect(await change(true, true)).toBe('done');
  expect(lock.appLock()).toMatchObject({ enabled: true, locked: false });
  expect(await change(false, false)).toBe('failed');
  expect(lock.appLock().enabled).toBe(true);
  expect(await change(false, true)).toBe('done');
  expect(mockSave.mock.calls).toEqual([['app-lock', 'on'], ['app-lock', 'on'], ['app-lock', 'off']]);
  await go('background');
  expect(covers()).toBe(0);
});

test.each([false, true])('cancelled unrelated prompt re-arms auto-unlock, resume before native result=%s', async (resumeFirst) => {
  await launch();
  await answer(true);
  const { authenticateDevice } = require('../screens/biometrics') as typeof import('../screens/biometrics');
  await act(async () => { void authenticateDevice('Terminal'); });
  await go('background');
  if (resumeFirst) await go('active');
  await answer(false);
  if (!resumeFirst) await go('active');
  expect(covers()).toBe(2);
  expect(mockAuthenticate).toHaveBeenCalledTimes(3);
});

test('return during an authenticated enable applies the lock once the write commits', async () => {
  mockSaved = null;
  await launch();
  let commit!: () => void;
  mockSave.mockImplementationOnce(() => new Promise((resolve) => { commit = resolve; }));
  await act(async () => { void lock.setAppLock(true); });
  await answer(true);
  await go('background');
  await act(async () => commit());
  await go('active');
  expect(lock.appLock()).toMatchObject({ enabled: true, locked: true });
  expect(mockAuthenticate).toHaveBeenCalledTimes(2);
});

test('authenticated disable clears a lock raised while the preference write was pending', async () => {
  await launch();
  await answer(true);
  let commit!: () => void;
  mockSave.mockImplementationOnce(() => new Promise((resolve) => { commit = resolve; }));
  await act(async () => { void lock.setAppLock(false); });
  await answer(true);
  await go('background');
  await act(async () => commit());
  await go('active');
  expect(lock.appLock()).toMatchObject({ enabled: false, locked: false });
  expect(mockAuthenticate).toHaveBeenCalledTimes(2);
});

test('a modal added while still locked carries a cover and rapid retries share at most one system prompt', async () => {
  await launch();
  await answer(false);
  const { AppLock } = require('../ui/LockCover') as typeof import('../ui/LockCover');
  const { AppModal } = require('../ui/AppModal') as typeof import('../ui/AppModal');
  await act(async () => root.render(<><AppLock/><AppModal><TextPlaceholder /></AppModal></>));
  function TextPlaceholder() { return null; }
  expect(covers()).toBe(2);
  const retry = find('Pressable')[1].props.onPress;
  await act(async () => { retry(); retry(); });
  expect(mockAuthenticate).toHaveBeenCalledTimes(2);
  await answer(true);
  expect(covers()).toBe(0);
});
