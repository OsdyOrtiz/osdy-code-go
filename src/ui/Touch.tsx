import { Pressable, type PressableProps } from 'react-native';
import { feedback } from '../feedback';

/**
 * Runs the action, then gives a light tap (S1). After, so a switch that turns vibration off is already off and
 * does not vibrate. Disabled, the action is left as it was and nothing taps.
 */
export function tapping<E>(onPress: ((event: E) => unknown) | undefined, disabled?: boolean | null) {
  return onPress && !disabled ? (event: E) => {
    onPress(event);
    feedback('tap');
  } : onPress;
}

/** A Pressable whose press gives a light tap. */
export function Touch({ onPress, disabled, ...props }: PressableProps) {
  return <Pressable {...props} disabled={disabled} onPress={tapping(onPress, disabled)} />;
}
