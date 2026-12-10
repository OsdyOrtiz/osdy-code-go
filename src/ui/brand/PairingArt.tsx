import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme';
import { useReducedMotion } from '../useReducedMotion';

const pixelPaw = 'M2 0h2v2H2zM5 0h2v2H5zM0 2h2v2H0zM7 2h2v2H7zM3 4h3v1h1v2H6v1H3V7H2V5h1z';
const pixelHeart = 'M1 1h2v1h1v1h1V2h1V1h2v1h1v3H8v1H7v1H6v1H3V7H2V6H1V5H0V2h1z';
const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

/** design/go-pairing `.phone`: radial-gradient(ellipse at 50% 125%, sky3, sky2 33%, bg 68%). */
export function PairingSky() {
  return (
    <View pointerEvents="none" {...hidden} style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="pairing-sky" cx="50%" cy="125%" rx="71%" ry="177%">
            <Stop offset="0" stopColor={colors.sky[3]} />
            <Stop offset="0.33" stopColor={colors.sky[2]} />
            <Stop offset="0.68" stopColor={colors.bg} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#pairing-sky)" />
      </Svg>
    </View>
  );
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

const styles = StyleSheet.create({
  row: { height: 24, flexDirection: 'row', alignItems: 'center', gap: 12 },
  heart: { alignSelf: 'flex-start' },
});
