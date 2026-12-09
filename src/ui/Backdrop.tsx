import { Animated, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Pixels, cloud, meteor, moon, petal, tower, train } from './scene/sprites';
import { shifted, track, useSceneMotion } from './scene/useSceneMotion';
import { colors, mono } from './theme';
import { useReducedMotion } from './useReducedMotion';

const artWidth = 156;
const far = [[0, 24, 16], [23, 12, 20], [34, 22, 10], [55, 18, 14], [73, 13, 8],
  [85, 19, 12], [104, 19, 9], [122, 15, 16], [136, 20, 21]] as const;
const near = [[0, 16, 44], [15, 12, 34], [26, 17, 39], [42, 12, 29], [53, 19, 35],
  [71, 14, 27], [84, 16, 30], [99, 18, 28], [116, 13, 34], [128, 15, 39], [142, 14, 42]] as const;
const stars = [
  [[8, 13], [33, 8], [63, 24], [113, 46], [147, 28]],
  [[15, 42], [54, 16], [87, 12], [107, 31], [140, 9]],
  [[4, 28], [38, 32], [69, 7], [96, 22], [150, 51]],
] as const;
const petals = [[0.13, 0.36], [0.28, 0.63], [0.56, 0.18], [0.74, 0.83], [0.91, 0.48]] as const;
const messages = {
  es: ['Te damos la bienvenida a Osdy Code Desktop.', 'Ya está todo listo.', 'Osdy Code:',
    'Conocimiento de Senior, Corazón de Junior'],
  en: ['Welcome to Osdy Code Desktop.', "You're ready.", 'Osdy Code:', 'Senior knowledge, Junior heart'],
} as const;

type BackdropProps = { language?: keyof typeof messages };

export function Backdrop({ language = 'es' }: BackdropProps = {}) {
  const { width, height } = useWindowDimensions();
  const pixel = width / artWidth;
  const reduced = useReducedMotion();
  const [starsA, starsB, starsC, cloudA, cloudB, petalA, petalB, petalC, petalD, petalE, rail, streak] =
    useSceneMotion(reduced);
  const trackBottom = Math.round(height * 0.22 / pixel) * pixel;
  const trainLength = train.width * pixel;
  // Nine seconds of crossing per 26-second loop, split around the posed frame.
  const trainX = track(rail, [0, 0.2, 0.855, 0.855, 1], [width * 0.2, width, width, -trainLength, width * 0.2]);

  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      pointerEvents="none" style={[StyleSheet.absoluteFill, styles.sky]}>
      {stars.map((group, index) => (
        <Animated.View key={index} style={[StyleSheet.absoluteFill, {
          opacity: track([starsA, starsB, starsC][index], [0, 0.5, 1], [0.32 + index * 0.12, 0.74 - index * 0.21, 0.32 + index * 0.12]),
        }]}>
          {group.map(([x, y], i) => <View key={x} style={[styles.rect, {
            left: x * pixel, top: height * y / 100, width: pixel * (i === index ? 2 : 1), height: pixel,
            backgroundColor: i === index ? colors.fg : colors.accent,
          }]} />)}
        </Animated.View>
      ))}
      <Pixels art={moon} pixel={pixel} x={width * 0.79} y={height * 0.16} />
      {[cloudA, cloudB].map((progress, i) => {
        const size = pixel * (i === 0 ? 1.25 : 1);
        return <Animated.View key={i} style={[styles.rect, { left: 0, top: height * (i === 0 ? 0.21 : 0.38),
          width: cloud.width * size, height: cloud.height * size, opacity: i === 0 ? 0.38 : 0.24,
          transform: [{ translateX: track(shifted(progress, i === 0 ? 0.68 : 0.27), [0, 1], [-cloud.width * size, width]) }],
        }]}><Pixels art={cloud} pixel={size} /></Animated.View>;
      })}
      <Animated.View style={[styles.rect, {
        left: width * 0.43, top: height * 0.08, width: meteor.width * pixel, height: meteor.height * pixel,
        opacity: track(streak, [0, 0.74, 0.75, 0.77, 0.78, 1], [0, 0, 0.68, 0.48, 0, 0]),
        transform: [
          { translateX: track(streak, [0.74, 0.78], [0, width * 0.31]) },
          { translateY: track(streak, [0.74, 0.78], [0, height * 0.11]) },
        ],
      }]}><Pixels art={meteor} pixel={pixel} /></Animated.View>
      {far.map(([x, w, h], i) => <View key={x} style={[styles.rect, {
        left: x * pixel, bottom: trackBottom, width: w * pixel, height: h * pixel,
        backgroundColor: i % 2 === 0 ? '#39235e' : '#322055',
      }]} />)}
      <Pixels art={tower} pixel={pixel} x={Math.round(artWidth * 0.67 - tower.width / 2) * pixel}
        y={height - trackBottom - (tower.height + 3) * pixel} />
      <View key="skyline" style={StyleSheet.absoluteFill}>
        {[8, 44, 80, 116, 152].map((x) => <View key={x} style={[styles.building, {
          left: x * pixel, width: 2 * pixel, height: trackBottom, backgroundColor: '#211739',
        }]} />)}
        {near.map(([x, w, h], i) => <View key={x} style={[styles.building, {
          left: x * pixel, width: w * pixel, height: h * pixel, backgroundColor: i % 2 ? '#191332' : '#21173e',
        }]}>
          {[0, 1, 2, 3].map((window) => <View key={window} style={[styles.rect, {
            top: (5 + window * 3) * pixel, left: (3 + (window + i) % 3 * 3) * pixel,
            width: 2 * pixel, height: pixel, opacity: 0.48,
            backgroundColor: [colors.accent, colors.brand, '#ff86e5', colors.amber][(i + window) % 4],
          }]} />)}
        </View>)}
      </View>
      <Animated.View style={[styles.rect, { left: 0, bottom: trackBottom, width: trainLength, height: train.height * pixel,
        transform: [{ translateX: trainX }],
      }]}><Pixels art={train} pixel={pixel} /></Animated.View>
      <View style={[styles.track, { bottom: trackBottom - 2 * pixel, height: 2 * pixel, borderTopWidth: pixel }]} />
      {petals.map(([x, phase], i) => {
        const progress = shifted([petalA, petalB, petalC, petalD, petalE][i], phase);
        const size = pixel * (i % 2 === 0 ? 0.75 : 1);
        return <Animated.View key={x} style={[styles.rect, {
          left: width * x, top: 0, width: petal.width * size, height: petal.height * size, opacity: i % 2 === 0 ? 0.46 : 0.62,
          transform: [
            { translateX: track(progress, [0, 0.32, 0.67, 1], [0, -width * 0.03, width * 0.04, width * 0.07]) },
            { translateY: track(progress, [0, 1], [-petal.height * size, height]) },
            { scaleX: track(progress, [0, 0.24, 0.49, 0.75, 1], [1, 0.32, -1, -0.32, 1]) },
          ],
        }]}><Pixels art={petal} pixel={size} /></Animated.View>;
      })}
      <View accessible={false} style={[styles.marquee, { right: 4 * pixel, bottom: Math.max(32, 10 * pixel),
        maxWidth: width * 0.86, borderWidth: Math.max(1, pixel / 2) }]}>
        {messages[language].map((line, i) => <Text key={line} accessible={false} allowFontScaling={false}
          style={[styles.signText, { fontSize: Math.min(14, Math.max(10, 4 * pixel)) },
            i === 1 && styles.ready, i >= 2 && styles.finale]}>{line}</Text>)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sky: {
    backgroundColor: colors.sky[0],
    backgroundImage: `linear-gradient(180deg, ${colors.sky[0]} 0%, ${colors.sky[1]} 38%, ${colors.sky[2]} 64%, ${colors.sky[3]} 86%, ${colors.sky[4]} 100%)`,
    overflow: 'hidden',
  },
  rect: { position: 'absolute' },
  building: { position: 'absolute', bottom: 0 },
  track: { position: 'absolute', left: 0, right: 0, backgroundColor: '#18102f', borderTopColor: '#403069' },
  marquee: { position: 'absolute', backgroundColor: '#19112e', borderColor: '#684773', paddingVertical: 3, paddingHorizontal: 6 },
  signText: { color: '#a58bbb', fontFamily: mono, letterSpacing: 0.25, textAlign: 'right' },
  ready: { color: '#8eaaa7' },
  finale: { color: '#c09789' },
});
