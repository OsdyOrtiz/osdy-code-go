import { useEffect, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { feedback } from '../../feedback';
import { colors } from '../theme';
import { useReducedMotion } from '../useReducedMotion';
import { goGlyphs, wordmarkGlyphs } from './artwork';
import { BrandParticle } from './BrandParticle';
import { timing } from './motion';
import {
  chargeMs, cursorGoneAt, drawEnd, pulseAt, pulseShift, pulseSlices, pulseSliceWidth, pulseSliceX, pulseStepMs, pulsoInk,
  settleAt, signalTrack, traces,
} from './pulso';

// The Pulso lockup frame (design/go-rojo/03-pulso.html): Osdy Code Go centred on one line.
const viewBox = { x: -47, y: 45, width: 1453, height: 229 };
const initialCursor = 14;
const cursorWidth = 98;
const cursorHeight = 17.45;
const cursorTop = 224.7;
// The intro's steady underscore after Go: 10 units past the o's ink, shortened to stay inside the viewBox.
const goCursor = { x: 1347, width: 52 };
// The self-typing banner charges the underscore this long after its last key, like the intro.
const goDelay = 150;
const keyMs = 110;
// The intro sizes paws and notes at 316/122 for its nominal 400-wide lockup; keep that proportion.
const particleScale = (width: number) => width * 316 / (400 * 122);
const pulseCues = [chargeMs, cursorGoneAt, ...[0, 1, 2, 3, 4].map((step) => pulseAt + step * pulseStepMs), settleAt];
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
type CursorMode = 'typing' | 'hold';
type GoState = 'pending' | 'landing' | 'static';

const wordmarkScale = (width: number) => width / viewBox.width;
export const wordmarkHeight = (width: number) => viewBox.height * wordmarkScale(width);
const wordmarkOffset = (x: number, scale: number) => (x - viewBox.x) * scale;
export const glyphCursorCenter = (x: number, width: number) => {
  const scale = wordmarkScale(width);
  return { x: wordmarkOffset(x + cursorWidth / 2, scale), y: (cursorTop + cursorHeight / 2 - viewBox.y) * scale };
};
export const glyphCursorX = (count: number) => wordmarkGlyphs[count - 1]?.cursor ?? initialCursor;

const glyph = ({ x, y, d }: { x: number; y: number; d: string }, fill: string) => (
  <G key={x} transform={`translate(${x} ${y})`}><Path d={d} fill={fill} /></G>
);

/** Runs one Pulso from the underscore charge to the amber settle, with pulse feedback once at the settle. */
function usePulso(animate: boolean) {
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
    const cues = pulseCues.map((at) => setTimeout(() => {
      setCue(at);
      if (at === settleAt) feedback('pulse');
    }, at));
    return () => {
      cues.forEach(clearTimeout);
      charging.stop();
      drawing.stop();
      // The next run starts from the first cue.
      setCue(0);
    };
  }, [animate, charge, draw]);
  return { cue, charge, draw };
}

/** The Pulso lockup. Pulse feedback fires once when an animated Go settles, never for the static lockup. */
export function GlyphWordmark({ width, visibleGlyphs, cursorX, cursorMode, go, goCursor: showGoCursor }: {
  width: number; visibleGlyphs?: number; cursorX?: number; cursorMode?: CursorMode;
  /** Controls the Go reveal. Omit to type Osdy Code (with paws and notes) and then play Pulso on its own. */
  go?: GoState;
  /** Holds a steady amber underscore after Go once it settles. */
  goCursor?: boolean;
}) {
  const reduced = useReducedMotion();
  const [typed, setTyped] = useState(0);
  const [launched, setLaunched] = useState(false);
  const [phase] = useState(() => new Animated.Value(0));
  const autonomous = visibleGlyphs === undefined;
  const finished = typed === wordmarkGlyphs.length;
  const count = visibleGlyphs ?? (reduced ? wordmarkGlyphs.length : typed);
  const goState = go ?? (reduced ? 'static' : launched ? 'landing' : 'pending');
  const landing = goState === 'landing' && !reduced;
  const { cue, charge, draw } = usePulso(landing);
  const mode = cursorMode ?? (autonomous && !finished ? 'typing' : 'hold');
  const animateCursor = goState === 'pending' && mode === 'typing' && count === 0;
  const charging = landing && cue < cursorGoneAt;
  const drawing = landing && cue >= chargeMs && cue < pulseAt;
  const pulsing = landing && cue >= pulseAt && cue < settleAt;
  const settled = goState !== 'pending' && (!landing || cue >= settleAt);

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
    if (reduced || !animateCursor) return;
    const loop = Animated.loop(timing(phase, 1, 530));
    loop.start();
    return () => {
      loop.stop();
      phase.setValue(0);
    };
  }, [animateCursor, phase, reduced]);

  const scale = wordmarkScale(width);
  const height = wordmarkHeight(width);
  const track = (value: Animated.Value, inputRange: number[], outputRange: number[]) =>
    value.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });
  const cursorStyle = charging ? {
    opacity: track(charge, [chargeMs, cursorGoneAt], [1, 0]),
    transform: [{ scaleX: track(charge, [0, chargeMs], [1, .17]) }, { scaleY: track(charge, [0, chargeMs], [1, .95]) }],
  } : { opacity: reduced || !animateCursor ? 1 : track(phase, [0, .499, .5, .999, 1], [1, 1, 0, 0, 1]) };
  const cursorArt = (fill: string) => (
    <Svg width={cursorWidth * scale} height={cursorHeight * scale} viewBox="0 0 98 17.45">
      <Rect width={cursorWidth} height={cursorHeight} fill={fill} />
    </Svg>
  );

  return (
    <View accessible={false} style={{ width, height }}>
      <Svg width={width} height={height} viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}>
        {wordmarkGlyphs.slice(0, count).map((art) => glyph(art, art.fill))}
        {settled && goGlyphs.map((art) => glyph(art, art.fill))}
        {settled && showGoCursor && <Rect x={goCursor.x} y={cursorTop} width={goCursor.width} height={cursorHeight} fill={colors.amber} />}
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
      </Svg>
      {pulsing && pulseSlices.map((slice) => (
        <View key={slice.y} style={{ position: 'absolute', left: wordmarkOffset(pulseSliceX, scale), top: (slice.y - viewBox.y) * scale,
          transform: [{ translateX: pulseShift(slice, (cue - pulseAt) / pulseStepMs) * scale }] }}>
          <Svg width={pulseSliceWidth * scale} height={slice.height * scale}
            viewBox={`${pulseSliceX} ${slice.y} ${pulseSliceWidth} ${slice.height}`}>
            {goGlyphs.map((art) => glyph(art, slice.ink))}
          </Svg>
        </View>
      ))}
      {(goState === 'pending' || charging) && (
        <View style={{ position: 'absolute', left: wordmarkOffset(cursorX ?? glyphCursorX(count), scale),
          top: (cursorTop - viewBox.y) * scale }}>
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
        const origin = glyphCursorCenter(glyphCursorX(i + 1), width);
        return <BrandParticle key={i} index={i} x={origin.x} y={origin.y} scale={particleScale(width)} delay={(i + 1) * keyMs} />;
      })}
    </View>
  );
}
