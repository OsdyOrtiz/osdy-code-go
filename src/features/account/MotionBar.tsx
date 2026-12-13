import { usePanResponder } from '../../ui/usePanResponder';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, Text, View, type PanResponderCallbacks } from 'react-native';
import { feedback } from '../../feedback';
import { Icon, type IconName } from '../../ui/Icon';
import { backgroundMotions, type BackgroundMotion } from '../../ui/motionPreference';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { accountCopy } from './copy';

const TARGET = 44;
const THUMB = 28;
const TRACK = 8;
const DOT = 6;
const LABEL = 72;
// The effort slider's spring (src/features/composer/EffortSlider.tsx).
const SPRING = { stiffness: 170, damping: 19.5, mass: 1 } as const;
const last = backgroundMotions.length - 1;

const motionIcons: Record<BackgroundMotion, IconName> = { off: 'moon', slow: 'leaf', normal: 'activity', fast: 'zap' };

/** A four-step bar for the background animations: tap a step or drag the thumb; it snaps on release. */
export function MotionBar({ value, onChange, reduced }: {
  value: BackgroundMotion; onChange: (motion: BackgroundMotion) => void; reduced: boolean;
}) {
  const t = accountCopy();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, backgroundMotions.indexOf(value));
  const fraction = index / last;
  const span = Math.max(0, width - THUMB);
  // The step under the finger while dragging: the headline and labels follow it before the release commits it.
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? index;
  const level = backgroundMotions[shown];

  // One value (0 at the first step, 1 at the last) drives the thumb and the fill on the native driver.
  const [position] = useState(() => new Animated.Value(fraction));
  const aim = useRef(fraction);
  const moveTo = useCallback((to: number) => {
    aim.current = to;
    if (reduced) {
      position.setValue(to);
      return;
    }
    Animated.spring(position, { toValue: to, ...SPRING, useNativeDriver: true, isInteraction: false }).start();
  }, [position, reduced]);
  const dragging = useRef(false);
  useEffect(() => {
    if (!dragging.current && aim.current !== fraction) moveTo(fraction);
  }, [fraction, moveTo]);

  // The same responder owns the whole drag, even as the preference re-renders the bar.
  const current = useRef({ value, onChange });
  useLayoutEffect(() => { current.current = { value, onChange }; }, [value, onChange]);
  const select = useCallback((stop: number) => {
    const next = backgroundMotions[Math.max(0, Math.min(last, stop))];
    if (next === current.current.value) return;
    current.current.onChange(next);
    // S1: one tap per chosen step, whether by label, track or accessibility action.
    feedback('tap');
  }, []);
  const startX = useRef(0);
  const handlers = useMemo((): PanResponderCallbacks => {
    const fractionAt = (x: number) => span ? Math.max(0, Math.min(1, (x - THUMB / 2) / span)) : 0;
    const stopAt = (x: number) => Math.round(fractionAt(x) * last);
    const snap = (x: number) => {
      dragging.current = false;
      setHover(null);
      const stop = stopAt(x);
      moveTo(stop / last);
      select(stop);
    };
    return {
      onStartShouldSetPanResponder: () => span > 0,
      onPanResponderGrant: ({ nativeEvent }) => {
        startX.current = nativeEvent.locationX;
        dragging.current = true;
      },
      onPanResponderMove: (_, { dx }) => {
        position.setValue(fractionAt(startX.current + dx));
        setHover(stopAt(startX.current + dx));
      },
      onPanResponderRelease: (_, { dx }) => snap(startX.current + dx),
      onPanResponderTerminate: (_, { dx }) => snap(startX.current + dx),
    };
  }, [span, select, moveTo, position]);
  const pan = usePanResponder(handlers);

  const thumbShift = useMemo(() => position.interpolate({ inputRange: [0, 1], outputRange: [0, span] }), [position, span]);
  // A full-track fill slid left inside the clipped track: its right end follows the thumb.
  const fillShift = useMemo(() => position.interpolate({ inputRange: [0, 1], outputRange: [-span, 0], extrapolate: 'clamp' }), [position, span]);
  const labelWidth = span ? Math.min(LABEL, span / last) : LABEL;

  return (
    <View style={styles.bar}>
      <View style={styles.headline}>
        <View style={styles.badge}>
          <Icon name={motionIcons[level]} size={16} color={colors.accent} />
        </View>
        <Text accessible={false} style={styles.title}>{t.backgroundMotions[level]}</Text>
      </View>
      <View {...pan.panHandlers} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        accessible accessibilityRole="adjustable" accessibilityLabel={t.backgroundMotion}
        accessibilityValue={{ text: t.backgroundMotions[value] }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === 'increment') select(index + 1);
          if (nativeEvent.actionName === 'decrement') select(index - 1);
        }} style={styles.target}>
        {/* Touches land on the target itself, so locationX is measured across the whole bar. */}
        <View pointerEvents="none" style={styles.rail}>
          <View style={styles.track}>
            {span > 0 && <Animated.View style={[styles.fill, { width: span, transform: [{ translateX: fillShift }] }]} />}
          </View>
          {backgroundMotions.map((stop, i) => (
            <View key={stop} style={[styles.dot, { left: span * i / last - DOT / 2 },
              i <= shown ? styles.dotOn : null]} />
          ))}
        </View>
        {width > 0 && (
          <Animated.View pointerEvents="none" style={[styles.thumb, { transform: [{ translateX: thumbShift }] }]}>
            <View style={styles.thumbCore} />
          </Animated.View>
        )}
      </View>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.labels}>
        {backgroundMotions.map((stop, i) => (
          <Pressable key={stop} accessible={false} onPress={() => { moveTo(i / last); select(i); }}
            style={[styles.label, { width: labelWidth },
              i === 0 ? styles.first : i === last ? styles.last : { left: THUMB / 2 + span * i / last - labelWidth / 2 }]}>
            <Text numberOfLines={1} style={[styles.stop, i === shown && styles.selected]}>
              {t.backgroundMotions[stop]}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = themedStyles(() => ({
  bar: { gap: spacing.xs, padding: spacing.lg, borderRadius: radii.pane, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface },
  headline: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  badge: { width: 28, height: 28, borderRadius: radii.well, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.raised },
  title: { ...font.semibold, fontSize: typeSize.body, color: colors.fg, flexShrink: 1 },
  target: { height: TARGET, justifyContent: 'center' },
  rail: { height: TRACK, marginHorizontal: THUMB / 2 },
  track: { height: TRACK, overflow: 'hidden', borderRadius: radii.pill, backgroundColor: colors.well },
  fill: { height: TRACK, borderRadius: radii.pill, backgroundColor: colors.accent },
  dot: { position: 'absolute', top: (TRACK - DOT) / 2, width: DOT, height: DOT, borderRadius: DOT / 2,
    backgroundColor: colors.faint },
  dotOn: { backgroundColor: colors.onAccent },
  thumb: { position: 'absolute', left: 0, top: (TARGET - THUMB) / 2, width: THUMB, height: THUMB,
    borderRadius: radii.pill, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  thumbCore: { width: THUMB - 12, height: THUMB - 12, borderRadius: radii.pill, backgroundColor: colors.fg },
  labels: { height: TARGET },
  label: { position: 'absolute', top: 0, height: TARGET, justifyContent: 'center', alignItems: 'center' },
  first: { left: 0, alignItems: 'flex-start' },
  last: { right: 0, alignItems: 'flex-end' },
  stop: { ...font.semibold, fontSize: typeSize.caption, color: colors.muted },
  selected: { color: colors.accent },
}));
