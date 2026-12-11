// Read-only views of each native kind's normalized spec (desktop `gentle_core::genui::<kind>`, docs/integrations.md
// "Native kinds" and "kind: review"). Tolerant: what can't be read is left out; a spec that isn't an object is none.

type Fields = Record<string, unknown>;

const isRecord = (value: unknown): value is Fields =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): string | undefined => typeof value === 'string' ? value : undefined;
const filled = (value: unknown): string | undefined => typeof value === 'string' && value ? value : undefined;
const finite = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

/** The desktop's slug for an item id made from its label. */
export const slug = (label: string) =>
  label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item';

// ---------------------------------------------------------------- Table

export type ColumnType = 'text' | 'number' | 'date' | 'status' | 'link';
export type Column = { key: string; label: string; type: ColumnType; align: 'left' | 'center' | 'right' };
export type TableRow = { id: string; cells: Fields };
export type TableSpec = {
  columns: Column[]; rows: TableRow[]; sort?: { column: string; descending: boolean }; selection: string[];
  /** The user may select rows (default) and, when the agent allows it and no live data fills it, edit cells. */
  selectable: boolean; editable: boolean;
};

const columnTypes: ColumnType[] = ['text', 'number', 'date', 'status', 'link'];

export function readTable(spec: unknown): TableSpec | undefined {
  if (!isRecord(spec) || !Array.isArray(spec.columns)) return undefined;
  const columns = spec.columns.flatMap((raw): Column[] => {
    const column = typeof raw === 'string' ? { key: raw } : raw;
    if (!isRecord(column) || !filled(column.key)) return [];
    const key = column.key as string;
    const type = columnTypes.find((name) => name === column.type) ?? 'text';
    const align = column.align === 'center' || column.align === 'right' ? column.align :
      column.align === 'left' ? 'left' : type === 'number' ? 'right' : 'left';
    return [{ key, label: filled(column.label) ?? key, type, align }];
  });
  const rows = list(spec.rows).flatMap((raw, index): TableRow[] => {
    if (!isRecord(raw)) return [];
    let cells: Fields = {};
    if (Array.isArray(raw.cells)) raw.cells.forEach((value, n) => { if (columns[n]) cells[columns[n].key] = value; });
    else if (isRecord(raw.cells)) cells = { ...raw.cells };
    // A row's own keys count as cells.
    for (const { key } of columns) if (!(key in cells) && key in raw && key !== 'id') cells[key] = raw[key];
    return [{ id: filled(raw.id) ?? `row-${index + 1}`, cells }];
  });
  const sort = isRecord(spec.sort) && filled(spec.sort.column) ?
    { column: spec.sort.column as string, descending: spec.sort.direction === 'desc' } : undefined;
  const selection = list(spec.selection).filter((id): id is string => typeof id === 'string');
  return { columns, rows, ...(sort && { sort }), selection, selectable: spec.selectable !== false,
    editable: spec.editable === true && spec.live == null };
}

/** What a cell shows: numbers as they are, a link's text, nothing for an empty cell. */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (isRecord(value)) return text(value.text) ?? text(value.url) ?? '';
  return JSON.stringify(value);
}

/** The rows in the spec's sort order: numbers by value, the rest as text; ties keep the table's order. */
export function sortedRows({ rows, columns, sort }: TableSpec): TableRow[] {
  if (!sort || !columns.some(({ key }) => key === sort.column)) return rows;
  const value = (row: TableRow) => row.cells[sort.column];
  const sign = sort.descending ? -1 : 1;
  return rows.map((row, index) => ({ row, index })).sort((a, b) => {
    const x = value(a.row);
    const y = value(b.row);
    const order = typeof x === 'number' && typeof y === 'number' ? x - y :
      cellText(x).localeCompare(cellText(y), undefined, { numeric: true });
    return order * sign || a.index - b.index;
  }).map(({ row }) => row);
}

export type Tone = 'success' | 'danger' | 'warning' | 'info' | 'muted';

/** A status cell's tone from the start of its words, as the desktop's `table::status_tone`. */
export function statusTone(value: string): Tone {
  const words = value.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  const has = (stems: string[]) => words.some((word) => stems.some((stem) => word.startsWith(stem)));
  if (has(['fail', 'error', 'block', 'broken', 'risk', 'critical', 'reject', 'down'])) return 'danger';
  if (has(['done', 'ok', 'pass', 'success', 'ready', 'complete', 'merged', 'live', 'approved', 'active', 'healthy'])) {
    return 'success';
  }
  if (has(['warn', 'pending', 'wait', 'review', 'slow', 'degraded', 'todo'])) return 'warning';
  if (has(['progress', 'running', 'doing', 'new', 'open', 'planned'])) return 'info';
  return 'muted';
}

// ---------------------------------------------------------------- Form

export type FieldType = 'text' | 'textarea' | 'number' | 'select' | 'multiselect' | 'checkbox' | 'radio' | 'slider' | 'date';
export type Choice = { value: string; label: string };
export type FormField = {
  id: string; type: FieldType; label: string; help?: string; placeholder?: string; required: boolean; options: Choice[];
  min?: number; max?: number; step?: number; default?: unknown;
};
export type FormSpec = { fields: FormField[]; description?: string; submitLabel?: string; values: Fields; submitted: boolean };

const fieldTypes: FieldType[] = ['text', 'textarea', 'number', 'select', 'multiselect', 'checkbox', 'radio', 'slider', 'date'];

export function readForm(spec: unknown): FormSpec | undefined {
  if (!isRecord(spec) || !Array.isArray(spec.fields)) return undefined;
  const fields = spec.fields.flatMap((raw): FormField[] => {
    if (!isRecord(raw) || !filled(raw.id)) return [];
    const options = list(raw.options).flatMap((option): Choice[] => {
      if (typeof option === 'string' || typeof option === 'number') return [{ value: String(option), label: String(option) }];
      if (!isRecord(option) || option.value === undefined) return [];
      const value = String(option.value);
      return [{ value, label: filled(option.label) ?? value }];
    });
    const id = raw.id as string;
    return [{
      id, type: fieldTypes.find((name) => name === raw.type) ?? 'text', label: filled(raw.label) ?? id,
      ...(filled(raw.help) && { help: raw.help as string }),
      ...(filled(raw.placeholder) && { placeholder: raw.placeholder as string }),
      required: raw.required === true, options,
      ...(finite(raw.min) !== undefined && { min: raw.min as number }),
      ...(finite(raw.max) !== undefined && { max: raw.max as number }),
      ...(finite(raw.step) !== undefined && (raw.step as number) > 0 && { step: raw.step as number }),
      ...(raw.default !== undefined && { default: raw.default }),
    }];
  });
  return {
    fields,
    ...(filled(spec.description) && { description: spec.description as string }),
    ...(filled(spec.submitLabel) && { submitLabel: spec.submitLabel as string }),
    values: isRecord(spec.values) ? spec.values : {},
    submitted: spec.submitted === true,
  };
}

// ---------------------------------------------------------------- Checklist

export type ItemStatus = 'pending' | 'running' | 'done' | 'failed' | 'skipped';
export type ChecklistItem = { id: string; label: string; status: ItemStatus; note?: string; items: ChecklistItem[] };
export type ChecklistSpec = { items: ChecklistItem[]; run: boolean };

const itemStatuses: ItemStatus[] = ['pending', 'running', 'done', 'failed', 'skipped'];

function readItems(value: unknown, depth: number): ChecklistItem[] {
  return list(value).flatMap((raw): ChecklistItem[] => {
    if (typeof raw === 'string') return [{ id: slug(raw), label: raw, status: 'pending', items: [] }];
    if (!isRecord(raw) || !filled(raw.label)) return [];
    const label = raw.label as string;
    // `status` wins over `done`.
    const status = itemStatuses.find((name) => name === raw.status) ?? (raw.done === true ? 'done' : 'pending');
    return [{
      id: filled(raw.id) ?? slug(label), label, status, ...(filled(raw.note) && { note: raw.note as string }),
      items: depth === 0 ? readItems(raw.items, 1) : [],
    }];
  });
}

export function readChecklist(spec: unknown): ChecklistSpec | undefined {
  if (!isRecord(spec) || !Array.isArray(spec.items)) return undefined;
  const run = spec.run === true || (typeof spec.run === 'string' && ['idle', 'all', 'step'].includes(spec.run));
  return { items: readItems(spec.items, 0), run };
}

// ---------------------------------------------------------------- Kanban

export type KanbanColumn = { id: string; label: string; limit?: number; starts?: boolean };
export type KanbanCard = { id: string; title: string; column: string; description?: string; tags: string[]; assignee?: string };
export type KanbanSpec = { columns: KanbanColumn[]; cards: KanbanCard[] };

export function readKanban(spec: unknown): KanbanSpec | undefined {
  if (!isRecord(spec) || !Array.isArray(spec.columns)) return undefined;
  const columns = spec.columns.flatMap((raw): KanbanColumn[] => {
    if (typeof raw === 'string') return [{ id: slug(raw), label: raw }];
    if (!isRecord(raw) || !(filled(raw.id) ?? filled(raw.label))) return [];
    const id = filled(raw.id) ?? slug(raw.label as string);
    const limit = finite(raw.limit);
    return [{ id, label: filled(raw.label) ?? id, ...(limit !== undefined && limit > 0 && { limit }),
      ...(raw.starts === true && { starts: true }) }];
  });
  const first = columns[0]?.id ?? '';
  const cards = list(spec.cards).flatMap((raw, index): KanbanCard[] => {
    if (!isRecord(raw) || !filled(raw.title)) return [];
    const column = columns.some(({ id }) => id === raw.column) ? raw.column as string : first;
    return [{
      id: filled(raw.id) ?? `card-${index + 1}`, title: raw.title as string, column,
      ...(filled(raw.description) && { description: raw.description as string }),
      tags: list(raw.tags).filter((tag): tag is string => typeof tag === 'string' && tag.length > 0),
      ...(filled(raw.assignee) && { assignee: raw.assignee as string }),
    }];
  });
  return { columns, cards };
}

// ---------------------------------------------------------------- Chart

export type ChartType = 'bar' | 'line' | 'area' | 'pie' | 'donut' | 'scatter';
export type ChartSeries = { name: string; values: number[]; points: [number, number][] };
export type ChartSpec = { type: ChartType; labels: string[]; series: ChartSeries[]; unit?: string };

const chartTypes: ChartType[] = ['bar', 'line', 'area', 'pie', 'donut', 'scatter'];

export function readChart(spec: unknown): ChartSpec | undefined {
  if (!isRecord(spec) || !Array.isArray(spec.series)) return undefined;
  const series = spec.series.flatMap((raw, index): ChartSeries[] => {
    if (!isRecord(raw)) return [];
    const values = list(raw.values).map((value) => finite(value) ?? 0);
    const points = list(raw.points).flatMap((point): [number, number][] => {
      if (Array.isArray(point) && finite(point[0]) !== undefined && finite(point[1]) !== undefined) {
        return [[point[0] as number, point[1] as number]];
      }
      if (isRecord(point) && finite(point.x) !== undefined && finite(point.y) !== undefined) {
        return [[point.x as number, point.y as number]];
      }
      return [];
    });
    return [{ name: filled(raw.name) ?? `${index + 1}`, values, points }];
  });
  const longest = Math.max(0, ...series.map(({ values }) => values.length));
  const given = list(spec.labels).map((label) => cellText(label));
  const labels = Array.from({ length: longest }, (_, n) => given[n] ?? String(n + 1));
  return {
    type: chartTypes.find((name) => name === spec.type) ?? 'bar', labels, series,
    ...(filled(spec.unit) && { unit: spec.unit as string }),
  };
}

// ---------------------------------------------------------------- Review

export type ReviewLine = { kind: 'context' | 'add' | 'del'; text: string };
export type ReviewHunk = {
  id: string; header?: string; oldStart: number; newStart: number; lines: ReviewLine[]; note?: string;
  decision?: 'accepted' | 'rejected'; comment?: string; applied: boolean;
};
export type ReviewFile = { path: string; status: 'added' | 'modified' | 'deleted' | 'renamed'; oldPath?: string; hunks: ReviewHunk[] };
export type ReviewSpec = { summary?: string; files: ReviewFile[] };

function readLine(raw: unknown): ReviewLine[] {
  if (typeof raw === 'string') {
    const sign = raw[0];
    const kind = sign === '+' ? 'add' : sign === '-' ? 'del' : 'context';
    return [{ kind, text: sign === '+' || sign === '-' || sign === ' ' ? raw.slice(1) : raw }];
  }
  if (!isRecord(raw)) return [];
  const kind = raw.kind === 'add' || raw.kind === 'del' ? raw.kind : 'context';
  return [{ kind, text: text(raw.text) ?? '' }];
}

export function readReview(spec: unknown): ReviewSpec | undefined {
  if (!isRecord(spec) || !Array.isArray(spec.files)) return undefined;
  let place = 0;
  const files = spec.files.flatMap((raw): ReviewFile[] => {
    if (!isRecord(raw) || !filled(raw.path)) return [];
    const status = raw.status === 'added' || raw.status === 'deleted' || raw.status === 'renamed' ? raw.status : 'modified';
    const hunks = list(raw.hunks).flatMap((hunk): ReviewHunk[] => {
      if (!isRecord(hunk)) return [];
      place += 1;
      const decision = hunk.decision === 'accepted' || hunk.decision === 'rejected' ? hunk.decision : undefined;
      return [{
        id: filled(hunk.id) ?? `h${place}`, ...(filled(hunk.header) && { header: hunk.header as string }),
        oldStart: finite(hunk.oldStart) ?? 0, newStart: finite(hunk.newStart) ?? 0,
        lines: list(hunk.lines).flatMap(readLine), ...(filled(hunk.note) && { note: hunk.note as string }),
        ...(decision && { decision }), ...(filled(hunk.comment) && { comment: hunk.comment as string }),
        applied: hunk.applied === true,
      }];
    });
    return [{ path: raw.path as string, status, ...(filled(raw.oldPath) && { oldPath: raw.oldPath as string }), hunks }];
  });
  return { ...(filled(spec.summary) && { summary: spec.summary as string }), files };
}
