import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { colors, themed } from '../ui/theme';
import { useReducedMotion } from '../ui/useReducedMotion';

/** Mirrors osdy-code-desktop `gentle_core::paw` and `shared/paw_morph.rs`: the paw rearranges into the action's sprite. */
export type ActionKind = 'thinking' | 'read' | 'edit' | 'command' | 'search' | 'web' | 'subagent' | 'other';

// Same 9 × 8 grids as the desktop (`#` and `o` are ink).
const PAW = ['..oo.oo..', '..##.##..', 'oo.....oo', '#o..o..o#', '...o#o...', '..o###o..', '.o#####o.', '..ooooo..'];
const SPRITES: Record<ActionKind, readonly string[]> = {
  thinking: ['..##.##..', '.##.#.##.', '.##.#.##.', '##.###.##', '#.##.##.#', '###...###', '.###.###.', '..##.##..'],
  read: ['.........', '...###...', '.##...##.', '#..###..#', '#..###..#', '.##...##.', '...###...', '.........'],
  edit: ['.........', '......#..', '.....#.#.', '....#.##.', '...#.##..', '..#.##...', '.####....', '.##......'],
  command: ['.........', '#########', '#.......#', '#.#.....#', '#..#....#', '#.#.###.#', '#.......#', '#########'],
  search: ['..###....', '.#...#...', '#.....#..', '#.....#..', '.#...#...', '..#####..', '......##.', '.......##'],
  web: ['..#####..', '.#.#.#.#.', '#.#...#.#', '#########', '#.#...#.#', '#.#...#.#', '.#.#.#.#.', '..#####..'],
  subagent: ['......oo.', '......##.', '.oo..o..o', '.##...##.', 'o..o.o##o', '.##...oo.', 'o##o.....', '.oo......'],
  other: PAW,
};

// Desktop sprite_color: petal, info, warning, success, purple, teal, danger, muted.
export const actionColors = themed((): Record<ActionKind, string> => ({
  thinking: '#f7768e', read: colors.wordmarkOsdy, edit: colors.amber, command: colors.ok,
  search: colors.accent, web: colors.teal, subagent: colors.danger, other: colors.muted,
}));

type Point = { x: number; y: number };
function pixels(sprite: readonly string[]): Point[] {
  return sprite.flatMap((row, y) => [...row].flatMap((cell, x) => cell === '#' || cell === 'o' ? [{ x, y }] : []));
}

// One 2.6 s cycle (desktop animation_phase): 0.4 s to rearrange, the action's own beat, 0.4 s back, a short rest.
const CYCLE = 2600;
const PHASES = [0, 0.4 / 2.6, 1.8 / 2.6, 2.2 / 2.6, 1];

export function PawMorph({ kind, size = 15 }: { kind: ActionKind; size?: number }) {
  const reduced = useReducedMotion();
  const [phase] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.timing(phase, {
      toValue: 1, duration: CYCLE, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    loop.start();
    return () => { loop.stop(); phase.setValue(0); };
  }, [phase, reduced]);

  const dot = size / 9;
  const from = pixels(PAW);
  const to = pixels(SPRITES[kind]);
  const ink = actionColors[kind];
  const pairs = Array.from({ length: Math.max(from.length, to.length) }, (_, i) => ({ a: from[i], b: to[i] }));

  if (reduced) {
    return <View style={{ width: size, height: size * 8 / 9 }}>
      {to.map(({ x, y }, i) => <View key={i} style={[styles.pixel, { left: x * dot, top: y * dot, width: dot * 0.9,
        height: dot * 0.9, backgroundColor: ink }]} />)}
    </View>;
  }

  const progress = phase.interpolate({ inputRange: PHASES, outputRange: [0, 1, 1, 0, 0], easing: Easing.inOut(Easing.quad) });
  // The action's own motion during the hold (desktop action_motion), applied to the whole sprite.
  const beat = phase.interpolate({ inputRange: [0, PHASES[1], (PHASES[1] + PHASES[2]) / 2, PHASES[2], 1],
    outputRange: [0, 0, 1, 0, 0] });
  const wave = phase.interpolate({ inputRange: [0, PHASES[1], PHASES[1] + (PHASES[2] - PHASES[1]) / 4,
    PHASES[1] + 3 * (PHASES[2] - PHASES[1]) / 4, PHASES[2], 1], outputRange: [0, 0, 1, -1, 0, 0] });
  const motion = kind === 'thinking' || kind === 'other' ? [{ translateY: Animated.multiply(beat, -0.3 * dot) }] :
    kind === 'subagent' ? [{ translateY: Animated.multiply(beat, -0.4 * dot) }] :
    kind === 'command' ? [] : [{ translateX: Animated.multiply(wave, (kind === 'search' ? 0.75 : 0.5) * dot) }];

  return (
    <Animated.View style={{ width: size, height: size * 8 / 9, transform: motion }}>
      {pairs.map(({ a, b }, i) => {
        const start = a ?? b!;
        const end = b ?? a!;
        // Extras fade in place: paw-only pixels fade out, sprite-only pixels fade in.
        const opacity = !a ? progress : !b ? Animated.subtract(1, progress) : 1;
        return (
          <Animated.View key={i} style={[styles.pixel, {
            left: start.x * dot, top: start.y * dot, width: dot * 0.9, height: dot * 0.9, opacity,
            transform: [
              { translateX: Animated.multiply(progress, (end.x - start.x) * dot) },
              { translateY: Animated.multiply(progress, (end.y - start.y) * dot) },
            ],
          }]}>
            {/* The neutral paw ink blends into the action's ink on a separate layer (opacity only). */}
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.muted }]} />
            <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: ink, opacity: progress }]} />
          </Animated.View>
        );
      })}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pixel: { position: 'absolute' },
});
