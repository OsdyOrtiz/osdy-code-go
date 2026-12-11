import { useEffect, useState } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import type { Item } from '../protocol';
import { strings } from '../strings';
import { colors, font, themedStyles } from '../ui/theme';
import { useReducedMotion } from '../ui/useReducedMotion';
import { PawMorph, type ActionKind } from './PawMorph';

const words: Record<ActionKind, keyof typeof strings.workingNow> = {
  thinking: 'thinking', read: 'exploring', search: 'exploring', edit: 'editing', command: 'running',
  web: 'browsing', subagent: 'delegating', other: 'working',
};

/** Desktop ActionKind::for_tool, by tool name. */
export function actionForTool(name: string): ActionKind {
  const tool = name.toLowerCase();
  if (tool.startsWith('web')) return 'web';
  if (['glob', 'grep', 'find', 'search', 'rg'].includes(tool)) return 'search';
  if (['read', 'read_file', 'ls', 'list_files', 'cat', 'view'].includes(tool)) return 'read';
  if (['edit', 'write', 'apply_patch', 'edit_file', 'write_file', 'multiedit'].includes(tool)) return 'edit';
  if (['bash', 'shell', 'command', 'exec_command'].includes(tool)) return 'command';
  if (['spawn_agent', 'task', 'subagent', 'subagent_run'].includes(tool)) return 'subagent';
  return 'other';
}

/** Picks the action from the newest wire item, like the desktop's live paw. */
export function workingKind(items: readonly Item[] | undefined): ActionKind {
  const last = items?.at(-1);
  if (!last || last.kind === 'user') return 'thinking';
  if (last.kind === 'assistant' && last.streaming && last.blocks.at(-1)?.type === 'thinking') return 'thinking';
  if (last.kind === 'shell' && last.status === 'running') return 'command';
  if (last.kind === 'tool' && last.status === 'running') return actionForTool(last.name);
  return 'other';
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
 * Mirrors the desktop working row (session/view.rs working_indicator): the paw that morphs into the action, the word with a light
 * band sweeping across it every 2 s (ui::shimmer, spread 0.3), and the elapsed time in faint mono.
 */
export function WorkingIndicator({ kind, since }: { kind: ActionKind; since: number }) {
  const reduced = useReducedMotion();
  const sweep = useLoop(2000, reduced, false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const label = strings.workingNow[words[kind]];
  const chars = [...label];
  const spread = 0.3;
  return (
    <View accessibilityLiveRegion="polite" accessibilityLabel={label} style={styles.row}>
      {/* key: a new action starts a fresh morph cycle, like the desktop. */}
      <PawMorph key={kind} kind={kind} />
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

const styles = themedStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  label: { color: colors.muted, fontSize: 13, ...font.italic },
  clock: { color: colors.faint, fontSize: 11, ...font.mono },
}));
