import type { AudioPlayer } from 'expo-audio';
import { feedbackPreferences } from './preferences';

export {
  DEFAULT_FEEDBACK_PREFERENCES, feedbackPreferences, setFeedbackPreference, subscribeFeedbackPreferences,
  useFeedbackPreferences, type FeedbackChannel, type FeedbackPreferences,
} from './preferences';

/** The app moments that give feedback. */
export type FeedbackKind = 'pulse' | 'badge' | 'send' | 'success' | 'error';

const sounds: Record<FeedbackKind, number> = {
  pulse: require('../../assets/sounds/pulse.wav'),
  badge: require('../../assets/sounds/badge.wav'),
  send: require('../../assets/sounds/send.wav'),
  success: require('../../assets/sounds/success.wav'),
  error: require('../../assets/sounds/error.wav'),
};

// Native modules are required lazily: nothing loads while a channel is off, and suites without them still run.
function haptic(kind: FeedbackKind): Promise<void> {
  const Haptics = require('expo-haptics') as typeof import('expo-haptics');
  switch (kind) {
    case 'pulse': return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    case 'badge': return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    case 'send': return Haptics.selectionAsync();
    case 'success': return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    case 'error': return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  }
}

/** Resolves true once the session mixes and follows silent mode; a failed setup is retried on the next sound. */
let audioMode: Promise<boolean> | undefined;
const players = new Map<FeedbackKind, AudioPlayer>();

function playSound(kind: FeedbackKind) {
  const Audio = require('expo-audio') as typeof import('expo-audio');
  // UI sounds mix with the user's music and stay quiet when the phone is in silent mode.
  const mode = audioMode ??= Audio.setAudioModeAsync({
    playsInSilentMode: false, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false,
  }).then(() => true, () => {
    audioMode = undefined;
    return false;
  });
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

/** Plays the sound and haptic for an app moment on the channels that are on. Never throws, never waits. */
export function feedback(kind: FeedbackKind): void {
  const { sound, haptics } = feedbackPreferences();
  if (haptics) {
    try {
      void haptic(kind).catch(() => {});
    } catch {
      // No haptics on this device or build.
    }
  }
  if (sound) {
    try {
      playSound(kind);
    } catch {
      // No audio on this device or build.
    }
  }
}
