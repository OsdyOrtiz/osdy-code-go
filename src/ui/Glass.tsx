import { StyleSheet, View, type ViewProps } from 'react-native';
import { colors, radii, themedStyles } from './theme';

export function Glass({ style, ...props }: ViewProps) {
  return <View {...props} style={[styles.pane, style]} />;
}

const styles = themedStyles(() => ({
  pane: {
    backgroundColor: colors.glass,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    borderRadius: radii.pane,
  },
}));
