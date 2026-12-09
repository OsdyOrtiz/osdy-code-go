import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Badge, Wordmark } from './Brand';
import { colors, spacing, typeSize } from './theme';
import { useReducedMotion } from './useReducedMotion';

// App imports Intro before registering its root, so Expo cannot auto-hide the splash first.
void SplashScreen.preventAutoHideAsync().catch(() => {});

const copy = {
  es: { skip: 'Saltar intro', slogan: 'Conocimiento de Senior, Corazón de Junior' },
  en: { skip: 'Skip intro', slogan: 'Conocimiento de Senior, Corazón de Junior' },
};
const badgeSize = 144;
const readinessTimeoutMs = 1000;
const keys = [260, 355, 420, 490, 580, 1030, 1135, 1215, 1300];
const lastKey = keys[keys.length - 1];
const taglineAt = 1680;
const heartAt = 2200;
const dissolveAt = 2660;
const particles = [
  { glyph: '🐾︎', x: -60, y: -48, color: colors.accent },
  { glyph: '♪', x: 50, y: -66, color: colors.amber },
  { glyph: '♫', x: -38, y: -76, color: colors.wordmarkOsdy },
];

function timing(value: Animated.Value, toValue: number, duration: number, delay = 0, easing = Easing.linear) {
  return Animated.timing(value, { toValue, duration, delay, easing, useNativeDriver: true, isInteraction: false });
}

export function Intro({ language = 'es', onDone }: { language: 'es' | 'en'; onDone: () => void }) {
  const reduced = useReducedMotion();
  const [laidOut, setLaidOut] = useState(false);
  const [badgeSettled, setBadgeSettled] = useState(false);
  const [readinessTimedOut, setReadinessTimedOut] = useState(false);
  const ready = (laidOut && badgeSettled) || readinessTimedOut;
  const settleBadge = () => setBadgeSettled(true);
  const [done, setDone] = useState(false);
  const [step, setStep] = useState(0);
  const [motion] = useState(() => ({
    opacity: new Animated.Value(1),
    lift: new Animated.Value(0),
    particles: particles.map(() => new Animated.Value(0)),
  }));
  const splashHidden = useRef(false);
  const completed = useRef(false);
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; }, [onDone]);

  const hideSplash = useCallback(() => {
    if (splashHidden.current) return;
    splashHidden.current = true;
    void SplashScreen.hideAsync().catch(() => {});
  }, []);

  const finish = useCallback(() => {
    if (completed.current) return;
    completed.current = true;
    hideSplash();
    setDone(true);
    onDoneRef.current();
  }, [hideSplash]);

  useEffect(() => {
    if (done) return;
    if (ready) {
      hideSplash();
      return;
    }
    const timeout = setTimeout(() => setReadinessTimedOut(true), readinessTimeoutMs);
    return () => clearTimeout(timeout);
  }, [done, hideSplash, ready]);

  useEffect(() => {
    if (!ready || done) return;
    if (reduced) {
      const hold = setTimeout(finish, 600);
      return () => clearTimeout(hold);
    }

    setStep(0);
    motion.opacity.setValue(1);
    motion.lift.setValue(0);
    motion.particles.forEach((value) => value.setValue(0));
    const timers = [...keys, taglineAt, heartAt].map((at, i) => setTimeout(() => setStep(i + 1), at));
    const easeOut = Easing.out(Easing.cubic);
    const hop = Animated.sequence([
      timing(motion.lift, -18, 180, lastKey, easeOut),
      timing(motion.lift, 0, 270, 0, Easing.in(Easing.cubic)),
    ]);
    const burst = Animated.parallel(motion.particles.map((value, i) => timing(value, 1, 850, lastKey + 40 + i * 80, easeOut)));
    const dissolve = timing(motion.opacity, 0, 420, dissolveAt);
    hop.start();
    burst.start();
    dissolve.start(({ finished }) => { if (finished) finish(); });
    return () => {
      timers.forEach(clearTimeout);
      hop.stop();
      burst.stop();
      dissolve.stop();
    };
  }, [done, finish, motion, ready, reduced]);

  if (done) return null;
  const { skip, slogan } = copy[language];
  return (
    <Animated.View style={[styles.overlay, { opacity: reduced ? 1 : motion.opacity }]}
      accessibilityViewIsModal>
      <Pressable accessible accessibilityRole="button" accessibilityLabel={skip} onPress={finish}
        onLayout={() => setLaidOut(true)} style={styles.pressable}>
        <View style={styles.stage} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Animated.View style={reduced ? undefined : { transform: [{ translateY: motion.lift }] }}>
            <Badge size={badgeSize} onLoadEnd={settleBadge} onError={settleBadge} />
          </Animated.View>
          {!reduced && particles.map(({ glyph, x, y, color }, i) => {
            const progress = motion.particles[i];
            return <Animated.View key={glyph} style={[styles.particle, {
              opacity: progress.interpolate({ inputRange: [0, 0.15, 0.96, 1], outputRange: [0, 1, 1, 0] }),
              transform: [
                { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, x] }) },
                { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, y] }) },
              ],
            }]}><Text style={{ color, fontSize: typeSize.title }}>{glyph}</Text></Animated.View>;
          })}
          <View style={styles.finale}>
            <Wordmark blinkCursor={false} visibleCharacters={reduced ? undefined : Math.min(step, keys.length)} />
            {!reduced && step > keys.length && <>
              <Text style={styles.title}>Osdy Code:</Text>
              <Text style={styles.tagline}>{slogan}</Text>
              {step > keys.length + 1 && <Text style={styles.heart}>♥</Text>}
            </>}
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: '#15162A', zIndex: 1 },
  pressable: { flex: 1, minWidth: 44, minHeight: 44, justifyContent: 'center' },
  stage: { height: badgeSize, alignItems: 'center' },
  particle: { position: 'absolute', top: badgeSize * 0.56 },
  finale: { position: 'absolute', top: badgeSize + spacing.lg, left: spacing.xl, right: spacing.xl, alignItems: 'center' },
  title: { color: colors.fg, fontSize: typeSize.label, fontWeight: '700', marginTop: spacing.lg },
  tagline: { color: colors.fg, fontSize: typeSize.label, textAlign: 'center' },
  heart: { color: '#f7768e', fontSize: typeSize.title, marginTop: spacing.sm },
});
