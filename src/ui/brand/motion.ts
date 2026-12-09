import { Animated, Easing } from 'react-native';

export function timing(value: Animated.Value, toValue: number, duration: number, delay = 0, easing = Easing.linear) {
  return Animated.timing(value, { toValue, duration, delay, easing, useNativeDriver: true, isInteraction: false });
}
