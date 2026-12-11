import { StyleSheet } from 'react-native';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../ui/theme';

export const styles = themedStyles(() => {
  const feedback = { backgroundColor: colors.well, ...font.regular, fontSize: typeSize.body };
  return {
  app: { flex: 1, backgroundColor: 'transparent' },
  content: { backgroundColor: colors.glass, padding: spacing.xxl, paddingBottom: 48, gap: spacing.xl },
  heading: { color: colors.fg, fontSize: typeSize.heading, ...font.bold },
  /**
   * Text drawn straight on the animated backdrop: a dense shadow of the canvas color, a touch below the glyphs, keeps
   * it readable where the sakura or the city cross it (one shadow layer is all Android draws).
   */
  onBackdrop: { textShadowColor: colors.bg, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 10 },
  title: { color: colors.fg, fontSize: typeSize.title, ...font.semibold },
  text: { color: colors.fg, ...font.regular, fontSize: typeSize.body },
  notice: { ...feedback, color: colors.warn },
  row: { backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl, gap: spacing.md },
  header: { backgroundColor: colors.glass, paddingHorizontal: spacing.xxl, paddingVertical: spacing.lg, gap: spacing.md },
  dialogPanel: { marginHorizontal: spacing.xxl, maxHeight: '45%', flexGrow: 0 },
  input: {
    backgroundColor: colors.well, color: colors.fg, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.card, padding: spacing.lg, minHeight: 44, maxHeight: 112, ...font.regular, fontSize: typeSize.body, textAlignVertical: 'top',
  },
  option: { backgroundColor: colors.raised, borderRadius: radii.well, minHeight: 44, justifyContent: 'center', padding: spacing.lg },
  stack: { gap: spacing.md },
  badges: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md },
  chip: { color: colors.onAccent, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radii.pill, overflow: 'hidden' },
  disclosure: { color: colors.accent, ...font.regular, fontSize: typeSize.body, minHeight: 44, textAlignVertical: 'center', paddingVertical: spacing.lg },
  code: { color: colors.muted, ...font.mono, fontSize: typeSize.label },
  error: { ...feedback, color: colors.danger },
  camera: { aspectRatio: 1, overflow: 'hidden', borderRadius: radii.well, backgroundColor: colors.well },
  };
});
