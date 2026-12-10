import { useEffect, useState, useSyncExternalStore } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { simulatedTodoSource, type TodoSource, type TodoTask } from '../../preview/todos';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { colors, font, radii, spacing, typeSize } from '../../ui/theme';
import { useReducedMotion } from '../../ui/useReducedMotion';
import { todoCopy } from './copy';

const BAR_HEIGHTS = [8, 12, 9, 14, 11, 6];
const MAX_BODY = 288;

const statusColors = {
  done: colors.ok,
  in_progress: colors.accent,
  blocked: colors.warn,
  dropped: colors.muted,
  pending: colors.muted,
};

export function TodoIsland({ source = simulatedTodoSource }: { source?: TodoSource }) {
  const tasks = useSyncExternalStore(source.subscribe, source.getSnapshot);
  return tasks.length > 0 ? <PopulatedIsland tasks={tasks} /> : null;
}

function PopulatedIsland({ tasks }: { tasks: readonly TodoTask[] }) {
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const [bodyMounted, setBodyMounted] = useState(false);
  const [layout] = useState(() => new Animated.Value(0));
  const [visuals] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!bodyMounted) return;
    const toValue = expanded ? 1 : 0;
    if (reducedMotion) {
      layout.setValue(toValue);
      visuals.setValue(toValue);
      if (!expanded) setBodyMounted(false);
      return;
    }

    const duration = 360;
    const animation = Animated.parallel([
      // Width and maxHeight are layout properties; opacity and rotation stay native.
      Animated.timing(layout, { toValue, duration, useNativeDriver: false }),
      Animated.timing(visuals, { toValue, duration, useNativeDriver: true }),
    ]);
    animation.start(({ finished }) => {
      if (finished && !expanded) setBodyMounted(false);
    });
    return () => animation.stop();
  }, [bodyMounted, expanded, layout, reducedMotion, visuals]);

  const total = tasks.length;
  const done = tasks.filter(({ status }) => status === 'done').length;
  const tone = done === total ? colors.ok : colors.accent;
  const bars = BAR_HEIGHTS.slice(0, total);
  const filled = Math.round(done / total * bars.length);
  const copy = todoCopy();
  const openWidth = Math.min(420, Math.max(0, width - 2 * spacing.xl));
  // The simulated chip needs a little more room than the desktop's 200 dp pill.
  const closedWidth = Math.min(226, openWidth);
  const islandWidth = reducedMotion
    ? (expanded ? openWidth : closedWidth)
    : layout.interpolate({ inputRange: [0, 1], outputRange: [closedWidth, openWidth] });

  return (
    <Animated.View style={[styles.island, { width: islandWidth }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={copy.count(done, total)}
        accessibilityState={{ expanded }}
        onPress={() => {
          if (!expanded) setBodyMounted(true);
          setExpanded(!expanded);
        }}
        style={styles.header}
      >
        <View style={[styles.tile, { backgroundColor: `${tone}24` }]}>
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={tone}
            strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" accessible={false}>
            <Path d="M3 5l2 2 3-4m3 3h9M4 11h4v4H4zm7 2h9M4 18h4v4H4zm7 2h9" />
          </Svg>
        </View>
        <Text style={styles.label}>{copy.title}</Text>
        <Text style={[styles.count, done === total && { color: tone }]}>{`${done}/${total}`}</Text>
        <Chip label={copy.simulated} tone="idle" style={styles.chip} />
        <View style={styles.bars}>
          {bars.map((height, index) => (
            <View key={height} style={[styles.bar, { height, backgroundColor: index < filled ? tone : colors.border }]} />
          ))}
        </View>
        <Animated.View style={{ transform: [{
          rotate: reducedMotion
            ? (expanded ? '180deg' : '0deg')
            : visuals.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }),
        }] }}>
          <Icon name="down" size={13} color={colors.muted} />
        </Animated.View>
      </Pressable>
      {(expanded || (bodyMounted && !reducedMotion)) && (
        <Animated.View
          accessibilityElementsHidden={!expanded}
          importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
          pointerEvents={expanded ? 'auto' : 'none'}
          // A native-driven prop moves the whole view node to native, so the JS-driven maxHeight
          // and the native opacity live on separate nested views.
          style={[styles.body, !reducedMotion && {
            maxHeight: layout.interpolate({ inputRange: [0, 1], outputRange: [0, MAX_BODY] }),
          }]}
        >
          <Animated.View style={!reducedMotion && { opacity: visuals }}>
          <ScrollView nestedScrollEnabled style={styles.scroll} contentContainerStyle={styles.list}>
            {tasks.map(({ id, title, note, status }) => {
              const ink = statusColors[status];
              return (
                <View key={id} style={[styles.row, status === 'in_progress' && styles.active]}>
                  <Text style={[styles.badge, { color: ink, backgroundColor: `${ink}1a` }]}>
                    {copy.status[status]}
                  </Text>
                  <View style={styles.description}>
                    <Text numberOfLines={1} style={[
                      styles.title,
                      status === 'dropped' && styles.muted,
                      status === 'done' && styles.done,
                    ]}>{title}</Text>
                    {!!note?.trim() && <Text numberOfLines={1}
                      style={[styles.note, status === 'blocked' && { color: ink }]}>{note}</Text>}
                  </View>
                </View>
              );
            })}
          </ScrollView>
          </Animated.View>
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  island: {
    alignSelf: 'center', maxWidth: '100%', backgroundColor: colors.popover, borderRadius: 19,
    borderWidth: 1, borderColor: `${colors.muted}73`, boxShadow: '0px 8px 24px rgba(0,0,0,0.34)',
  },
  header: {
    flexDirection: 'row', alignItems: 'center', minHeight: 36, gap: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  tile: { width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.fg, fontSize: typeSize.caption, ...font.medium },
  count: { color: colors.muted, fontSize: 11, ...font.mono },
  chip: { alignSelf: 'center', paddingHorizontal: spacing.xs },
  bars: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 2 },
  bar: { width: 3, borderRadius: 2 },
  body: { borderTopWidth: 1, borderColor: colors.border, overflow: 'hidden', borderBottomLeftRadius: 18, borderBottomRightRadius: 18 },
  scroll: { maxHeight: MAX_BODY },
  list: { padding: spacing.md, gap: 2 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 24,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radii.well,
  },
  active: { backgroundColor: `${colors.accent}12` },
  badge: {
    fontSize: 10, ...font.semibold, paddingHorizontal: spacing.sm,
    paddingVertical: 2, borderRadius: radii.pill,
  },
  description: { flex: 1 },
  title: { color: colors.fg, fontSize: typeSize.caption, ...font.regular },
  muted: { color: colors.muted },
  done: { color: colors.muted, textDecorationLine: 'line-through' },
  note: { color: colors.muted, fontSize: 11, ...font.regular },
});
