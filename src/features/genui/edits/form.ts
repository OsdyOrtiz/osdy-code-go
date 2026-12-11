// A form's one edit as the desktop's `gentle_core::genui::form` makes it: `{op: "submit", values}` with every answer,
// checked first (`Form::validate`); the form then shows read-only until the agent updates it.

import { clone, formatNumber, isRecord, list, number, same, str, truncate, type Editable, type Json } from './util';

export type FormChange = { op: 'submit'; values: Json };

const MAX_VALUE = 1000;
const MAX_TEXTAREA = 4000;

export type Field = {
  id: string; type: string; label: string; required: boolean; options: { value: string; label: string }[];
  min?: number; max?: number; minDate?: string; maxDate?: string; step?: number; default: unknown;
};

/** `form::is_date`: `YYYY-MM-DD` with a real month and day. */
export function isDate(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return false;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  return days !== undefined && d >= 1 && d <= days;
}

export function fieldsOf(spec: Json): Field[] {
  return list(spec.fields).flatMap((raw): Field[] => {
    if (!isRecord(raw) || !str(raw.id)) return [];
    const type = str(raw.type) ?? 'text';
    const options = list(raw.options).flatMap((option) => {
      const value = isRecord(option) ? option.value : option;
      if (typeof value !== 'string' && typeof value !== 'number') return [];
      const label = isRecord(option) && str(option.label) || String(value);
      return [{ value: String(value), label }];
    });
    const bound = (key: string) => type === 'date' ? undefined : number(raw[key]);
    const date = (key: string) => {
      const text = str(raw[key])?.trim();
      return text && isDate(text) ? text : undefined;
    };
    const step = number(raw.step);
    return [{
      id: raw.id as string, type, label: str(raw.label) || (raw.id as string), required: raw.required === true, options,
      min: bound('min') ?? (type === 'slider' ? 0 : undefined), max: bound('max') ?? (type === 'slider' ? 100 : undefined),
      minDate: date('min'), maxDate: date('max'), ...(step !== undefined && step > 0 && { step }),
      default: raw.default ?? null,
    }];
  });
}

/** `Field::empty_value`: what an untouched field holds (its default, unchecked, nothing chosen, a slider at its minimum). */
export function emptyValue(field: Field): unknown {
  if (field.default !== null) return field.default;
  switch (field.type) {
    case 'checkbox': return false;
    case 'multiselect': return [];
    case 'slider': return field.min ?? 0;
    default: return null;
  }
}

/** The values a form starts with: its answers (or prefill), else each field's default or empty value. */
export function startValues(spec: Json): Json {
  const values = isRecord(spec.values) ? spec.values : {};
  return Object.fromEntries(fieldsOf(spec).map((field) => [field.id, field.id in values ? values[field.id] : emptyValue(field)]));
}

/** An answer that doesn't fit: the desktop's message template (`{label}`, `{value}`) and its parts. */
export type AnswerError = { field: string; template: string; label: string; value: string };

const isEmpty = (value: unknown) => value === null || value === undefined || value === false ||
  (Array.isArray(value) && !value.length) || (typeof value === 'string' && !value.trim());

/** `Field::coerce`: `value` in the field's shape, or why it doesn't fit (ignoring `required`). */
function coerce(field: Field, value: unknown): { value: unknown } | { error: AnswerError } {
  const fail = (template: string, shown = '') => ({ error: { field: field.id, template, label: field.label, value: shown } });
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) {
    return { value: field.type === 'checkbox' ? false : field.type === 'multiselect' ? [] : null };
  }
  const inOptions = (text: string) => field.options.some((option) => option.value === text);
  switch (field.type) {
    case 'number':
    case 'slider': {
      const n = number(value);
      if (n === undefined) return fail('{label} must be a number');
      if (field.min !== undefined && n < field.min) return fail('{label} must be at least {value}', formatNumber(field.min));
      if (field.max !== undefined && n > field.max) return fail('{label} must be at most {value}', formatNumber(field.max));
      return { value: n };
    }
    case 'checkbox':
      return typeof value === 'boolean' ? { value } : fail('{label} must be true or false');
    case 'select':
    case 'radio':
      if (typeof value !== 'string') return fail('{label} must be one of its options');
      return inOptions(value) ? { value } : fail('“{value}” is not an option of {label}', value);
    case 'multiselect': {
      if (!Array.isArray(value)) return fail('{label} must be a list of options');
      for (const item of value) {
        const text = typeof item === 'string' ? item : '';
        if (!inOptions(text)) return fail('“{value}” is not an option of {label}', text);
      }
      // Options order, so the answer doesn't depend on tap order.
      const chosen = field.options.filter((option) => value.includes(option.value)).map((option) => option.value);
      if (field.min !== undefined && chosen.length < field.min) return fail('{label}: choose at least {value}', String(field.min));
      if (field.max !== undefined && chosen.length > field.max) return fail('{label}: choose at most {value}', String(field.max));
      return { value: chosen };
    }
    case 'date': {
      const text = typeof value === 'string' ? value.trim() : '';
      if (!isDate(text)) return fail('{label} must be a date (YYYY-MM-DD)');
      if (field.minDate && text < field.minDate) return fail('{label} must be on or after {value}', field.minDate);
      if (field.maxDate && text > field.maxDate) return fail('{label} must be on or before {value}', field.maxDate);
      return { value: text };
    }
    default: {
      if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') return fail('{label} must be text');
      const text = String(value).trim();
      const length = Array.from(text).length;
      if (field.min !== undefined && length < field.min) return fail('{label} needs at least {value} characters', String(field.min));
      if (field.max !== undefined && length > field.max) return fail('{label} takes at most {value} characters', String(field.max));
      return { value: truncate(text, field.type === 'textarea' ? MAX_TEXTAREA : MAX_VALUE) };
    }
  }
}

/** `Form::validate`: every field's answer checked and coerced, or each failing field's error, in field order. */
export function validate(spec: Json, values: Json): { values: Json } | { errors: AnswerError[] } {
  const clean: Json = {};
  const errors: AnswerError[] = [];
  for (const field of fieldsOf(spec)) {
    const result = coerce(field, values[field.id] ?? null);
    if ('error' in result) errors.push(result.error);
    else if (field.required && isEmpty(result.value)) {
      errors.push({ field: field.id, template: field.type === 'checkbox' ? '{label} must be checked' : '{label} is required',
        label: field.label, value: '' });
    } else clean[field.id] = result.value;
  }
  return errors.length ? { errors } : { values: clean };
}

/** An answer error in `templates`' language (the desktop's `AnswerError::render`). */
export function renderError(error: AnswerError, templates: Record<string, string> = {}): string {
  return (templates[error.template] ?? error.template).replace('{value}', error.value).replace('{label}', error.label);
}

/** `Field::display`: a value for people (option labels, yes/no, numbers without ".0"). */
function display(field: Field, value: unknown): string {
  const label = (text: string) => field.options.find((option) => option.value === text)?.label ?? text;
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'string') return ['select', 'multiselect', 'radio'].includes(field.type) ? label(value) : value;
  if (Array.isArray(value)) {
    return value.length ? value.filter((item): item is string => typeof item === 'string').map(label).join(', ') : '—';
  }
  return JSON.stringify(value);
}

export const form: Editable<FormChange> = {
  diff(old, next) {
    const values = isRecord(next.values) ? next.values : {};
    return next.submitted === true && (old.submitted !== true || !same(old.values ?? {}, values)) ?
      [{ op: 'submit', values }] : [];
  },

  apply(spec, change) {
    const result = validate(spec, change.values);
    if ('errors' in result) return result.errors.map((error) => renderError(error)).join('; ');
    return { ...clone(spec), values: result.values, submitted: true };
  },

  describe(change, _before, after) {
    const answers = fieldsOf(after).map((field) =>
      `${field.label}: ${truncate(display(field, change.values[field.id] ?? null), 120)}`);
    return `submitted the form (${answers.join('; ')})`;
  },
};
