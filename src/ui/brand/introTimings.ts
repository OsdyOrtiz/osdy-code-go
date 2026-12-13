import type { IntroId } from '../introPreference';
import { chargeMs, cursorGoneAt, pulseAt, settleAt } from './pulso';

/** One intro's schedule, in milliseconds from playback start; Go charges 150 ms after the last key. */
export interface IntroTiming {
  keys: number[];
  /** Badge fade-in. */
  appearMs: number;
  taglineAt: number;
  lineStagger: number;
  charDelay: number;
  riseMs: number;
  heartAt: number;
  heartMs: number;
  /** The music ends and the finale waits for a tap. */
  finalAt: number;
  /** Pulso cue times after the charge; omitted, the glitch keeps its even 84 ms holds. */
  glitch?: readonly number[];
  /** Runs the native playback clock that syncs the sky to the music. */
  scored: boolean;
}

// The 3 s intros: keys by 650, Go settles on the 2400 ms chord, the tagline and heart before the music ends.
const threeSeconds = {
  keys: [150, 200, 250, 300, 350, 500, 550, 600, 650],
  appearMs: 150, taglineAt: 2430, lineStagger: 60, charDelay: 10, riseMs: 300, heartAt: 2560, heartMs: 290, finalAt: 3000,
  scored: true,
};

export const introTimings: Record<IntroId, IntroTiming> = {
  // The first intro (86f8a45): Pulso artboard timing over 4.6 s, with a plain sky.
  original: {
    keys: [260, 355, 420, 490, 580, 1030, 1135, 1215, 1300].map((time) => 150 + time),
    appearMs: 350, taglineAt: 3260, lineStagger: 120, charDelay: 25, riseMs: 500, heartAt: 3500, heartMs: 450, finalAt: 4600,
    scored: false,
  },
  // The glitch keeps its five frames, cut to Voltaje's drum fill.
  voltaje: { ...threeSeconds, glitch: [chargeMs, cursorGoneAt, pulseAt, 1222, 1300, 1438, 1513, settleAt] },
  prisma: threeSeconds,
};

/** Prisma's chord changes: the cyan, violet and amber rays bloom on each. */
export const prismaChords = [800, 1600, 2400];
