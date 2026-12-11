// A table's edits as the desktop's `gentle_core::genui::table` makes them: `{op: "edit_cell", row, column, value}` and
// `{op: "select", rows}`. Sorting and filtering only change the view (`visibleRows`).

import { clone, formatNumber, isRecord, listNames, number, plural, records, same, str, truncate, type Editable, type Json } from './util';

export type TableChange =
  | { op: 'select'; rows: string[] }
  | { op: 'edit_cell'; row: string; column: string; value: unknown };

/** A cell's text is cut to this many characters. */
export const MAX_CELL = 500;

type Column = { key: string; label: string; type: string };
type Row = Json & { id: string; cells: Json };

export function columnsOf(spec: Json): Column[] {
  return (Array.isArray(spec.columns) ? spec.columns : []).flatMap((raw): Column[] => {
    const key = typeof raw === 'string' ? raw : isRecord(raw) ? str(raw.key) : undefined;
    if (!key) return [];
    const label = isRecord(raw) ? str(raw.label) || key : key;
    return [{ key, label, type: isRecord(raw) ? str(raw.type) ?? 'text' : 'text' }];
  });
}

function rowsOf(spec: Json): Row[] {
  return records(spec.rows).map((row, index) => ({
    ...row, id: str(row.id) || `row-${index + 1}`, cells: isRecord(row.cells) ? row.cells : {},
  }));
}

const selectable = (spec: Json) => spec.selectable !== false;
/** A table the agent lets the user edit; one filled from live data isn't. */
export const editable = (spec: Json) => spec.editable === true && spec.live == null;
const selectionOf = (spec: Json) => Array.isArray(spec.selection) ?
  spec.selection.filter((id): id is string => typeof id === 'string') : [];

/** `table::cell_text`: what a cell shows (numbers without ".0", yes/no, a link's text). */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (isRecord(value)) return str(value.text) ?? str(value.url) ?? '';
  return '';
}

const cell = (spec: Json, row: string, column: string): unknown =>
  rowsOf(spec).find(({ id }) => id === row)?.cells[column] ?? null;

/** A row's name for people: its first column's text, else its id. */
function rowLabel(spec: Json, id: string): string {
  const first = columnsOf(spec)[0];
  const text = first ? cellText(cell(spec, id, first.key)) : '';
  return text.trim() ? truncate(text, 40) : id;
}

/** A cell value as stored: text trimmed and cut, numbers and links kept; undefined for what a cell can't hold. */
function cleanCell(value: unknown): unknown {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') return truncate(value.trim(), MAX_CELL);
  if (isRecord(value) && typeof value.url === 'string') {
    const text = str(value.text)?.trim();
    return { ...(text && { text: truncate(text, MAX_CELL) }), url: truncate(value.url, MAX_CELL) };
  }
  return undefined;
}

export type Sort = { column: string; descending: boolean };

/** The agent's sort, where the view starts. */
export function specSort(spec: Json): Sort | undefined {
  const sort = spec.sort;
  if (!isRecord(sort) || !str(sort.column)) return undefined;
  return { column: sort.column as string, descending: sort.direction === 'desc' };
}

/** A header tap: ascending, descending, then the agent's order (`cycle_sort`). */
export function cycleSort(sort: Sort | undefined, column: string): Sort | undefined {
  if (sort?.column === column) return sort.descending ? undefined : { column, descending: true };
  return { column, descending: false };
}

/** A table as the view holds it (`specs.readTable`): typed columns, rows with their cells by column key. */
export type TableView = { columns: { key: string; type: string }[]; rows: { id: string; cells: Json }[] };

/**
 * `Table::visible_rows`: ids of the rows any of whose cells contains `filter` (ignoring case), in `sort` order (stable,
 * empty cells last; number columns by value, the rest as lowercase text).
 */
export function visibleRows(view: TableView, sort: Sort | undefined, filter: string): string[] {
  const needle = filter.trim().toLowerCase();
  const rows = view.rows.filter((row) => !needle ||
    Object.values(row.cells).some((value) => cellText(value).toLowerCase().includes(needle)));
  const column = sort && view.columns.find(({ key }) => key === sort.column);
  if (!sort || !column) return rows.map(({ id }) => id);
  const order = rows.map((row, index) => ({ row, index }));
  order.sort((a, b) => {
    const x = a.row.cells[column.key] ?? null;
    const y = b.row.cells[column.key] ?? null;
    if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0) || a.index - b.index;
    let result: number;
    const [m, n] = [number(x), number(y)];
    if (column.type === 'number' && m !== undefined && n !== undefined) result = m - n;
    else {
      const [p, q] = [cellText(x).toLowerCase(), cellText(y).toLowerCase()];
      result = p < q ? -1 : p > q ? 1 : 0;
    }
    return (sort.descending ? -result : result) || a.index - b.index;
  });
  return order.map(({ row }) => row.id);
}

export type CellText = { value: unknown } | { error: 'number'; label: string; text: string };

/** `Table::value_from_text`: the user's text as the value stored (empty clears; number columns need a number). */
export function valueFromText(spec: Json, column: string, text: string): CellText {
  const found = columnsOf(spec).find(({ key }) => key === column);
  const trimmed = text.trim();
  if (!trimmed) return { value: null };
  if (found?.type === 'number') {
    const n = number(trimmed);
    return n === undefined ? { error: 'number', label: found.label, text: trimmed } : { value: n };
  }
  return { value: truncate(trimmed, MAX_CELL) };
}

export const table: Editable<TableChange> = {
  /** Cell edits in row order, then the selection. */
  diff(old, next) {
    const changes: TableChange[] = [];
    const before = new Map(rowsOf(old).map((row) => [row.id, row]));
    for (const row of rowsOf(next)) {
      const was = before.get(row.id);
      if (!was) continue;
      for (const { key } of columnsOf(next)) {
        const value = row.cells[key] ?? null;
        if (!same(was.cells[key] ?? null, value)) changes.push({ op: 'edit_cell', row: row.id, column: key, value });
      }
    }
    const selection = selectionOf(next);
    if (!same(selectionOf(old), selection)) changes.push({ op: 'select', rows: selection });
    return changes;
  },

  apply(spec, change) {
    const next = clone(spec);
    const rows = rowsOf(next);
    if (change.op === 'select') {
      if (!selectable(spec)) return 'this table\'s rows can\'t be selected';
      const unknown = change.rows.find((id) => !rows.some((row) => row.id === id));
      if (unknown !== undefined) return `unknown row "${unknown}"`;
      next.selection = rows.filter((row) => change.rows.includes(row.id)).map(({ id }) => id);
      return next;
    }
    if (!editable(spec)) return 'this table is read-only';
    const column = columnsOf(spec).find(({ key }) => key === change.column);
    if (!column) return `unknown column "${change.column}"`;
    if (column.type === 'number' && change.value !== null && typeof change.value !== 'number') {
      return `"${change.column}" holds numbers`;
    }
    const value = cleanCell(change.value);
    if (value === undefined) return 'a cell holds text, a number or a link';
    const index = rows.findIndex((row) => row.id === change.row);
    if (index < 0) return `unknown row "${change.row}"`;
    const cells = { ...rows[index].cells };
    if (value === null) delete cells[change.column];
    else cells[change.column] = value;
    next.rows = rows.map((row, n) => n === index ? { ...row, cells } : row);
    return next;
  },

  describe(change, before, after) {
    if (change.op === 'select') {
      if (!change.rows.length) return 'cleared the selection';
      const names = change.rows.map((id) => rowLabel(after, id));
      return `selected ${plural(change.rows.length, 'row')}: ${listNames(names, 8)}`;
    }
    const label = columnsOf(after).find(({ key }) => key === change.column)?.label ?? change.column;
    const old = cellText(cell(before, change.row, change.column));
    const text = cellText(change.value);
    const name = rowLabel(before, change.row);
    if (!text) return `cleared ${label} of ${name} (was “${old}”)`;
    if (!old) return `set ${label} of ${name} to “${text}”`;
    return `changed ${label} of ${name} from “${old}” to “${text}”`;
  },
};

/** The selection with `row` toggled (`toggle_row`). */
export function toggledSelection(spec: Json, row: string): string[] {
  const selection = selectionOf(spec);
  return selection.includes(row) ? selection.filter((id) => id !== row) : [...selection, row];
}
