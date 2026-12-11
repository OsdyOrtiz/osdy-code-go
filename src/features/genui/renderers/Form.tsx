import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { alpha } from '../../../ui/palette';
import { colors, font, radii, spacing, themedStyles } from '../../../ui/theme';
import { genuiCopy } from '../copy';
import { chipFill, look } from '../look';
import { cellText, type FormField, type FormSpec } from '../specs';

/** A form shown with its answers (or defaults) in disabled controls: G3 makes it fillable. */
export function FormView({ spec }: { spec: FormSpec }) {
  const t = genuiCopy();
  return (
    <View style={styles.form}>
      {!!spec.description && <Text style={look.body}>{spec.description}</Text>}
      {spec.fields.map((field) => <Field key={field.id} field={field}
        value={field.id in spec.values ? spec.values[field.id] : field.default} />)}
      <View style={styles.footer}>
        <View testID="genui-submit" accessible accessibilityRole="button" accessibilityState={{ disabled: true }}
          style={styles.submit}>
          <Text style={styles.submitText}>{spec.submitLabel ?? t.submit}</Text>
        </View>
        {spec.submitted && <Text style={[look.chip, { color: colors.ok, backgroundColor: chipFill(colors.ok) }]}>{t.submitted}</Text>}
      </View>
    </View>
  );
}

const Field = memo(function Field({ field, value }: { field: FormField; value: unknown }) {
  return (
    <View style={styles.field}>
      {field.type !== 'checkbox' &&
        <Text style={look.label}>{field.required ? `${field.label} *` : field.label}</Text>}
      <Control field={field} value={value} />
      {!!field.help && <Text style={look.faint}>{field.help}</Text>}
    </View>
  );
});

function Control({ field, value }: { field: FormField; value: unknown }) {
  const t = genuiCopy();
  switch (field.type) {
    case 'select':
    case 'radio':
      return <View style={styles.choices}>{field.options.map((option) =>
        <Choice key={option.value} id={`genui-choice-${field.id}-${option.value}`} label={option.label} round
          on={cellText(value) === option.value} kind="selected" />)}</View>;
    case 'multiselect': {
      const chosen = new Set(Array.isArray(value) ? value.map(cellText) : []);
      return <View style={styles.choices}>{field.options.map((option) =>
        <Choice key={option.value} id={`genui-choice-${field.id}-${option.value}`} label={option.label}
          on={chosen.has(option.value)} kind="checked" />)}</View>;
    }
    case 'checkbox':
      return <Choice id={`genui-choice-${field.id}`} label={field.required ? `${field.label} *` : field.label}
        on={value === true} kind="checked" />;
    case 'slider': {
      const min = field.min ?? 0;
      const max = field.max ?? 100;
      const number = typeof value === 'number' ? value : min;
      const share = max > min ? Math.min(1, Math.max(0, (number - min) / (max - min))) : 0;
      return (
        <View style={look.row}>
          <View style={styles.track}><View style={[styles.fill, { width: `${share * 100}%` }]} /></View>
          <Text style={look.mono}>{String(number)}</Text>
        </View>
      );
    }
    default: {
      const shown = cellText(value);
      return (
        <View style={[styles.input, field.type === 'textarea' && styles.area]}>
          <Text style={shown ? look.body : look.faint}>{shown || field.placeholder || t.emptyValue}</Text>
        </View>
      );
    }
  }
}

function Choice({ id, label, on, round = false, kind }: {
  id: string; label: string; on: boolean; round?: boolean; kind: 'selected' | 'checked';
}) {
  return (
    <View testID={id} accessible accessibilityRole={round ? 'radio' : 'checkbox'} accessibilityLabel={label}
      accessibilityState={{ [kind]: on, disabled: true }} style={styles.choice}>
      <View style={[styles.box, round && styles.round, on && styles.boxOn]}>
        {on && <View style={[styles.dot, round && styles.round]} />}
      </View>
      <Text style={look.body}>{label}</Text>
    </View>
  );
}

const styles = themedStyles(() => ({
  form: { gap: spacing.lg },
  field: { gap: spacing.xs },
  input: { minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: radii.well,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.well, opacity: 0.85 },
  area: { minHeight: 72, justifyContent: 'flex-start', paddingVertical: spacing.md },
  choices: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg },
  choice: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 32 },
  box: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: colors.faint, alignItems: 'center',
    justifyContent: 'center' },
  round: { borderRadius: 9 },
  boxOn: { borderColor: colors.accent },
  dot: { width: 10, height: 10, borderRadius: 2, backgroundColor: colors.accent },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.raised, overflow: 'hidden' },
  fill: { height: 6, backgroundColor: alpha(colors.accent, 0.8) },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  submit: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xl, borderRadius: radii.well,
    backgroundColor: colors.raised, opacity: 0.6 },
  submitText: { color: colors.fg, ...font.semibold, fontSize: 13 },
}));
