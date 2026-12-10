import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { ComposerEffort } from '../../preview/composer';
import { Icon, type IconName } from '../../ui/Icon';
import { colors, font, radii, spacing, typeSize } from '../../ui/theme';
import { useReducedMotion } from '../../ui/useReducedMotion';
import { composerCopy } from './copy';

const TRACK_HEIGHT = 40;
const KNOB_INSET = 3;
const KNOB_SIZE = TRACK_HEIGHT - 2 * KNOB_INSET;
const TARGET = 44;
const GLIDE_MS = 420;
// The desktop's Gentleman-Cute rose and the wine and pale sparkles derived from its HSL.
const ROSE = '#f095c8';
const WINE = '#5f1d42';
const SPARKLE = '#fdddef';

const effortIcons: Record<ComposerEffort, IconName> = {
  off: 'moon', minimal: 'feather', low: 'leaf', medium: 'brain', high: 'brain-circuit', xhigh: 'zap',
};

// x across the full track, y and size in dp, then the phase in the twinkle cycle.
const pixels = [
  [0.07, 13, 2, 0.10], [0.12, 25, 3, 0.55], [0.18, 9, 2, 0.80], [0.24, 21, 2, 0.30],
  [0.30, 14, 3, 0.65], [0.37, 27, 2, 0.05], [0.43, 8, 2, 0.45], [0.49, 18, 3, 0.90],
  [0.55, 28, 2, 0.20], [0.61, 11, 2, 0.70], [0.67, 22, 3, 0.35], [0.72, 7, 2, 0.85],
  [0.78, 16, 2, 0.15], [0.84, 26, 3, 0.60], [0.90, 12, 2, 0.40], [0.95, 20, 2, 0.95],
] as const;
const twinkleSteps = Array.from({ length: 17 }, (_, i) => i / 16);
const twinkle = (phase: number) => 0.15 + 0.85 * (0.5 + 0.5 * Math.sin(2 * Math.PI * phase));

// Desktop's ease-out-back curve, with the coefficient set for a 3% peak overshoot.
function glide(t: number) {
  return 1 + 1.9 * (t - 1) ** 3 + 0.9 * (t - 1) ** 2;
}

export function EffortSlider({ levels, value, onChange }: {
  levels: readonly ComposerEffort[];
  value: ComposerEffort;
  onChange: (effort: ComposerEffort) => void;
}) {
  const t = composerCopy();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, levels.indexOf(value));
  const level = levels[index];
  const last = Math.max(0, levels.length - 1);
  const fraction = index / Math.max(1, last);
  const span = Math.max(0, width - TRACK_HEIGHT);

  // The same responder must own the whole drag, even as selection changes re-render the sheet.
  const current = useRef({ value, onChange });
  useLayoutEffect(() => { current.current = { value, onChange }; }, [value, onChange]);
  const select = useCallback((stop: number) => {
    const next = levels[Math.max(0, Math.min(last, stop))];
    if (next !== undefined && next !== current.current.value) {
      current.current.value = next;
      current.current.onChange(next);
    }
  }, [levels, last]);
  const pan = useMemo(() => {
    let startX = 0;
    const selectAt = (x: number) => select(span ? Math.round((x - TRACK_HEIGHT / 2) * last / span) : 0);
    return PanResponder.create({
      onStartShouldSetPanResponder: () => span > 0 && last > 0,
      onPanResponderGrant: ({ nativeEvent }) => {
        startX = nativeEvent.locationX;
        selectAt(startX);
      },
      onPanResponderMove: (_, { dx }) => selectAt(startX + dx),
    });
  }, [last, span, select]);

  const [fill] = useState(() => new Animated.Value(fraction));
  const [knob] = useState(() => new Animated.Value(fraction));
  const previousFraction = useRef(fraction);
  useEffect(() => {
    const changed = previousFraction.current !== fraction;
    previousFraction.current = fraction;
    if (reduced || !changed) {
      fill.setValue(fraction);
      knob.setValue(fraction);
      return;
    }
    const config = { toValue: fraction, duration: GLIDE_MS, easing: glide, isInteraction: false };
    // Width is JS-driven; translation on a separate Animated.View stays native.
    const fillMove = Animated.timing(fill, { ...config, useNativeDriver: false });
    const knobMove = Animated.timing(knob, { ...config, useNativeDriver: true });
    fillMove.start();
    knobMove.start();
    return () => { fillMove.stop(); knobMove.stop(); };
  }, [fill, knob, fraction, reduced]);

  const fillWidth = useMemo(() => fill.interpolate({ inputRange: [0, 1], outputRange: [TRACK_HEIGHT, TRACK_HEIGHT + span] }), [fill, span]);
  const knobOffset = useMemo(() => knob.interpolate({ inputRange: [0, 1], outputRange: [0, span] }), [knob, span]);
  if (level === undefined) return null;

  const { title, detail } = t.effortSlider[level];
  const labelWidth = width && last ? Math.min(TARGET, span / last) : TARGET;
  return (
    <View style={styles.slider}>
      <View testID="effort-header" style={styles.header}>
        <View style={styles.headline}>
          <Icon name={effortIcons[level]} color={ROSE} size={18} />
          <Text style={styles.title}>{title}</Text>
        </View>
        <Text style={styles.detail}>{detail}</Text>
      </View>
      <View {...pan.panHandlers} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        accessible accessibilityRole="adjustable" accessibilityLabel={t.effort} accessibilityValue={{ text: t.efforts[level] }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === 'increment') select(index + 1);
          if (nativeEvent.actionName === 'decrement') select(index - 1);
        }} style={styles.target}>
        <View pointerEvents="none" style={styles.track}>
          {width > 0 && (
            <Animated.View style={[styles.fill, { width: reduced ? TRACK_HEIGHT + span * fraction : fillWidth }]}>
              {/* Fixed to the whole track and clipped by the animated fill: on Android, react-native-svg
                  keeps its first measured size, so a "100%" SVG inside a growing view never widens;
                  re-keyed on the measured width like the backgrounds (src/ui/Backdrop.tsx). */}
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
          )}
        </View>
        {width > 0 && (
          <Animated.View pointerEvents="none" style={[styles.knobPosition, { transform: [{ translateX: reduced ? span * fraction : knobOffset }] }]}>
            <Svg style={styles.glow} width={64} height={64} accessible={false}>
              <Defs>
                <RadialGradient id="effort-glow">
                  <Stop offset="0.45" stopColor={ROSE} stopOpacity={0.2 + 0.4 * fraction} />
                  <Stop offset="1" stopColor={ROSE} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect width={64} height={64} fill="url(#effort-glow)" />
            </Svg>
            <View style={styles.knob}>
              <Icon name={effortIcons[level]} size={16} color={WINE} />
            </View>
          </Animated.View>
        )}
      </View>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.labels}>
        {levels.map((stop, i) => (
          <Pressable key={stop} accessible={false} onPress={() => select(i)}
            style={[styles.label, { left: `${100 * i / Math.max(1, last)}%`, width: labelWidth, marginLeft: -labelWidth / 2 }]}>
            <Text numberOfLines={1} style={[styles.stop, i === index && styles.selected]}>{t.effortSlider[stop].stop}</Text>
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

const styles = StyleSheet.create({
  slider: { gap: spacing.xs },
  header: { gap: spacing.xs, marginBottom: spacing.sm },
  headline: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { ...font.semibold, fontSize: typeSize.body, color: colors.fg, flexShrink: 1 },
  detail: { ...font.regular, fontSize: typeSize.small, color: colors.muted },
  target: { height: TARGET, justifyContent: 'center' },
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
});
