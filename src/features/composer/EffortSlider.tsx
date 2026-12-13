import { usePanResponder } from '../../ui/usePanResponder';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, Text, View, type PanResponderCallbacks } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { feedback } from '../../feedback';
import { Icon, type IconName } from '../../ui/Icon';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { useReducedMotion } from '../../ui/useReducedMotion';
import { composerCopy, effortName, effortStop, type KnownEffort } from './copy';
import { EffortSurge, ROSE, SPARKLE, WINE, surgeDuration, surgeEnd, surgeLevel, surgeShake } from './EffortSurge';

const TRACK_HEIGHT = 40;
const KNOB_INSET = 3;
const KNOB_SIZE = TRACK_HEIGHT - 2 * KNOB_INSET;
const TARGET = 44;
// The desktop's 420 ms ui::spring with ~3% overshoot: damping ratio 0.75 (e^(-ζπ/√(1-ζ²)) ≈ 0.03)
// and ωn ≈ 13 rad/s, so it peaks near 320 ms and settles within ~2% by 420 ms.
const SPRING = { stiffness: 170, damping: 19.5, mass: 1 } as const;

const effortIcons: Record<KnownEffort, IconName> = {
  off: 'moon', minimal: 'feather', low: 'leaf', medium: 'brain', high: 'brain-circuit', xhigh: 'zap', max: 'flame',
};
const effortIcon = (level: string): IconName => effortIcons[level as KnownEffort] ?? 'brain';

// x across the full track, y and size in dp, then the phase in the twinkle cycle.
const pixels = [
  [0.07, 13, 2, 0.10], [0.12, 25, 3, 0.55], [0.18, 9, 2, 0.80], [0.24, 21, 2, 0.30],
  [0.30, 14, 3, 0.65], [0.37, 27, 2, 0.05], [0.43, 8, 2, 0.45], [0.49, 18, 3, 0.90],
  [0.55, 28, 2, 0.20], [0.61, 11, 2, 0.70], [0.67, 22, 3, 0.35], [0.72, 7, 2, 0.85],
  [0.78, 16, 2, 0.15], [0.84, 26, 3, 0.60], [0.90, 12, 2, 0.40], [0.95, 20, 2, 0.95],
] as const;
// S2: the vibration grows along the track, from the first third to the last.
const effortCues = ['effortLight', 'effortMedium', 'effortHeavy'] as const;
const effortCue = (stop: number, last: number) => effortCues[Math.min(2, Math.floor(3 * stop / Math.max(1, last)))];

const twinkleSteps = Array.from({ length: 17 }, (_, i) => i / 16);
const twinkle = (phase: number) => 0.15 + 0.85 * (0.5 + 0.5 * Math.sin(2 * Math.PI * phase));

export function EffortSlider({ levels, value, onChange }: {
  levels: readonly string[];
  value: string;
  /** Requests the level; resolves true once the desktop accepted it (set_thinking_level). */
  onChange: (effort: string) => Promise<boolean>;
}) {
  const t = composerCopy();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, levels.indexOf(value));
  const last = Math.max(0, levels.length - 1);
  const fraction = index / Math.max(1, last);
  const span = Math.max(0, width - TRACK_HEIGHT);
  // The stop under the finger while dragging: the headline and labels follow it before the release commits it.
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? index;
  const level = levels[shown];

  // One value (0 at the first stop, 1 at the last) drives the knob and the fill, all on the native driver.
  const [position] = useState(() => new Animated.Value(fraction));
  const aim = useRef(fraction);
  const moveTo = useCallback((to: number) => {
    aim.current = to;
    // setValue and a new spring both stop the running animation.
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

  // Each confirmed change plays its level's surge; a new change restarts it.
  const [surge, setSurge] = useState<{ run: number; effort: string; at: number } | null>(null);
  const [clock] = useState(() => new Animated.Value(0));
  const effort = surge?.effort;
  const surging = useMemo(() => effort ? surgeLevel(effort) : null, [effort]);
  const shake = useMemo(() => surging ? surgeShake(surging, clock) : undefined, [surging, clock]);
  useEffect(() => {
    if (!surge || !surging) return;
    clock.setValue(0);
    const play = Animated.timing(clock, { toValue: surgeEnd(surging), duration: surgeDuration(surging),
      easing: Easing.linear, useNativeDriver: true, isInteraction: false });
    play.start(({ finished }) => {
      if (finished) setSurge((playing) => playing?.run === surge.run ? null : playing);
    });
    return () => play.stop();
  }, [clock, surge, surging]);

  // The same responder must own the whole drag, even as selection changes re-render the sheet.
  const current = useRef({ value, onChange });
  useLayoutEffect(() => { current.current = { value, onChange }; }, [value, onChange]);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  // The stop last cued while dragging: crossing to a new one cues it once, the release on it never again.
  const cued = useRef(index);
  const select = useCallback((stop: number, dragged = false) => {
    const at = Math.max(0, Math.min(last, stop));
    const next = levels[at];
    if (next === undefined || next === current.current.value) return;
    if (!dragged) feedback(effortCue(at, last));
    current.current.value = next;
    // Like the desktop after set_thinking_level, the surge waits for the desktop to accept the level,
    // and only plays if that level is still the one shown (a later change or a rejection wins).
    void current.current.onChange(next).then((accepted) => {
      if (!accepted || reduced || !mounted.current || current.current.value !== next) return;
      setSurge((playing) => surgeLevel(next)
        ? { run: (playing?.run ?? 0) + 1, effort: next, at: at / Math.max(1, last) } : null);
    });
  }, [levels, last, reduced]);
  const startX = useRef(0);
  const handlers = useMemo((): PanResponderCallbacks => {
    const fractionAt = (x: number) => span ? Math.max(0, Math.min(1, (x - TRACK_HEIGHT / 2) / span)) : 0;
    const stopAt = (x: number) => Math.round(fractionAt(x) * last);
    // Commits on the snap only: each commit is a set_thinking_level request and restarts the surge, so crossing stops previews them (headline, labels) instead of selecting each one.
    const cross = (stop: number) => {
      if (stop === cued.current) return;
      cued.current = stop;
      feedback(effortCue(stop, last));
    };
    const snap = (x: number) => {
      dragging.current = false;
      setHover(null);
      const stop = stopAt(x);
      moveTo(stop / Math.max(1, last));
      cross(stop);
      select(stop, true);
    };
    return {
      onStartShouldSetPanResponder: () => span > 0 && last > 0,
      onPanResponderGrant: ({ nativeEvent }) => {
        startX.current = nativeEvent.locationX;
        dragging.current = true;
        cued.current = Math.max(0, levels.indexOf(current.current.value));
      },
      onPanResponderMove: (_, { dx }) => {
        position.setValue(fractionAt(startX.current + dx));
        const stop = stopAt(startX.current + dx);
        setHover(stop);
        cross(stop);
      },
      onPanResponderRelease: (_, { dx }) => snap(startX.current + dx),
      onPanResponderTerminate: (_, { dx }) => snap(startX.current + dx),
    };
  }, [last, span, select, moveTo, position, levels]);
  const pan = usePanResponder(handlers);

  const knobOffset = useMemo(() => position.interpolate({ inputRange: [0, 1], outputRange: [0, span] }), [position, span]);
  // The fill is a full-track pill slid left inside the clipped track (its right end follows the knob);
  // its paint slides back the same amount so the gradient and sparkles stay fixed to the track.
  const fillShift = useMemo(() => position.interpolate({ inputRange: [0, 1], outputRange: [-span, 0], extrapolate: 'clamp' }), [position, span]);
  const paintShift = useMemo(() => position.interpolate({ inputRange: [0, 1], outputRange: [span, 0], extrapolate: 'clamp' }), [position, span]);
  if (level === undefined) return null;

  const { title, detail } = effortStop(level);
  const glow = shown / Math.max(1, last);
  const labelWidth = width && last ? Math.min(TARGET, span / last) : TARGET;
  return (
    <View style={styles.slider}>
      <View testID="effort-header" style={styles.header}>
        <View style={styles.headline}>
          <Icon name={effortIcon(level)} color={ROSE} size={18} />
          <Text style={styles.title}>{title}</Text>
        </View>
        <Text style={styles.detail}>{detail}</Text>
      </View>
      <View {...pan.panHandlers} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        accessible accessibilityRole="adjustable" accessibilityLabel={t.effort} accessibilityValue={{ text: effortName(levels[index] ?? level) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === 'increment') select(index + 1);
          if (nativeEvent.actionName === 'decrement') select(index - 1);
        }} style={styles.target}>
        <Animated.View testID="effort-shake" pointerEvents="none"
          style={[styles.stage, shake ? { transform: shake } : null]}>
          <View style={styles.track}>
            {width > 0 && (
              <Animated.View testID="effort-fill" style={[styles.fill, { width, transform: [{ translateX: fillShift }] }]}>
                <Animated.View testID="effort-fill-paint" style={{ width, height: TRACK_HEIGHT, transform: [{ translateX: paintShift }] }}>
                  {/* Sized numerically and re-keyed on the measured width: on Android, react-native-svg
                      keeps its first measured size (src/ui/Backdrop.tsx). */}
                  <Svg key={width} width={Math.max(width, 1)} height={TRACK_HEIGHT} accessible={false}>
                    <Defs>
                      <LinearGradient id="effort-fill" x1="0%" x2="100%" y1="0%" y2="0%">
                        <Stop offset="0" stopColor={WINE} />
                        <Stop offset="1" stopColor={ROSE} />
                      </LinearGradient>
                    </Defs>
                    <Rect width="100%" height={TRACK_HEIGHT} fill="url(#effort-fill)" />
                  </Svg>
                  {pixels.map(([x, y, size, phase], i) => (
                    <Sparkle key={x} x={x * width} y={y} size={size} phase={phase}
                      duration={1400 + i % 5 * 260} reduced={reduced} />
                  ))}
                </Animated.View>
              </Animated.View>
            )}
          </View>
          {width > 0 && (
            <Animated.View testID="effort-knob" style={[styles.knobPosition, { transform: [{ translateX: knobOffset }] }]}>
              <Svg style={styles.glow} width={64} height={64} accessible={false}>
                <Defs>
                  <RadialGradient id="effort-glow">
                    <Stop offset="0.45" stopColor={ROSE} stopOpacity={0.2 + 0.4 * glow} />
                    <Stop offset="1" stopColor={ROSE} stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                <Rect width={64} height={64} fill="url(#effort-glow)" />
              </Svg>
              <View style={styles.knob}>
                <Icon name={effortIcon(level)} size={16} color={WINE} />
              </View>
            </Animated.View>
          )}
          {width > 0 && surge && surging && (
            <EffortSurge key={surge.run} level={surging} clock={clock}
              track={{ width, height: TRACK_HEIGHT, top: (TARGET - TRACK_HEIGHT) / 2 }}
              center={{ x: TRACK_HEIGHT / 2 + span * surge.at, y: TARGET / 2 }} />
          )}
        </Animated.View>
      </View>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.labels}>
        {levels.map((stop, i) => (
          <Pressable key={stop} accessible={false} onPress={() => select(i)}
            style={[styles.label, { left: `${100 * i / Math.max(1, last)}%`, width: labelWidth, marginLeft: -labelWidth / 2 }]}>
            <Text numberOfLines={1} style={[styles.stop, i === shown && styles.selected]}>{effortStop(stop).stop}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Sparkle({ x, y, size, phase, duration, reduced }: {
  x: number; y: number; size: number; phase: number; duration: number; reduced: boolean;
}) {
  const [progress] = useState(() => new Animated.Value(0));
  const opacity = useMemo(() => progress.interpolate({
    inputRange: twinkleSteps,
    outputRange: twinkleSteps.map((step) => twinkle(step + phase)),
  }), [progress, phase]);
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.timing(progress, {
      toValue: 1, duration, easing: Easing.linear, isInteraction: false, useNativeDriver: true,
    }));
    loop.start();
    return () => loop.stop();
  }, [progress, duration, reduced]);
  return <Animated.View style={[styles.sparkle, { left: x, top: y, width: size, height: size, opacity: reduced ? twinkle(phase) : opacity }]} />;
}

const styles = themedStyles(() => ({
  slider: { gap: spacing.xs },
  header: { gap: spacing.xs, marginBottom: spacing.sm },
  headline: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { ...font.semibold, fontSize: typeSize.body, color: colors.fg, flexShrink: 1 },
  detail: { ...font.regular, fontSize: typeSize.small, color: colors.muted },
  target: { height: TARGET, justifyContent: 'center' },
  stage: { height: TARGET, justifyContent: 'center' },
  track: { height: TRACK_HEIGHT, borderRadius: radii.pill, backgroundColor: colors.well, overflow: 'hidden' },
  fill: { height: TRACK_HEIGHT, borderRadius: radii.pill, overflow: 'hidden' },
  sparkle: { position: 'absolute', backgroundColor: SPARKLE },
  knobPosition: { position: 'absolute', left: KNOB_INSET, top: (TARGET - KNOB_SIZE) / 2 },
  glow: { position: 'absolute', left: (KNOB_SIZE - 64) / 2, top: (KNOB_SIZE - 64) / 2 },
  knob: { width: KNOB_SIZE, height: KNOB_SIZE, borderRadius: radii.pill, backgroundColor: colors.fg,
    alignItems: 'center', justifyContent: 'center' },
  labels: { marginHorizontal: TRACK_HEIGHT / 2, height: TARGET },
  label: { position: 'absolute', height: TARGET, alignItems: 'center' },
  stop: { ...font.mono, fontSize: 11, color: colors.muted },
  selected: { color: ROSE },
}));
