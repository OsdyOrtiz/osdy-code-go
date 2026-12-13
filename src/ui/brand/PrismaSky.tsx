import { memo, type ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { prismaChords } from './introTimings';

// Prisma: a white beam from the left meets the logo, which splits it into three rays fanning to the right.
const rays = [
  { ink: '#7dcfff', slope: -.32 },
  { ink: '#bb9af7', slope: .02 },
  { ink: '#e0af68', slope: .36 },
];
const rest = .7;
const haloRest = .3;

/** The intro's native clock read between keyframes, clamped. Undefined without a clock: the frame holds still. */
const track = (score: Animated.Value | undefined, inputRange: number[], outputRange: number[]) =>
  score?.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });

/** Prisma's sky on black, centred on the logo at `x`, `y`. Each ray reveals on its chord; the halo blooms on all three. */
export const PrismaSky = memo(function PrismaSky({ width, height, x, y, score }: {
  width: number; height: number; x: number; y: number; score?: Animated.Value;
}) {
  const reach = width - x;
  const frame = (children: ReactNode) => (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={StyleSheet.absoluteFill}>{children}</Svg>
  );
  return (
    <View style={styles.sky} testID="prisma-sky" pointerEvents="none"
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: track(score, [0, 600], [0, 1]) ?? 1 }]}>
        {frame(<>
          <Defs><LinearGradient id="prisma-beam" x1={0} y1={0} x2={x} y2={0} gradientUnits="userSpaceOnUse">
            <Stop offset={0} stopColor="#fff" stopOpacity={.15} /><Stop offset={1} stopColor="#fff" stopOpacity={.9} />
          </LinearGradient></Defs>
          <Path d={`M0 ${y - 4} L${x} ${y - 1.5} V${y + 1.5} L0 ${y + 4} Z`} fill="url(#prisma-beam)" />
        </>)}
      </Animated.View>
      {rays.map(({ ink, slope }, i) => {
        const end = y + slope * reach;
        const spread = reach * .09;
        const at = prismaChords[i];
        return (
          <Animated.View key={ink} testID="prisma-ray" style={[StyleSheet.absoluteFill, {
            opacity: track(score, [at - 80, at, at + 500], [0, 1, rest]) ?? rest,
          }]}>
            {frame(<>
              <Defs><LinearGradient id={`prisma-ray-${i}`} x1={x} y1={y} x2={width} y2={end} gradientUnits="userSpaceOnUse">
                <Stop offset={0} stopColor={ink} stopOpacity={.95} /><Stop offset={1} stopColor={ink} stopOpacity={0} />
              </LinearGradient></Defs>
              <Path d={`M${x} ${y} L${width} ${end - spread} V${end + spread} Z`} fill={`url(#prisma-ray-${i})`} />
            </>)}
          </Animated.View>
        );
      })}
      <Animated.View testID="prisma-halo" style={[StyleSheet.absoluteFill, {
        opacity: track(score, prismaChords.flatMap((ms) => [ms - 60, ms, ms + 400]),
          prismaChords.flatMap(() => [haloRest, .7, haloRest])) ?? haloRest,
      }]}>
        {frame(<>
          <Defs><RadialGradient id="prisma-halo" cx={x} cy={y} r={120} gradientUnits="userSpaceOnUse">
            <Stop offset={0} stopColor="#fff" stopOpacity={.5} /><Stop offset={1} stopColor="#fff" stopOpacity={0} />
          </RadialGradient></Defs>
          <Circle cx={x} cy={y} r={120} fill="url(#prisma-halo)" />
        </>)}
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  sky: { ...StyleSheet.absoluteFill, backgroundColor: '#000', overflow: 'hidden' },
});
