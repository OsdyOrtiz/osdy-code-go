import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError, type Connection } from '../../../connection';
import type { Item, Surface } from '../../../protocol';
import { setLanguage } from '../../../strings';
import { GenUiProvider, SurfaceToolItem } from '..';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return { StyleSheet, View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', TextInput: 'TextInput' };
});
jest.mock('../mermaidScript', () => ({ mermaidScript: () => 'window.mermaid={};' }));

const agentId = 'a1';
const request = jest.fn();
const connection = { request } as unknown as Connection;
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};

/** The desktop: `genui_surfaces` answers `surfaces` (alone by id too); `genui_event` answers `event`. */
let surfaces: Surface[];
let event: (params: Record<string, unknown>) => Promise<unknown>;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  request.mockReset();
  request.mockImplementation((method: string, params: Record<string, unknown>) => {
    if (method === 'genui_surfaces') {
      return Promise.resolve({ surfaces: params.id ? surfaces.filter(({ id }) => id === params.id) : surfaces });
    }
    return event(params);
  });
  event = async (params) => ({ ok: true, current: { ...surfaces[0], version: (params.version as number) + 1, spec: params.spec } });
  root = createRoot();
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
});

let root: Root;
const call = (id: string, callId = 'c1', action = 'show') => ({ kind: 'tool', callId, name: 'gentle_ui', args: '{}',
  status: 'done', output: '', ui: { id, action } }) as Extract<Item, { kind: 'tool' }>;
const render = (surface: Surface) => {
  surfaces = [surface];
  const item = call(surface.id);
  return act(async () => {
    root.render(
      <GenUiProvider agentId={agentId} connection={connection} generation={1} items={[item]}>
        <SurfaceToolItem item={item} generic={null} />
      </GenUiProvider>,
    );
  });
};
/** The agent updates the surface: an `update` call arrives and the card (now at it) refreshes after a quiet moment. */
const agentUpdate = async (surface: Surface) => {
  surfaces = [surface];
  const items = [call(surface.id), call(surface.id, 'c2', 'update')];
  jest.useFakeTimers();
  await act(async () => {
    root.render(
      <GenUiProvider agentId={agentId} connection={connection} generation={1} items={items}>
        <SurfaceToolItem item={items[1]} generic={null} />
      </GenUiProvider>,
    );
  });
  await act(async () => { jest.advanceTimersByTime(300); });
  jest.useRealTimers();
};
/** The chat opened again: a fresh fetch. */
const reopen = (surface: Surface) => {
  act(() => root.unmount());
  root = createRoot();
  return render(surface);
};
const byTestId = (id: string) => root.container.queryAll((node) => node.props.testID === id);
const one = (id: string) => {
  const found = byTestId(id);
  if (found.length !== 1) throw new Error(`${found.length} × ${id}`);
  return found[0];
};
const press = (id: string) => act(async () => { one(id).props.onPress(); });
const type = (id: string, text: string) => act(async () => { one(id).props.onChangeText(text); });
const texts = () => root.container.queryAll((node) => node.type === 'Text' &&
  node.children.every((child) => typeof child === 'string')).map((node) => node.children.join(''));
const events = () => request.mock.calls.filter(([method]) => method === 'genui_event');

const table: Surface = { id: 'opts', version: 2, kind: 'table', title: 'Opciones', spec: {
  columns: [{ key: 'name', label: 'Name', type: 'text', align: 'left' }, { key: 'n', label: 'N', type: 'number', align: 'right' }],
  rows: [{ id: 'a', cells: { name: 'Alfa', n: 2 } }, { id: 'b', cells: { name: 'Beta', n: 10 } }],
  selectable: true, editable: true, selection: [],
} };

describe('sending', () => {
  test('edits wait with their count; Send sends one genui_event, shown optimistically and locked until the outcome is adopted', async () => {
    await render(table);
    await press('genui-select-b');
    expect(texts()).toContain('1 cambio');
    expect(one('genui-select-b').props.accessibilityState).toEqual({ checked: true, disabled: false });
    expect(events()).toHaveLength(0);

    const answer = deferred<unknown>();
    event = () => answer.promise;
    await press('genui-send');
    expect(events()).toEqual([['genui_event', {
      agentId, id: 'opts', version: 2, changes: [{ op: 'select', rows: ['b'] }], summary: ['selected 1 row: Beta'],
      spec: { ...(table.spec as object), selection: ['b'] },
    }, { generation: 1 }]]);
    expect(texts()).toContain('Enviando…');
    expect(one('genui-select-b').props.accessibilityState).toEqual({ checked: true, disabled: true });
    await press('genui-select-a');
    expect(events()).toHaveLength(1);

    await act(async () => answer.resolve({ ok: true, current: { ...table, version: 3, spec: { ...(table.spec as object), selection: ['b'] } } }));
    expect(texts()).toEqual(expect.arrayContaining(['v3', 'Enviado al agente']));
    expect(texts()).not.toContain('1 cambio');
    expect(one('genui-select-b').props.accessibilityState).toEqual({ checked: true, disabled: false });
  });

  test('a refused event keeps its edits pending with the reason and Retry; the agent\'s newer version takes them through a rebase', async () => {
    await render(table);
    await press('genui-select-a');
    event = async () => {
      surfaces = [{ ...table, version: 4, spec: { ...(table.spec as object), selection: ['b'] } }];
      return { ok: false, error: 'The agent changed this table meanwhile (now v4); review your edits on it and send again.' };
    };
    await press('genui-send');
    expect(texts()).toContain('The agent changed this table meanwhile (now v4); review your edits on it and send again.');
    expect(request).toHaveBeenLastCalledWith('genui_surfaces', { agentId, id: 'opts' }, { generation: 1 });
    // The agent's v4 selected b; the pending select (the whole selection, as on the desktop) is replayed on it.
    expect(texts()).toEqual(expect.arrayContaining(['v4', '1 cambio', 'Reintentar', 'Descartar']));
    expect(one('genui-select-a').props.accessibilityState.checked).toBe(true);
    expect(one('genui-select-b').props.accessibilityState.checked).toBe(false);
    expect(byTestId('genui-send')).toHaveLength(0);

    event = async (params) => ({ ok: true, current: { ...table, version: 5, spec: params.spec } });
    await press('genui-retry');
    expect(events()[1][1]).toEqual({ agentId, id: 'opts', version: 4, changes: [{ op: 'select', rows: ['a'] }],
      summary: ['selected 1 row: Alfa'], spec: { ...(table.spec as object), selection: ['a'] } });
  });

  test.each([
    ['not_ready', 'El escritorio no respondió a tiempo; los cambios pueden llegar igual.'],
    ['unsupported', 'La extensión gentle-ui no está activa en este agente.'],
    ['unknown_method', 'Actualiza Osdy Code Desktop para editar esta superficie.'],
    ['disconnected', 'Sin conexión con el escritorio.'],
  ])('a desktop that answers %s keeps the edits pending with its line, Retry and Discard', async (code, line) => {
    await render(table);
    await press('genui-select-a');
    event = () => Promise.reject(new RemoteError(code));
    await press('genui-send');
    expect(texts()).toEqual(expect.arrayContaining([line, '1 cambio', 'Reintentar', 'Descartar']));
    expect(one('genui-select-a').props.accessibilityState).toEqual({ checked: true, disabled: false });
    await press('genui-discard');
    expect(one('genui-select-a').props.accessibilityState.checked).toBe(false);
    expect(texts()).not.toContain(line);
    expect(byTestId('genui-retry')).toHaveLength(0);
  });

  test('Retry sends the same edits again; a new edit clears the error and is sent with them', async () => {
    await render(table);
    await press('genui-select-b');
    await press('genui-cell-a-name');
    await type('genui-cell-input', 'Alpha');
    await press('genui-cell-save');
    event = () => Promise.reject(new RemoteError('not_ready'));
    await press('genui-send');
    const first = events()[0][1];
    event = () => Promise.reject(new RemoteError('not_ready'));
    await press('genui-retry');
    expect(events()).toHaveLength(2);
    expect(events()[1][1]).toEqual(first);
    expect(first).toMatchObject({ version: 2, changes: [{ op: 'edit_cell', row: 'a', column: 'name', value: 'Alpha' },
      { op: 'select', rows: ['b'] }] });
    await press('genui-select-a');
    expect(texts()).not.toContain('El escritorio no respondió a tiempo; los cambios pueden llegar igual.');
    expect(byTestId('genui-send')).toHaveLength(1);
  });

  test('a newer agent version rebases the pending edits on it', async () => {
    await render(table);
    await press('genui-cell-a-n');
    await type('genui-cell-input', '5');
    await press('genui-cell-save');
    await agentUpdate({ ...table, version: 3, spec: { ...(table.spec as object),
      rows: [{ id: 'a', cells: { name: 'Alfa', n: 2 } }, { id: 'b', cells: { name: 'Beta', n: 10 } }, { id: 'c', cells: { name: 'Gamma', n: 1 } }] } });
    expect(texts()).toEqual(expect.arrayContaining(['v3', 'Gamma', '5', '1 cambio']));
    await press('genui-send');
    expect(events()[0][1]).toMatchObject({ version: 3, changes: [{ op: 'edit_cell', row: 'a', column: 'n', value: 5 }],
      summary: ['changed N of Alfa from “2” to “5”'] });
    expect((events()[0][1] as { spec: { rows: unknown[] } }).spec.rows).toHaveLength(3);
  });

  test('Discard drops the edits; a refused edit says why', async () => {
    await render(table);
    await press('genui-cell-a-n');
    await type('genui-cell-input', 'many');
    await press('genui-cell-save');
    expect(texts()).toContain('N necesita un número, no «many»');
    await type('genui-cell-input', '7');
    await press('genui-cell-save');
    expect(texts()).toEqual(expect.arrayContaining(['7', '1 cambio']));
    await press('genui-discard');
    expect(texts()).not.toContain('7');
    expect(texts()).toContain('2');
  });
});

describe('table', () => {
  test('header taps sort the view, the filter keeps matching rows; neither is an edit', async () => {
    await render(table);
    const order = () => texts().filter((text) => text === 'Alfa' || text === 'Beta');
    await press('genui-sort-n');
    await press('genui-sort-n');
    expect(texts()).toContain('N ▼');
    expect(order()).toEqual(['Beta', 'Alfa']);
    await type('genui-filter', 'alf');
    expect(order()).toEqual(['Alfa']);
    await type('genui-filter', 'zz');
    expect(texts()).toContain('Ninguna fila coincide con el filtro.');
    expect(byTestId('genui-pending')).toHaveLength(0);
  });

  test('a cell edit is sent as edit_cell with its sentence; a read-only table has no cell edits', async () => {
    await render(table);
    await press('genui-cell-b-name');
    await type('genui-cell-input', 'Bravo');
    await press('genui-cell-save');
    await press('genui-send');
    expect(events()[0][1]).toMatchObject({ changes: [{ op: 'edit_cell', row: 'b', column: 'name', value: 'Bravo' }],
      summary: ['changed Name of Beta from “Beta” to “Bravo”'] });
    await reopen({ ...table, spec: { ...(table.spec as object), editable: false, selectable: false } });
    expect(byTestId('genui-cell-a-name')).toHaveLength(0);
    expect(byTestId('genui-select-a')).toHaveLength(0);
  });
});

describe('form', () => {
  const form: Surface = { id: 'ask', version: 1, kind: 'form', title: 'Datos', spec: {
    submitLabel: 'Enviar', values: {}, submitted: false, fields: [
      { id: 'name', type: 'text', label: 'Nombre', required: true },
      { id: 'size', type: 'select', label: 'Talla', options: [{ value: 's', label: 'S' }, { value: 'm', label: 'M' }] },
      { id: 'tags', type: 'multiselect', label: 'Tags', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
      { id: 'ok', type: 'checkbox', label: 'Acepto' },
      { id: 'level', type: 'slider', label: 'Nivel', min: 0, max: 10, step: 2 },
      { id: 'n', type: 'number', label: 'Cantidad' },
      { id: 'when', type: 'date', label: 'Fecha' },
      { id: 'notes', type: 'textarea', label: 'Notas' },
      { id: 'tone', type: 'radio', label: 'Tono', options: [{ value: 'warm', label: 'Cálido' }] },
    ],
  } };

  test('Submit checks the answers first and shows what is missing, sending nothing', async () => {
    await render(form);
    await type('genui-input-n', 'abc');
    await press('genui-submit');
    expect(texts()).toEqual(expect.arrayContaining(['Nombre es obligatorio', 'Cantidad debe ser un número']));
    expect(events()).toHaveLength(0);
    await type('genui-input-name', 'Ada');
    expect(texts()).not.toContain('Nombre es obligatorio');
  });

  test('every field type is filled in; Submit sends one submit and the form then shows submitted, until the agent reopens it', async () => {
    await render(form);
    await type('genui-input-name', 'Ada');
    await press('genui-choice-size-m');
    await press('genui-choice-tags-b');
    await press('genui-choice-tags-a');
    await press('genui-choice-ok');
    await press('genui-more-level');
    await press('genui-more-level');
    await press('genui-less-level');
    await type('genui-input-n', '3');
    await type('genui-input-when', '2026-05-01');
    await type('genui-input-notes', 'hola');
    await press('genui-choice-tone-warm');
    await press('genui-submit');
    const values = { name: 'Ada', size: 'm', tags: ['a', 'b'], ok: true, level: 2, n: 3, when: '2026-05-01', notes: 'hola', tone: 'warm' };
    expect(events()).toHaveLength(1);
    expect(events()[0][1]).toEqual({ agentId, id: 'ask', version: 1, changes: [{ op: 'submit', values }],
      summary: ['submitted the form (Nombre: Ada; Talla: M; Tags: A, B; Acepto: yes; Nivel: 2; Cantidad: 3; Fecha: 2026-05-01; Notas: hola; Tono: Cálido)'],
      spec: { ...(form.spec as object), values, submitted: true } });
    expect(texts()).toEqual(expect.arrayContaining(['Enviado', 'v2']));
    expect(one('genui-submit').props.accessibilityState).toEqual({ disabled: true });
    expect(byTestId('genui-input-name')).toHaveLength(0);

    // An agent update reopens it, with the answers kept.
    await agentUpdate({ ...form, version: 3, spec: { ...(form.spec as object), values } });
    expect(texts()).toContain('v3');
    expect(texts()).not.toContain('Enviado');
    expect(one('genui-submit').props.accessibilityState).toEqual({ disabled: false });
    expect(one('genui-input-name').props.value).toBe('Ada');
  });
});

describe('form failure', () => {
  test('a failed submit keeps the answers pending: Edit answers reopens them, Retry sends the submit again', async () => {
    await render({ id: 'ask', version: 1, kind: 'form', title: 'Datos', spec: { submitLabel: 'Enviar', values: {}, submitted: false,
      fields: [{ id: 'name', type: 'text', label: 'Nombre', required: true }] } });
    await type('genui-input-name', 'Ada');
    event = async () => ({ ok: false, error: 'This form is closed.' });
    await press('genui-submit');
    expect(texts()).toEqual(expect.arrayContaining(['This form is closed.', 'Editar respuestas', 'Reintentar']));
    expect(texts()).not.toContain('Enviado');
    expect(one('genui-submit').props.accessibilityState).toEqual({ disabled: true });
    event = async (params) => ({ ok: true, current: { ...surfaces[0], version: 2, spec: params.spec } });
    await press('genui-retry');
    expect(events()).toHaveLength(2);
    expect(events()[1][1]).toEqual(events()[0][1]);
    expect(texts()).toEqual(expect.arrayContaining(['Enviado', 'v2']));
  });

  test('Edit answers drops the failed submit and the form is editable again with its answers', async () => {
    await render({ id: 'ask', version: 1, kind: 'form', title: 'Datos', spec: { submitLabel: 'Enviar', values: {}, submitted: false,
      fields: [{ id: 'name', type: 'text', label: 'Nombre', required: true }] } });
    await type('genui-input-name', 'Ada');
    event = () => Promise.reject(new RemoteError('not_ready'));
    await press('genui-submit');
    await press('genui-discard');
    expect(one('genui-submit').props.accessibilityState).toEqual({ disabled: false });
    expect(one('genui-input-name').props.value).toBe('Ada');
  });
});

describe('checklist run plan', () => {
  const plan: Surface = { id: 'plan', version: 1, kind: 'checklist', title: 'Plan', spec: { run: 'idle', items: [
    { id: 'a', label: 'Preparar', done: true }, { id: 'b', label: 'Construir', done: false }, { id: 'c', label: 'Publicar', done: false },
  ] } };

  test('skips and reorders wait; Run next sends them at once with the run, and the agent\'s statuses show', async () => {
    await render(plan);
    expect(texts()).toEqual(expect.arrayContaining(['1/3', 'Siguiente: paso 2 · Construir']));
    await press('genui-pick-c');
    await press('genui-up-c');
    await press('genui-pick-b');
    await press('genui-skip-b');
    expect(texts()).toContain('2 cambios');
    await press('genui-run-next');
    expect(events()).toHaveLength(1);
    expect(events()[0][1]).toMatchObject({
      changes: [{ op: 'order', parent: null, items: ['a', 'c', 'b'] }, { op: 'status', item: 'b', status: 'skipped' },
        { op: 'run', mode: 'step', item: 'c' }],
      summary: ['reordered the list', 'skipped “Construir”', 'asked the agent to do step 2 “Publicar” next'],
    });
    // The agent reports the step running: the bar offers Stop.
    expect(texts()).toContain('Ejecutando el paso 2 · Publicar');
    expect(byTestId('genui-run-stop')).toHaveLength(1);
    await press('genui-run-stop');
    expect(events()[1][1]).toMatchObject({ changes: [{ op: 'stop' }], summary: ['stopped the plan'] });
  });

  test('with nothing pending Run is off; a toggle waits to be sent; the agent\'s statuses update the rows', async () => {
    await render({ ...plan, spec: { run: 'idle', items: [{ id: 'a', label: 'Preparar', done: true }] } });
    expect(texts()).toContain('Todos los pasos terminaron');
    expect(one('genui-run-all').props.accessibilityState.disabled).toBe(true);
    expect(one('genui-run-next').props.accessibilityState.disabled).toBe(true);
    await press('genui-toggle-a');
    expect(texts()).toContain('1 cambio');
    expect(events()).toHaveLength(0);

    await agentUpdate({ ...plan, version: 2, spec: { run: 'all', items: [{ id: 'a', label: 'Preparar', done: true },
      { id: 'b', label: 'Construir', done: false, status: 'running' }] } });
    expect(one('genui-item-b').props.accessibilityLabel).toBe('Construir · En curso');
    // The unsent toggle is replayed on the agent's version.
    expect(one('genui-item-a').props.accessibilityLabel).toBe('Preparar · Pendiente');
    expect(texts()).toContain('1 cambio');
  });
});

describe('kanban', () => {
  const board: Surface = { id: 'sprint', version: 1, kind: 'kanban', title: 'Sprint', spec: {
    columns: [{ id: 'todo', label: 'Por hacer' }, { id: 'doing', label: 'En curso', limit: 1 }, { id: 'agents', label: 'Agentes', starts: true }],
    cards: [{ id: 'login', title: 'Login', column: 'todo' }, { id: 'docs', title: 'Docs', column: 'todo' }, { id: 'api', title: 'API', column: 'doing' }],
  } };

  test('Move to… takes a card past a column\'s limit (flagged, as on the desktop); reorders wait to be sent', async () => {
    await render(board);
    await press('genui-card-login');
    await press('genui-move-login');
    await press('genui-move-login-doing');
    expect(one('genui-count-doing').children.join('')).toBe('2/1');
    await press('genui-card-api');
    await press('genui-down-api');
    await press('genui-send');
    expect(events()[0][1]).toMatchObject({ changes: [{ op: 'order', column: 'doing', cards: ['login', 'api'] }],
      summary: ['moved “Login” from Por hacer to En curso'] });
  });

  test('a card moved into a starts column goes to the agent at once with its dispatch', async () => {
    await render(board);
    await press('genui-card-docs');
    await press('genui-move-docs');
    await press('genui-move-docs-agents');
    expect(events()).toHaveLength(1);
    expect(events()[0][1]).toMatchObject({
      changes: [{ op: 'order', column: 'agents', cards: ['docs'] }, { op: 'dispatch', card: 'docs', column: 'agents' }],
      summary: ['moved “Docs” from Por hacer to Agentes', 'asked the agent to dispatch a subagent for “Docs” (Agentes)'],
    });
  });
});

describe('review', () => {
  const changes: Surface = { id: 'rev', version: 1, kind: 'review', title: 'Cambios', spec: { files: [
    { path: 'src/a.ts', status: 'modified', hunks: [
      { id: 'h1', oldStart: 1, newStart: 1, lines: [{ kind: 'add', text: 'x' }] },
      { id: 'h2', oldStart: 9, newStart: 9, lines: [{ kind: 'del', text: 'y' }] }] },
  ] } };

  test('accept, reject and comment per hunk; Send decisions sends one decide per hunk', async () => {
    await render(changes);
    await press('genui-accept-h1');
    await press('genui-accept-h1');
    await press('genui-accept-h1');
    await press('genui-reject-h2');
    await press('genui-comment-h2');
    await type('genui-comment-input-h2', 'Mantener y');
    await press('genui-comment-save-h2');
    expect(texts()).toEqual(expect.arrayContaining(['2 de 2 bloques decididos', 'Mantener y', 'Enviar decisiones']));
    await press('genui-send');
    expect(events()[0][1]).toMatchObject({
      changes: [{ op: 'decide', hunk: 'h1', decision: 'accepted' }, { op: 'decide', hunk: 'h2', decision: 'rejected', comment: 'Mantener y' }],
      summary: ['accepted hunk 1 of src/a.ts', 'rejected hunk 2 of src/a.ts, commenting “Mantener y”'],
    });
  });
});

test('English copy for the editing lines', async () => {
  setLanguage('en');
  await render(table);
  await press('genui-select-a');
  expect(texts()).toEqual(expect.arrayContaining(['1 change', 'Send to agent', 'Discard']));
  event = () => Promise.reject(new RemoteError('not_ready'));
  await press('genui-send');
  expect(texts()).toEqual(expect.arrayContaining(['The desktop didn\'t answer in time; the edits may still arrive.', 'Retry']));
});

test('a diagram in the chat shows its editor under the drawing', async () => {
  await render({ id: 'arch', version: 1, kind: 'diagram', title: 'Arquitectura', spec: {
    nodes: [{ id: 'api', label: 'API' }, { id: 'db', label: 'DB' }], edges: [],
  }, export: { mermaid: 'flowchart LR\n  api --> db' } });
  expect(byTestId('genui-diagram-edit')).toHaveLength(1);
});
