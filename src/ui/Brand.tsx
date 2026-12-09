import { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, View, type ImageProps, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radii, typeSize } from './theme';
import { useReducedMotion } from './useReducedMotion';

export function Badge({ size = 30, onLoadEnd, onError }: { size?: number } & Pick<ImageProps, 'onLoadEnd' | 'onError'>) {
  return <Image accessible={false} source={require('../../assets/mascot.png')} onLoadEnd={onLoadEnd} onError={onError}
    style={[styles.badge, { width: size, height: size }]} resizeMode="contain" />;
}

const osdy = 'Osdy ';
const code = 'Code';

export function Wordmark({ style, visibleCharacters = Infinity, blinkCursor = true }: {
  style?: StyleProp<ViewStyle>;
  visibleCharacters?: number;
  blinkCursor?: boolean;
}) {
  const reduced = useReducedMotion();
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    opacity.setValue(1);
    if (reduced || !blinkCursor) return;
    const blink = Animated.loop(Animated.sequence([
      Animated.delay(640),
      Animated.timing(opacity, { toValue: 0.25, duration: 320, useNativeDriver: true, isInteraction: false }),
      Animated.delay(320),
      Animated.timing(opacity, { toValue: 1, duration: 320, useNativeDriver: true, isInteraction: false }),
    ]));
    blink.start();
    return () => blink.stop();
  }, [blinkCursor, opacity, reduced]);

  return (
    <View accessible accessibilityLabel="Osdy Code" style={[styles.wordmark, style]}>
      <Text style={[styles.text, styles.osdy]}>{osdy.slice(0, visibleCharacters)}</Text>
      <Text style={[styles.text, styles.code]}>{code.slice(0, Math.max(0, visibleCharacters - osdy.length))}</Text>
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
