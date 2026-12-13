import { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';
import Svg, { Circle, Defs, G, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme';
import { useReducedMotion } from '../useReducedMotion';
import { goGlyphs, wordmarkGlyphs } from './artwork';
import { timing } from './motion';

const viewBox = { x: 4, y: 45, width: 1130, height: 229 };
const initialCursor = 14;
const cursorWidth = 98;
const cursorHeight = 17.45;
const cursorTop = 224.7;
const goX = goGlyphs[0].x;
const goCursor = 1347;
const goWidth = goCursor - goX;
const stampMs = 840;
const impactAt = 120;
const glitchEndsAt = impactAt + 250;
const shardsEndAt = impactAt + 780;
const shakeFrames = [0, 40, 80, 120, 160, 210, 270];
const shakeOffsets = [[0, 0], [-7, 4], [6, -5], [-4, 3], [3, -2], [-1, 1], [0, 0]];
const glitchFrames = [impactAt, 154, 155, 191, 192, 233, 234, 271, 272, 305, 306, glitchEndsAt];
const glitchOffsets = [-.056, -.056, .037, .037, -.072, -.072, .024, .024, -.034, -.034, -.02, 0];
const channelColors = ['#ff405d', '#36f7ff'];
const shardInk = ['#ff405d', '#36f7ff', '#fff0d7'];
// Pixel shards blown out of the impact, spread around the circle so the blast reads in every direction.
const shards = Array.from({ length: 16 }, (_, i) => {
  const jitter = Math.sin(i * 12.9898) * 43758.5453 % 1;
  const angle = (i / 16) * 2 * Math.PI + jitter * .35;
  return { angle, reach: .75 + Math.abs(jitter) * .6, size: 5 + (i % 3) * 3, ink: shardInk[i % 3], spin: (i % 2 ? 1 : -1) * (90 + i * 20) };
});
type CursorMode = 'typing' | 'hold' | 'breathe' | 'blink';
type GoState = 'pending' | 'landing' | 'static';

const canvasWidth = (withGo: boolean) => withGo ? goCursor + cursorWidth + 12 - viewBox.x : viewBox.width;
const wordmarkScale = (width: number, withGo: boolean) => width / canvasWidth(withGo);
export const wordmarkHeight = (width: number, withGo = false) => viewBox.height * wordmarkScale(width, withGo);
const wordmarkOffset = (x: number, scale: number) => (x - viewBox.x) * scale;
export const glyphCursorCenter = (x: number, width: number, withGo = false) => {
  const scale = wordmarkScale(width, withGo);
  return { x: wordmarkOffset(x + cursorWidth / 2, scale), y: (cursorTop + cursorHeight / 2 - viewBox.y) * scale };
};
export const glyphCursorX = (count: number) => wordmarkGlyphs[count - 1]?.cursor ?? initialCursor;

function GoStamp({ scale, animate }: { scale: number; animate: boolean }) {
  const [progress] = useState(() => new Animated.Value(0));
  const [cue, setCue] = useState(0);
  useEffect(() => {
    if (!animate) return;
    progress.setValue(0);
    setCue(0);
    const landing = timing(progress, shardsEndAt, shardsEndAt);
    const cues = [impactAt, glitchEndsAt, stampMs, shardsEndAt]
      .map((at) => setTimeout(() => setCue(at), at));
    landing.start();
    return () => {
      cues.forEach(clearTimeout);
      landing.stop();
    };
  }, [animate, progress]);

  const width = goWidth * scale;
  const height = viewBox.height * scale;
  const impact = animate && cue < stampMs;
  const glitch = animate && cue >= impactAt && cue < glitchEndsAt;
  const blast = animate && cue >= impactAt && cue < shardsEndAt;
  const track = (inputRange: number[], outputRange: number[]) =>
    progress.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });
  const center = { x: width / 2, y: (139 - viewBox.y) * scale };
  const diameter = width * .88;
  const halo = { position: 'absolute', left: center.x - diameter / 2, top: center.y - diameter / 2,
    width: diameter, height: diameter, borderRadius: diameter / 2 } as const;
  const ring = (color: string, delay: number, reach: number) => (
    <Animated.View key={color} style={[halo, { borderColor: color, borderWidth: 2,
      opacity: track([impactAt + delay, impactAt + delay + 60, impactAt + delay + 520], [0, .9, 0]),
      transform: [{ scale: track([impactAt + delay, impactAt + delay + 520], [.4, reach]) }],
    }]} />
  );
  const glyphs = (ink?: string) => (
    <Svg width={width} height={height} viewBox={`${goX} ${viewBox.y} ${goWidth} ${viewBox.height}`}>
      {goGlyphs.map(({ x, y, fill, d }) => (
        <G key={x} transform={`translate(${x} ${y})`}><Path d={d} fill={ink ?? fill} /></G>
      ))}
    </Svg>
  );

  return (
    <View style={{ position: 'absolute', left: wordmarkOffset(goX, scale), top: 0, width, height }}>
      {impact && <>
        <Animated.View style={[halo, {
          opacity: track([0, impactAt, impactAt + 60, impactAt + 420, stampMs], [0, 0, 1, .2, 0]),
          transform: [{ scale: track([impactAt, impactAt + 80, stampMs], [.6, 1.9, 2.4]) }],
        }]}>
          <Svg width={diameter} height={diameter} viewBox="0 0 100 100">
            <Defs><RadialGradient id="intro-go-flare">
              <Stop offset={0} stopColor="#fff0d7" stopOpacity={.85} />
              <Stop offset="46%" stopColor="#f7768e" stopOpacity={.54} />
              <Stop offset={1} stopColor="#7dcfff" stopOpacity={0} />
            </RadialGradient></Defs>
            <Circle cx={50} cy={50} r={50} fill="url(#intro-go-flare)" />
          </Svg>
        </Animated.View>
        {ring(channelColors[0], 0, 2.6)}
        {ring(channelColors[1], 110, 3.2)}
      </>}
      {blast && shards.map(({ angle, reach, size, ink, spin }, i) => {
        const distance = diameter * reach;
        const side = size * scale * 4;
        return (
          <Animated.View key={i} testID="intro-go-shard" style={{ position: 'absolute', backgroundColor: ink,
            left: center.x - side / 2, top: center.y - side / 2, width: side, height: side,
            opacity: track([impactAt, impactAt + 30, shardsEndAt], [0, 1, 0]),
            transform: [
              { translateX: track([impactAt, impactAt + 260, shardsEndAt], [0, Math.cos(angle) * distance * .8, Math.cos(angle) * distance]) },
              { translateY: track([impactAt, impactAt + 260, shardsEndAt], [0, Math.sin(angle) * distance * .8, Math.sin(angle) * distance + distance * .25]) },
              { rotate: progress.interpolate({ inputRange: [impactAt, shardsEndAt], outputRange: ['0deg', `${spin}deg`], extrapolate: 'clamp' }) },
              { scale: track([impactAt, shardsEndAt], [1, .3]) },
            ],
          }} />
        );
      })}
      <Animated.View style={impact ? {
        opacity: track([0, impactAt * .5, impactAt], [0, .6, 1]),
        transform: [
          { translateY: track([0, impactAt * .5, impactAt, impactAt + 90, impactAt + 200, stampMs],
            [-width * 1.1, -width * .45, 0, -width * .06, 0, 0]) },
          { scale: track([0, impactAt * .5, impactAt, impactAt + 70, impactAt + 160, impactAt + 260, stampMs],
            [3.4, 2, 1, 1.28, .92, 1.03, 1]) },
        ],
      } : undefined}>
        {glitch && channelColors.map((ink, i) => (
          <Animated.View key={ink} style={{ position: 'absolute', left: 0, top: 0,
            opacity: track([impactAt, 175, 310, glitchEndsAt], [.9, .8, .58, 0]),
            transform: [{ translateX: track(glitchFrames, glitchOffsets.map((offset) => offset * width * (i ? -1 : 1))) }],
          }}>{glyphs(ink)}</Animated.View>
        ))}
        {glyphs()}
      </Animated.View>
    </View>
  );
}

export function GlyphWordmark({ width, visibleGlyphs, cursorX, cursorMode, go }: {
  width: number; visibleGlyphs?: number; cursorX?: number; cursorMode?: CursorMode;
  /** Reserve the wider intro lockup and control its Go reveal. Omit for Osdy Code alone. */
  go?: GoState;
}) {
  const reduced = useReducedMotion();
  const [typed, setTyped] = useState(0);
  const [phase] = useState(() => new Animated.Value(0));
  const [shake] = useState(() => new Animated.Value(0));
  const landing = go === 'landing' && !reduced;
  useEffect(() => {
    if (!landing) return;
    shake.setValue(0);
    const quake = timing(shake, shakeFrames[shakeFrames.length - 1], shakeFrames[shakeFrames.length - 1], impactAt);
    quake.start();
    return () => quake.stop();
  }, [landing, shake]);
  const quakeAxis = (axis: 0 | 1) => shake.interpolate({ inputRange: shakeFrames,
    outputRange: shakeOffsets.map((offset) => offset[axis] * wordmarkScale(width, true) * 4), extrapolate: 'clamp' });
  const autonomous = visibleGlyphs === undefined;
  const finished = typed === wordmarkGlyphs.length;
  const count = visibleGlyphs ?? (reduced ? wordmarkGlyphs.length : typed);
  const mode = cursorMode ?? (autonomous ? (count === wordmarkGlyphs.length ? 'blink' : 'typing') : 'hold');
  const breathe = mode === 'breathe';
  const blink = mode === 'blink';
  const animateCursor = blink || breathe || (mode === 'typing' && count === 0);

  useEffect(() => {
    if (!autonomous || finished || reduced) return;
    const keys = wordmarkGlyphs.map((_, i) => setTimeout(() => setTyped((count) => Math.max(count, i + 1)), (i + 1) * 110));
    return () => keys.forEach(clearTimeout);
  }, [autonomous, finished, reduced]);

  useEffect(() => {
    if (reduced || !animateCursor) return;
    const loop = Animated.loop(timing(phase, 1, breathe ? 1400 : blink ? 1060 : 530));
    loop.start();
    return () => {
      loop.stop();
      phase.setValue(0);
    };
  }, [animateCursor, blink, breathe, phase, reduced]);

  const opacity = reduced || !animateCursor ? 1 : phase.interpolate(breathe ? {
    inputRange: [0, .125, .25, .375, .5, .625, .75, .875, 1],
    outputRange: [1, .876, .575, .274, .15, .274, .575, .876, 1],
  } : { inputRange: [0, .499, .5, .999, 1], outputRange: [1, 1, 0, 0, 1] });
  const withGo = go !== undefined;
  const showGo = withGo && go !== 'pending';
  const scale = wordmarkScale(width, withGo);
  const height = wordmarkHeight(width, withGo);
  const Frame = withGo ? Animated.View : View;

  return (
    // Only the intro lockup shakes; Osdy Code alone keeps a plain frame.
    <Frame accessible={false} style={withGo ? { width, height,
      transform: [{ translateX: quakeAxis(0) }, { translateY: quakeAxis(1) }] } : { width, height }}>
      <Svg width={width} height={height} viewBox={`${viewBox.x} ${viewBox.y} ${canvasWidth(withGo)} ${viewBox.height}`}>
        {wordmarkGlyphs.slice(0, count).map(({ x, y, fill, d }) => (
          <G key={x} transform={`translate(${x} ${y})`}><Path d={d} fill={fill} /></G>
        ))}
      </Svg>
      {showGo && <GoStamp scale={scale} animate={landing} />}
      <View style={{ position: 'absolute', left: wordmarkOffset(showGo ? goCursor : cursorX ?? glyphCursorX(count), scale),
        top: (cursorTop - viewBox.y) * scale }}>
        <Animated.View style={{ opacity }}>
          <Svg width={cursorWidth * scale} height={cursorHeight * scale} viewBox="0 0 98 17.45">
            <Rect width={cursorWidth} height={cursorHeight} fill={colors.amber} />
          </Svg>
        </Animated.View>
      </View>
    </Frame>
  );
}
