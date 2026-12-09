import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View, type ImageProps, type StyleProp, type ViewStyle } from 'react-native';
import { Badge as AnimatedBadge } from './brand/Badge';
import { colors, typeSize } from './theme';
import { useReducedMotion } from './useReducedMotion';

// Keep the image callback props for existing callers; bundled SVG has no image error event.
export function Badge({ size, onLoadEnd }: { size?: number } & Pick<ImageProps, 'onLoadEnd' | 'onError'>) {
  return <AnimatedBadge size={size} onLoadEnd={onLoadEnd} />;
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
  wordmark: { flexDirection: 'row', alignItems: 'baseline' },
  text: { fontWeight: '800', fontStyle: 'italic', fontSize: typeSize.title, letterSpacing: -0.3 },
  // Official wordmark: "Osdy" blue, "Code" lavender, amber cursor (osdy-code-wordmark.svg).
  osdy: { color: colors.wordmarkOsdy },
  code: { color: colors.accent },
  cursor: { color: colors.amber },
});
