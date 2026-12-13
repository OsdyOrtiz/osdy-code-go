import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { feedback, playIntroMusic } from '../feedback';
import { BrandParticle } from './brand/BrandParticle';
import { GlyphWordmark, glyphCursorCenter, glyphCursorX, wordmarkHeight } from './brand/GlyphWordmark';
import { InteractiveBadge, badgeMinTarget } from './brand/InteractiveBadge';
import { introTimings } from './brand/introTimings';
import { IntroSky } from './brand/IntroSky';
import { timing } from './brand/motion';
import { PrismaSky } from './brand/PrismaSky';
import { introPreference } from './introPreference';
import { backgroundMotion, subscribeBackgroundMotion } from './motionPreference';
import { colors, font, themedStyles } from './theme';
import { useReducedMotion } from './useReducedMotion';

// App imports Intro before registering its root, so Expo cannot auto-hide the splash first.
void SplashScreen.preventAutoHideAsync().catch(() => {});

const copy = {
  es: { skip: 'Saltar intro', hint: 'Tocá para empezar' },
  en: { skip: 'Skip intro', hint: 'Tap to start' },
};
const tagline = ['Conocimiento de Senior,', 'Corazón de Junior'];
const badgeSize = 148;
const copyWidth = 316;
const wordmarkGap = 18;
const wordmarkMaxWidth = 400;
const finaleGap = 26;
const taglineGap = 6;
const lineHeight = 27.5;
const heartGap = 14;
const heartHeight = 40;
const overlayPaddingBottom = 40;
const hintBottom = 34;
const hintFontSize = 13;
const hintClearance = 8;
// The stage's fixed gaps, and its height per unit of art scale: badge, stacked lockup, two tagline lines and the heart.
const stageGaps = wordmarkGap + finaleGap + taglineGap + heartGap;
const stagePerScale = badgeSize + wordmarkHeight(wordmarkMaxWidth, true) + 2 * lineHeight + heartHeight;
/**
 * The largest art scale whose stage, centred above the overlay's bottom padding, ends clear of the hint:
 * (height - padding + stage) / 2 <= height - hintBottom - hintFontSize - hintClearance.
 */
const fitScale = (height: number) => {
  const room = height + overlayPaddingBottom - 2 * (hintBottom + hintFontSize + hintClearance) - stageGaps;
  const scale = room / stagePerScale;
  // Below its 44 touch target the badge stops shrinking, so the rest of the stage shrinks instead.
  return badgeSize * scale >= badgeMinTarget ? scale : (room - badgeMinTarget) / (stagePerScale - badgeSize);
};
const readinessTimeoutMs = 1000;
const spaceKey = 4;
const spring = Easing.bezier(.34, 1.56, .64, 1);
const decorative = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;
const glyphCount = (keys: number) => keys - Number(keys > spaceKey);
const cursorAt = (keys: number) => glyphCursorX(glyphCount(keys)) + (keys === spaceKey + 1 ? 60 : 0);

function RiseLine({ text, delay, charDelay, duration, play, composed, width, fontSize, lineHeight }: {
  text: string; delay: number; charDelay: number; duration: number; play: boolean; composed: boolean;
  width: number; fontSize: number; lineHeight: number;
}) {
  const chars = [...text];
  const [values] = useState(() => chars.map(() => new Animated.Value(0)));
  useEffect(() => {
    if (!play) return;
    values.forEach((value) => value.setValue(0));
    const rise = Animated.parallel(values.map((value, i) => timing(value, 1, duration, delay + i * charDelay, spring)));
    rise.start();
    return () => rise.stop();
  }, [charDelay, delay, duration, play, values]);

  const textStyle = [styles.copy, { fontSize, lineHeight }];
  return (
    <View style={[styles.line, { width, height: lineHeight }]}>
      {composed ? <Text allowFontScaling={false} style={[...textStyle, styles.composedCopy]}>{text}</Text> : chars.map((char, i) => (
        <Animated.Text key={i} allowFontScaling={false} style={[...textStyle, {
          opacity: values[i].interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
          transform: [{ translateY: values[i].interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
        }]}>{char === ' ' ? '\u00a0' : char}</Animated.Text>
      ))}
    </View>
  );
}

function PixelHeart({ at, duration, play, composed, reduced, scale }: {
  at: number; duration: number; play: boolean; composed: boolean; reduced: boolean; scale: number;
}) {
  const [drop] = useState(() => new Animated.Value(0));
  const [beat] = useState(() => new Animated.Value(0));
  const [landed, setLanded] = useState(false);
  const beating = !reduced && (composed || landed);
  useEffect(() => {
    if (!play) return;
    drop.setValue(0);
    const motion = timing(drop, 1, duration, at, spring);
    motion.start(({ finished }) => { if (finished) setLanded(true); });
    return () => {
      motion.stop();
      // The next play drops the heart again before it beats.
      setLanded(false);
    };
  }, [at, drop, duration, play]);
  useEffect(() => {
    if (!beating) return;
    beat.setValue(0);
    const loop = Animated.loop(timing(beat, 1, 1200));
    loop.start();
    return () => loop.stop();
  }, [beat, beating]);
  return (
    <Animated.View style={[styles.heart, !composed && {
      opacity: drop.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
      transform: [{ translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-40, 0] }) }],
    }]}>
      <Animated.View style={beating ? { transform: [{
        scale: beat.interpolate({ inputRange: [0, .08, .16, .26, .38, 1], outputRange: [1, 1.14, 1, 1.07, 1, 1] }),
      }] } : undefined}>
        <Svg width={44 * scale} height={heartHeight * scale} viewBox="0 0 11 10">
          <Path fill="#f7768e" d="M1 1h3v1h1v1h1V2h1V1h3v1h1v3h-1v1h-1v1H8v1H7v1H4V8H3V7H2V6H1V5H0V2h1z" />
          <Rect x={2} y={2} width={1} height={1} fill="#ffb3c1" />
        </Svg>
      </Animated.View>
    </Animated.View>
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
    <Animated.View pointerEvents="none" {...decorative} style={[styles.hint, !reduced && { transform: [{
      scale: pulse.interpolate({ inputRange: [0, .5, 1], outputRange: [1, 1.05, 1] }),
    }] }]}><Text style={styles.hintText}>{text}</Text></Animated.View>
  );
}

export function Intro({ fontsLoaded, language = 'es', onDone }: {
  fontsLoaded: boolean; language: 'es' | 'en'; onDone: () => void;
}) {
  const systemReduced = useReducedMotion();
  const motion = useSyncExternalStore(subscribeBackgroundMotion, backgroundMotion, backgroundMotion);
  const reduced = systemReduced || motion === 'off';
  // The saved choice plays at launch; a change in Settings waits for the next one.
  const [intro] = useState(introPreference);
  const pace = introTimings[intro];
  const keyTimes = pace.keys;
  const landedAt = keyTimes[keyTimes.length - 1];
  const { width, height } = useWindowDimensions();
  const artScale = Math.min(1, Math.max(.1, (width - 32) / copyWidth), fitScale(height));
  const wordmarkWidth = Math.max(1, Math.min(width - 32, wordmarkMaxWidth * artScale));
  const logoSize = badgeSize * artScale;
  const badgeHeight = Math.max(badgeMinTarget, logoSize);
  const stageHeight = badgeHeight + stageGaps + wordmarkHeight(wordmarkWidth, true) + (2 * lineHeight + heartHeight) * artScale;
  const [laidOut, setLaidOut] = useState(false);
  const [badgeSettled, setBadgeSettled] = useState(false);
  const [readinessTimedOut, setReadinessTimedOut] = useState(false);
  const typographyReady = fontsLoaded || readinessTimedOut;
  const ready = (laidOut && badgeSettled && fontsLoaded) || readinessTimedOut;
  const [phase, setPhase] = useState<'playing' | 'waiting' | 'done'>('playing');
  const [step, setStep] = useState(0);
  const [keyLandedAt, setKeyLandedAt] = useState(0);
  const [opacity] = useState(() => new Animated.Value(1));
  const [entrance] = useState(() => new Animated.Value(0));
  const [score] = useState(() => new Animated.Value(0));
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

  const composed = typographyReady && (phase === 'waiting' || reduced);
  const play = ready && phase === 'playing' && !reduced;
  useEffect(() => {
    if (!play) return;
    const { appearMs, finalAt, scored } = pace;
    entrance.setValue(0);
    const appear = timing(entrance, 1, appearMs, 0, Easing.out(Easing.cubic));
    appear.start();
    score.setValue(0);
    const beats = scored ? timing(score, finalAt, finalAt) : undefined;
    const stopMusic = playIntroMusic(intro);
    beats?.start();
    const timers = [
      ...keyTimes.map((time, i) => setTimeout(() => {
        if (time === landedAt) setKeyLandedAt(Date.now());
        // Each key's sound shares its timer with the glyph and the paw-and-note particle delayed to the same time.
        feedback('key');
        setStep(i + 1);
      }, time)),
      // Pulso (design/go-rojo/03-pulso.html): the underscore starts charging 150 ms after the last key.
      setTimeout(() => setStep(keyTimes.length + 1), landedAt + 150),
      setTimeout(() => setPhase('waiting'), finalAt),
    ];
    return () => {
      timers.forEach(clearTimeout);
      appear.stop();
      beats?.stop();
      stopMusic();
      // The next play types the wordmark from its first key.
      setStep(0);
    };
  }, [entrance, intro, keyTimes, landedAt, pace, play, score]);

  useEffect(() => () => fade.current?.stop(), []);

  const tap = () => {
    if (!typographyReady || completed.current || fade.current) return;
    if (reduced) {
      finish();
    } else if (!composed) {
      setPhase('waiting');
    } else {
      fade.current = timing(opacity, 0, 600, 0, Easing.inOut(Easing.ease));
      fade.current.start(({ finished }) => { if (finished) finish(); });
    }
    // S1: one light tap per accepted skip or start; ignored presses return above.
    feedback('tap');
  };

  if (phase === 'done') return null;
  const { hint, skip } = copy[language];
  const finalWordmark = composed || reduced;
  const key = finalWordmark ? keyTimes.length : Math.min(step, keyTimes.length);
  const landed = play && key === keyTimes.length;
  return (
    <Animated.View style={[styles.overlay, { opacity }]} accessibilityViewIsModal>
      {intro === 'prisma'
        ? <PrismaSky width={width} height={height} x={width / 2} score={finalWordmark ? undefined : score}
          y={(height - overlayPaddingBottom - stageHeight) / 2 + badgeHeight / 2} />
        : <IntroSky height={height} reduced={reduced} score={play && pace.scored ? score : undefined} />}
      {/* Sibling buttons keep the badge independently reachable and prevent a badge press from starting the app. */}
      <Pressable accessible accessibilityRole="button" accessibilityLabel={composed ? hint : skip}
        onPress={tap} onLayout={() => setLaidOut(true)} style={StyleSheet.absoluteFill} />
      <View style={styles.stage} pointerEvents="box-none">
        <InteractiveBadge size={logoSize} language={language} onLoadEnd={() => setBadgeSettled(true)} staticArt={reduced}
          landingAt={play ? landedAt : undefined} landedOn={landed ? keyLandedAt : undefined}
          artStyle={finalWordmark ? undefined : { opacity: entrance, transform: [{
            scale: entrance.interpolate({ inputRange: [0, 1], outputRange: [.9, 1] }),
          }] }} />
        <View pointerEvents="none" accessible accessibilityLabel="Osdy Code Go" style={styles.wordmark}>
          <View {...decorative}>
            <GlyphWordmark width={wordmarkWidth} visibleGlyphs={glyphCount(key)} cursorX={cursorAt(key)}
              go={finalWordmark ? 'static' : step > keyTimes.length ? 'landing' : 'pending'} stacked
              cursorMode={reduced || landed ? 'hold' : 'typing'} glitch={pace.glitch} />
          </View>
        </View>
        <View pointerEvents="none" {...decorative} style={styles.finale}>
          <View style={styles.tagline}>
            {tagline.map((line, i) => (
              <RiseLine key={line} text={line} delay={pace.taglineAt + i * pace.lineStagger}
                charDelay={pace.charDelay} duration={pace.riseMs}
                play={play} composed={composed} width={copyWidth * artScale} fontSize={22 * artScale} lineHeight={lineHeight * artScale} />
            ))}
          </View>
          <PixelHeart at={pace.heartAt} duration={pace.heartMs} play={play} composed={composed} reduced={reduced} scale={artScale} />
        </View>
        {!reduced && <View pointerEvents="none" {...decorative} style={StyleSheet.absoluteFill}>
          {play && keyTimes.map((time, i) => {
            const cursor = glyphCursorCenter(cursorAt(i + 1), wordmarkWidth, true);
            return <BrandParticle key={time} index={i} x={(width - wordmarkWidth) / 2 + cursor.x}
              y={badgeHeight + wordmarkGap + cursor.y} scale={copyWidth * artScale / 122} delay={time} />;
          })}
        </View>}
      </View>
      {composed && <Hint text={hint} reduced={reduced} />}
    </Animated.View>
  );
}

const styles = themedStyles(() => ({
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: colors.bg, zIndex: 1, justifyContent: 'center', paddingBottom: overlayPaddingBottom },
  stage: { alignItems: 'center' },
  wordmark: { marginTop: wordmarkGap },
  finale: { alignItems: 'center', marginTop: finaleGap },
  tagline: { marginTop: taglineGap },
  line: { flexDirection: 'row', justifyContent: 'center' },
  copy: { color: colors.fg, ...font.extrabold, includeFontPadding: false },
  composedCopy: { flex: 1, textAlign: 'center' },
  heart: { marginTop: heartGap },
  hint: { position: 'absolute', bottom: hintBottom, left: 0, right: 0 },
  hintText: { ...font.regular, color: colors.muted, fontSize: hintFontSize, textAlign: 'center' },
}));
