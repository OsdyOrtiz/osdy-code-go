import { useEffect, useState } from 'react';
import { Animated, Easing } from 'react-native';
import { colors, radii, themedStyles } from './theme';
import { useReducedMotion } from './useReducedMotion';

export function Spinner({ size = 12 }: { size?: number }) {
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    progress.setValue(0);
    if (reduced) return;
    const spin = Animated.loop(Animated.timing(progress, {
      toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    spin.start();
    return () => spin.stop();
  }, [progress, reduced]);

  return <Animated.View accessible={false} style={[styles.ring, {
    width: size, height: size, transform: [{ rotate: progress.interpolate({
      inputRange: [0, 1], outputRange: ['0deg', '360deg'],
    }) }],
  }]} />;
}

const styles = themedStyles(() => ({
  ring: {
    borderRadius: radii.pill, borderWidth: 2, borderColor: 'rgba(115, 155, 253, 0.30)',
    borderTopColor: colors.brand, flexShrink: 0,
  },
}));
