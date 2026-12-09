import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { colors } from './theme';

// Left edge, width, height and shade in the artboard's skyline coordinates.
const buildings = [
  [0, 46, 80, 0], [40, 38, 120, 1], [74, 60, 62, 0], [128, 30, 140, 2],
  [154, 72, 90, 0], [222, 40, 110, 1], [258, 64, 56, 0], [318, 34, 128, 2],
  [348, 80, 76, 0], [424, 44, 114, 1], [466, 70, 66, 0], [532, 36, 134, 2],
  [566, 90, 86, 0], [652, 42, 120, 1], [692, 74, 60, 0], [762, 40, 106, 2],
  [800, 90, 78, 0],
] as const;
const shades = ['#0b0820', '#0e0a26', '#100b2b'] as const;

export function Backdrop() {
  const scale = useWindowDimensions().width / 890;
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      pointerEvents="none" style={[StyleSheet.absoluteFill, styles.sky]}>
      <View style={styles.city}>
        {buildings.map(([left, width, height, shade]) => (
          <View key={left} style={[styles.building, {
            left: left * scale, width: width * scale, height, backgroundColor: shades[shade],
          }]}>
            {shade !== 0 && <>
              <View style={[styles.pixel, { left: '25%', top: 20, backgroundColor: colors.amber }]} />
              <View style={[styles.pixel, { left: '65%', top: 36, backgroundColor: colors.accent }]} />
              <View style={[styles.pixel, { left: '30%', top: 56, backgroundColor: colors.accent }]} />
            </>}
          </View>
        ))}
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
  city: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 150, opacity: 0.9 },
  building: { position: 'absolute', bottom: 0 },
  pixel: { position: 'absolute', width: 2, height: 2, opacity: 0.45 },
});
