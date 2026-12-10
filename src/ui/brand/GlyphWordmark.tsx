import { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';
import Svg, { G, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';
import { useReducedMotion } from '../useReducedMotion';
import { wordmarkGlyphs } from './artwork';
import { timing } from './motion';

const viewBox = { x: 4, y: 45, width: 1130, height: 229 };
const initialCursor = 14;
const cursorWidth = 98;
const cursorHeight = 17.45;
const cursorTop = 224.7;
type CursorMode = 'typing' | 'hold' | 'breathe' | 'blink';

export const wordmarkHeight = (width: number) => width * viewBox.height / viewBox.width;
const wordmarkOffset = (x: number, width: number) => (x - viewBox.x) * width / viewBox.width;
export const glyphCursorCenter = (x: number, width: number) => ({
  x: wordmarkOffset(x + cursorWidth / 2, width),
  y: (cursorTop + cursorHeight / 2 - viewBox.y) * width / viewBox.width,
});
export const glyphCursorX = (count: number) => wordmarkGlyphs[count - 1]?.cursor ?? initialCursor;

export function GlyphWordmark({ width, visibleGlyphs, cursorX, cursorMode }: {
  width: number; visibleGlyphs?: number; cursorX?: number; cursorMode?: CursorMode;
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
  const scale = width / viewBox.width;

  return (
    <View accessible={false} style={{ width, height: wordmarkHeight(width) }}>
      <Svg width={width} height={wordmarkHeight(width)} viewBox="4 45 1130 229">
        {wordmarkGlyphs.slice(0, count).map(({ x, y, fill, d }) => (
          <G key={x} transform={`translate(${x} ${y})`}><Path d={d} fill={fill} /></G>
        ))}
      </Svg>
      <View style={{ position: 'absolute', left: wordmarkOffset(cursorX ?? glyphCursorX(count), width),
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
