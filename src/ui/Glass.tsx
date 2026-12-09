import { StyleSheet, View, type ViewProps } from 'react-native';
import { colors, radii } from './theme';

export function Glass({ style, ...props }: ViewProps) {
  return <View {...props} style={[styles.pane, style]} />;
}

const styles = StyleSheet.create({
  pane: {
    backgroundColor: colors.glass,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    borderRadius: radii.pane,
  },
});
