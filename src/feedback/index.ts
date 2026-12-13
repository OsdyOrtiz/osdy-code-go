import type { AudioPlayer } from 'expo-audio';
import type { IntroId } from '../ui/introPreference';
import { feedbackPreferences } from './preferences';

export {
  DEFAULT_FEEDBACK_PREFERENCES, feedbackPreferences, setFeedbackPreference, subscribeFeedbackPreferences,
  useFeedbackPreferences, type FeedbackChannel, type FeedbackPreferences,
} from './preferences';

/** The app moments that give feedback. */
export type FeedbackKind =
  | 'pulse' | 'badge' | 'send' | 'success' | 'error'
  | 'tap' | 'effortLight' | 'effortMedium' | 'effortHeavy'
  | 'connected' | 'created' | 'approval' | 'attention' | 'key';

/** Touches and the effort slider only vibrate. */
type SoundKind = Exclude<FeedbackKind, 'tap' | 'effortLight' | 'effortMedium' | 'effortHeavy'>;

const sounds: Record<SoundKind, number> = {
  pulse: require('../../assets/sounds/pulse.wav'),
  badge: require('../../assets/sounds/badge.wav'),
  send: require('../../assets/sounds/send.wav'),
  success: require('../../assets/sounds/success.wav'),
  error: require('../../assets/sounds/error.wav'),
  connected: require('../../assets/sounds/connected.wav'),
  created: require('../../assets/sounds/created.wav'),
  approval: require('../../assets/sounds/approval.wav'),
  attention: require('../../assets/sounds/attention.wav'),
  key: require('../../assets/sounds/key.wav'),
};
const hasSound = (kind: FeedbackKind): kind is SoundKind => kind in sounds;
const introTracks: Record<IntroId, number> = {
  original: require('../../assets/sounds/intro-original.wav'),
  voltaje: require('../../assets/sounds/intro.wav'),
  prisma: require('../../assets/sounds/intro-prisma.wav'),
};

// Native modules are required lazily: nothing loads while a channel is off, and suites without them still run.
// Undefined for the sound-only cues.
function haptic(kind: FeedbackKind): Promise<void> | undefined {
  if (kind === 'attention' || kind === 'key') return undefined;
  const Haptics = require('expo-haptics') as typeof import('expo-haptics');
  switch (kind) {
    case 'pulse': return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    case 'badge': return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    case 'send': return Haptics.selectionAsync();
    case 'success': return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    case 'error': return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    case 'tap':
    case 'effortLight':
    case 'connected':
    case 'created':
    case 'approval': return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    case 'effortMedium': return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    case 'effortHeavy': return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
  }
}

/** Resolves true once the session mixes and follows silent mode; a failed setup is retried on the next sound. */
let audioMode: Promise<boolean> | undefined;
const players = new Map<SoundKind, AudioPlayer>();

// UI sounds mix with the user's music and stay quiet when the phone is in silent mode.
function audioSession(Audio: typeof import('expo-audio')): Promise<boolean> {
  return audioMode ??= Audio.setAudioModeAsync({
    playsInSilentMode: false, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false,
  }).then(() => true, () => {
    audioMode = undefined;
    return false;
  });
}

function playSound(kind: SoundKind) {
  const Audio = require('expo-audio') as typeof import('expo-audio');
  const mode = audioSession(Audio);
  let player = players.get(kind);
  if (!player) {
    player = Audio.createAudioPlayer(sounds[kind]);
    players.set(kind, player);
  }
  const ready = player;
  // A finished player rests at its end: rewind, then play, unless Sounds was turned off meanwhile.
  // Without the session setup silent mode is not assured, so nothing plays.
  void mode.then(async (assured) => {
    if (!assured) return;
    await ready.seekTo(0);
    if (feedbackPreferences().sound) ready.play();
  }).catch(() => {});
}

/**
 * Starts the chosen intro's music once, in the same session as the cues and only while Sounds is on; no haptics.
 * Returns the cleanup for skip, end and unmount: it stops the music, releases its player and
 * keeps a still-pending setup from playing late. Never throws.
 */
export function playIntroMusic(track: IntroId = 'voltaje'): () => void {
  let stopped = false;
  let player: AudioPlayer | undefined;
  const stop = () => {
    stopped = true;
    const done = player;
    player = undefined;
    // remove() only frees the player; the native sound keeps going unless it is paused first.
    try {
      done?.pause();
    } catch {
      // Already stopped by the platform.
    }
    try {
      done?.remove();
    } catch {
      // Already released by the platform.
    }
  };
  if (!feedbackPreferences().sound) return stop;
  try {
    const Audio = require('expo-audio') as typeof import('expo-audio');
    const mode = audioSession(Audio);
    const intro = Audio.createAudioPlayer(introTracks[track]);
    player = intro;
    void mode.then((assured) => {
      if (assured && !stopped && feedbackPreferences().sound) intro.play();
    }).catch(() => {});
  } catch {
    // No audio on this device or build.
  }
  return stop;
}

/** Plays the sound and haptic for an app moment on the channels that are on. Never throws, never waits. */
export function feedback(kind: FeedbackKind): void {
  const { sound, haptics } = feedbackPreferences();
  if (haptics) {
    try {
      void haptic(kind)?.catch(() => {});
    } catch {
      // No haptics on this device or build.
    }
  }
  if (sound && hasSound(kind)) {
    try {
      playSound(kind);
    } catch {
      // No audio on this device or build.
    }
  }
}
