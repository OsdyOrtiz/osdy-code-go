import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Badge } from './brand/Badge';
import { GlyphWordmark, glyphCursorX, wordmarkOffset } from './brand/GlyphWordmark';
import { timing } from './brand/motion';
import { colors } from './theme';
import { useReducedMotion } from './useReducedMotion';

// App imports Intro before registering its root, so Expo cannot auto-hide the splash first.
void SplashScreen.preventAutoHideAsync().catch(() => {});

const copy = {
  es: { skip: 'Saltar intro', hint: 'Tocá para empezar' },
  en: { skip: 'Skip intro', hint: 'Tap to start' },
};
const title = 'Osdy Code:';
const tagline = ['Conocimiento de Senior,', 'Corazón de Junior'];
const badgeSize = 148;
const readinessTimeoutMs = 1000;
const writeAt = 150;
const keyTimes = [260, 355, 420, 490, 580, 1030, 1135, 1215, 1300].map((time) => writeAt + time);
const spaceKey = 4;
const landedAt = keyTimes[keyTimes.length - 1];
const titleAt = 2100;
const taglineAt = 2350;
const heartAt = 3200;
const finalAt = 4600;
const charDelay = 25;
const spring = Easing.bezier(.34, 1.56, .64, 1);
const particles = [
  { glyph: '🐾︎', color: colors.accent }, { glyph: '♪', color: colors.amber },
  { glyph: '♫', color: colors.wordmarkOsdy }, { glyph: '🐾︎', color: '#7dcfff' },
];
const glyphCount = (keys: number) => keys - Number(keys > spaceKey);
const cursorAt = (keys: number) => glyphCursorX(glyphCount(keys)) + (keys === spaceKey + 1 ? 60 : 0);
const stars = Array.from({ length: 46 }, (_, i) => ({
  x: (i * 127 + 31) % 390, y: (i * i * 41 + 19) % 591, opacity: .15 + (i % 7) / 15,
}));

function Sky() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 390 844" preserveAspectRatio="none" style={StyleSheet.absoluteFill}
      pointerEvents="none" accessible={false}>
      <Defs><RadialGradient id="intro-sky" gradientUnits="userSpaceOnUse" cx={195} cy={928} rx={468} ry={591}>
        <Stop offset={0} stopColor="#45206a" /><Stop offset="35%" stopColor="#2a1a52" />
        <Stop offset="60%" stopColor="#1a1240" /><Stop offset="85%" stopColor={colors.bg} />
      </RadialGradient></Defs>
      <Rect width={390} height={844} fill="url(#intro-sky)" opacity={.55} />
      {stars.map(({ x, y, opacity }) => <Circle key={x} cx={x} cy={y} r={1} fill={colors.fg} opacity={opacity} />)}
    </Svg>
  );
}

function RiseLine({ text, delay, play, composed, fontSize, lineHeight }: {
  text: string; delay: number; play: boolean; composed: boolean; fontSize: number; lineHeight: number;
}) {
  const chars = [...text];
  const [values] = useState(() => chars.map(() => new Animated.Value(0)));
  useEffect(() => {
    if (!play) return;
    values.forEach((value) => value.setValue(0));
    const rise = Animated.parallel(values.map((value, i) => timing(value, 1, 500, delay + i * charDelay, spring)));
    rise.start();
    return () => rise.stop();
  }, [delay, play, values]);

  const textStyle = [styles.copy, { fontSize, lineHeight }];
  return (
    <View style={[styles.line, { height: lineHeight }]}>
      {composed ? <Text allowFontScaling={false} style={textStyle}>{text}</Text> : chars.map((char, i) => (
        <Animated.Text key={i} allowFontScaling={false} style={[...textStyle, {
          opacity: values[i].interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
          transform: [{ translateY: values[i].interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
        }]}>{char === ' ' ? '\u00a0' : char}</Animated.Text>
      ))}
    </View>
  );
}

function PixelHeart({ play, composed, scale }: { play: boolean; composed: boolean; scale: number }) {
  const [drop] = useState(() => new Animated.Value(0));
  const [beat] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!play) return;
    drop.setValue(0);
    beat.setValue(0);
    const motion = Animated.parallel([
      timing(drop, 1, 450, heartAt, spring),
      timing(beat, 1, 950, heartAt + 450, Easing.inOut(Easing.ease)),
    ]);
    motion.start();
    return () => motion.stop();
  }, [beat, drop, play]);
  return (
    <Animated.View style={[styles.heart, !composed && {
      opacity: drop.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
      transform: [
        { translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-40, 0] }) },
        { scale: beat.interpolate({ inputRange: [0, .15, .3, 1], outputRange: [1, 1.14, 1, 1] }) },
      ],
    }]}>
      <Svg width={44 * scale} height={40 * scale} viewBox="0 0 11 10">
        <Path fill="#f7768e" d="M1 1h3v1h1v1h1V2h1V1h3v1h1v3h-1v1h-1v1H8v1H7v1H4V8H3V7H2V6H1V5H0V2h1z" />
        <Rect x={2} y={2} width={1} height={1} fill="#ffb3c1" />
      </Svg>
    </Animated.View>
  );
}

function Particle({ index, x, y, dx, dy, delay, duration, size }: {
  index: number; x: number; y: number; dx: number; dy: number; delay: number; duration: number; size: number;
}) {
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const flight = timing(progress, 1, duration, delay);
    flight.start();
    return () => flight.stop();
  }, [delay, duration, progress]);
  const { glyph, color } = particles[index % particles.length];
  const track = (outputRange: number[]) => progress.interpolate({ inputRange: [0, .15, .4, .8, 1], outputRange });
  return (
    <Animated.View style={{ position: 'absolute', left: x, top: y, opacity: track([0, 1, 1, 1, 0]),
      transform: [
        { translateX: track([0, .386 * dx, .784 * dx, .992 * dx, dx]) },
        { translateY: track([0, .386 * dy, .784 * dy, .992 * dy, dy]) },
        { scale: track([.4, 1, 1, 1, 1]) },
      ],
    }}><Text allowFontScaling={false} style={{ color, fontSize: size, fontWeight: '800' }}>{glyph}</Text></Animated.View>
  );
}

function Hint({ text, reduced }: { text: string; reduced: boolean }) {
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(timing(pulse, 1, 1800, 0, Easing.inOut(Easing.ease)));
    loop.start();
    return () => loop.stop();
  }, [pulse, reduced]);
  return (
    <Animated.View style={[styles.hint, !reduced && { transform: [{
      scale: pulse.interpolate({ inputRange: [0, .5, 1], outputRange: [1, 1.05, 1] }),
    }] }]}><Text style={styles.hintText}>{text}</Text></Animated.View>
  );
}

export function Intro({ language = 'es', onDone }: { language: 'es' | 'en'; onDone: () => void }) {
  const reduced = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const artScale = Math.min(1, Math.max(.1, (width - 32) / 316), height / 485);
  const wordmarkWidth = 316 * artScale;
  const logoSize = badgeSize * artScale;
  const [laidOut, setLaidOut] = useState(false);
  const [badgeSettled, setBadgeSettled] = useState(false);
  const [readinessTimedOut, setReadinessTimedOut] = useState(false);
  const ready = (laidOut && badgeSettled) || readinessTimedOut;
  const [phase, setPhase] = useState<'playing' | 'waiting' | 'done'>('playing');
  const [step, setStep] = useState(0);
  const [breathe, setBreathe] = useState(false);
  const [opacity] = useState(() => new Animated.Value(1));
  const [entrance] = useState(() => new Animated.Value(0));
  const splashHidden = useRef(false);
  const completed = useRef(false);
  const fade = useRef<Animated.CompositeAnimation | null>(null);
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
    setPhase('done');
    onDoneRef.current();
  }, [hideSplash]);

  useEffect(() => {
    if (phase === 'done') return;
    if (ready) {
      hideSplash();
      return;
    }
    const timeout = setTimeout(() => setReadinessTimedOut(true), readinessTimeoutMs);
    return () => clearTimeout(timeout);
  }, [hideSplash, phase, ready]);

  const composed = phase === 'waiting' || reduced;
  const play = ready && phase === 'playing' && !reduced;
  useEffect(() => {
    if (!play) return;
    setStep(0);
    setBreathe(false);
    entrance.setValue(0);
    const appear = timing(entrance, 1, 350, 0, Easing.out(Easing.cubic));
    appear.start();
    const timers = [
      ...keyTimes.map((time, i) => setTimeout(() => setStep(i + 1), time)),
      setTimeout(() => setBreathe(true), landedAt + 1500),
      setTimeout(() => setPhase('waiting'), finalAt),
    ];
    return () => {
      timers.forEach(clearTimeout);
      appear.stop();
    };
  }, [entrance, play]);

  useEffect(() => () => fade.current?.stop(), []);

  const tap = () => {
    if (completed.current || fade.current) return;
    if (reduced) {
      finish();
    } else if (!composed) {
      setPhase('waiting');
    } else {
      fade.current = timing(opacity, 0, 600, 0, Easing.inOut(Easing.ease));
      fade.current.start(({ finished }) => { if (finished) finish(); });
    }
  };

  if (phase === 'done') return null;
  const { hint, skip } = copy[language];
  const key = composed ? keyTimes.length : step;
  const landed = play && key === keyTimes.length;
  return (
    <Animated.View style={[styles.overlay, { opacity }]} accessibilityViewIsModal>
      <Sky />
      <Pressable accessible accessibilityRole="button" accessibilityLabel={composed ? hint : skip}
        onPress={tap} onLayout={() => setLaidOut(true)} style={styles.pressable}>
        <View style={styles.stage} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Animated.View style={composed ? undefined : { opacity: entrance, transform: [{
            scale: entrance.interpolate({ inputRange: [0, 1], outputRange: [.9, 1] }),
          }] }}>
            <Badge size={logoSize} onLoadEnd={() => setBadgeSettled(true)} landed={landed} comet={play} />
          </Animated.View>
          <View style={styles.wordmark}>
            <GlyphWordmark width={wordmarkWidth} visibleGlyphs={glyphCount(key)} cursorX={cursorAt(key)}
              cursorMode={reduced ? 'hold' : composed || breathe ? 'breathe' : landed ? 'hold' : 'typing'} />
          </View>
          <View style={styles.finale}>
            <RiseLine text={title} delay={titleAt} play={play} composed={composed} fontSize={40 * artScale} lineHeight={48 * artScale} />
            <View style={styles.tagline}>
              {tagline.map((line, i) => (
                <RiseLine key={line} text={line} delay={taglineAt + (i ? tagline[0].length * charDelay : 0)}
                  play={play} composed={composed} fontSize={22 * artScale} lineHeight={27.5 * artScale} />
              ))}
            </View>
            <PixelHeart play={play} composed={composed} scale={artScale} />
          </View>
          {play && <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {keyTimes.map((time, i) => i === spaceKey ? null : (
              <Particle key={time} index={i} x={(width - wordmarkWidth) / 2 + wordmarkOffset(cursorAt(i + 1), wordmarkWidth)}
                y={logoSize + 28} dx={(i % 5 - 2) * 9} dy={-50 - (i % 4) * 9} delay={time} duration={1100} size={14} />
            ))}
            {Array.from({ length: 14 }, (_, i) => {
              const angle = -Math.PI / 2 + (i / 13 - .5) * 2.6;
              return <Particle key={i} index={i} x={width / 2} y={logoSize * 260 / 384}
                dx={Math.cos(angle) * (90 + i % 3 * 30)} dy={Math.sin(angle) * (80 + i % 4 * 22)}
                delay={landedAt + 450 + i * 60} duration={1700} size={18 + i % 3 * 4} />;
            })}
          </View>}
        </View>
        {composed && <Hint text={hint} reduced={reduced} />}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: colors.bg, zIndex: 1 },
  pressable: { flex: 1, minWidth: 44, minHeight: 44, justifyContent: 'center', paddingBottom: 40 },
  stage: { alignItems: 'center' },
  wordmark: { marginTop: 18 },
  finale: { alignItems: 'center', marginTop: 26 },
  tagline: { marginTop: 6 },
  line: { flexDirection: 'row', justifyContent: 'center' },
  copy: { color: colors.accent, fontWeight: '800', includeFontPadding: false },
  heart: { marginTop: 14 },
  hint: { position: 'absolute', bottom: 34, left: 0, right: 0 },
  hintText: { color: colors.muted, fontSize: 13, textAlign: 'center' },
});
