import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { colors } from '../theme';
import { useReducedMotion } from '../useReducedMotion';
import { BadgeArt, type BadgeEyes } from './BadgeArt';
import { timing } from './motion';

const bobPeriod = 10000;
const bobSteps = Array.from({ length: 41 }, (_, i) => i / 40);
const orbitSteps = Array.from({ length: 257 }, (_, i) => i / 256);
const hopSteps = Array.from({ length: 9 }, (_, i) => i / 8);
const cyan = '#7dcfff';

const badgeHopMs = 450;
export const badgeLift = (elapsed: number) =>
  elapsed > 0 && elapsed < badgeHopMs ? Math.sin(Math.PI * elapsed / badgeHopMs) * 18 : 0;

// The desktop orbit is fixed in the 384-unit canvas. Only occlusion follows the disc.
const orbitDots = Array.from({ length: 11 }, (_, index) => {
  const i = 10 - index;
  const points = orbitSteps.map((phase) => {
    const a = (4 * phase + .18 - i * .006) * 2 * Math.PI;
    const tilt = -Math.PI / 15;
    const depth = Math.sin(a);
    const major = Math.cos(a) * 175.5;
    const minor = depth * 44.5;
    return { x: -.5 + major * Math.cos(tilt) - minor * Math.sin(tilt),
      y: 38 + major * Math.sin(tilt) + minor * Math.cos(tilt), depth };
  });
  return { i, points };
});

const compactOrbitDots = orbitDots.filter(({ i }) => i <= 4);

const Comet = memo(function Comet({ size, landed, phase, discY }: {
  size: number; landed: boolean; phase: Animated.Value; discY: Animated.AnimatedAddition;
}) {
  const [flash] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!landed) return;
    flash.setValue(1);
    const streak = timing(flash, 0, 900);
    streak.start();
    return () => streak.stop();
  }, [flash, landed]);

  const scale = size / 384;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {(size <= 44 ? compactOrbitDots : orbitDots).map(({ i, points }) => {
        const track = (outputRange: number[]) => phase.interpolate({ inputRange: orbitSteps, outputRange });
        const x = track(points.map((point) => point.x * scale));
        const y = track(points.map((point) => point.y * scale));
        const relativeY = Animated.subtract(y, discY);
        const radiusSquared = Animated.add(Animated.multiply(x, x), Animated.multiply(relativeY, relativeY));
        const edge = radiusSquared.interpolate({
          inputRange: [137, 141, 145, 149, 153].map((radius) => (radius * scale) ** 2),
          outputRange: [0, .15625, .5, .84375, 1], extrapolate: 'clamp',
        });
        // The near arc is fully visible; the far arc fades at the disc's moving rim.
        const far = track(points.map(({ depth }) => depth)).interpolate({
          inputRange: [-.002, 0], outputRange: [1, 0], extrapolate: 'clamp',
        });
        const visibility = Animated.add(Animated.subtract(1, far), Animated.multiply(far, edge));
        const strength = 1 - i / 11;
        const diameter = (i === 0 ? 33 : 5 + 8 * strength) * scale;
        return (
          <Animated.View key={i} style={{ position: 'absolute', left: (size - diameter) / 2, top: (size - diameter) / 2,
            width: diameter, height: diameter, opacity: i === 0 ? visibility : Animated.multiply(visibility, .82 * strength),
            transform: [{ translateX: x }, { translateY: y }],
          }}>
            {i === 0 ? <>
              <Animated.View style={[styles.dot, { backgroundColor: colors.accent,
                opacity: flash.interpolate({ inputRange: [0, 1], outputRange: [.18, .43] }),
                transform: [{ scale: flash.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }] }]} />
              <Animated.View style={[styles.dot, { backgroundColor: cyan, opacity: .45,
                transform: [{ scale: flash.interpolate({ inputRange: [0, 1], outputRange: [23 / 33, 23 * 1.8 / 33] }) }] }]} />
              <View style={[styles.dot, { backgroundColor: cyan, opacity: .95, transform: [{ scale: 14 / 33 }] }]} />
              <View style={[styles.dot, { backgroundColor: '#fff', transform: [{ scale: 8 / 33 }] }]} />
            </> : <View style={[styles.dot, { backgroundColor: i < 4 ? cyan : colors.accent }]} />}
          </Animated.View>
        );
      })}
    </View>
  );
});

export function Badge({ size = 30, onLoadEnd, landed = false, comet = false, winkKey = 0, staticArt = false }: {
  size?: number; onLoadEnd?: () => void; landed?: boolean; comet?: boolean; staticArt?: boolean;
  /** Each new value plays one wink (e.g. when the badge is released). */
  winkKey?: number;
}) {
  const systemReduced = useReducedMotion();
  const reduced = systemReduced || staticArt;
  const notified = useRef(false);
  const [idleEyes, setIdleEyes] = useState<BadgeEyes>('open');
  const [landingWink, setLandingWink] = useState(false);
  const [bob] = useState(() => new Animated.Value(0));
  const [hop] = useState(() => new Animated.Value(0));
  const discY = useMemo(() => Animated.add(bob.interpolate({
    inputRange: bobSteps, outputRange: bobSteps.map((t) => Math.sin(t * Math.PI * 4) * 6 * size / 384),
  }), hop.interpolate({
    inputRange: hopSteps, outputRange: hopSteps.map((t) => -badgeLift(t * badgeHopMs)),
  })), [bob, hop, size]);
  useEffect(() => {
    if (!onLoadEnd || notified.current) return;
    notified.current = true;
    onLoadEnd();
  }, [onLoadEnd]);

  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(timing(bob, 1, bobPeriod));
    loop.start();
    let timers: ReturnType<typeof setTimeout>[];
    const cycle = () => {
      setIdleEyes('open');
      timers = [
        setTimeout(() => setIdleEyes('closed'), 4850),
        setTimeout(() => setIdleEyes('open'), 5000),
        setTimeout(() => setIdleEyes('wink'), 9300),
        setTimeout(cycle, bobPeriod),
      ];
    };
    cycle();
    return () => {
      timers.forEach(clearTimeout);
      loop.stop();
      bob.setValue(0);
    };
  }, [bob, reduced]);

  useEffect(() => {
    if (reduced || !landed) return;
    const jump = timing(hop, 1, badgeHopMs);
    const wink = setTimeout(() => setLandingWink(true), 100);
    const unwink = setTimeout(() => setLandingWink(false), 750);
    jump.start();
    return () => {
      clearTimeout(wink);
      clearTimeout(unwink);
      jump.stop();
      hop.setValue(0);
      setLandingWink(false);
    };
  }, [hop, landed, reduced]);

  // A winkKey winks until its timer records it as finished; cleanup forgets it, so a new key or
  // motion returning after reduced motion winks again.
  const [unwinkedKey, setUnwinkedKey] = useState(0);
  const pressWink = winkKey !== unwinkedKey;
  useEffect(() => {
    if (reduced || !winkKey) return;
    const unwink = setTimeout(() => setUnwinkedKey(winkKey), 650);
    return () => {
      clearTimeout(unwink);
      setUnwinkedKey(0);
    };
  }, [reduced, winkKey]);

  return (
    <View style={{ width: size, height: size, flexShrink: 0 }}>
      <Animated.View style={reduced ? undefined : { transform: [{ translateY: discY }] }}>
        <BadgeArt size={size} eyes={reduced ? 'open' : landingWink || pressWink ? 'wink' : idleEyes} />
      </Animated.View>
      {!reduced && comet && <Comet size={size} landed={landed} phase={bob} discY={discY} />}
    </View>
  );
}

const styles = StyleSheet.create({
  dot: { ...StyleSheet.absoluteFill, borderRadius: 999 },
});
