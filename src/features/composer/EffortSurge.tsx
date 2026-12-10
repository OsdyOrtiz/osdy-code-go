import { useMemo } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { BadgeArt } from '../../ui/brand/BadgeArt';

// The desktop's Gentleman-Cute rose and the wine and pale sparkles derived from its HSL.
export const ROSE = '#f095c8';
export const WINE = '#5f1d42';
export const SPARKLE = '#fdddef';

/**
 * A compact port of the desktop effort surge (osdy-code-desktop `crates/app/src/shared/surge.rs`),
 * drawn over the slider instead of the window. Each level adds a beat to the one below: a short
 * comet run, a full lap with a flare, a gathering core with a tremble, a stronger tremble and hatch,
 * the raccoon bursting out, and finally its wink.
 */
export type SurgeLevel = { lap: number; flare: boolean; tremble: number; hatch: boolean; raccoon: boolean; wink: boolean };

const MAX: SurgeLevel = { lap: 1, flare: true, tremble: 1, hatch: true, raccoon: true, wink: true };
const QUIET: SurgeLevel = { lap: 1, flare: false, tremble: 0, hatch: false, raccoon: false, wink: false };

/** The surge for an effort level; `off` and unknown levels have none. */
export function surgeLevel(name: string): SurgeLevel | null {
  switch (name) {
    case 'minimal': return { ...QUIET, lap: 0.25 };
    case 'low': return { ...QUIET, flare: true };
    case 'medium': return { ...QUIET, flare: true, tremble: 0.45 };
    case 'high': return { ...QUIET, flare: true, tremble: 0.75, hatch: true };
    case 'xhigh': return { ...MAX, wink: false };
    case 'max': return MAX;
    default: return null;
  }
}

// The desktop timeline (4400 ms over a window), shortened for a slider on the phone.
const DURATION = 3000;
const LAP_END = 0.42;
const SHAKE_START = 0.46;
const BLOOM = 0.64;
const JOLT = 0.08;
const RACCOON_SETTLE = 0.16;
const WINK_START = 0.82;
const WINK_END = 0.96;
const RACCOON_FADE = 0.12;
const COMET_FADE = 0.12;
const FLARE_ALONE = 0.24;
const CORE_FADE = 0.1;
// Peak tremble in dp (7 px over the desktop window); the jolt reaches JOLT_GAIN times that.
const SHAKE = 3;
const JOLT_GAIN = 1.6;
const COMET_DOTS = 8;
const COMET_STEP = 6;
const SPARKS = 12;
const CORE = 48;
const RACCOON = 52;

const lapEnd = (level: SurgeLevel) => LAP_END * (0.45 + 0.55 * level.lap);

/** Where the level's show ends on the base timeline (the clock's final value). */
export function surgeEnd(level: SurgeLevel) {
  if (level.wink) return 1 + RACCOON_FADE;
  if (level.hatch) return 1;
  if (level.tremble > 0) return BLOOM + CORE_FADE;
  if (level.flare) return LAP_END + 0.04 + FLARE_ALONE;
  return lapEnd(level) + COMET_FADE;
}

export const surgeDuration = (level: SurgeLevel) => Math.round(DURATION * surgeEnd(level));

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
const rebound = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

/** 0 before `start`, rising to 1 at `peak`, back to 0 at `end`. */
function bump(t: number, start: number, peak: number, end: number) {
  if (t <= start || t >= end) return 0;
  return t < peak ? easeOut((t - start) / (peak - start)) : 1 - easeInOut((t - peak) / (end - peak));
}

/** Clock samples across [from, to], plus exact `marks` and guards just outside, where every beat is at rest. */
function window(from: number, to: number, steps: number, marks: number[] = []) {
  const points = [from - 1e-3, ...Array.from({ length: steps + 1 }, (_, i) => from + (to - from) * i / steps), to + 1e-3, ...marks];
  return [...new Set(points)].sort((a, b) => a - b);
}

const track = (clock: Animated.Value, inputs: number[], f: (t: number) => number) =>
  clock.interpolate({ inputRange: inputs, outputRange: inputs.map(f), extrapolate: 'clamp' });

/** The tremble at `t`: it builds before the hatch, jolts as the core hatches, then stills. */
function shake(t: number, level: SurgeLevel, axis: 0 | 1) {
  let amp: number;
  let speed: number;
  if (t >= SHAKE_START && t < BLOOM) {
    const build = (t - SHAKE_START) / (BLOOM - SHAKE_START);
    [amp, speed] = [SHAKE * level.tremble * build * build, 260];
  } else if (level.hatch && t >= BLOOM && t < BLOOM + JOLT) {
    [amp, speed] = [SHAKE * level.tremble * JOLT_GAIN * (1 - (t - BLOOM) / JOLT) ** 2, 200];
  } else return 0;
  // Two detuned waves per axis read as a rumble, not a wobble.
  const k = t * speed;
  return axis === 0
    ? amp * (0.6 * Math.sin(k) + 0.4 * Math.sin(k * 2.3 + 1))
    : amp * (0.6 * Math.sin(k * 1.3 + 2) + 0.4 * Math.sin(k * 2.9));
}

/** The slider's tremble for this run (native translate), or none for levels without it. */
export function surgeShake(level: SurgeLevel, clock: Animated.Value) {
  if (level.tremble <= 0) return undefined;
  const inputs = window(SHAKE_START, BLOOM + JOLT, 120);
  return [{ translateX: track(clock, inputs, (t) => shake(t, level, 0)) },
    { translateY: track(clock, inputs, (t) => shake(t, level, 1)) }];
}

/** The rounded track's edge length (radius `r`) and the point `along` it, clockwise from the top's middle. */
const perimeter = (w: number, h: number, r: number) => 2 * (w - 2 * r) + 2 * (h - 2 * r) + 2 * Math.PI * r;
function perimeterPoint(w: number, h: number, r: number, along: number): [number, number] {
  const [sideW, sideH, arc] = [w - 2 * r, h - 2 * r, Math.PI / 2 * r];
  const length = perimeter(w, h, r);
  let d = ((along + sideW / 2) % length + length) % length;
  if (d < sideW) return [r + d, 0];
  d -= sideW;
  if (d < arc) return [w - r + r * Math.sin(d / r), r - r * Math.cos(d / r)];
  d -= arc;
  if (d < sideH) return [w, r + d];
  d -= sideH;
  if (d < arc) return [w - r + r * Math.cos(d / r), h - r + r * Math.sin(d / r)];
  d -= arc;
  if (d < sideW) return [w - r - d, h];
  d -= sideW;
  if (d < arc) return [r - r * Math.sin(d / r), h - r + r * Math.cos(d / r)];
  d -= arc;
  if (d < sideH) return [0, h - r - d];
  d -= sideH;
  return [r - r * Math.cos(d / r), r - r * Math.sin(d / r)];
}

function raccoonOpacity(t: number, level: SurgeLevel) {
  if (!level.raccoon || t < BLOOM) return 0;
  if (t < BLOOM + 0.03) return (t - BLOOM) / 0.03;
  return 1 - easeInOut(clamp01((t - (surgeEnd(level) - RACCOON_FADE)) / RACCOON_FADE));
}
const winking = (t: number, level: SurgeLevel) => level.wink && t >= WINK_START && t < WINK_END ? 1 : 0;

type Dot = { key: string; size: number; color: string; x: Animated.AnimatedInterpolation<number>;
  y: Animated.AnimatedInterpolation<number>; opacity: Animated.AnimatedInterpolation<number>; scale?: Animated.AnimatedInterpolation<number> };

/**
 * One run of the surge over the slider; re-keyed per run so a new change restarts it. Only native
 * transform and opacity, driven by one clock the slider runs from 0 to `surgeEnd(level)`; it never takes touches.
 */
export function EffortSurge({ level, clock, track: { width, height, top }, center }: {
  level: SurgeLevel;
  clock: Animated.Value;
  /** The rounded track inside the overlay. */
  track: { width: number; height: number; top: number };
  /** The knob's center, where the core gathers and hatches. */
  center: { x: number; y: number };
}) {
  const show = useMemo(() => {
    const r = height / 2;
    const end = surgeEnd(level);

    // 1. The comet runs the track's edge (a quarter of it at minimal), its tail fading to wine.
    const stop = lapEnd(level);
    const length = perimeter(width, height, r) * level.lap;
    const head = (t: number) => easeInOut(clamp01(t / stop)) * length;
    const fade = (t: number) => 1 - clamp01((t - stop) / COMET_FADE);
    const lap = window(0, stop + COMET_FADE, 72);
    const comet: Dot[] = Array.from({ length: COMET_DOTS }, (_, k) => {
      const along = (t: number) => head(t) - k * COMET_STEP;
      const point = (t: number) => perimeterPoint(width, height, r, Math.max(0, along(t)));
      const strength = (1 - k / COMET_DOTS) ** 1.6;
      return { key: `comet-${k}`, size: k === 0 ? 7 : 5 - 3 * k / COMET_DOTS,
        color: k === 0 ? SPARKLE : k < COMET_DOTS / 2 ? ROSE : WINE,
        x: track(clock, lap, (t) => point(t)[0]), y: track(clock, lap, (t) => top + point(t)[1]),
        opacity: track(clock, lap, (t) => t >= 0 && along(t) >= 0 ? strength * fade(t) : 0) };
    });
    const halo = { ...comet[0], key: 'comet-halo', size: 18, color: ROSE,
      opacity: track(clock, lap, (t) => t >= 0 ? 0.35 * fade(t) : 0) };

    // 2. The lap closes and the edge flares, beating with the tremble until the hatch.
    const flareEnd = level.tremble > 0 ? BLOOM + 0.1 : LAP_END + 0.04 + FLARE_ALONE;
    const flareWindow = window(LAP_END - 0.04, flareEnd, 64);
    const flare = (alpha: number) => track(clock, flareWindow, (t) => alpha * bump(t, LAP_END - 0.04, LAP_END + 0.04, flareEnd)
      * (level.tremble > 0 && t >= SHAKE_START && t < BLOOM ? 0.75 + 0.25 * Math.sin(t * 120) : 1));

    // 3. Energy gathers into a core on the knob that swells and pulses, then hatches or dims.
    const coreWindow = window(SHAKE_START, BLOOM + CORE_FADE, 72, [BLOOM - 1e-4, BLOOM]);
    const build = (t: number) => clamp01((t - SHAKE_START) / (BLOOM - SHAKE_START));
    const coreSize = (t: number) => {
      if (t < SHAKE_START) return 0;
      if (t < BLOOM) return (4 + 18 * build(t) ** 2) * (1 + 0.18 * Math.sin(t * 140) * build(t));
      return level.hatch ? 0 : 22 * (1 - easeOut(clamp01((t - BLOOM) / CORE_FADE)));
    };
    const coreAlpha = (t: number, from: number, to: number) => {
      if (t < SHAKE_START || t >= BLOOM + CORE_FADE || (level.hatch && t >= BLOOM)) return 0;
      return t < BLOOM ? from + (to - from) * build(t) : to * (1 - easeOut((t - BLOOM) / CORE_FADE));
    };
    const core = [
      { key: 'glow', color: ROSE, scale: track(clock, coreWindow, (t) => coreSize(t) * 2.4 / CORE),
        opacity: track(clock, coreWindow, (t) => coreAlpha(t, 0.3, 0.6)) },
      { key: 'heart', color: SPARKLE, scale: track(clock, coreWindow, (t) => coreSize(t) / CORE),
        opacity: track(clock, coreWindow, (t) => coreAlpha(t, 0.6, 0.95)) },
    ];

    // 4. The hatch: a flash over the track, a shockwave ring and a shower of sparks from the knob.
    const flashWindow = window(BLOOM - 0.005, BLOOM + 0.09, 24);
    const waveWindow = window(BLOOM, BLOOM + 0.22, 32);
    const wave = (t: number) => (t - BLOOM) / 0.22;
    const ring = Math.min(width * 0.3, 72);
    const burstWindow = window(BLOOM, 1, 48);
    const burst = (t: number) => (t - BLOOM) / (1 - BLOOM);
    const sparks: Dot[] = Array.from({ length: SPARKS }, (_, i) => {
      // Fixed pseudo-random spread so every run looks the same.
      const angle = i / SPARKS * 2 * Math.PI + ((i * 37 % 11) / 11 - 0.5) * 0.35;
      const speed = 0.45 + (i * 53 % 17) / 17 * 0.55;
      const reach = (t: number) => 48 * (0.1 + 0.9 * easeOut(clamp01(burst(t))) * speed);
      const fall = (t: number) => 16 * clamp01(burst(t)) ** 2;
      return { key: `spark-${i}`, size: i % 3 === 0 ? 4 : 3, color: i % 2 === 0 ? SPARKLE : ROSE,
        x: track(clock, burstWindow, (t) => center.x + Math.cos(angle) * reach(t)),
        y: track(clock, burstWindow, (t) => center.y + Math.sin(angle) * reach(t) + fall(t)),
        opacity: track(clock, burstWindow, (t) => t >= BLOOM && t < 1 ? (1 - burst(t)) ** 1.3 : 0) };
    });

    // 5. The raccoon bursts out of the knob with a rebound, holds (winking at max), then fades.
    const raccoonWindow = window(BLOOM, end, 64, [WINK_START - 1e-4, WINK_START, WINK_END - 1e-4, WINK_END]);
    const grow = (t: number) => rebound(clamp01((t - BLOOM) / RACCOON_SETTLE));
    const raccoon = {
      scale: track(clock, raccoonWindow, (t) => 0.35 + 0.65 * grow(t)),
      rise: track(clock, raccoonWindow, (t) => -(height / 2 + RACCOON / 2 + 2) * grow(t)),
      open: track(clock, raccoonWindow, (t) => raccoonOpacity(t, level) * (1 - winking(t, level))),
      wink: track(clock, raccoonWindow, (t) => raccoonOpacity(t, level) * winking(t, level)),
    };

    return {
      comet: [halo, ...comet],
      flare: [flare(0.9), flare(0.3)],
      core,
      flash: track(clock, flashWindow, (t) => 0.5 * bump(t, BLOOM - 0.005, BLOOM + 0.01, BLOOM + 0.09)),
      wave: { ring, scale: track(clock, waveWindow, (t) => Math.max(0.01, easeOut(clamp01(wave(t))))),
        opacity: track(clock, waveWindow, (t) => t >= BLOOM && t < BLOOM + 0.22 ? 0.9 * (1 - wave(t)) : 0) },
      sparks,
      raccoon,
    };
  }, [level, clock, width, height, top, center.x, center.y]);

  const pill = { left: 0, top, width, height, borderRadius: height / 2 };
  const dot = ({ key, size, color, x, y, opacity }: Dot) => (
    <Animated.View key={key} style={[styles.dot, { left: -size / 2, top: -size / 2, width: size, height: size,
      backgroundColor: color, opacity, transform: [{ translateX: x }, { translateY: y }] }]} />
  );
  const atCenter = (size: number) => ({ left: center.x - size / 2, top: center.y - size / 2, width: size, height: size });
  return (
    <View pointerEvents="none" style={styles.overlay}>
      <View testID="surge-comet" style={styles.overlay}>{show.comet.map(dot)}</View>
      {level.flare && <View testID="surge-flare" style={styles.overlay}>
        <Animated.View style={[styles.edge, pill, { borderWidth: 2, opacity: show.flare[0] }]} />
        <Animated.View style={[styles.edge, { left: -3, top: top - 3, width: width + 6, height: height + 6,
          borderRadius: height / 2 + 3, borderWidth: 5, opacity: show.flare[1] }]} />
      </View>}
      {level.tremble > 0 && <View testID="surge-core" style={styles.overlay}>
        {show.core.map(({ key, color, scale, opacity }) => (
          <Animated.View key={key} style={[styles.dot, atCenter(CORE), { backgroundColor: color, opacity, transform: [{ scale }] }]} />
        ))}
      </View>}
      {level.hatch && <View testID="surge-hatch" style={styles.overlay}>
        <Animated.View style={[styles.flash, pill, { opacity: show.flash }]} />
        <Animated.View style={[styles.edge, atCenter(2 * show.wave.ring), { borderRadius: show.wave.ring, borderWidth: 2,
          opacity: show.wave.opacity, transform: [{ scale: show.wave.scale }] }]} />
        {show.sparks.map(dot)}
      </View>}
      {level.raccoon && <Animated.View testID="surge-raccoon" style={[styles.raccoon, atCenter(RACCOON),
        { transform: [{ translateY: show.raccoon.rise }, { scale: show.raccoon.scale }] }]}>
        <Animated.View style={[styles.overlay, { opacity: show.raccoon.open }]}><BadgeArt size={RACCOON} /></Animated.View>
        {level.wink && <Animated.View testID="surge-wink" style={[styles.overlay, { opacity: show.raccoon.wink }]}>
          <BadgeArt size={RACCOON} eyes="wink" />
        </Animated.View>}
      </Animated.View>}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  dot: { position: 'absolute', borderRadius: 999 },
  edge: { position: 'absolute', borderColor: ROSE },
  flash: { position: 'absolute', backgroundColor: SPARKLE },
  raccoon: { position: 'absolute' },
});
