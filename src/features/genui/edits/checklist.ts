// A checklist's edits as the desktop's `gentle_core::genui::checklist` makes them: `toggle`, `order {parent, items}`
// and, in a run plan, `status` (skip and back), `run {mode, item}` and `stop`, plus `run_mode` and `edit` when they
// come up. Run, Run next and Stop go to the agent at once.

import { clone, isRecord, list, listNames, str, truncate, type Editable, type Json } from './util';

export type Status = 'pending' | 'running' | 'done' | 'failed' | 'skipped';
export type RunMode = 'idle' | 'all' | 'step';

export type ChecklistChange =
  | { op: 'run_mode'; on: boolean }
  | { op: 'order'; parent: string | null; items: string[] }
  | { op: 'edit'; item: string; label?: string; note?: string | null }
  | { op: 'toggle'; item: string; done: boolean }
  | { op: 'status'; item: string; status: Status }
  | { op: 'run'; mode: 'all' | 'step'; item: string | null }
  | { op: 'stop' };

type Item = Json & { id: string; label: string; items?: Item[] };

const statuses: Status[] = ['pending', 'running', 'done', 'failed', 'skipped'];

/** `status` wins over `done`. */
export const statusOf = (item: Json): Status =>
  statuses.find((name) => name === item.status) ?? (item.done === true ? 'done' : 'pending');
/** Pending and done are implied by `done` alone (so not written out). */
const plain = (status: Status) => status === 'pending' || status === 'done';

function withStatus(item: Item, status: Status): Item {
  const next: Item = { ...item, done: status === 'done' };
  if (plain(status)) delete next.status;
  else next.status = status;
  return next;
}

/** `Run::parse`: `true` is idle; undefined when off. */
export function runOf(spec: Json): RunMode | undefined {
  if (spec.run === true) return 'idle';
  return (['idle', 'all', 'step'] as const).find((mode) => mode === spec.run);
}

const itemsOf = (value: unknown): Item[] => list(value).filter((item): item is Item =>
  isRecord(item) && typeof item.id === 'string' && typeof item.label === 'string');
const subItems = (item: Json): Item[] => itemsOf(item.items);

/** Every item in reading order with its parent's id (null at the top level). */
function flat(spec: Json): { parent: string | null; item: Item }[] {
  return itemsOf(spec.items).flatMap((top) =>
    [{ parent: null, item: top }, ...subItems(top).map((item) => ({ parent: top.id, item }))]);
}

const find = (spec: Json, id: string) => flat(spec).find(({ item }) => item.id === id);
/** Ids of `parent`'s list (null: the top level). */
export function idsOf(spec: Json, parent: string | null): string[] {
  const owner = parent === null ? spec : itemsOf(spec.items).find(({ id }) => id === parent);
  return owner ? itemsOf(owner.items).map(({ id }) => id) : [];
}

/** The steps of a run plan, in order: every item without sub-items. */
export const steps = (spec: Json): Item[] => flat(spec).map(({ item }) => item).filter((item) => !subItems(item).length);
/** The first pending step. */
export const nextStep = (spec: Json) => steps(spec).find((item) => statusOf(item) === 'pending');
export const running = (spec: Json) => flat(spec).map(({ item }) => item).find((item) => statusOf(item) === 'running');
export const stepNumber = (spec: Json, id: string) => steps(spec).findIndex((item) => item.id === id) + 1;

/** A copy of `spec` with `id`'s item replaced by `update(item)`. */
function mapItem(spec: Json, id: string, update: (item: Item) => Item): Json {
  const map = (items: Item[]): Item[] => items.map((item) => {
    if (item.id === id) return update(item);
    return Array.isArray(item.items) ? { ...item, items: map(subItems(item)) } : item;
  });
  const copy = clone(spec);
  return { ...copy, items: map(itemsOf(copy.items)) };
}

/** `Checklist::moved`: `parent`'s order with `id` put at `index` among the others. */
export function moved(spec: Json, id: string, parent: string | null, index: number): string[] {
  const ids = idsOf(spec, parent).filter((other) => other !== id);
  ids.splice(Math.min(index, ids.length), 0, id);
  return ids;
}

/** `Change::Order`: `parent`'s list is now `items` (taken from wherever they are), its others after them. */
function order(spec: Json, parent: string | null, wanted: string[]): Json | string {
  const missing = wanted.find((id) => !find(spec, id));
  if (missing !== undefined) return `unknown item "${missing}"`;
  if (parent !== null) {
    if (wanted.includes(parent)) return `"${parent}" can't go under itself`;
    if (!itemsOf(spec.items).some(({ id }) => id === parent)) return `"${parent}" is not a top-level item`;
    const nested = wanted.map((id) => find(spec, id)!.item).find((item) => subItems(item).length);
    if (nested) return `"${nested.label}" has sub-items, so it can't become one`;
  }
  const next = clone(spec);
  const taken = new Map<string, Item>();
  // Listed sub-items first, so a listed parent taken out doesn't carry one of them away.
  let tops = itemsOf(next.items).map((top) => {
    const kept = subItems(top).filter((sub) => {
      if (!wanted.includes(sub.id)) return true;
      taken.set(sub.id, sub);
      return false;
    });
    return Array.isArray(top.items) ? { ...top, items: kept } : top;
  });
  tops = tops.filter((top) => {
    if (!wanted.includes(top.id)) return true;
    taken.set(top.id, top);
    return false;
  });
  const listed = wanted.flatMap((id) => taken.has(id) ? [taken.get(id)!] : []);
  if (parent === null) next.items = [...listed, ...tops];
  else next.items = tops.map((top) => top.id === parent ? { ...top, items: [...listed, ...subItems(top)] } : top);
  return next;
}

const name = (id: string, before: Json, after: Json) => {
  const item = find(after, id)?.item ?? find(before, id)?.item;
  return item ? `“${truncate(item.label, 60)}”` : id;
};

export const checklist: Editable<ChecklistChange> = {
  /** Run mode on/off, orders (top level first), edits, toggles and statuses, then run or stop. */
  diff(old, next) {
    const changes: ChecklistChange[] = [];
    let sim = old;
    const [oldRun, newRun] = [runOf(old), runOf(next)];
    if (oldRun === undefined && newRun === 'idle') changes.push({ op: 'run_mode', on: true });
    if (oldRun !== undefined && newRun === undefined) changes.push({ op: 'run_mode', on: false });
    for (const change of changes) {
      const applied = checklist.apply(sim, change);
      if (typeof applied !== 'string') sim = applied;
    }
    // The step a run started: running now and not before.
    let started = flat(next).map(({ item }) => item).find((item) => statusOf(item) === 'running' &&
      (!find(old, item.id) || statusOf(find(old, item.id)!.item) !== 'running'))?.id;
    let run: ChecklistChange | undefined;
    if ((newRun === 'all' || newRun === 'step') && (oldRun !== newRun || started !== undefined)) {
      run = { op: 'run', mode: newRun, item: started ?? null };
    } else if (newRun === 'idle' && (oldRun === 'all' || oldRun === 'step')) run = { op: 'stop' };
    if (run?.op !== 'run') started = undefined;
    for (const parent of [null, ...itemsOf(next.items).map(({ id }) => id)]) {
      const wanted = idsOf(next, parent);
      const now = idsOf(sim, parent).filter((id) => find(next, id)?.parent === parent);
      if (now.join('\n') !== wanted.join('\n')) {
        const change: ChecklistChange = { op: 'order', parent, items: wanted };
        const applied = checklist.apply(sim, change);
        if (typeof applied !== 'string') sim = applied;
        changes.push(change);
      }
    }
    const toggles: ChecklistChange[] = [];
    for (const { item } of flat(next)) {
      const before = find(sim, item.id)?.item;
      if (!before) continue;
      const note = str(item.note) ?? null;
      const oldNote = str(before.note) ?? null;
      if (before.label !== item.label || oldNote !== note) {
        changes.push({ op: 'edit', item: item.id, ...(before.label !== item.label && { label: item.label }),
          ...(oldNote !== note && { note }) });
      }
      const [was, now] = [statusOf(before), statusOf(item)];
      if (was !== now) {
        if (plain(was) && plain(now)) toggles.push({ op: 'toggle', item: item.id, done: now === 'done' });
        else if (started !== item.id) toggles.push({ op: 'status', item: item.id, status: now });
      }
    }
    changes.push(...toggles);
    if (run) changes.push(run);
    return changes;
  },

  apply(spec, change) {
    const unknown = (id: string) => `unknown item "${id}"`;
    switch (change.op) {
      case 'toggle':
        return find(spec, change.item) ? mapItem(spec, change.item, (item) => withStatus(item, change.done ? 'done' : 'pending')) :
          unknown(change.item);
      case 'status':
        return find(spec, change.item) ? mapItem(spec, change.item, (item) => withStatus(item, change.status)) :
          unknown(change.item);
      case 'run_mode': {
        const run = runOf(spec);
        const next = clone(spec);
        if (!change.on) delete next.run;
        else next.run = run ?? 'idle';
        return next;
      }
      case 'run': {
        if (change.item !== null && !find(spec, change.item)) return unknown(change.item);
        const next = change.item === null ? clone(spec) : mapItem(spec, change.item, (item) => withStatus(item, 'running'));
        return { ...next, run: change.mode };
      }
      case 'stop':
        return runOf(spec) === undefined ? clone(spec) : { ...clone(spec), run: 'idle' };
      case 'edit': {
        if (!find(spec, change.item)) return unknown(change.item);
        if (change.label !== undefined && !change.label.trim()) return 'an item needs a label';
        return mapItem(spec, change.item, (item) => {
          const next: Item = { ...item, ...(change.label !== undefined && { label: truncate(change.label.trim(), 200) }) };
          if (change.note !== undefined) {
            const note = change.note?.trim();
            if (note) next.note = truncate(note, 1000);
            else delete next.note;
          }
          return next;
        });
      }
      case 'order':
        return order(spec, change.parent, change.items);
    }
  },

  describe(change, before, after) {
    const named = (id: string) => name(id, before, after);
    switch (change.op) {
      case 'toggle': return `${change.done ? 'checked' : 'unchecked'} ${named(change.item)}`;
      case 'edit': {
        const parts: string[] = [];
        if (change.label !== undefined) {
          parts.push(`renamed “${find(before, change.item)?.item.label ?? change.item}” to “${change.label}”`);
        }
        if (change.note !== undefined) {
          parts.push(`${change.note === null ? 'cleared' : 'updated'} the note on ${named(change.item)}`);
        }
        return parts.join(', ');
      }
      case 'order': {
        const movedNames = change.items.filter((id) => find(before, id)?.parent !== change.parent).map(named);
        const place = change.parent === null ? 'to the top level' : `under ${named(change.parent)}`;
        if (movedNames.length) return `moved ${listNames(movedNames, 5)} ${place}`;
        return change.parent === null ? 'reordered the list' : `reordered the items under ${named(change.parent)}`;
      }
      case 'status':
        if (change.status === 'skipped') return `skipped ${named(change.item)}`;
        if (change.status === 'pending') return `set ${named(change.item)} back to pending`;
        return `marked ${named(change.item)} as ${change.status}`;
      case 'run_mode': return `turned ${change.on ? 'on' : 'off'} Run plan`;
      case 'run': {
        if (change.item === null) return 'ran the plan';
        const step = `step ${stepNumber(after, change.item)} ${named(change.item)}`;
        return change.mode === 'step' ? `asked the agent to do ${step} next` : `ran the plan from ${step}`;
      }
      case 'stop': return 'stopped the plan';
    }
  },
};
