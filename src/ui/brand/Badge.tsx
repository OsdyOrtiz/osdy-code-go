import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { colors } from '../theme';
import { useReducedMotion } from '../useReducedMotion';
import { BadgeArt, type BadgeEyes } from './BadgeArt';
import { timing } from './motion';

const bobPeriod = 10000;
const bobSteps = Array.from({ length: 41 }, (_, i) => i / 40);
const orbitSteps = Array.from({ length: 97 }, (_, i) => i / 96);
const cyan = '#7dcfff';

function Comet({ size, landed }: { size: number; landed: boolean }) {
  const [orbit] = useState(() => new Animated.Value(0));
  const [flash] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(timing(orbit, 1, 2500));
    loop.start();
    return () => loop.stop();
  }, [orbit]);
  useEffect(() => {
    if (!landed) return;
    flash.setValue(1);
    const streak = timing(flash, 0, 900);
    streak.start();
    return () => streak.stop();
  }, [flash, landed]);

  const scale = size / 148;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: 11 }, (_, index) => {
        const i = 10 - index;
        const points = orbitSteps.map((phase) => {
          const a = (phase + .18 - i * .006) * 2 * Math.PI;
          const ex = Math.cos(a) * 104;
          const ey = Math.sin(a) * 30;
          const x = ex * Math.cos(-.32) - ey * Math.sin(-.32);
          const y = ex * Math.sin(-.32) + ey * Math.cos(-.32);
          return { x, y, visible: Math.sin(a) >= 0 || Math.hypot(x, y) >= 54 };
        });
        const track = (outputRange: number[]) => orbit.interpolate({ inputRange: orbitSteps, outputRange });
        const strength = 1 - i / 11;
        const diameter = (i === 0 ? 13 : 2 + 3 * strength) * scale;
        return (
          <Animated.View key={i} style={{ position: 'absolute', left: (size - diameter) / 2, top: (size - diameter) / 2,
            width: diameter, height: diameter, opacity: track(points.map(({ visible }) => visible ? (i ? .82 * strength : 1) : 0)),
            transform: [{ translateX: track(points.map(({ x }) => x * scale)) }, { translateY: track(points.map(({ y }) => y * scale)) }],
          }}>
            {i === 0 ? <>
              <Animated.View style={[styles.dot, { backgroundColor: colors.accent,
                opacity: flash.interpolate({ inputRange: [0, 1], outputRange: [.18, .43] }),
                transform: [{ scale: flash.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }] }]} />
              <Animated.View style={[styles.dot, { backgroundColor: cyan, opacity: .45,
                transform: [{ scale: flash.interpolate({ inputRange: [0, 1], outputRange: [.7, 1.26] }) }] }]} />
              <View style={[styles.dot, { backgroundColor: '#fff', transform: [{ scale: .15 }] }]} />
            </> : <View style={[styles.dot, { backgroundColor: i < 4 ? cyan : colors.accent }]} />}
          </Animated.View>
        );
      })}
    </View>
  );
}

export function Badge({ size = 30, onLoadEnd, landed = false, comet = false }: {
  size?: number; onLoadEnd?: () => void; landed?: boolean; comet?: boolean;
}) {
  const reduced = useReducedMotion();
  const notified = useRef(false);
  const [idleEyes, setIdleEyes] = useState<BadgeEyes>('open');
  const [landingWink, setLandingWink] = useState(false);
  const [bob] = useState(() => new Animated.Value(0));
  const [hop] = useState(() => new Animated.Value(0));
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
    const jump = timing(hop, 1, 450);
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

  return (
    <View style={{ width: size, height: size, flexShrink: 0 }}>
      <Animated.View style={reduced ? undefined : { transform: [{ translateY: bob.interpolate({
        inputRange: bobSteps, outputRange: bobSteps.map((t) => Math.sin(t * Math.PI * 4) * 6 * size / 384),
      }) }] }}>
        <Animated.View style={reduced ? undefined : { transform: [{ translateY: hop.interpolate({
          inputRange: [0, .125, .25, .375, .5, .625, .75, .875, 1],
          outputRange: [0, -6.89, -12.73, -16.63, -18, -16.63, -12.73, -6.89, 0],
        }) }] }}>
          <BadgeArt size={size} eyes={reduced ? 'open' : landingWink ? 'wink' : idleEyes} />
        </Animated.View>
        {!reduced && comet && <Comet size={size} landed={landed} />}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  dot: { ...StyleSheet.absoluteFill, borderRadius: 999 },
});
