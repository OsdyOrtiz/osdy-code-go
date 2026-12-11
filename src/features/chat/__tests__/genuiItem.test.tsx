import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError, type Connection } from '../../../connection';
import type { Item, Surface } from '../../../protocol';
import { setLanguage } from '../../../strings';
import { GenUiProvider } from '../../genui';
import { ChatItem } from '..';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return { StyleSheet, View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', TextInput: 'TextInput',
    Linking: { openURL: jest.fn() } };
});
jest.mock('expo-file-system', () => ({}));

const agentId = 'a1';
const request = jest.fn();
const connection = { request } as unknown as Connection;
const table: Surface = { id: 'opts', version: 2, kind: 'table', title: 'Opciones',
  spec: { columns: ['name'], rows: [{ id: 'r', cells: { name: 'Alfa' } }] } };

const gentleUi = (callId: string, ui: object | undefined, status = 'done', output = 'Shown') =>
  ({ kind: 'tool', callId, name: 'gentle_ui', args: '{"action":"show"}', status, output, ...(ui && { ui }) }) as Item;
const show = (callId: string, id = 'opts', status = 'done') => gentleUi(callId, { id, action: 'show' }, status);

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  request.mockReset();
  request.mockResolvedValue({ surfaces: [table] });
  root = createRoot();
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
});

/** Renders `item` as a row of a transcript holding `items` (default: just it). */
const render = (item: Item, items: Item[] = [item]) => act(async () => {
  root.render(
    <GenUiProvider agentId={agentId} connection={connection} generation={1} items={items}>
      <ChatItem item={item} />
    </GenUiProvider>,
  );
});
const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const texts = () => nodes('Text').filter((node) => node.children.every((child) => typeof child === 'string'))
  .map((node) => node.children.join(''));
const byTestId = (id: string) => root.container.queryAll((node) => node.props.testID === id);
/** A new chat: the next render opens it again (and fetches at once). */
const reopen = () => {
  act(() => root.unmount());
  root = createRoot();
};
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
};

test('a show call draws the surface\'s current snapshot inline as a card', async () => {
  await render(show('c1'));
  expect(request).toHaveBeenCalledWith('genui_surfaces', { agentId }, { generation: 1 });
  expect(byTestId('genui-card')).toHaveLength(1);
  expect(texts()).toEqual(expect.arrayContaining(['Opciones', 'Tabla', 'v2', 'Alfa']));
  expect(byTestId('tool-card')).toHaveLength(0);
});

test('earlier calls are quiet lines naming the surface; the card sits at its latest gentle_ui item', async () => {
  const items = [show('c1'), gentleUi('c2', { id: 'opts', action: 'update', version: 2 }),
    gentleUi('c3', { id: 'opts', action: 'close', version: 3 })];
  await render(items[0], items);
  expect(texts()).toEqual(['Mostró Opciones']);
  await render(items[1], items);
  expect(texts()).toEqual(['Actualizó Opciones']);
  expect(byTestId('genui-card')).toHaveLength(0);
  await render(items[2], items);
  expect(byTestId('genui-card')).toHaveLength(1);

  const updated = [show('c1'), gentleUi('c2', { id: 'opts', action: 'update', version: 2 })];
  await render(updated[1], updated);
  expect(byTestId('genui-card')).toHaveLength(1);
  // A failed update is not the surface's home: the card stays at the show, the failure keeps its generic step.
  const failed = [show('c1'), gentleUi('c2', { id: 'opts', action: 'update' }, 'failed', 'bad patch')];
  await render(failed[0], failed);
  expect(byTestId('genui-card')).toHaveLength(1);
  await render(failed[1], failed);
  expect(byTestId('tool-card')).toHaveLength(1);
  expect(texts()).toContain('bad patch');
});

test('user edits are quiet lines; an unknown surface is named by its id', async () => {
  const edit = { kind: 'message', text: 'Edited', type: 'gentle-ui.event', ui: { id: 'opts', version: 3 } } as Item;
  await render(edit, [show('c1'), edit]);
  expect(texts()).toEqual(['Editaste Opciones']);
  const ghost = gentleUi('c4', { id: 'ghost', action: 'update' });
  await render(ghost, [ghost, show('c9', 'ghost')]);
  expect(texts()).toEqual(['Actualizó ghost']);
});

test('a template the user inserted lives at its message until a call comes after it', async () => {
  const inserted = { kind: 'message', text: 'Inserted', type: 'gentle-ui.event', ui: { id: 'opts', version: 1, inserted: true } } as Item;
  await render(inserted);
  expect(byTestId('genui-card')).toHaveLength(1);
  const items = [inserted, gentleUi('c2', { id: 'opts', action: 'update', version: 2 })];
  await render(inserted, items);
  expect(texts()).toEqual(['Editaste Opciones']);
});

test('a running show has no surface yet: it is the generic running step, with no update line', async () => {
  await render(gentleUi('c1', undefined, 'running', ''));
  expect(texts()).toContain('Gentle ui');
  expect(texts()).not.toContain('Actualiza Osdy Code Desktop para ver esta superficie.');
  expect(byTestId('genui-card')).toHaveLength(0);
});

test('a show whose surface isn\'t in the list yet says it is loading, then keeps the generic step', async () => {
  const pending = deferred<unknown>();
  request.mockReturnValueOnce(pending.promise);
  await render(show('c1', 'new'));
  expect(texts()).toEqual(['Cargando superficie…']);
  await act(async () => pending.resolve({ surfaces: [] }));
  expect(texts()).toContain('Gentle ui');
});

test('a closed surface shows as closed; one too large for the frame says so', async () => {
  request.mockResolvedValue({ surfaces: [{ ...table, spec: null, closed: true }] });
  await render(show('c1'));
  expect(texts()).toEqual(expect.arrayContaining(['Opciones', 'Cerrada', 'Esta superficie se cerró.']));
  request.mockResolvedValue({ surfaces: [{ ...table, spec: null, truncated: true }] });
  reopen();
  await render(show('c2'));
  expect(texts()).toEqual(expect.arrayContaining(['Opciones', 'Demasiado grande para mostrarse aquí.']));
});

test('an old desktop keeps the generic tool step plus a line asking to update it', async () => {
  request.mockRejectedValue(new RemoteError('unknown_method'));
  await render(gentleUi('c1', undefined));
  expect(texts()).toEqual(expect.arrayContaining(['Gentle ui', 'Actualiza Osdy Code Desktop para ver esta superficie.']));
  expect(byTestId('genui-card')).toHaveLength(0);
});

test('other tools and messages keep their usual rows', async () => {
  await render({ kind: 'message', text: 'plain **output**' } as Item);
  expect(texts()).toContain('output');
  // A gentle-ui.event message without a surface keeps its usual extension card.
  await render({ kind: 'message', text: 'docs please', type: 'gentle-ui.event' } as Item);
  expect(texts()).toEqual(['gentle-ui.event']);
  await render({ kind: 'tool', callId: 'x', name: 'read', args: '{"path":"a.ts"}', status: 'done', output: 'x' } as Item);
  expect(texts()).toEqual(expect.arrayContaining(['Leer', 'a.ts']));
  expect(texts()).not.toContain('Actualiza Osdy Code Desktop para ver esta superficie.');
});

test('English copy', async () => {
  setLanguage('en');
  const update = gentleUi('c2', { id: 'opts', action: 'update', version: 2 });
  await render(update, [update, show('c3')]);
  expect(texts()).toEqual(['Updated Opciones']);
  const edit = { kind: 'message', text: 'Edited', type: 'gentle-ui.event', ui: { id: 'opts', version: 3 } } as Item;
  await render(edit, [show('c3'), edit]);
  expect(texts()).toEqual(['You edited Opciones']);
  request.mockResolvedValue({ surfaces: [{ ...table, spec: null, truncated: true }] });
  reopen();
  await render(show('c3'));
  expect(texts()).toContain('Too large to show here.');
});
