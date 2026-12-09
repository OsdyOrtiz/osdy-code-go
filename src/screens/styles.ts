import { StyleSheet } from 'react-native';
import { colors, mono, radii, spacing, typeSize } from '../ui/theme';

const feedback = { backgroundColor: colors.well, fontSize: typeSize.body };

export const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: 'transparent' },
  content: { backgroundColor: colors.glass, padding: spacing.xxl, paddingBottom: 48, gap: spacing.xl },
  heading: { color: colors.fg, fontSize: typeSize.heading, fontWeight: 'bold' },
  title: { color: colors.fg, fontSize: typeSize.title, fontWeight: '600' },
  text: { color: colors.fg, fontSize: typeSize.body },
  notice: { ...feedback, color: colors.warn },
  row: { backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl, gap: spacing.md },
  header: { backgroundColor: colors.glass, paddingHorizontal: spacing.xxl, paddingVertical: spacing.lg, gap: spacing.md },
  dialogPanel: { marginHorizontal: spacing.xxl, maxHeight: '45%', flexGrow: 0 },
  input: {
    backgroundColor: colors.well, color: colors.fg, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.card, padding: spacing.lg, minHeight: 44, maxHeight: 112, fontSize: typeSize.body, textAlignVertical: 'top',
  },
  option: { backgroundColor: colors.raised, borderRadius: radii.well, minHeight: 44, justifyContent: 'center', padding: spacing.lg },
  stack: { gap: spacing.md },
  badges: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md },
  chip: { color: colors.onAccent, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radii.pill, overflow: 'hidden' },
  disclosure: { color: colors.accent, fontSize: typeSize.body, minHeight: 44, textAlignVertical: 'center', paddingVertical: spacing.lg },
  code: { color: colors.muted, fontFamily: mono, fontSize: typeSize.label },
  error: { ...feedback, color: colors.danger },
  camera: { aspectRatio: 1, overflow: 'hidden', borderRadius: radii.well, backgroundColor: colors.well },
});
