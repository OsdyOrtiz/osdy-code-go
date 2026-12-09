import { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radii, typeSize } from './theme';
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
      <Text style={[styles.text, styles.osdy]}>Osdy </Text>
      <Text style={[styles.text, styles.code]}>Code</Text>
      <Animated.Text accessible={false} style={[styles.text, styles.cursor, { opacity }]}>_</Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: radii.pill, flexShrink: 0 },
  wordmark: { flexDirection: 'row', alignItems: 'baseline' },
  text: { fontWeight: '800', fontStyle: 'italic', fontSize: typeSize.title, letterSpacing: -0.3 },
  // Official wordmark: "Osdy" blue, "Code" lavender, amber cursor (osdy-code-wordmark.svg).
  osdy: { color: colors.wordmarkOsdy },
  code: { color: colors.accent },
  cursor: { color: colors.amber },
});
