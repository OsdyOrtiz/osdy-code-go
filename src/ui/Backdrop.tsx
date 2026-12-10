import { useEffect, useState } from 'react';
import { Animated, AppState, Easing, StyleSheet, View, type LayoutRectangle } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors, themedStyles } from './theme';
import { useReducedMotion } from './useReducedMotion';

export function Backdrop() {
  const [layout, setLayout] = useState<LayoutRectangle>();
  const reduced = useReducedMotion();
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      pointerEvents="none" style={[StyleSheet.absoluteFill, styles.canvas]}
      onLayout={({ nativeEvent }) => setLayout(nativeEvent.layout)}>
      {/* Recreate the SVG so Android drops percentage geometry cached at the old size. */}
      <Svg key={layout && `${layout.width}x${layout.height}`}
        width={layout?.width ?? '100%'} height={layout?.height ?? '100%'}>
        <Defs>
          {/* Matches the desktop parity canvas .phone::before. */}
          <RadialGradient id="canvas-glow" cx="50%" cy="115%" rx="120%" ry="55%">
            <Stop offset="0" stopColor={colors.sky[4]} stopOpacity={0.45} />
            <Stop offset="0.45" stopColor={colors.sky[2]} stopOpacity={0.25} />
            <Stop offset="0.75" stopColor={colors.sky[2]} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#canvas-glow)" />
      </Svg>
      {!reduced && <SkyParticles />}
    </View>
  );
}

// Fixed positions (percent), sizes and phases keep the field calm and deterministic.
const particles = [
  [12, 78, 3, 0], [27, 62, 2, 0.35], [41, 86, 4, 0.7], [58, 70, 2, 0.15], [73, 82, 3, 0.55],
  [86, 58, 2, 0.85], [19, 40, 2, 0.6], [64, 34, 3, 0.25], [90, 26, 2, 0.45], [36, 18, 2, 0.9],
  [6, 52, 2, 0.4], [48, 48, 3, 0.05], [80, 44, 2, 0.75], [31, 92, 2, 0.2], [94, 90, 3, 0.65],
  [8, 14, 2, 0.8], [53, 10, 3, 0.3], [70, 16, 2, 0.95], [23, 28, 3, 0.5], [44, 32, 2, 0.1],
  [15, 66, 2, 0.7], [62, 56, 2, 0.4], [84, 72, 2, 0.2], [37, 74, 3, 0.85], [97, 8, 2, 0.6],
  [3, 96, 2, 0.3],
] as const;
const particleColors = () =>
  [colors.accent, colors.teal, colors.magenta, colors.wordmarkOsdy, colors.amber, colors.ok, colors.danger];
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
  // Read at render time so the motes follow the active theme.
  const palette = particleColors();
  return particles.map(([left, top, size, phase], index) => {
    const color = palette[index % palette.length];
    return (
      <Animated.View key={index} testID="sky-particle" pointerEvents="none" style={[styles.particle, {
        left: `${left}%`, top: `${top}%`, width: size, height: size, borderRadius: size,
        backgroundColor: color, shadowColor: color,
        opacity: drift.interpolate({ inputRange: steps, outputRange: wave(phase, 0.22, 0.3) }),
        transform: [
          { translateY: drift.interpolate({ inputRange: steps, outputRange: wave(phase + 0.25, 14) }) },
          { translateX: drift.interpolate({ inputRange: steps, outputRange: wave(phase, 8) }) },
        ],
      }]} />
    );
  });
}

const styles = themedStyles(() => ({
  canvas: { backgroundColor: colors.bg },
  particle: { position: 'absolute', shadowOpacity: 0.9, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },
}));
