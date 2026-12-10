import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Item } from '../protocol';
import { strings } from '../strings';
import { pixelPaw } from '../ui/brand/PairingArt';
import { colors, font } from '../ui/theme';
import { useReducedMotion } from '../ui/useReducedMotion';

export type WorkingKind = keyof typeof strings.workingNow;

const exploring = ['read', 'grep', 'find', 'ls', 'glob', 'search', 'read_file', 'list_files', 'web_search', 'web_fetch'];
const editing = ['edit', 'write', 'apply_patch', 'edit_file', 'write_file'];
const running = ['bash', 'shell', 'exec_command'];

/** Picks the word from the newest wire item, like the desktop's "Thinking…" / "Working…" row. */
export function workingKind(items: readonly Item[] | undefined): WorkingKind {
  const last = items?.at(-1);
  if (!last || last.kind === 'user') return 'thinking';
  if (last.kind === 'assistant' && last.streaming && last.blocks.at(-1)?.type === 'thinking') return 'thinking';
  if (last.kind === 'shell' && last.status === 'running') return 'running';
  if (last.kind === 'tool' && last.status === 'running') {
    const name = last.name.toLowerCase();
    if (exploring.includes(name)) return 'exploring';
    if (editing.includes(name)) return 'editing';
    if (running.includes(name)) return 'running';
  }
  return 'working';
}

function useLoop(duration: number, reduced: boolean, native: boolean) {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.timing(value, {
      toValue: 1, duration, easing: Easing.linear, useNativeDriver: native, isInteraction: false,
    }));
    loop.start();
    return () => { loop.stop(); value.setValue(0); };
  }, [duration, native, reduced, value]);
  return value;
}

function clock(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * Mirrors the desktop working row (session/view.rs working_indicator): a hopping pixel paw, the word with a light
 * band sweeping across it every 2 s (ui::shimmer, spread 0.3), and the elapsed time in faint mono.
 */
export function WorkingIndicator({ kind, since }: { kind: WorkingKind; since: number }) {
  const reduced = useReducedMotion();
  const sweep = useLoop(2000, reduced, false);
  const hop = useLoop(900, reduced, true);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const label = strings.workingNow[kind];
  const chars = [...label];
  const spread = 0.3;
  return (
    <View accessibilityLiveRegion="polite" accessibilityLabel={label} style={styles.row}>
      <Animated.View style={!reduced && { transform: [{ translateY: hop.interpolate({
        inputRange: [0, 0.3, 0.5, 1], outputRange: [0, -3, 0, 0] }) }] }}>
        <Svg width={15} height={15} viewBox="0 0 9 9" accessible={false}><Path d={pixelPaw} fill={colors.accent} /></Svg>
      </Animated.View>
      <Text style={styles.label}>
        {chars.map((char, index) => {
          if (reduced) return char;
          // Phase at which the band's center crosses this character (center = -spread + phase * (1 + 2 * spread)).
          const x = (index + 0.5) / chars.length;
          const peak = (x + spread) / (1 + 2 * spread);
          const width = spread / (1 + 2 * spread);
          return <Animated.Text key={index} style={{ color: sweep.interpolate({
            inputRange: [peak - width, peak, peak + width], outputRange: [colors.muted, colors.fg, colors.muted],
            extrapolate: 'clamp',
          }) }}>{char}</Animated.Text>;
        })}
      </Text>
      <Text style={styles.clock}>{clock(now - since)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  label: { color: colors.muted, fontSize: 13, ...font.italic },
  clock: { color: colors.faint, fontSize: 11, ...font.mono },
});
