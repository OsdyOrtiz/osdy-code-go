import { useWindowDimensions } from 'react-native';

/** `minWidth`: a stricter threshold, e.g. room for a docked panel beside the chat. */
export function useWideLayout(minWidth = 600) {
  return useWindowDimensions().width >= minWidth;
}
