import { useEffect, useState, useSyncExternalStore } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { feedback } from '../../feedback';
import { backgroundMotion, subscribeBackgroundMotion } from '../motionPreference';
import { colors } from '../theme';
import { useReducedMotion } from '../useReducedMotion';
import { goGlyphs, wordmarkGlyphs } from './artwork';
import { BrandParticle } from './BrandParticle';
import { timing } from './motion';
import {
  chargeMs, cursorGoneAt, drawEnd, pulseAt, pulseShift, pulseSlices, pulseSliceWidth, pulseSliceX, pulseStepMs, pulsoInk,
  settleAt, signalTrack, traces,
} from './pulso';

const initialCursor = 14;
const cursorWidth = 98;
const cursorHeight = 17.45;
const cursorTop = 224.7;
// The underscore after Go, part of every lockup: 10 units past the o's ink, 52 wide.
const goCursor = { x: 1347, width: 52 };
// The first O's leftmost ink: its glyph x 14 plus the path's leftmost point 8.035156.
const inkLeft = 22.035156;
const frameWidth = 1453;
// The Pulso lockup frame (design/go-rojo/03-pulso.html), shifted so Osdy Code Go_ has equal margins on both sides.
const viewBox = { x: (inkLeft + goCursor.x + goCursor.width - frameWidth) / 2, y: 45, width: frameWidth, height: 229 };
// Intro only: Osdy Code on line one and Go 1.5x larger on line two, each centred by its ink in one frame.
// Line one's ink ends at the last e (906.14 + 105.839844); its last typing cursor ends at 1021.97984 + 98.
const codeCentre = (inkLeft + 906.14 + 105.839844) / 2;
const lastCursorEnd = 1021.97984 + cursorWidth;
// Go's long underscore, twice the banners' width; Go's ink runs from the G (1068 + 8) to its end.
const stackedGoCursor = { x: goCursor.x, width: goCursor.width * 2 };
const stackedGoScale = 1.5;
// The G's top (210 - 142) sits at 297, 40 below line one's lowest ink (the y's descender at 257).
const stackedGo = {
  x: codeCentre - stackedGoScale * (1076 + stackedGoCursor.x + stackedGoCursor.width) / 2,
  y: 297 - stackedGoScale * 68,
  scale: stackedGoScale,
};
// The frame keeps line one's top margin below the long underscore's bottom.
const stackedViewBox = {
  x: 2 * codeCentre - lastCursorEnd, y: viewBox.y, width: 2 * (lastCursorEnd - codeCentre),
  height: stackedGo.y + stackedGoScale * (cursorTop + cursorHeight) + 17 - viewBox.y,
};
const oneLineGo = { x: 0, y: 0, scale: 1 };
// The self-typing banner charges the underscore this long after its last key, like the intro.
const goDelay = 150;
const keyMs = 110;
// The intro sizes paws and notes at 316/122 for its nominal 400-wide lockup; keep that proportion.
const particleScale = (width: number) => width * 316 / (400 * 122);
const pulseCues = [chargeMs, cursorGoneAt, ...[0, 1, 2, 3, 4].map((step) => pulseAt + step * pulseStepMs), settleAt];
// The stacked intro starts Pulso at 800 ms. Keep its five frames, but cut to Voltaje's drum fill.
const introCues = [chargeMs, cursorGoneAt, pulseAt, 1222, 1300, 1438, 1513, settleAt];
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
type CursorMode = 'typing' | 'hold';
type GoState = 'pending' | 'landing' | 'static';

const frameOf = (stacked?: boolean) => stacked ? stackedViewBox : viewBox;
const wordmarkScale = (width: number, stacked?: boolean) => width / frameOf(stacked).width;
export const wordmarkHeight = (width: number, stacked?: boolean) => frameOf(stacked).height * wordmarkScale(width, stacked);
export const glyphCursorCenter = (x: number, width: number, stacked?: boolean) => {
  const frame = frameOf(stacked);
  const scale = wordmarkScale(width, stacked);
  return { x: (x + cursorWidth / 2 - frame.x) * scale, y: (cursorTop + cursorHeight / 2 - frame.y) * scale };
};
export const glyphCursorX = (count: number) => wordmarkGlyphs[count - 1]?.cursor ?? initialCursor;

const glyph = ({ x, y, d }: { x: number; y: number; d: string }, fill: string) => (
  <G key={x} transform={`translate(${x} ${y})`}><Path d={d} fill={fill} /></G>
);

/** Runs one Pulso from the underscore charge to the amber settle, with pulse feedback once at the settle. */
function usePulso(animate: boolean, schedule: number[]) {
  const [cue, setCue] = useState(0);
  const [charge] = useState(() => new Animated.Value(0));
  const [draw] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!animate) return;
    charge.setValue(0);
    draw.setValue(0);
    const charging = timing(charge, cursorGoneAt, cursorGoneAt);
    // Dash offsets and the signal position are SVG props, which the native driver cannot animate.
    const drawing = Animated.timing(draw, {
      toValue: drawEnd, duration: drawEnd, easing: Easing.linear, useNativeDriver: false, isInteraction: false,
    });
    charging.start();
    drawing.start();
    const cues = schedule.map((at, index) => setTimeout(() => {
      setCue(pulseCues[index]);
      if (at === settleAt) feedback('pulse');
    }, at));
    return () => {
      cues.forEach(clearTimeout);
      charging.stop();
      drawing.stop();
      // The next run starts from the first cue.
      setCue(0);
    };
  }, [animate, charge, draw, schedule]);
  return { cue, charge, draw };
}

/**
 * The Pulso lockup. Pulse feedback fires once when an animated Go settles, never for the static lockup.
 * Once Go settles the underscore after it blinks, steady with reduced motion or app motion off.
 */
export function GlyphWordmark({ width, visibleGlyphs, cursorX, cursorMode, go, stacked }: {
  width: number; visibleGlyphs?: number; cursorX?: number; cursorMode?: CursorMode;
  /** Controls the Go reveal. Omit to type Osdy Code (with paws and notes) and then play Pulso on its own. */
  go?: GoState;
  /** Intro only: Go larger on a second line, with a longer underscore. */
  stacked?: boolean;
}) {
  const reduced = useReducedMotion();
  const motionOff = useSyncExternalStore(subscribeBackgroundMotion, backgroundMotion, backgroundMotion) === 'off';
  const [typed, setTyped] = useState(0);
  const [launched, setLaunched] = useState(false);
  const [phase] = useState(() => new Animated.Value(0));
  const autonomous = visibleGlyphs === undefined;
  const finished = typed === wordmarkGlyphs.length;
  const count = visibleGlyphs ?? (reduced ? wordmarkGlyphs.length : typed);
  const goState = go ?? (reduced ? 'static' : launched ? 'landing' : 'pending');
  const landing = goState === 'landing' && !reduced;
  const { cue, charge, draw } = usePulso(landing, stacked ? introCues : pulseCues);
  const mode = cursorMode ?? (autonomous && !finished ? 'typing' : 'hold');
  const animateCursor = goState === 'pending' && mode === 'typing' && count === 0;
  const charging = landing && cue < cursorGoneAt;
  const drawing = landing && cue >= chargeMs && cue < pulseAt;
  const pulsing = landing && cue >= pulseAt && cue < settleAt;
  const settled = goState !== 'pending' && (!landing || cue >= settleAt);
  const blinkGoCursor = settled && !reduced && !motionOff;
  const blinking = animateCursor || blinkGoCursor;

  useEffect(() => {
    if (!autonomous || finished || reduced) return;
    const keys = wordmarkGlyphs.map((_, i) => setTimeout(() => setTyped((count) => Math.max(count, i + 1)), (i + 1) * keyMs));
    return () => keys.forEach(clearTimeout);
  }, [autonomous, finished, reduced]);

  useEffect(() => {
    if (!autonomous || !finished || reduced || go !== undefined) return;
    const launch = setTimeout(() => setLaunched(true), goDelay);
    return () => clearTimeout(launch);
  }, [autonomous, finished, go, reduced]);

  useEffect(() => {
    if (reduced || !blinking) return;
    const loop = Animated.loop(timing(phase, 1, 530));
    loop.start();
    return () => {
      loop.stop();
      phase.setValue(0);
    };
  }, [blinking, phase, reduced]);

  const frame = frameOf(stacked);
  const scale = wordmarkScale(width, stacked);
  const height = wordmarkHeight(width, stacked);
  const wordmarkOffset = (x: number) => (x - frame.x) * scale;
  // Go's own units: placed and scaled on line two when stacked, the lockup's units otherwise.
  const place = stacked ? stackedGo : oneLineGo;
  const goScale = scale * place.scale;
  const goLeft = (x: number) => wordmarkOffset(place.x + place.scale * x);
  const goTop = (y: number) => (place.y + place.scale * y - frame.y) * scale;
  const underscore = stacked ? stackedGoCursor : goCursor;
  const track = (value: Animated.Value, inputRange: number[], outputRange: number[]) =>
    value.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });
  const blink = track(phase, [0, .499, .5, .999, 1], [1, 1, 0, 0, 1]);
  const cursorStyle = charging ? {
    opacity: track(charge, [chargeMs, cursorGoneAt], [1, 0]),
    transform: [{ scaleX: track(charge, [0, chargeMs], [1, .17]) }, { scaleY: track(charge, [0, chargeMs], [1, .95]) }],
  } : { opacity: reduced || !animateCursor ? 1 : blink };
  const cursorArt = (fill: string) => (
    <Svg width={cursorWidth * scale} height={cursorHeight * scale} viewBox="0 0 98 17.45">
      <Rect width={cursorWidth} height={cursorHeight} fill={fill} />
    </Svg>
  );

  const goArt = (
    <>
        {settled && goGlyphs.map((art) => glyph(art, art.fill))}
        {drawing && traces.map(({ kind, at, ms, x, y, d, length }) => kind === 'transfer' ? null : (
          <G key={at} transform={`translate(${x} ${y})`}>
            <AnimatedPath d={d} fill="none" stroke={pulsoInk.trace} strokeWidth={kind === 'handoff' ? 4.5 : 5.75}
              strokeLinecap="round" strokeLinejoin="round" strokeDasharray={[length, length + 2]}
              strokeDashoffset={track(draw, [at, at + ms], [length + 1, 0])}
              opacity={kind === 'handoff' ? track(draw, [at, at + 140, at + 400], [.64, .64, 0]) : 1} />
          </G>
        ))}
        {drawing && <AnimatedCircle r={8.3} fill={pulsoInk.trace} cx={track(draw, signalTrack.time, signalTrack.x)}
          cy={track(draw, signalTrack.time, signalTrack.y)}
          opacity={track(draw, [drawEnd - 1, drawEnd], [1, 0])} />}
    </>
  );

  return (
    <View accessible={false} style={{ width, height }}>
      <Svg width={width} height={height} viewBox={`${frame.x} ${frame.y} ${frame.width} ${frame.height}`}>
        {wordmarkGlyphs.slice(0, count).map((art) => glyph(art, art.fill))}
        {stacked ? <G transform={`translate(${place.x} ${place.y}) scale(${place.scale})`}>{goArt}</G> : goArt}
      </Svg>
      {pulsing && pulseSlices.map((slice) => (
        <View key={slice.y} style={{ position: 'absolute', left: goLeft(pulseSliceX), top: goTop(slice.y),
          transform: [{ translateX: pulseShift(slice, (cue - pulseAt) / pulseStepMs) * goScale }] }}>
          <Svg width={pulseSliceWidth * goScale} height={slice.height * goScale}
            viewBox={`${pulseSliceX} ${slice.y} ${pulseSliceWidth} ${slice.height}`}>
            {goGlyphs.map((art) => glyph(art, slice.ink))}
          </Svg>
        </View>
      ))}
      {settled && (
        <View style={{ position: 'absolute', left: goLeft(underscore.x), top: goTop(cursorTop) }}>
          <Animated.View style={{ opacity: blinkGoCursor ? blink : 1 }}>
            <Svg width={underscore.width * goScale} height={cursorHeight * goScale}
              viewBox={`${underscore.x} ${cursorTop} ${underscore.width} ${cursorHeight}`}>
              <Rect x={underscore.x} y={cursorTop} width={underscore.width} height={cursorHeight} fill={colors.amber} />
            </Svg>
          </Animated.View>
        </View>
      )}
      {(goState === 'pending' || charging) && (
        <View style={{ position: 'absolute', left: wordmarkOffset(cursorX ?? glyphCursorX(count)),
          top: (cursorTop - frame.y) * scale }}>
          <Animated.View style={cursorStyle}>
            {cursorArt(colors.amber)}
            {charging && <Animated.View style={{ position: 'absolute', opacity: track(charge, [0, chargeMs], [0, 1]) }}>
              {cursorArt(pulsoInk.trace)}
            </Animated.View>}
          </Animated.View>
        </View>
      )}
      {/* Paws and notes leave each typed Osdy Code letter, as in the intro; Go never emits them. */}
      {autonomous && !reduced && wordmarkGlyphs.map((_, i) => {
        const origin = glyphCursorCenter(glyphCursorX(i + 1), width, stacked);
        return <BrandParticle key={i} index={i} x={origin.x} y={origin.y} scale={particleScale(width)} delay={(i + 1) * keyMs} />;
      })}
    </View>
  );
}
