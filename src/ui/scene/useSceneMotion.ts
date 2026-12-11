import { useEffect, useRef } from 'react';
import { Animated, AppState, Easing } from 'react-native';

const periods = [4600, 6800, 9200, 57000, 74000, 19000, 23000, 28000, 33000, 39000, 26000, 34000] as const;

type Progress = {
  interpolate(config: { inputRange: number[]; outputRange: number[]; extrapolate: 'clamp' }): Animated.AnimatedInterpolation<number>;
};

export function track(progress: Progress, inputRange: number[], outputRange: number[]) {
  return progress.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });
}

// Each sprite finishes its wrap fully offscreen. Offsetting the phase gives a
// composed frame at zero, rather than starting every sprite at the same edge.
export function shifted(progress: Animated.Value, phase: number) {
  return track(progress, [0, 1 - phase, 1 - phase, 1], [phase, 1, 0, phase]);
}

/** Loops every clock while the app is active; `speed` divides the periods (1 = the original pace). */
export function useSceneMotion(reduced: boolean, speed = 1) {
  const ref = useRef<Animated.Value[] | null>(null);
  const values = ref.current ?? (ref.current = periods.map(() => new Animated.Value(0)));

  useEffect(() => {
    if (reduced) {
      values.forEach((value) => value.setValue(0));
      return;
    }

    let loops: Animated.CompositeAnimation[] = [];
    const stop = () => {
      loops.forEach((loop) => loop.stop());
      loops = [];
    };
    const change = (state: typeof AppState.currentState) => {
      if (state !== 'active') {
        stop();
      } else if (!loops.length) {
        loops = values.map((value, index) => {
          value.setValue(0);
          return Animated.loop(Animated.timing(value, {
            toValue: 1, duration: Math.round(periods[index] / speed), easing: Easing.linear,
            useNativeDriver: true, isInteraction: false,
          }));
        });
        loops.forEach((loop) => loop.start());
      }
    };
    const subscription = AppState.addEventListener('change', change);
    change(AppState.currentState);
    return () => {
      subscription.remove();
      stop();
    };
  }, [reduced, speed, values]);

  return values;
}
