import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon, type IconName } from '../../ui/Icon';
import { Spinner } from '../../ui/Spinner';
import { Touch } from '../../ui/Touch';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { gitCopy } from './copy';

export function GitButton({ title, label, icon, onPress, disabled, tone, selected, sends }: {
  title: string; label?: string; icon?: IconName; onPress: () => void; disabled?: boolean;
  tone?: 'primary' | 'danger'; selected?: boolean;
  /** Sends a prompt, which has its own cue once the desktop accepts it, so the press adds no tap. */
  sends?: boolean;
}) {
  const tint = tone === 'danger' ? colors.danger : selected || tone === 'primary' ? colors.accent : colors.fg;
  const Press = sends ? Pressable : Touch;
  return <Press accessibilityRole={selected === undefined ? 'button' : 'tab'} accessibilityLabel={label ?? title}
    disabled={disabled} accessibilityState={{ disabled, selected }} onPress={onPress}
    style={({ pressed }) => [styles.button, (selected || tone === 'primary') && styles.activeButton,
      (pressed || disabled) && styles.dimmed]}>
    {icon && <Icon name={icon} color={tint} size={15} />}
    <Text style={[styles.buttonText, { color: tint }]}>{title}</Text>
  </Press>;
}

export function Card({ title, icon, children, warning }: { title: string; icon?: IconName; children: ReactNode; warning?: boolean }) {
  return <View style={[styles.card, warning && styles.warning]}>
    <View style={styles.line}>
      {icon && <Icon name={icon} color={warning ? colors.warn : colors.accent} size={16} />}
      <Text accessibilityRole="header" style={[styles.heading, styles.fill]}>{title}</Text>
    </View>
    {children}
  </View>;
}

export function Choice({ title, checked, onPress, disabled }: { title: string; checked: boolean; onPress: () => void; disabled?: boolean }) {
  return <Touch accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} accessibilityLabel={title}
    disabled={disabled} onPress={onPress} style={[styles.line, styles.touch]}>
    <View style={[styles.check, checked && styles.activeButton]}>{checked && <Icon name="check" size={14} color={colors.accent} />}</View>
    <Text style={styles.note}>{title}</Text>
  </Touch>;
}

export function Field({ label, value, onChange, multiline, disabled, maxLength = 512 }: {
  label: string; value: string; onChange: (text: string) => void; multiline?: boolean; disabled?: boolean; maxLength?: number;
}) {
  return <View style={styles.stack}>
    <Text style={styles.note}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} editable={!disabled} multiline={multiline}
      autoCapitalize="none" autoCorrect={false} maxLength={maxLength} style={[styles.input, multiline && styles.multiline]} />
  </View>;
}

export function ReadState({ pending, error, retry }: { pending: boolean; error?: string; retry: () => void }) {
  const t = gitCopy();
  if (pending) return <View style={styles.line}><Spinner size={14} /><Text accessibilityLiveRegion="polite" style={styles.note}>{t.loading}</Text></View>;
  if (!error) return null;
  return <View style={styles.stack}>
    <Text accessibilityLiveRegion="polite" style={styles.note}>{error === 'not_found' ? t.missing : t.readFailed}</Text>
    <GitButton title={t.retry} onPress={retry} />
  </View>;
}

export function ScrollChoices({ children }: { children: ReactNode }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist"
    keyboardShouldPersistTaps="handled" style={styles.strip} contentContainerStyle={styles.line}>{children}</ScrollView>;
}

export function Chip({ title, color = colors.muted }: { title: string; color?: string }) {
  return <Text style={[styles.chip, { color }]}>{title}</Text>;
}

export function Counts({ added, removed }: { added?: number; removed?: number }) {
  return <>{added !== undefined && <Chip title={`+${added}`} color={colors.ok} />}
    {removed !== undefined && <Chip title={`−${removed}`} color={colors.danger} />}</>;
}

export const styles = themedStyles(() => ({
  screen: { flex: 1, backgroundColor: colors.window, paddingHorizontal: spacing.lg, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  tile: { width: 40, height: 40, borderRadius: radii.card, backgroundColor: colors.well,
    borderWidth: 1, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.fg, ...font.extrabold, fontSize: typeSize.title },
  heading: { color: colors.fg, ...font.semibold, fontSize: typeSize.label },
  note: { color: colors.muted, ...font.regular, fontSize: typeSize.small, flexShrink: 1 },
  code: { color: colors.fg, ...font.mono, fontSize: typeSize.small },
  fill: { flex: 1, minWidth: 0 },
  strip: { flexGrow: 0 },
  stack: { gap: spacing.sm },
  body: { gap: spacing.md, paddingVertical: spacing.sm, flexGrow: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  wrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  card: { gap: spacing.sm, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder, borderRadius: radii.card, padding: spacing.md },
  warning: { borderColor: colors.warn },
  row: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingVertical: spacing.xs, gap: spacing.xs },
  touch: { minHeight: 44 },
  button: { minHeight: 44, minWidth: 44, paddingHorizontal: spacing.md, borderRadius: radii.pill,
    flexShrink: 1, gap: spacing.xs, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    backgroundColor: colors.well, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  activeButton: { borderColor: colors.accent, backgroundColor: colors.raised },
  dimmed: { opacity: 0.56 },
  buttonText: { flexShrink: 1, ...font.semibold, fontSize: typeSize.small },
  chip: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radii.pill,
    backgroundColor: colors.well, fontSize: typeSize.caption, ...font.monoBold },
  input: { minHeight: 46, borderRadius: radii.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    color: colors.fg, backgroundColor: colors.well, paddingHorizontal: spacing.md, fontSize: typeSize.label, ...font.regular },
  multiline: { minHeight: 86, paddingVertical: spacing.sm, textAlignVertical: 'top' },
  check: { width: 20, height: 20, borderWidth: 1, borderRadius: 5, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8,6,20,.7)', justifyContent: 'center', padding: spacing.lg, elevation: 10 },
  dialog: { width: '100%', maxWidth: 540, maxHeight: '85%', alignSelf: 'center', flexShrink: 1 },
  hidden: { display: 'none' },
}));
