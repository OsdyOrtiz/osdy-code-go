import { buildEvent, EDITABLE, type EditableKind, type Json } from '../edits';
import { checklist, moved } from '../edits/checklist';
import { renderError, validate } from '../edits/form';
import { dropped, kanban } from '../edits/kanban';
import { decided, review } from '../edits/review';
import { cycleSort, table, valueFromText, visibleRows } from '../edits/table';
import { listNames, summarize, truncate } from '../edits/util';
import { genuiCopy } from '../copy';

/** `spec` after `changes`, each applied as the card applies an edit (a refusal fails the test). */
function edited(kind: EditableKind, spec: Json, ...changes: Json[]): Json {
  return changes.reduce<Json>((state, change) => {
    const next = EDITABLE[kind].apply(state, change);
    if (typeof next === 'string') throw new Error(next);
    return next;
  }, spec);
}

describe('table (gentle_core::genui::table)', () => {
  const spec: Json = {
    columns: [{ key: 'name', label: 'Name', type: 'text', align: 'left' }, { key: 'n', label: 'Count', type: 'number', align: 'right' }],
    rows: [{ id: 'a', cells: { name: 'Alfa', n: 2 } }, { id: 'b', cells: { name: 'Beta', n: 10 } }, { id: 'c', cells: { name: 'gamma' } }],
    selectable: true, editable: true, selection: [],
  };

  test('selecting rows is one select change with every selected row, in table order', () => {
    const working = edited('table', spec, { op: 'select', rows: ['b'] }, { op: 'select', rows: ['b', 'a'] });
    expect(buildEvent('table', spec, working)).toEqual({
      changes: [{ op: 'select', rows: ['a', 'b'] }],
      summary: ['selected 2 rows: Alfa and Beta'],
      spec: { ...spec, selection: ['a', 'b'] },
    });
    const cleared = edited('table', { ...spec, selection: ['a'] }, { op: 'select', rows: [] });
    expect(buildEvent('table', { ...spec, selection: ['a'] }, cleared).summary).toEqual(['cleared the selection']);
  });

  test('cell edits come in row order before the selection, described with the old and new text', () => {
    const working = edited('table', spec,
      { op: 'select', rows: ['c'] },
      { op: 'edit_cell', row: 'b', column: 'n', value: 11 },
      { op: 'edit_cell', row: 'a', column: 'name', value: 'Alpha' },
      { op: 'edit_cell', row: 'c', column: 'n', value: 3 },
      { op: 'edit_cell', row: 'b', column: 'name', value: null });
    const event = buildEvent('table', spec, working);
    expect(event.changes).toEqual([
      { op: 'edit_cell', row: 'a', column: 'name', value: 'Alpha' },
      { op: 'edit_cell', row: 'b', column: 'name', value: null },
      { op: 'edit_cell', row: 'b', column: 'n', value: 11 },
      { op: 'edit_cell', row: 'c', column: 'n', value: 3 },
      { op: 'select', rows: ['c'] },
    ]);
    expect(event.summary).toEqual([
      'changed Name of Alfa from “Alfa” to “Alpha”',
      'cleared Name of Beta (was “Beta”)',
      'changed Count of b from “10” to “11”',
      'set Count of gamma to “3”',
      'selected 1 row: gamma',
    ]);
    expect((event.spec.rows as Json[])[1]).toEqual({ id: 'b', cells: { n: 11 } });
  });

  test('refusals: a read-only table, rows that can\'t be selected, text in a number column', () => {
    expect(table.apply({ ...spec, editable: false }, { op: 'edit_cell', row: 'a', column: 'name', value: 'x' })).toBe('this table is read-only');
    expect(table.apply({ ...spec, live: 'jobs' }, { op: 'edit_cell', row: 'a', column: 'name', value: 'x' })).toBe('this table is read-only');
    expect(table.apply({ ...spec, selectable: false }, { op: 'select', rows: ['a'] })).toBe('this table\'s rows can\'t be selected');
    expect(table.apply(spec, { op: 'edit_cell', row: 'a', column: 'n', value: 'x' })).toBe('"n" holds numbers');
    expect(valueFromText(spec, 'n', ' 1,200 ')).toEqual({ value: 1200 });
    expect(valueFromText(spec, 'n', 'lots')).toEqual({ error: 'number', label: 'Count', text: 'lots' });
    expect(valueFromText(spec, 'name', '  ')).toEqual({ value: null });
  });

  test('the view sorts (empty cells last, numbers by value) and filters any cell, without changes', () => {
    const view = { columns: [{ key: 'name', type: 'text' }, { key: 'n', type: 'number' }],
      rows: (spec.rows as { id: string; cells: Json }[]) };
    expect(visibleRows(view, { column: 'n', descending: false }, '')).toEqual(['a', 'b', 'c']);
    expect(visibleRows(view, { column: 'n', descending: true }, '')).toEqual(['b', 'a', 'c']);
    expect(visibleRows(view, { column: 'name', descending: true }, '')).toEqual(['c', 'b', 'a']);
    expect(visibleRows(view, undefined, 'ET')).toEqual(['b']);
    expect(cycleSort(undefined, 'n')).toEqual({ column: 'n', descending: false });
    expect(cycleSort({ column: 'n', descending: false }, 'n')).toEqual({ column: 'n', descending: true });
    expect(cycleSort({ column: 'n', descending: true }, 'n')).toBeUndefined();
  });
});

describe('form (gentle_core::genui::form)', () => {
  const spec: Json = {
    submitLabel: 'Submit', values: {}, submitted: false,
    fields: [
      { id: 'name', type: 'text', label: 'Name', required: true },
      { id: 'notes', type: 'textarea', label: 'Notes' },
      { id: 'age', type: 'number', label: 'Age', min: 18, max: 99 },
      { id: 'size', type: 'select', label: 'Size', options: [{ value: 's', label: 'Small' }, { value: 'm', label: 'Medium' }] },
      { id: 'tags', type: 'multiselect', label: 'Tags', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], max: 1 },
      { id: 'tone', type: 'radio', label: 'Tone', options: [{ value: 'warm', label: 'Warm' }] },
      { id: 'ok', type: 'checkbox', label: 'Terms', required: true },
      { id: 'level', type: 'slider', label: 'Level', min: 0, max: 10 },
      { id: 'when', type: 'date', label: 'When', min: '2026-01-01' },
    ],
  };
  const answers: Json = { name: ' Ada ', notes: '', age: '42', size: 'm', tags: ['b'], tone: 'warm', ok: true, level: 7,
    when: '2026-05-01' };

  test('validation reports each failing field in field order, as Form::validate (English and Spanish)', () => {
    const result = validate(spec, { name: '', age: '17', tags: ['a', 'b'], ok: false, when: '2026-02-30', size: 'xl' });
    if (!('errors' in result)) throw new Error('expected errors');
    expect(result.errors.map((error) => [error.field, renderError(error)])).toEqual([
      ['name', 'Name is required'],
      ['age', 'Age must be at least 18'],
      ['size', '“xl” is not an option of Size'],
      ['tags', 'Tags: choose at most 1'],
      ['ok', 'Terms must be checked'],
      ['when', 'When must be a date (YYYY-MM-DD)'],
    ]);
    expect(result.errors.map((error) => renderError(error, genuiCopy().answerErrors))).toEqual([
      'Name es obligatorio', 'Age debe ser como mínimo 18', 'Size no admite la opción «xl»', 'Tags: elige como máximo 1',
      'Marca Terms', 'When debe ser una fecha (YYYY-MM-DD)',
    ]);
    const early = validate(spec, { ...answers, when: '2025-12-31' });
    expect('errors' in early && early.errors.map((error) => renderError(error))).toEqual(['When must be on or after 2026-01-01']);
  });

  test('Submit is one submit change with every answer coerced, and the form submitted', () => {
    const working = edited('form', spec, { op: 'submit', values: answers });
    const values = { name: 'Ada', notes: null, age: 42, size: 'm', tags: ['b'], tone: 'warm', ok: true, level: 7, when: '2026-05-01' };
    expect(buildEvent('form', spec, working)).toEqual({
      changes: [{ op: 'submit', values }],
      summary: ['submitted the form (Name: Ada; Notes: —; Age: 42; Size: Medium; Tags: B; Tone: Warm; Terms: yes; Level: 7; When: 2026-05-01)'],
      spec: { ...spec, values, submitted: true },
    });
    expect(EDITABLE.form.apply(spec, { op: 'submit', values: {} })).toBe('Name is required; Terms must be checked');
  });
});

describe('checklist run plan (gentle_core::genui::checklist)', () => {
  const spec: Json = { run: 'idle', items: [
    { id: 'a', label: 'Prepare', done: true },
    { id: 'b', label: 'Build', done: false, items: [{ id: 'b1', label: 'Compile', done: false }, { id: 'b2', label: 'Link', done: false }] },
    { id: 'c', label: 'Ship', done: false },
  ] };

  test('a toggle is checked/unchecked, a skip a status, a reorder an order of that list', () => {
    const working = edited('checklist', spec,
      { op: 'toggle', item: 'a', done: false },
      { op: 'status', item: 'b1', status: 'skipped' },
      { op: 'order', parent: 'b', items: moved(spec, 'b2', 'b', 0) },
      { op: 'order', parent: null, items: ['c', 'a', 'b'] });
    expect(buildEvent('checklist', spec, working).changes).toEqual([
      { op: 'order', parent: null, items: ['c', 'a', 'b'] },
      { op: 'order', parent: 'b', items: ['b2', 'b1'] },
      { op: 'toggle', item: 'a', done: false },
      { op: 'status', item: 'b1', status: 'skipped' },
    ]);
    expect(buildEvent('checklist', spec, working).summary).toEqual([
      'reordered the list', 'reordered the items under “Build”', 'unchecked “Prepare”', 'skipped “Compile”',
    ]);
    const item = ((buildEvent('checklist', spec, working).spec.items as Json[])[2].items as Json[])[1];
    expect(item).toEqual({ id: 'b1', label: 'Compile', done: false, status: 'skipped' });
    const back = edited('checklist', working, { op: 'status', item: 'b1', status: 'pending' });
    expect(summarize(checklist, working, back).summary).toEqual(['set “Compile” back to pending']);
  });

  test('Run next marks the next pending step running and asks for it, after the skips made before', () => {
    const skipped = edited('checklist', spec, { op: 'status', item: 'b1', status: 'skipped' });
    const working = edited('checklist', skipped, { op: 'run', mode: 'step', item: 'b2' });
    expect(buildEvent('checklist', spec, working)).toEqual({
      changes: [{ op: 'status', item: 'b1', status: 'skipped' }, { op: 'run', mode: 'step', item: 'b2' }],
      summary: ['skipped “Compile”', 'asked the agent to do step 3 “Link” next'],
      spec: expect.objectContaining({ run: 'step' }),
    });
    const all = edited('checklist', spec, { op: 'run', mode: 'all', item: 'b1' });
    expect(buildEvent('checklist', spec, all).summary).toEqual(['ran the plan from step 2 “Compile”']);
    const stopped = edited('checklist', all, { op: 'stop' });
    expect(buildEvent('checklist', all, stopped)).toMatchObject({ changes: [{ op: 'stop' }], summary: ['stopped the plan'] });
  });
});

describe('kanban (gentle_core::genui::kanban)', () => {
  const spec: Json = {
    columns: [{ id: 'todo', label: 'To do' }, { id: 'doing', label: 'In progress', limit: 1 },
      { id: 'agents', label: 'Agents', starts: true }],
    cards: [{ id: 'login', title: 'Login', column: 'todo' }, { id: 'docs', title: 'Docs', column: 'todo' },
      { id: 'api', title: 'API', column: 'doing' }, { id: 'old', title: 'Old', column: 'agents', agentId: 's1' }],
  };

  test('a move is an order of the target column; a column past its limit takes it (flagged, as on the desktop)', () => {
    const working = edited('kanban', spec, { op: 'order', column: 'doing', cards: dropped(spec, 'login', 'doing', 1) });
    expect(buildEvent('kanban', spec, working)).toEqual({
      changes: [{ op: 'order', column: 'doing', cards: ['api', 'login'] }],
      summary: ['moved “Login” from To do to In progress'],
      spec: { ...spec, cards: [{ id: 'docs', title: 'Docs', column: 'todo' }, { id: 'api', title: 'API', column: 'doing' },
        { id: 'login', title: 'Login', column: 'doing' }, { id: 'old', title: 'Old', column: 'agents', agentId: 's1' }] },
    });
    const reordered = edited('kanban', spec, { op: 'order', column: 'todo', cards: dropped(spec, 'docs', 'todo', 0) });
    expect(summarize(kanban, spec, reordered)).toEqual({ changes: [{ op: 'order', column: 'todo', cards: ['docs', 'login'] }],
      summary: ['reordered To do'] });
  });

  test('a card dropped into a starts column adds a dispatch', () => {
    const withAgent: Json = { ...spec, cards: (spec.cards as Json[]).map((card) => card.id === 'docs' ?
      { ...card, agent: { name: 'writer' } } : card) };
    const working = edited('kanban', withAgent, { op: 'order', column: 'agents', cards: dropped(withAgent, 'docs', 'agents', 1) });
    expect(buildEvent('kanban', withAgent, working)).toMatchObject({
      changes: [{ op: 'order', column: 'agents', cards: ['old', 'docs'] },
        { op: 'dispatch', card: 'docs', column: 'agents', agent: { name: 'writer' } }],
      summary: ['moved “Docs” from To do to Agents', 'asked the agent to dispatch the writer subagent for “Docs” (Agents)'],
    });
    const plain = edited('kanban', spec, { op: 'order', column: 'agents', cards: ['login', 'old'] });
    expect(buildEvent('kanban', spec, plain).changes[1]).toEqual({ op: 'dispatch', card: 'login', column: 'agents' });
    expect(buildEvent('kanban', spec, plain).summary[1]).toBe('asked the agent to dispatch a subagent for “Login” (Agents)');
  });
});

describe('review (gentle_core::genui::review)', () => {
  const spec: Json = { files: [
    { path: 'src/a.ts', status: 'modified', hunks: [{ id: 'h1', oldStart: 1, newStart: 1, lines: [{ kind: 'add', text: 'x' }] }] },
    { path: 'b.ts', status: 'modified', hunks: [
      { id: 'h2', oldStart: 1, newStart: 1, lines: [], decision: 'accepted' },
      { id: 'h3', oldStart: 9, newStart: 9, lines: [], applied: true, decision: 'accepted' }] },
  ] };

  test('decisions and comments are one decide per changed hunk, in reading order', () => {
    const working = edited('review', spec,
      decided(spec, 'h2', 'rejected', 'Keep the old name'),
      decided(spec, 'h1', 'accepted'));
    expect(buildEvent('review', spec, working).changes).toEqual([
      { op: 'decide', hunk: 'h1', decision: 'accepted' },
      { op: 'decide', hunk: 'h2', decision: 'rejected', comment: 'Keep the old name' },
    ]);
    expect(buildEvent('review', spec, working).summary).toEqual([
      'accepted src/a.ts', 'rejected hunk 1 of b.ts, commenting “Keep the old name”',
    ]);
    const undecided = edited('review', spec, decided(spec, 'h2', null));
    expect(summarize(review, spec, undecided).summary).toEqual(['left hunk 1 of b.ts undecided']);
    const commented = edited('review', spec, decided(spec, 'h1', null, '  why?  '));
    expect(summarize(review, spec, commented)).toEqual({ changes: [{ op: 'decide', hunk: 'h1', decision: null, comment: 'why?' }],
      summary: ['commented on src/a.ts: “why?”'] });
    expect(review.apply(spec, decided(spec, 'h3', 'rejected'))).toBe('hunk 2 of b.ts is already applied');
  });
});

test('helpers match the desktop: names list and cut text', () => {
  expect(listNames(['a', 'b', 'c'], 5)).toBe('a, b and c');
  expect(listNames(['a', 'b', 'c'], 2)).toBe('a, b and 1 more');
  expect(truncate('abcdef', 4)).toBe('abc…');
});
