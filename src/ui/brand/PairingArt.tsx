import type React from 'react';
import { useEffect, useState } from 'react';
import { Animated, AppState, Easing, StyleSheet, View, type LayoutRectangle } from 'react-native';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme';
import { useReducedMotion } from '../useReducedMotion';

export const pixelPaw = 'M2 0h2v2H2zM5 0h2v2H5zM0 2h2v2H0zM7 2h2v2H7zM3 4h3v1h1v2H6v1H3V7H2V5h1z';
const pixelHeart = 'M1 1h2v1h1v1h1V2h1V1h2v1h1v3H8v1H7v1H6v1H3V7H2V6H1V5H0V2h1z';
const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

/** design/go-pairing `.phone`: radial-gradient(ellipse at 50% 125%, sky3, sky2 33%, bg 68%). */
export function PairingSky({ breathing = false }: { breathing?: boolean } = {}) {
  const [layout, setLayout] = useState<LayoutRectangle>();
  const reduced = useReducedMotion();
  const [breath] = useState(() => new Animated.Value(0));
  const animate = breathing && !reduced;
  useEffect(() => {
    if (!animate) return;
    // A slow, subtle swell of the violet glow (opacity only, on the native driver).
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: 4500, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      Animated.timing(breath, { toValue: 0, duration: 4500, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
    ]));
    loop.start();
    return () => { loop.stop(); breath.setValue(0); };
  }, [animate, breath]);
  return (
    <Animated.View pointerEvents="none" {...hidden} style={[StyleSheet.absoluteFill, animate && {
      opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] }),
    }]} onLayout={({ nativeEvent }) => setLayout(nativeEvent.layout)}>
      {/* Reset only the SVG's cached geometry; the breathing view stays mounted. */}
      <Svg key={layout && `${layout.width}x${layout.height}`}
        width={layout?.width ?? '100%'} height={layout?.height ?? '100%'}>
        <Defs>
          <RadialGradient id="pairing-sky" cx="50%" cy="125%" rx="71%" ry="177%">
            <Stop offset="0" stopColor={colors.sky[3]} />
            <Stop offset="0.33" stopColor={colors.sky[2]} />
            <Stop offset="0.68" stopColor={colors.bg} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#pairing-sky)" />
      </Svg>
      {!reduced && <SkyParticles />}
    </Animated.View>
  );
}

// Fixed positions (percent), sizes and phases keep the field calm and deterministic.
const particles = [
  [12, 78, 3, 0], [27, 62, 2, 0.35], [41, 86, 4, 0.7], [58, 70, 2, 0.15], [73, 82, 3, 0.55],
  [86, 58, 2, 0.85], [19, 40, 2, 0.6], [64, 34, 3, 0.25], [90, 26, 2, 0.45], [36, 18, 2, 0.9],
] as const;
const particleColors = [colors.accent, colors.teal, colors.wordmarkOsdy];
const steps = [0, 0.25, 0.5, 0.75, 1];
const wave = (phase: number, amplitude: number, base = 0) =>
  steps.map((t) => base + amplitude * Math.sin(2 * Math.PI * (t + phase)));

/** Faint energy motes rising and pulsing slowly; one native-driver loop, paused in the background. */
function SkyParticles() {
  const [drift] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(drift, {
      toValue: 1, duration: 16000, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    // Stop and rewind together so a resumed loop runs a full 0 → 1 cycle instead of jumping at the wrap.
    const sync = (state?: string | null) => {
      if (state === 'active') loop.start();
      else { loop.stop(); drift.setValue(0); }
    };
    sync(AppState.currentState);
    const subscription = AppState.addEventListener('change', sync);
    return () => { subscription.remove(); loop.stop(); };
  }, [drift]);
  return particles.map(([left, top, size, phase], index) => (
    <Animated.View key={index} testID="sky-particle" pointerEvents="none" style={[styles.particle, {
      left: `${left}%`, top: `${top}%`, width: size, height: size, borderRadius: size,
      backgroundColor: particleColors[index % particleColors.length], shadowColor: particleColors[index % particleColors.length],
      opacity: drift.interpolate({ inputRange: steps, outputRange: wave(phase, 0.22, 0.3) }),
      transform: [
        { translateY: drift.interpolate({ inputRange: steps, outputRange: wave(phase + 0.25, 14) }) },
        { translateX: drift.interpolate({ inputRange: steps, outputRange: wave(phase, 8) }) },
      ],
    }]} />
  ));
}

function Sprite({ path, size, color }: { path: string; size: number; color: string }) {
  return <Svg width={size} height={size} viewBox="0 0 9 9"><Path d={path} fill={color} /></Svg>;
}

/** Violet paw, amber heart and teal paw: the paws hop in turn while the heart beats. */
export function PixelTrio({ align = 'flex-start' }: { align?: 'flex-start' | 'center' }) {
  const reduced = useReducedMotion();
  const [beat] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.timing(beat, {
      toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    loop.start();
    return () => { loop.stop(); beat.setValue(0); };
  }, [beat, reduced]);
  const hop = (from: number) => ({ transform: [{ translateY: beat.interpolate({
    inputRange: [0, from, from + 0.12, from + 0.24, 1], outputRange: [0, 0, -5, 0, 0] }) }] });
  const pulse = () => ({ transform: [{ scale: beat.interpolate({
    inputRange: [0, 0.4, 0.5, 0.6, 0.7, 1], outputRange: [1, 1, 1.22, 1, 1.12, 1] }) }] });
  return (
    <View {...hidden} style={[styles.row, { justifyContent: align }]}>
      <Animated.View style={reduced ? undefined : hop(0.05)}><Sprite path={pixelPaw} size={12} color={colors.accent} /></Animated.View>
      <Animated.View style={[styles.heart, reduced ? undefined : pulse()]}><Sprite path={pixelHeart} size={16} color={colors.amber} /></Animated.View>
      <Animated.View style={reduced ? undefined : hop(0.7)}><Sprite path={pixelPaw} size={12} color={colors.teal} /></Animated.View>
    </View>
  );
}

function useLoop(duration: number, reduced: boolean) {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.timing(value, {
      toValue: 1, duration, easing: Easing.inOut(Easing.cubic), useNativeDriver: true, isInteraction: false,
    }));
    loop.start();
    return () => { loop.stop(); value.setValue(0); };
  }, [duration, reduced, value]);
  return value;
}

/** Indeterminate bar: a blue→violet glowing segment sweeps across the track. */
export function ProgressSweep() {
  const reduced = useReducedMotion();
  const sweep = useLoop(1500, reduced);
  const [width, setWidth] = useState(0);
  const segment = Math.max(width * 0.38, 1);
  const move = !reduced && width > 0 ? { transform: [{ translateX: sweep.interpolate({
    inputRange: [0, 1], outputRange: [-segment, width] }) }] } : undefined;
  return (
    <View style={styles.track} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <Animated.View style={[styles.segment, { width: reduced ? '38%' : segment }, move]}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="pairing-sweep" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={colors.wordmarkOsdy} stopOpacity={0.2} />
              <Stop offset="0.55" stopColor={colors.wordmarkOsdy} />
              <Stop offset="1" stopColor={colors.accent} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" rx={3} fill="url(#pairing-sweep)" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/** A soft ring that keeps expanding from behind a tile, like a radar ping. */
export function PulseRing({ size, radius, color = colors.wordmarkOsdy }: { size: number; radius: number; color?: string }) {
  const reduced = useReducedMotion();
  const ping = useLoop(1600, reduced);
  if (reduced) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.ring, { width: size, height: size, borderRadius: radius, borderColor: color,
      opacity: ping.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
      transform: [{ scale: ping.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55] }) }] }]} />
  );
}

/** Gentle breathing opacity for small status icons. */
export function Breathe({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const breath = useLoop(1400, reduced);
  return (
    <Animated.View style={reduced ? undefined : { opacity: breath.interpolate({
      inputRange: [0, 0.5, 1], outputRange: [1, 0.45, 1] }) }}>{children}</Animated.View>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: 999, overflow: 'hidden', backgroundColor: colors.raised },
  segment: { height: '100%', borderRadius: 999, overflow: 'hidden' },
  ring: { position: 'absolute', borderWidth: 2 },
  row: { height: 24, flexDirection: 'row', alignItems: 'center', gap: 12 },
  heart: { alignSelf: 'flex-start' },
  particle: { position: 'absolute', shadowOpacity: 0.9, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },
});
