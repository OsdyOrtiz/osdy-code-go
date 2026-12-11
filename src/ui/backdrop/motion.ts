import type { Animated } from 'react-native';

/** Deterministic 0–1 noise: the same element always lands in the same place, render after render. */
export function noise(index: number, salt: number) {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

export const between = (index: number, salt: number, min: number, max: number) => min + noise(index, salt) * (max - min);

const steps = (count: number) => Array.from({ length: count + 1 }, (_, step) => step / count);

/** A sine over one clock turn; whole `cycles` keep the loop seamless. */
export function wave(clock: Animated.Value, phase: number, amplitude: number, base = 0, cycles = 1) {
  const inputRange = steps(8 * cycles);
  return clock.interpolate({
    inputRange, outputRange: inputRange.map((t) => base + amplitude * Math.sin(2 * Math.PI * (cycles * t + phase))),
  });
}

/** A rocking angle, in degrees, over one clock turn. */
export function swing(clock: Animated.Value, phase: number, degrees: number, cycles = 1) {
  const inputRange = steps(8 * cycles);
  return clock.interpolate({
    inputRange, outputRange: inputRange.map((t) => `${(degrees * Math.sin(2 * Math.PI * (cycles * t + phase))).toFixed(2)}deg`),
  });
}

/** Moves `from → to` `laps` times per clock turn, jumping back while offscreen, starting `phase` of the way along. */
export function travel(clock: Animated.Value, phase: number, laps: number, from: number, to: number) {
  const start = from + phase * (to - from);
  const inputRange = [0];
  const outputRange = [start];
  for (let lap = 1; lap <= laps; lap++) {
    const at = (lap - phase) / laps;
    inputRange.push(at, at);
    outputRange.push(to, from);
  }
  inputRange.push(1);
  outputRange.push(start);
  return clock.interpolate({ inputRange, outputRange });
}
