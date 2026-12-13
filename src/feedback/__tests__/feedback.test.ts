import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { impactAsync, notificationAsync, selectionAsync } from 'expo-haptics';
import { getItem, setItemAsync } from 'expo-secure-store';
import {
  DEFAULT_FEEDBACK_PREFERENCES, feedback, feedbackPreferences, setFeedbackPreference, subscribeFeedbackPreferences,
} from '..';

jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), setItemAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
}));
jest.mock('expo-audio', () => ({
  // Like the native player: play and pause drive `playing`; remove only frees memory and does not stop the sound.
  createAudioPlayer: jest.fn(() => {
    const player = {
      playing: false,
      play: jest.fn(() => { player.playing = true; }),
      pause: jest.fn(() => { player.playing = false; }),
      remove: jest.fn(),
      seekTo: jest.fn(() => Promise.resolve()),
    };
    return player;
  }),
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
}));
// The asset transformer turns every file into 1; name the intro tracks so each launch proves its own.
jest.mock('../../../assets/sounds/intro.wav', () => 'intro.wav');
jest.mock('../../../assets/sounds/intro-original.wav', () => 'intro-original.wav');
jest.mock('../../../assets/sounds/intro-prisma.wav', () => 'intro-prisma.wav');

const kinds = ['pulse', 'badge', 'send', 'success', 'error'] as const;
const soundKinds = [...kinds, 'connected', 'created', 'approval', 'attention', 'key'] as const;
const allKinds = [...soundKinds, 'tap', 'effortLight', 'effortMedium', 'effortHeavy'] as const;
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
const haptics = () => [impactAsync, notificationAsync, selectionAsync].map((fn) => jest.mocked(fn).mock.calls).flat();

declare const __dirname: string;
interface WavBytes {
  toString(encoding: 'ascii' | 'base64', start?: number, end?: number): string;
  readUInt16LE(offset: number): number;
  readUInt32LE(offset: number): number;
}

beforeEach(() => jest.clearAllMocks());
afterEach(() => {
  setFeedbackPreference('sound', DEFAULT_FEEDBACK_PREFERENCES.sound);
  setFeedbackPreference('haptics', DEFAULT_FEEDBACK_PREFERENCES.haptics);
});

test('the app starts silent with haptics on (S6)', () => {
  expect(DEFAULT_FEEDBACK_PREFERENCES).toEqual({ sound: false, haptics: true });
  expect(feedbackPreferences()).toEqual({ sound: false, haptics: true });
});

test('each switch is independent, notifies once per change and saves the choice on the phone', async () => {
  const listener = jest.fn();
  const unsubscribe = subscribeFeedbackPreferences(listener);
  setFeedbackPreference('sound', true);
  setFeedbackPreference('sound', true);
  expect(feedbackPreferences()).toEqual({ sound: true, haptics: true });
  setFeedbackPreference('haptics', false);
  unsubscribe();
  expect(feedbackPreferences()).toEqual({ sound: true, haptics: false });
  expect(listener).toHaveBeenCalledTimes(2);
  await flush();
  expect(jest.mocked(setItemAsync).mock.calls).toEqual([['feedbackSound', 'on'], ['feedbackHaptics', 'off']]);
});

test.each([
  [{ feedbackSound: 'on', feedbackHaptics: 'off' }, { sound: true, haptics: false }],
  [{ feedbackSound: 'off', feedbackHaptics: 'on' }, { sound: false, haptics: true }],
  [{ feedbackSound: 'garbage', feedbackHaptics: null }, { sound: false, haptics: true }],
  [{}, { sound: false, haptics: true }],
])('loads saved %j synchronously at startup as %j', (saved: Record<string, string | null>, expected) => {
  jest.isolateModules(() => {
    const store = require('expo-secure-store') as { getItem: typeof getItem };
    jest.mocked(store.getItem).mockImplementation((key: string) => saved[key] ?? null);
    expect(require('..').feedbackPreferences()).toEqual(expected);
    jest.mocked(store.getItem).mockImplementation(() => null);
  });
});

test.each([
  ['pulse', impactAsync, 'medium'],
  ['badge', impactAsync, 'light'],
  ['send', selectionAsync, undefined],
  ['success', notificationAsync, 'success'],
  ['error', notificationAsync, 'error'],
] as const)('%s plays its haptic while haptics are on', (kind, fn, arg) => {
  feedback(kind);
  expect(haptics()).toHaveLength(1);
  expect(fn).toHaveBeenCalledWith(...(arg === undefined ? [] : [arg]));
});

test.each([
  ['tap', 'light'],
  ['effortLight', 'light'],
  ['effortMedium', 'medium'],
  ['effortHeavy', 'heavy'],
  ['connected', 'light'],
  ['created', 'light'],
  ['approval', 'light'],
] as const)('%s plays a %s impact while haptics are on (S1–S3)', (kind, style) => {
  feedback(kind);
  expect(haptics()).toHaveLength(1);
  expect(impactAsync).toHaveBeenCalledWith(style);
});

test.each(['attention', 'key'] as const)('%s never vibrates, even with haptics on (S4, S5)', async (kind) => {
  feedback(kind);
  await flush();
  expect(haptics()).toHaveLength(0);
  expect(createAudioPlayer).not.toHaveBeenCalled();
});

test.each(['tap', 'effortLight', 'effortMedium', 'effortHeavy'] as const)(
  '%s never plays or loads a sound, even with sound on (S1, S2)', async (kind) => {
    setFeedbackPreference('sound', true);
    feedback(kind);
    await flush();
    expect(createAudioPlayer).not.toHaveBeenCalled();
    expect(setAudioModeAsync).not.toHaveBeenCalled();
  });

test('every sound is its own cue, played on its own player (S3–S5)', async () => {
  const { app, audio, haptics: calls } = coldStart({ feedbackSound: 'on', feedbackHaptics: 'off' });
  for (const kind of soundKinds) app.feedback(kind);
  await flush();
  expect(calls()).toHaveLength(0);
  const assets = audio.createAudioPlayer.mock.calls.map(([source]) => source);
  expect(assets).toHaveLength(soundKinds.length);
  expect(assets.every((source) => source !== undefined)).toBe(true);
  for (const { value } of audio.createAudioPlayer.mock.results) expect(value.play).toHaveBeenCalledTimes(1);
});

test('the sound files are short mono 16-bit PCM WAVs, each one different (S3–S5)', () => {
  // The app has no Node typings; Jest runs on Node, so type the little it uses here.
  const { readFileSync } = jest.requireActual<{ readFileSync: (path: string) => WavBytes }>('fs');
  const files = soundKinds.map((kind) => readFileSync(`${__dirname}/../../../assets/sounds/${kind}.wav`));
  for (const wav of files) {
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wav.readUInt16LE(20)).toBe(1); // PCM
    expect(wav.readUInt16LE(22)).toBe(1); // mono
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.readUInt32LE(40) / wav.readUInt32LE(28)).toBeLessThanOrEqual(0.5); // seconds
  }
  expect(new Set(files.map((wav) => wav.toString('base64'))).size).toBe(soundKinds.length);
});

test('with both switches off no new kind plays and no audio is loaded', async () => {
  setFeedbackPreference('haptics', false);
  for (const kind of allKinds) feedback(kind);
  await flush();
  expect(haptics()).toHaveLength(0);
  expect(createAudioPlayer).not.toHaveBeenCalled();
  expect(setAudioModeAsync).not.toHaveBeenCalled();
});

test('with both switches off nothing plays and no audio is loaded', async () => {
  setFeedbackPreference('haptics', false);
  for (const kind of kinds) feedback(kind);
  await flush();
  expect(haptics()).toHaveLength(0);
  expect(createAudioPlayer).not.toHaveBeenCalled();
  expect(setAudioModeAsync).not.toHaveBeenCalled();
});

test('sound off by default: haptics play, audio is never loaded', async () => {
  feedback('success');
  await flush();
  expect(notificationAsync).toHaveBeenCalledTimes(1);
  expect(createAudioPlayer).not.toHaveBeenCalled();
});

test('with sound on each kind plays its own sound, mixing with other audio and silent in silent mode', async () => {
  setFeedbackPreference('haptics', false);
  setFeedbackPreference('sound', true);
  for (const kind of kinds) feedback(kind);
  await flush();
  expect(haptics()).toHaveLength(0);
  expect(setAudioModeAsync).toHaveBeenCalledTimes(1);
  expect(setAudioModeAsync).toHaveBeenCalledWith({
    playsInSilentMode: false, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false,
  });
  const players = jest.mocked(createAudioPlayer).mock.results.map(({ value }) => value);
  expect(players).toHaveLength(kinds.length);
  for (const player of players) {
    expect(player.seekTo).toHaveBeenCalledWith(0);
    expect(player.play).toHaveBeenCalledTimes(1);
  }
  // A repeated kind reuses its loaded player.
  feedback('pulse');
  await flush();
  expect(createAudioPlayer).toHaveBeenCalledTimes(kinds.length);
  expect(players.reduce((sum, player) => sum + player.play.mock.calls.length, 0)).toBe(kinds.length + 1);
});

/** A fresh copy of the module, as at a cold start, with the native mocks it sees. */
function coldStart(saved: Record<string, string | null | Error>) {
  let fresh!: {
    app: typeof import('..'); audio: jest.Mocked<typeof import('expo-audio')>; haptics: () => unknown[];
  };
  jest.isolateModules(() => {
    const store = require('expo-secure-store') as { getItem: typeof getItem };
    jest.mocked(store.getItem).mockImplementation((key: string) => {
      const value = saved[key];
      if (value instanceof Error) throw value;
      return value ?? null;
    });
    const app = require('..') as typeof import('..');
    jest.mocked(store.getItem).mockImplementation(() => null);
    const nativeHaptics = require('expo-haptics') as jest.Mocked<typeof import('expo-haptics')>;
    fresh = { app, audio: require('expo-audio'), haptics: () =>
      [nativeHaptics.impactAsync, nativeHaptics.notificationAsync, nativeHaptics.selectionAsync]
        .map((fn) => fn.mock.calls).flat() };
  });
  return fresh;
}

test.each([
  [{ feedbackSound: new Error('locked'), feedbackHaptics: 'off' }, { sound: false, haptics: false }],
  [{ feedbackSound: 'on', feedbackHaptics: new Error('locked') }, { sound: true, haptics: true }],
])('a failed read of one saved switch keeps the other one (%j)', (saved, expected) => {
  expect(coldStart(saved).app.feedbackPreferences()).toEqual(expected);
});

test('both switches saved off are honored at a cold start, before Settings opens', async () => {
  const { app, audio, haptics: calls } = coldStart({ feedbackSound: 'off', feedbackHaptics: 'off' });
  for (const kind of kinds) app.feedback(kind);
  await flush();
  expect(calls()).toHaveLength(0);
  expect(audio.createAudioPlayer).not.toHaveBeenCalled();
  expect(audio.setAudioModeAsync).not.toHaveBeenCalled();
});

test('a sound saved on plays at a cold start, before Settings opens', async () => {
  const { app, audio } = coldStart({ feedbackSound: 'on', feedbackHaptics: 'off' });
  app.feedback('send');
  await flush();
  expect(audio.createAudioPlayer.mock.results[0].value.play).toHaveBeenCalledTimes(1);
});

test('turning Sounds off while a sound is still rewinding keeps it silent', async () => {
  const { app, audio } = coldStart({ feedbackSound: 'on', feedbackHaptics: 'off' });
  let rewound!: () => void;
  audio.createAudioPlayer.mockImplementationOnce(() => ({
    play: jest.fn(), seekTo: jest.fn(() => new Promise<void>((done) => { rewound = done; })),
  }) as unknown as ReturnType<typeof createAudioPlayer>);
  app.feedback('send');
  await flush();
  app.setFeedbackPreference('sound', false);
  rewound();
  await flush();
  expect(audio.createAudioPlayer.mock.results[0].value.play).not.toHaveBeenCalled();
});

test('no sound plays while silent mode cannot be assured; the next moment tries the setup again', async () => {
  const { app, audio } = coldStart({ feedbackSound: 'on', feedbackHaptics: 'off' });
  audio.setAudioModeAsync.mockRejectedValueOnce(new Error('no session'));
  app.feedback('send');
  await flush();
  const player = audio.createAudioPlayer.mock.results[0].value;
  expect(player.play).not.toHaveBeenCalled();
  app.feedback('send');
  await flush();
  expect(audio.setAudioModeAsync).toHaveBeenCalledTimes(2);
  expect(player.play).toHaveBeenCalledTimes(1);
});

test.each([
  ['intro.wav', 3], ['intro-original.wav', 4.6], ['intro-prisma.wav', 3],
])('the intro music %s is a mono 16-bit PCM WAV at 22050 Hz lasting exactly its %s s intro', (file, seconds) => {
  const { readFileSync } = jest.requireActual<{ readFileSync: (path: string) => WavBytes }>('fs');
  const wav = readFileSync(`${__dirname}/../../../assets/sounds/${file}`);
  expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
  expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
  expect(wav.readUInt16LE(20)).toBe(1); // PCM
  expect(wav.readUInt16LE(22)).toBe(1); // mono
  expect(wav.readUInt32LE(24)).toBe(22050);
  expect(wav.readUInt16LE(34)).toBe(16);
  expect(wav.toString('ascii', 36, 40)).toBe('data');
  expect(wav.readUInt32LE(40) / wav.readUInt32LE(28)).toBe(seconds);
});

test.each([
  [undefined, 'intro.wav'], ['voltaje', 'intro.wav'], ['original', 'intro-original.wav'], ['prisma', 'intro-prisma.wav'],
] as const)('the %s intro plays its own track, %s', async (intro, file) => {
  const { app, audio } = coldStart({ feedbackSound: 'on' });
  const stop = app.playIntroMusic(intro);
  await flush();
  expect(audio.createAudioPlayer).toHaveBeenCalledTimes(1);
  expect(audio.createAudioPlayer.mock.calls[0][0]).toBe(file);
  expect(audio.createAudioPlayer.mock.results[0].value.play).toHaveBeenCalledTimes(1);
  stop();
});

test('with sound off the intro music loads nothing and its cleanup is safe', async () => {
  const { app, audio, haptics: calls } = coldStart({ feedbackSound: 'off', feedbackHaptics: 'on' });
  const stop = app.playIntroMusic();
  await flush();
  expect(() => { stop(); stop(); }).not.toThrow();
  expect(audio.createAudioPlayer).not.toHaveBeenCalled();
  expect(audio.setAudioModeAsync).not.toHaveBeenCalled();
  expect(calls()).toHaveLength(0);
});

test('with sound on the intro music plays once in the cue session, without haptics, and cleanup releases it', async () => {
  const { app, audio, haptics: calls } = coldStart({ feedbackSound: 'on', feedbackHaptics: 'on' });
  const stop = app.playIntroMusic();
  await flush();
  expect(audio.setAudioModeAsync).toHaveBeenCalledTimes(1);
  expect(audio.setAudioModeAsync).toHaveBeenCalledWith({
    playsInSilentMode: false, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false,
  });
  expect(audio.createAudioPlayer).toHaveBeenCalledTimes(1);
  expect(audio.createAudioPlayer.mock.calls[0][0]).toBeDefined();
  const player = audio.createAudioPlayer.mock.results[0].value;
  expect(player.play).toHaveBeenCalledTimes(1);
  expect(player.playing).toBe(true);
  expect(calls()).toHaveLength(0);
  stop();
  stop();
  expect(player.playing).toBe(false);
  expect(player.pause).toHaveBeenCalledTimes(1);
  expect(player.remove).toHaveBeenCalledTimes(1);
  expect(player.pause.mock.invocationCallOrder[0]).toBeLessThan(player.remove.mock.invocationCallOrder[0]);
  // Later cues share the session and keep their own players.
  app.feedback('send');
  await flush();
  expect(audio.setAudioModeAsync).toHaveBeenCalledTimes(1);
  expect(audio.createAudioPlayer).toHaveBeenCalledTimes(2);
  expect(player.play).toHaveBeenCalledTimes(1);
});

test('skipping the intro while the audio session is still being set up never plays late', async () => {
  const { app, audio } = coldStart({ feedbackSound: 'on', feedbackHaptics: 'off' });
  let ready!: () => void;
  audio.setAudioModeAsync.mockImplementationOnce(() => new Promise<void>((done) => { ready = done; }));
  const stop = app.playIntroMusic();
  await flush();
  stop();
  ready();
  await flush();
  const player = audio.createAudioPlayer.mock.results[0].value;
  expect(player.play).not.toHaveBeenCalled();
  expect(player.playing).toBe(false);
  expect(player.remove).toHaveBeenCalledTimes(1);
});

test('a failing pause still releases the intro player and never throws', async () => {
  const { app, audio } = coldStart({ feedbackSound: 'on', feedbackHaptics: 'off' });
  const stop = app.playIntroMusic();
  await flush();
  const player = audio.createAudioPlayer.mock.results[0].value;
  player.pause.mockImplementationOnce(() => { throw new Error('gone'); });
  expect(() => stop()).not.toThrow();
  expect(player.remove).toHaveBeenCalledTimes(1);
});

test('turning Sounds off while the intro session is set up keeps the music silent', async () => {
  const { app, audio } = coldStart({ feedbackSound: 'on', feedbackHaptics: 'off' });
  let ready!: () => void;
  audio.setAudioModeAsync.mockImplementationOnce(() => new Promise<void>((done) => { ready = done; }));
  app.playIntroMusic();
  await flush();
  app.setFeedbackPreference('sound', false);
  ready();
  await flush();
  expect(audio.createAudioPlayer.mock.results[0].value.play).not.toHaveBeenCalled();
});

test('no intro music plays while silent mode cannot be assured, and nothing throws', async () => {
  const { app, audio } = coldStart({ feedbackSound: 'on', feedbackHaptics: 'off' });
  audio.setAudioModeAsync.mockRejectedValueOnce(new Error('no session'));
  const stop = app.playIntroMusic();
  await flush();
  expect(audio.createAudioPlayer.mock.results[0].value.play).not.toHaveBeenCalled();
  expect(() => stop()).not.toThrow();
  audio.createAudioPlayer.mockImplementationOnce(() => { throw new Error('no audio'); });
  let failed!: () => void;
  expect(() => { failed = app.playIntroMusic(); }).not.toThrow();
  await flush();
  expect(() => failed()).not.toThrow();
});

test('never throws or rejects when the native modules fail', async () => {
  setFeedbackPreference('sound', true);
  jest.mocked(impactAsync).mockImplementationOnce(() => { throw new Error('no vibrator'); });
  jest.mocked(notificationAsync).mockRejectedValueOnce(new Error('no vibrator'));
  jest.mocked(setAudioModeAsync).mockRejectedValueOnce(new Error('no session'));
  jest.mocked(createAudioPlayer).mockImplementationOnce(() => { throw new Error('no audio'); });
  expect(() => feedback('pulse')).not.toThrow();
  expect(() => feedback('error')).not.toThrow();
  expect(feedback('send')).toBeUndefined();
  await flush();
});
