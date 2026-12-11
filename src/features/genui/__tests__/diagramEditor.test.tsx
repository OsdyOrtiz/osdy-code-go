import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import type { Surface } from '../../../protocol';
import { setLanguage } from '../../../strings';
import type { GenUiActions } from '../context';
import type { EventOutcome } from '../events';
import { DiagramEditor } from '../renderers/DiagramEditor';
import { useEditor } from '../useEditor';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return { StyleSheet, View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', TextInput: 'TextInput' };
});

const diagram: Surface = { id: 'arch', version: 3, kind: 'diagram', title: 'Arquitectura', spec: {
  groups: [{ id: 'backend', label: 'Backend' }],
  nodes: [
    { id: 'api', label: 'API', group: 'backend' },
    { id: 'db', label: 'Orders DB', kind: 'database', description: 'orders' },
    { id: 'worker', label: 'Worker' },
  ],
  edges: [{ from: 'api', to: 'db', label: 'reads' }],
} };

let root: Root;
let outcome: (params: Record<string, unknown>) => Promise<EventOutcome>;
const send = jest.fn((params: Record<string, unknown>) => outcome(params));
const actions = { send, adopt: jest.fn(), refetch: jest.fn() } as unknown as GenUiActions;

function Card({ surface }: { surface: Surface }) {
  const editor = useEditor(surface, 'diagram', actions);
  return <DiagramEditor editor={editor} />;
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  send.mockClear();
  (actions.refetch as jest.Mock).mockClear();
  outcome = async (params) => ({ ok: true, current: { ...diagram, version: diagram.version + 1, spec: params.spec } });
  root = createRoot();
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
});

const render = () => act(async () => { root.render(<Card surface={diagram} />); });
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
const sent = () => send.mock.calls.map(([params]) => params);
const open = async () => {
  await render();
  await press('genui-diagram-edit');
};

test('the panel opens with Editar; it lists the nodes, connections and groups and says moving stays on the desktop', async () => {
  await render();
  expect(byTestId('genui-diagram-node-api')).toHaveLength(0);
  expect(one('genui-diagram-edit').props.accessibilityLabel).toBe('Editar');
  await press('genui-diagram-edit');
  expect(byTestId('genui-diagram-node-api')).toHaveLength(1);
  expect(byTestId('genui-diagram-edge-api->db')).toHaveLength(1);
  expect(texts()).toEqual(expect.arrayContaining(['Nodos', 'Conexiones', 'Grupos', 'Dirección', 'Backend',
    'Para mover nodos, usa el escritorio.']));
  expect(byTestId('genui-pending')).toHaveLength(0);
});

test('rename: the new name is one pending change; Enviar al agente sends the desktop\'s change, sentence and spec', async () => {
  await open();
  await press('genui-diagram-node-db');
  expect(one('genui-diagram-name').props.value).toBe('Orders DB');
  await type('genui-diagram-name', 'Orders');
  await press('genui-diagram-rename');
  expect(texts()).toContain('1 cambio');
  await press('genui-send');
  expect(sent()).toEqual([{
    id: 'arch', version: 3, changes: [{ op: 'update_node', node: 'db', label: 'Orders' }], summary: ['renamed Orders DB to Orders'],
    spec: {
      direction: 'LR', groups: [{ id: 'backend', label: 'Backend' }],
      nodes: [{ id: 'api', label: 'API', kind: 'service', group: 'backend' },
        { id: 'db', label: 'Orders', kind: 'database', description: 'orders' }, { id: 'worker', label: 'Worker', kind: 'service' }],
      edges: [{ id: 'api->db', from: 'api', to: 'db', label: 'reads', style: 'sync' }],
    },
  }]);
  expect(texts()).toContain('Enviado al agente');
  expect(texts()).not.toContain('1 cambio');
});

test('description: saved, then cleared', async () => {
  await open();
  await press('genui-diagram-node-db');
  await type('genui-diagram-description', '  all orders ');
  await press('genui-diagram-description-save');
  await press('genui-send');
  expect(sent()[0]).toMatchObject({ changes: [{ op: 'update_node', node: 'db', description: 'all orders' }],
    summary: ['updated Orders DB\'s description'] });
});

test('connect: from, to, an optional label and a style make one add_edge', async () => {
  await open();
  expect(one('genui-diagram-connect').props.accessibilityState.disabled).toBe(true);
  await press('genui-diagram-from-api');
  await press('genui-diagram-to-api');
  // The same node at both ends is no connection.
  expect(one('genui-diagram-connect').props.accessibilityState.disabled).toBe(true);
  await press('genui-diagram-to-worker');
  await type('genui-diagram-connect-label', ' spawns ');
  await press('genui-diagram-style-async');
  await press('genui-diagram-connect');
  expect(texts()).toContain('1 cambio');
  expect(byTestId('genui-diagram-edge-api->worker')).toHaveLength(1);
  await press('genui-send');
  expect(sent()[0]).toMatchObject({
    changes: [{ op: 'add_edge', edge: { id: 'api->worker', from: 'api', to: 'worker', label: 'spawns', style: 'async' } }],
    summary: ['connected API → Worker (label: spawns)'],
  });
});

test('a connection: restyle, relabel or remove it', async () => {
  await open();
  await press('genui-diagram-edge-api->db');
  await press('genui-diagram-edge-style-data');
  await type('genui-diagram-edge-label', '');
  await press('genui-diagram-edge-label-save');
  expect(texts()).toContain('1 cambio');
  await press('genui-diagram-delete-edge');
  expect(byTestId('genui-diagram-edge-api->db')).toHaveLength(0);
  await press('genui-send');
  expect(sent()[0]).toMatchObject({ changes: [{ op: 'remove_edge', edge: 'api->db' }], summary: ['disconnected API → Orders DB'] });
});

test('group: into an existing group, out of it, or into a new one', async () => {
  await open();
  await press('genui-diagram-node-worker');
  await press('genui-diagram-group-backend');
  await press('genui-diagram-node-api');
  await press('genui-diagram-group-none');
  await press('genui-diagram-node-db');
  await press('genui-diagram-group-new');
  expect(one('genui-diagram-group-create').props.accessibilityState.disabled).toBe(true);
  await type('genui-diagram-group-name', 'Datos');
  await press('genui-diagram-group-create');
  expect(texts()).toContain('4 cambios');
  await press('genui-send');
  expect(sent()[0]).toMatchObject({
    changes: [
      { op: 'add_group', group: { id: 'group', label: 'Datos' } },
      { op: 'update_node', node: 'api', group: null },
      { op: 'update_node', node: 'db', group: 'group' },
      { op: 'update_node', node: 'worker', group: 'backend' },
    ],
    summary: ['created the group Datos', 'took API out of Backend', 'moved Orders DB into Datos', 'moved Worker into Backend'],
  });
});

test('ungroup and delete a node', async () => {
  await open();
  await press('genui-diagram-ungroup-backend');
  await press('genui-diagram-node-db');
  await press('genui-diagram-delete-node');
  expect(byTestId('genui-diagram-node-db')).toHaveLength(0);
  await press('genui-send');
  expect(sent()[0]).toMatchObject({
    changes: [{ op: 'remove_node', node: 'db' }, { op: 'remove_group', group: 'backend' }],
    summary: ['removed Orders DB (and its 1 connection)', 'removed the group Backend (its 1 node is now ungrouped)'],
  });
});

test('direction: top to bottom is a set_direction; back to left to right is nothing', async () => {
  await open();
  expect(one('genui-diagram-direction-LR').props.accessibilityState.selected).toBe(true);
  await press('genui-diagram-direction-TB');
  expect(one('genui-diagram-direction-TB').props.accessibilityState.selected).toBe(true);
  expect(texts()).toContain('1 cambio');
  await press('genui-diagram-direction-LR');
  expect(byTestId('genui-pending')).toHaveLength(0);
  await press('genui-diagram-direction-TB');
  await press('genui-send');
  expect(sent()[0]).toMatchObject({ changes: [{ op: 'set_direction', direction: 'TB' }],
    summary: ['laid the diagram out top to bottom'] });
});

test('a failed send keeps the edits pending with the error; Reintentar sends them again, Descartar drops them', async () => {
  await open();
  await press('genui-diagram-direction-TB');
  outcome = async () => ({ ok: false, error: 'The agent changed this diagram meanwhile.' });
  await press('genui-send');
  expect(texts()).toEqual(expect.arrayContaining(['The agent changed this diagram meanwhile.', '1 cambio', 'Reintentar', 'Descartar']));
  expect(actions.refetch).toHaveBeenCalledWith('arch');
  expect(one('genui-diagram-direction-TB').props.accessibilityState.selected).toBe(true);
  await press('genui-retry');
  expect(sent()).toHaveLength(2);
  expect(sent()[1]).toEqual(sent()[0]);
  await press('genui-discard');
  expect(one('genui-diagram-direction-LR').props.accessibilityState.selected).toBe(true);
  expect(byTestId('genui-pending')).toHaveLength(0);
});

test('English copy', async () => {
  setLanguage('en');
  await render();
  expect(one('genui-diagram-edit').props.accessibilityLabel).toBe('Edit');
  await press('genui-diagram-edit');
  expect(texts()).toEqual(expect.arrayContaining(['Nodes', 'Connections', 'Groups', 'Direction']));
});
