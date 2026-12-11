// Helpers shared by the kinds' edits, as the desktop's `gentle_core::genui::{edits, diagram}` write them: the summary
// sentences the agent reads are in English there, so they are here.

export type Json = Record<string, unknown>;

export const isRecord = (value: unknown): value is Json =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
export const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
export const records = (value: unknown): Json[] => list(value).filter(isRecord);
export const str = (value: unknown): string | undefined => typeof value === 'string' ? value : undefined;

/** A deep copy of plain JSON. */
export const clone = <T,>(value: T): T => value === undefined ? value : JSON.parse(JSON.stringify(value)) as T;

/** Deep equality of plain JSON (key order ignored). */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, n) => same(item, b[n]));
  }
  if (!isRecord(a) || !isRecord(b)) return false;
  const keys = Object.keys(a).filter((key) => a[key] !== undefined);
  const other = Object.keys(b).filter((key) => b[key] !== undefined);
  return keys.length === other.length && keys.every((key) => same(a[key], b[key]));
}

/** `diagram::truncate`: at most `max` characters, the last one "…" when cut. */
export function truncate(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : `${chars.slice(0, Math.max(0, max - 1)).join('')}…`;
}

/** `edits::plural`: "1 row", "3 rows". */
export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** `edits::list_names`: "a", "a and b", "a, b and c", "a, b and 3 more". */
export function listNames(names: string[], max: number): string {
  const shown = names.slice(0, max);
  const more = Math.max(0, names.length - max);
  if (!shown.length) return '';
  if (more > 0) return `${shown.join(', ')} and ${more} more`;
  if (shown.length === 1) return shown[0];
  return `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}

/** `edits::format_number`: whole numbers without ".0", others with at most 4 decimals. */
export function formatNumber(n: number): string {
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n);
  return n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
}

const numeric = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/** `edits::number`: a finite number, or text that reads as one (thousands commas allowed). */
export function number(value: unknown): number | undefined {
  let n: number;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string') {
    const text = value.trim().replace(/,/g, '');
    if (!numeric.test(text)) return undefined;
    n = Number(text);
  } else return undefined;
  return Number.isFinite(n) ? n : undefined;
}

/** One kind's edits, as the desktop's `Editable`: changes are their wire JSON (`{op, …}`). */
export type Editable<C extends Json = Json> = {
  /** Changes turning `old` into `next`, in the desktop's apply order. */
  diff(old: Json, next: Json): C[];
  /** `spec` with `change` applied (a copy), or why it can't be. */
  apply(spec: Json, change: C): Json | string;
  /** One sentence for the agent about `change`. */
  describe(change: C, before: Json, after: Json): string;
};

/**
 * `Edits::summarize`: the changes from `base` to `working`, applied one by one on `base` to describe each (a change
 * that no longer applies is left out).
 */
export function summarize<C extends Json>(kind: Editable<C>, base: Json, working: Json): { changes: C[]; summary: string[] } {
  let state = base;
  const changes: C[] = [];
  const summary: string[] = [];
  for (const change of kind.diff(base, working)) {
    const next = kind.apply(state, change);
    if (typeof next === 'string') continue;
    changes.push(change);
    summary.push(kind.describe(change, state, next));
    state = next;
  }
  return { changes, summary };
}

/** `Edits::rebase`: the unsent edits from `base` to `working`, replayed on the agent's newer `next` (refused ones drop). */
export function rebase<C extends Json>(kind: Editable<C>, base: Json, working: Json, next: Json): Json {
  let state = next;
  for (const change of kind.diff(base, working)) {
    const applied = kind.apply(state, change);
    if (typeof applied !== 'string') state = applied;
  }
  return state;
}
