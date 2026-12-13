import { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';
import Svg, { Circle, Defs, G, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme';
import { useReducedMotion } from '../useReducedMotion';
import { goGlyphs, wordmarkGlyphs } from './artwork';
import { BrandParticle } from './BrandParticle';
import { timing } from './motion';

const viewBox = { x: 4, y: 45, width: 1130, height: 229 };
const initialCursor = 14;
const cursorWidth = 98;
const cursorHeight = 17.45;
const cursorTop = 224.7;
const goX = goGlyphs[0].x;
const goCursor = 1347;
const goWidth = goCursor - goX;
const goBurst = Array.from({ length: 8 }, (_, i) => (i + .5) * Math.PI / 4);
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
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!animate) return;
    const impact = timing(progress, 1, 840);
    impact.start(({ finished }) => { if (finished) setSettled(true); });
    return () => impact.stop();
  }, [animate, progress]);

  const width = goWidth * scale;
  const height = viewBox.height * scale;
  const impact = animate && !settled;
  const track = (inputRange: number[], outputRange: number[]) =>
    progress.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });
  const center = { x: width / 2, y: (139 - viewBox.y) * scale };
  const diameter = width * .88;
  const halo = { position: 'absolute', left: center.x - diameter / 2, top: center.y - diameter / 2,
    width: diameter, height: diameter, borderRadius: diameter / 2 } as const;

  return (
    <View style={{ position: 'absolute', left: wordmarkOffset(goX, scale), top: 0, width, height }}>
      {impact && <>
        <Animated.View style={[halo, {
          opacity: track([0, .14, .42, .84, 1], [.2, .84, .24, 0, 0]),
          transform: [{ scale: track([0, .18, .8, 1], [.65, 1.55, 2, 2]) }],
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
        <Animated.View style={[halo, { borderColor: '#7dcfff', borderWidth: 1.5,
          opacity: track([0, .12, .64, .9, 1], [0, .8, .07, 0, 0]),
          transform: [{ scale: track([0, .12, .44, .9, 1], [.65, .85, 1.63, 2.05, 2.05]) }],
        }]} />
        {goBurst.map((angle, i) => (
          <BrandParticle key={angle} index={20 + i} x={center.x} y={center.y} scale={width / 40} delay={0} burstAngle={angle} />
        ))}
      </>}
      <Animated.View style={impact ? {
        opacity: track([0, .13, 1], [.32, 1, 1]),
        transform: [
          { translateY: track([0, .15, .31, .53, 1], [-width * .28, 0, -width * .045, 0, 0]) },
          { scale: track([0, .15, .3, .44, .61, 1], [.64, 1.23, .94, 1.035, 1, 1]) },
        ],
      } : undefined}>
        <Svg width={width} height={height} viewBox={`${goX} ${viewBox.y} ${goWidth} ${viewBox.height}`}>
          {goGlyphs.map(({ x, y, fill, d }) => (
            <G key={x} transform={`translate(${x} ${y})`}><Path d={d} fill={fill} /></G>
          ))}
        </Svg>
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

  return (
    <View accessible={false} style={{ width, height }}>
      <Svg width={width} height={height} viewBox={`${viewBox.x} ${viewBox.y} ${canvasWidth(withGo)} ${viewBox.height}`}>
        {wordmarkGlyphs.slice(0, count).map(({ x, y, fill, d }) => (
          <G key={x} transform={`translate(${x} ${y})`}><Path d={d} fill={fill} /></G>
        ))}
      </Svg>
      {showGo && <GoStamp scale={scale} animate={go === 'landing' && !reduced} />}
      <View style={{ position: 'absolute', left: wordmarkOffset(showGo ? goCursor : cursorX ?? glyphCursorX(count), scale),
        top: (cursorTop - viewBox.y) * scale }}>
        <Animated.View style={{ opacity }}>
          <Svg width={cursorWidth * scale} height={cursorHeight * scale} viewBox="0 0 98 17.45">
            <Rect width={cursorWidth} height={cursorHeight} fill={colors.amber} />
          </Svg>
        </Animated.View>
      </View>
    </View>
  );
}
