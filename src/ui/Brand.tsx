import { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, mono, radii, typeSize } from './theme';
import { useReducedMotion } from './useReducedMotion';

export function Badge({ size = 30 }: { size?: number }) {
  return <Image accessible={false} source={require('../../assets/mascot.png')}
    style={[styles.badge, { width: size, height: size }]} resizeMode="contain" />;
}

export function Wordmark({ style }: { style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    opacity.setValue(1);
    if (reduced) return;
    const blink = Animated.loop(Animated.sequence([
      Animated.delay(640),
      Animated.timing(opacity, { toValue: 0.25, duration: 320, useNativeDriver: true, isInteraction: false }),
      Animated.delay(320),
      Animated.timing(opacity, { toValue: 1, duration: 320, useNativeDriver: true, isInteraction: false }),
    ]));
    blink.start();
    return () => blink.stop();
  }, [opacity, reduced]);

  return (
    <View accessible accessibilityLabel="Osdy Code" style={[styles.wordmark, style]}>
      <Text style={styles.text}>Osdy Code</Text>
      <Animated.Text accessible={false} style={[styles.text, styles.cursor, { opacity }]}>_</Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: radii.well, flexShrink: 0 },
  wordmark: { flexDirection: 'row', alignItems: 'baseline' },
  text: { color: colors.fg, fontFamily: mono, fontWeight: 'bold', fontSize: typeSize.body },
  cursor: { color: colors.amber },
});
