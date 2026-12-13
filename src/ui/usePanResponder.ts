import { useMemo } from 'react';
import { PanResponder, type PanResponderCallbacks } from 'react-native';

/** Preserve the active gesture until the slider's handlers change. */
export function usePanResponder(handlers: PanResponderCallbacks) {
  return useMemo(() => PanResponder.create(handlers), [handlers]);
}
