import { memo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { alpha } from '../../../ui/palette';
import { colors, currentTheme, font, radii, spacing, themedStyles } from '../../../ui/theme';
import { Action, EditorFooter } from '../controls';
import { genuiCopy } from '../copy';
import { emptyValue, fieldsOf, renderError, startValues, validate, type AnswerError } from '../edits/form';
import { formatNumber, type Json } from '../edits/util';
import { chipFill, look } from '../look';
import { cellText, type FormField, type FormSpec } from '../specs';
import type { Editor } from '../useEditor';
import { Touch as Pressable } from '../../../ui/Touch';

type Answer = { value: unknown; onChange?: (value: unknown) => void; disabled: boolean };

/**
 * A form as on the desktop: with an `editor`, its fields are filled in here and Submit checks every answer
 * (`Form::validate`) and sends them as one `submit`; a submitted form shows read-only until the agent updates it.
 * Without one, the answers (or defaults) show in disabled controls.
 */
export function FormView({ spec, editor }: { spec: FormSpec; editor?: Editor }) {
  const t = genuiCopy();
  const [draft, setDraft] = useState<Json>(() => editor ? startValues(editor.spec) : {});
  const [errors, setErrors] = useState<AnswerError[]>([]);
  const locked = !editor || spec.submitted || editor.sending;
  const valueOf = (field: FormField) => {
    if (editor && !spec.submitted && field.id in draft) return draft[field.id];
    if (field.id in spec.values) return spec.values[field.id];
    const known = editor && fieldsOf(editor.spec).find(({ id }) => id === field.id);
    return known ? emptyValue(known) : field.default;
  };
  const change = (id: string) => (value: unknown) => {
    setDraft((current) => ({ ...current, [id]: value }));
    setErrors((current) => current.filter((error) => error.field !== id));
  };
  const submit = () => {
    if (!editor) return;
    const values = { ...startValues(editor.spec), ...draft };
    const checked = validate(editor.spec, values);
    if ('errors' in checked) {
      setErrors(checked.errors);
      return;
    }
    setErrors([]);
    editor.edit({ op: 'submit', values }, { now: true });
  };
  return (
    <View style={styles.form}>
      {!!spec.description && <Text style={look.body}>{spec.description}</Text>}
      {spec.fields.map((field) => <Field key={field.id} field={field} value={valueOf(field)} disabled={locked}
        onChange={editor ? change(field.id) : undefined}
        error={errors.find((error) => error.field === field.id)} />)}
      <View style={styles.footer}>
        {editor ?
          <Action testID="genui-submit" label={spec.submitLabel ?? t.submit} tone="primary" disabled={locked} onPress={submit} /> :
          <View testID="genui-submit" accessible accessibilityRole="button" accessibilityState={{ disabled: true }} style={styles.submit}>
            <Text style={styles.submitText}>{spec.submitLabel ?? t.submit}</Text>
          </View>}
        {spec.submitted && !editor?.pending && <Text style={[look.chip, { color: colors.ok, backgroundColor: chipFill(colors.ok) }]}>{t.submitted}</Text>}
      </View>
      {/* A failed submit keeps the answers pending: Edit answers (Discard) or Retry, as the desktop's form footer. */}
      {editor && <EditorFooter editor={editor} count={null} discardLabel={t.editAnswers} />}
    </View>
  );
}

const Field = memo(function Field({ field, value, disabled, onChange, error }: Answer & { field: FormField; error?: AnswerError }) {
  const t = genuiCopy();
  return (
    <View style={styles.field}>
      {field.type !== 'checkbox' &&
        <Text style={look.label}>{field.required ? `${field.label} *` : field.label}</Text>}
      <Control field={field} value={value} disabled={disabled} onChange={onChange} />
      {!!field.help && <Text style={look.faint}>{field.help}</Text>}
      {!!error && <Text testID={`genui-field-error-${field.id}`} style={[look.muted, { color: colors.danger }]}>
        {renderError(error, t.answerErrors)}</Text>}
    </View>
  );
});

function Control({ field, value, disabled, onChange }: Answer & { field: FormField }) {
  const t = genuiCopy();
  const set = disabled ? undefined : onChange;
  switch (field.type) {
    case 'select':
    case 'radio':
      return <View style={styles.choices}>{field.options.map((option) =>
        <Choice key={option.value} id={`genui-choice-${field.id}-${option.value}`} label={option.label} round
          on={cellText(value) === option.value} kind="selected" disabled={disabled}
          onPress={set && (() => set(option.value))} />)}</View>;
    case 'multiselect': {
      const chosen = Array.isArray(value) ? value.map(cellText) : [];
      return <View style={styles.choices}>{field.options.map((option) =>
        <Choice key={option.value} id={`genui-choice-${field.id}-${option.value}`} label={option.label}
          on={chosen.includes(option.value)} kind="checked" disabled={disabled}
          onPress={set && (() => set(chosen.includes(option.value) ? chosen.filter((v) => v !== option.value) : [...chosen, option.value]))} />)}
      </View>;
    }
    case 'checkbox':
      return <Choice id={`genui-choice-${field.id}`} label={field.required ? `${field.label} *` : field.label}
        on={value === true} kind="checked" disabled={disabled} onPress={set && (() => set(value !== true))} />;
    case 'slider': {
      const min = field.min ?? 0;
      const max = field.max ?? 100;
      const number = typeof value === 'number' ? value : Number(value) || min;
      const share = max > min ? Math.min(1, Math.max(0, (number - min) / (max - min))) : 0;
      const step = field.step ?? (max - min > 20 ? (max - min) / 20 : 1);
      const to = (next: number) => set?.(Math.min(max, Math.max(min, Math.round(next * 1e6) / 1e6)));
      return (
        <View style={look.row}>
          {set && <Action testID={`genui-less-${field.id}`} label="−" accessibilityLabel={t.less(field.label)}
            disabled={number <= min} onPress={() => to(number - step)} />}
          <View style={styles.track}><View style={[styles.fill, { width: `${share * 100}%` }]} /></View>
          {set && <Action testID={`genui-more-${field.id}`} label="+" accessibilityLabel={t.more(field.label)}
            disabled={number >= max} onPress={() => to(number + step)} />}
          <Text testID={`genui-value-${field.id}`} style={look.mono}>{formatNumber(number)}</Text>
        </View>
      );
    }
    default: {
      const shown = typeof value === 'number' ? formatNumber(value) : cellText(value);
      if (!set) {
        return (
          <View style={[styles.input, styles.inputReadOnly, field.type === 'textarea' && styles.area]}>
            <Text style={shown ? look.body : look.faint}>{shown || field.placeholder || t.emptyValue}</Text>
          </View>
        );
      }
      return <TextInput testID={`genui-input-${field.id}`} accessibilityLabel={field.label} value={shown}
        onChangeText={set} placeholder={field.placeholder ?? (field.type === 'date' ? t.datePlaceholder : undefined)}
        placeholderTextColor={colors.faint} multiline={field.type === 'textarea'}
        keyboardType={field.type === 'number' ? 'numeric' : field.type === 'date' ? 'numbers-and-punctuation' : 'default'}
        style={[styles.input, styles.inputText, field.type === 'textarea' && styles.area]}
        cursorColor={colors.accent} selectionColor={alpha(colors.accent, 0.4)}
        keyboardAppearance={currentTheme().light ? 'light' : 'dark'} />;
    }
  }
}

function Choice({ id, label, on, round = false, kind, disabled, onPress }: {
  id: string; label: string; on: boolean; round?: boolean; kind: 'selected' | 'checked'; disabled: boolean; onPress?: () => void;
}) {
  const box = <>
    <View style={[styles.box, round && styles.round, on && styles.boxOn]}>
      {on && <View style={[styles.dot, round && styles.round]} />}
    </View>
    <Text style={look.body}>{label}</Text>
  </>;
  if (!onPress) {
    return <View testID={id} accessible accessibilityRole={round ? 'radio' : 'checkbox'} accessibilityLabel={label}
      accessibilityState={{ [kind]: on, disabled: true }} style={styles.choice}>{box}</View>;
  }
  return <Pressable testID={id} accessibilityRole={round ? 'radio' : 'checkbox'} accessibilityLabel={label}
    accessibilityState={{ [kind]: on, disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.choice, styles.choiceTap, pressed && styles.pressed]}>{box}</Pressable>;
}

const styles = themedStyles(() => ({
  form: { gap: spacing.lg },
  field: { gap: spacing.xs },
  input: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: radii.well,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.well },
  inputReadOnly: { minHeight: 40, opacity: 0.85 },
  inputText: { color: colors.fg, ...font.regular, fontSize: 13 },
  area: { minHeight: 72, justifyContent: 'flex-start', paddingVertical: spacing.md, textAlignVertical: 'top' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg },
  choice: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 32 },
  choiceTap: { minHeight: 44 },
  pressed: { opacity: 0.7 },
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
