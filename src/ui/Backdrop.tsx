import { useState, useSyncExternalStore } from 'react';
import { Animated, StyleSheet, View, type LayoutRectangle } from 'react-native';
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Motif, motifs } from './backdrop/motifs';
import { between, noise, wave } from './backdrop/motion';
import { backgroundMotion, motionSpeed, subscribeBackgroundMotion } from './motionPreference';
import { useSceneMotion } from './scene/useSceneMotion';
import { colors, currentTheme, themedStyles } from './theme';
import { useReducedMotion } from './useReducedMotion';

export function Backdrop() {
  const [layout, setLayout] = useState<LayoutRectangle>();
  const reduced = useReducedMotion();
  // The Ajustes setting: `off` keeps only the static glow, like reduced motion; a new speed restarts the clocks.
  const speed = motionSpeed[useSyncExternalStore(subscribeBackgroundMotion, backgroundMotion)];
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
      {!reduced && speed > 0 && <LiveSky layout={layout} speed={speed} />}
    </View>
  );
}

/** Shared clocks for the motes and the theme's motif; paused in the background, absent under reduced motion. */
function LiveSky({ layout, speed }: { layout?: LayoutRectangle; speed: number }) {
  const clocks = useSceneMotion(false, speed);
  const theme = currentTheme();
  return (
    <>
      <SkyParticles clocks={clocks} still={motifs[theme.name]?.stillParticles} />
      {layout && <Motif name={theme.name} clocks={clocks} area={layout} palette={theme.palette} />}
    </>
  );
}

const PARTICLES = 40;
const STAR = 'M5 0L6.2 3.8L10 5L6.2 6.2L5 10L3.8 6.2L0 5L3.8 3.8Z';
const particleColors = () =>
  [colors.accent, colors.teal, colors.magenta, colors.wordmarkOsdy, colors.amber, colors.ok, colors.danger];

/**
 * Faint energy motes drifting and twinkling; deterministic positions, sizes and phases. With `still` (a count),
 * that many motes twinkle and sway sideways in place instead of drifting up and down.
 */
function SkyParticles({ clocks, still }: { clocks: readonly Animated.Value[]; still?: number }) {
  // Read at render time so the motes follow the active theme.
  const palette = particleColors();
  const stars = currentTheme().name === 'Tokyo Night OLED';
  return Array.from({ length: still ?? PARTICLES }, (_, index) => {
    const color = palette[index % palette.length];
    const size = between(index, 1, 1.5, 4.5) * (stars ? 2.5 : 1);
    return (
      <Animated.View key={index} testID="sky-particle" pointerEvents="none" style={[styles.particle, {
        left: `${between(index, 2, 2, 98)}%`, top: `${between(index, 3, 2, 98)}%`,
        width: size, height: size, shadowColor: color,
        ...(!stars && { borderRadius: size, backgroundColor: color }),
        opacity: wave(clocks[index % 3], noise(index, 4), 0.25, 0.35, 1 + (index % 2)),
        transform: [
          still === undefined
            ? { translateY: wave(clocks[[5, 6, 7, 10][index % 4]], noise(index, 5), between(index, 6, 10, 26)) }
            : { scale: wave(clocks[index % 3], noise(index, 5), 0.3, 1, 1 + (index % 2)) },
          { translateX: wave(clocks[[6, 8, 9, 11][index % 4]], noise(index, 7), between(index, 8, 6, 16)) },
        ],
      }]}>
        {stars && <Svg width={size} height={size} viewBox="0 0 10 10"><Path d={STAR} fill={color} /></Svg>}
      </Animated.View>
    );
  });
}

const styles = themedStyles(() => ({
  canvas: { backgroundColor: colors.bg },
  particle: { position: 'absolute', shadowOpacity: 0.9, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },
}));
