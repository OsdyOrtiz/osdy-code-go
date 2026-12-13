import { memo, useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme';
import { timing } from './motion';

const stars = Array.from({ length: 46 }, (_, i) => ({
  x: (i * 127 + 31) % 390, y: (i * i * 41 + 19) % 591, opacity: .15 + (i % 7) / 15,
}));
const tint = ['#7dcfff', colors.accent, colors.wordmarkOsdy];
const pink = '#f7768e';
const petalShape = 'M9 3C11 -1 17 1 17 6c0 6-8 11-15 11 0-6 1-14 5-15l2 1Z';
const sparkPeriods = [4000, 5400, 6800, 8200, 9600];
const orbPeriods = [24000, 28000, 32000, 36000, 40000];
const petalPeriods = [12000, 13650, 15300, 16950, 18600, 20250, 21900];

function useClocks(periods: readonly number[], reduced: boolean) {
  const [clocks] = useState(() => periods.map(() => new Animated.Value(0)));
  useEffect(() => {
    if (reduced) return;
    const loops = clocks.map((clock, i) => {
      clock.setValue(0);
      const loop = Animated.loop(timing(clock, 1, periods[i]));
      loop.start();
      return loop;
    });
    return () => loops.forEach((loop) => loop.stop());
  }, [clocks, periods, reduced]);
  return clocks;
}

// Offset shared native clocks without delaying the first cycle: the sky starts populated.
const phaseAt = (clock: Animated.Value, phase: number) => Animated.modulo(Animated.add(clock, phase), 1);

// A short attack and a softer decay, driven by the intro's native millisecond clock.
function accents(score: Animated.Value | undefined, hits: number[], rest: number, peak: number) {
  return score?.interpolate({
    inputRange: hits.flatMap((ms) => [ms - 55, ms, ms + 190]),
    outputRange: hits.flatMap(() => [rest, peak, rest]),
    extrapolate: 'clamp',
  });
}

export const IntroSky = memo(function IntroSky({ height, reduced, score }: {
  height: number; reduced: boolean; score?: Animated.Value;
}) {
  // Voltaje: guitar bends and closing chord; backbeat and final downbeat.
  const glow = accents(score, [596, 1745, 2400], 0, .28);
  const sparkScale = accents(score, [300, 900, 1500, 2100, 2400], 1, 2.1);
  const sparkClocks = useClocks(sparkPeriods, reduced);
  const orbClocks = useClocks(orbPeriods, reduced);
  const petalClocks = useClocks(petalPeriods, reduced);

  return (
    <View style={styles.sky} testID="intro-sky" pointerEvents="none"
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox="0 0 390 844" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
        <Defs><RadialGradient id="intro-sky-backdrop" gradientUnits="userSpaceOnUse" cx={195} cy={928} rx={468} ry={591}>
          <Stop offset={0} stopColor="#45206a" /><Stop offset="35%" stopColor="#2a1a52" />
          <Stop offset="60%" stopColor="#1a1240" /><Stop offset="85%" stopColor={colors.bg} />
        </RadialGradient></Defs>
        <Rect width={390} height={844} fill="url(#intro-sky-backdrop)" opacity={.55} />
        {stars.map(({ x, y, opacity }) => <Circle key={x} cx={x} cy={y} r={1} fill={colors.fg} opacity={opacity} />)}
      </Svg>
      {orbClocks.map((clock, i) => {
        const size = 54 + i % 3 * 28;
        const ink = tint[i % 3];
        const sway = (i % 2 ? -1 : 1) * (18 + i * 5);
        const phase = reduced ? null : phaseAt(clock, i * .16);
        const drift = phase?.interpolate({
          inputRange: [0, .125, .375, .5, .625, .875, 1], outputRange: [0, .15, .85, 1, .85, .15, 0],
        });
        const motion = drift && { transform: [
          { translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [0, sway] }) },
          { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [0, -42] }) },
          { scale: drift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] }) },
        ] };
        const gradient = `intro-orb-${i}`;
        const opacity = .15 + i % 3 * .04;
        return (
          <Animated.View key={i} style={[styles.sprite, {
            left: `${[3, 67, 15, 53, 77][i]}%`, top: `${[16, 32, 62, 75, 10][i]}%`, opacity: glow ? Animated.add(glow, opacity) : opacity,
          }, motion]}>
            <Svg testID="intro-sky-orb" width={size} height={size} viewBox="0 0 100 100">
              <Defs><RadialGradient id={gradient}>
                <Stop offset={0} stopColor={ink} /><Stop offset={1} stopColor={ink} stopOpacity={0} />
              </RadialGradient></Defs>
              <Circle cx={50} cy={50} r={50} fill={`url(#${gradient})`} />
            </Svg>
          </Animated.View>
        );
      })}
      {Array.from({ length: 28 }, (_, i) => {
        const size = i % 5 ? 2 : 3;
        const peak = .32 + i % 5 * .06;
        const phase = reduced ? null : phaseAt(sparkClocks[i % 5], i % 7 / 7);
        const opacity = phase ? phase.interpolate({ inputRange: [0, .5, 1], outputRange: [.1, peak, .1] }) : peak * .72;
        return <Animated.View key={i} testID="intro-sky-spark" style={[styles.sprite, {
          left: `${(i * 37 + 8) % 96}%`, top: `${(i * 23 + 7) % 90}%`, width: size, height: size,
          borderRadius: size / 2, backgroundColor: tint[i % 3], opacity,
          transform: sparkScale ? [{ scale: sparkScale }] : undefined,
        }]} />;
      })}
      {Array.from({ length: 16 }, (_, i) => {
        const y = 44 + (i * 127) % 750;
        const size = 7 + i * 3 % 11;
        const angle = i * 53 % 360;
        const alpha = .26 + i % 5 * .04;
        const sway = (i % 2 ? -1 : 1) * (14 + i % 4 * 7);
        const margin = 24;
        const travel = height + 2 * margin;
        const phase = reduced ? null : phaseAt(petalClocks[i % 7], (y / 844 * height + margin) / travel);
        const motion = phase ? {
          top: -margin,
          opacity: phase.interpolate({ inputRange: [0, .08, .9, 1], outputRange: [0, alpha, alpha, 0] }),
          transform: [
            { translateY: phase.interpolate({ inputRange: [0, 1], outputRange: [0, travel] }) },
            { translateX: phase.interpolate({ inputRange: [0, .33, .67, 1], outputRange: [0, sway, -sway, sway] }) },
            { rotate: phase.interpolate({ inputRange: [0, 1], outputRange: [`${angle}deg`, `${angle + 300}deg`] }) },
          ],
        } as const : { top: `${y / 8.44}%` as const, opacity: alpha, transform: [{ rotate: `${angle}deg` }] };
        return (
          <Animated.View key={i} style={[styles.sprite, { left: `${4 + i * 29 % 91}%` }, motion]}>
            <Svg width={size} height={size} viewBox="-2 -2 22 22">
              <Path d={petalShape} fill={pink} stroke={pink} strokeWidth={2.5} strokeOpacity={.3} />
            </Svg>
          </Animated.View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  sky: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  sprite: { position: 'absolute' },
});
