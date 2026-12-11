import { buildEvent, EDITABLE, pendingCount, rebase, type Json } from '../edits';
import { freshEdgeId, freshGroupId, normalize, readDiagram } from '../edits/diagram';

// The desktop's fixtures and expectations: osdy-code-desktop crates/core/src/genui/changes.rs tests.
const base: Json = {
  groups: [{ id: 'backend', label: 'Backend' }],
  nodes: [
    { id: 'api', label: 'API', group: 'backend', tech: 'Go', status: 'risk' },
    { id: 'db', label: 'Orders DB', kind: 'database', description: 'orders' },
    { id: 'queue', label: 'Queue', kind: 'queue' },
    { id: 'worker', label: 'Worker', x: 400, y: 100 },
  ],
  edges: [
    { from: 'api', to: 'db', label: 'reads' },
    { from: 'api', to: 'queue', style: 'async' },
    { from: 'queue', to: 'worker' },
    { from: 'worker', to: 'db' },
  ],
};

/** `spec` after `changes`, each applied as the editor applies an edit (a refusal fails the test). */
function edited(spec: Json, ...changes: Json[]): Json {
  return changes.reduce<Json>((state, change) => {
    const next = EDITABLE.diagram.apply(state, change);
    if (typeof next === 'string') throw new Error(next);
    return next;
  }, spec);
}

const normalized: Json = {
  direction: 'LR',
  groups: [{ id: 'backend', label: 'Backend' }],
  nodes: [
    { id: 'api', label: 'API', kind: 'service', group: 'backend', tech: 'Go', status: 'risk' },
    { id: 'db', label: 'Orders DB', kind: 'database', description: 'orders' },
    { id: 'queue', label: 'Queue', kind: 'queue' },
    { id: 'worker', label: 'Worker', kind: 'service', x: 400, y: 100 },
  ],
  edges: [
    { id: 'api->db', from: 'api', to: 'db', label: 'reads', style: 'sync' },
    { id: 'api->queue', from: 'api', to: 'queue', style: 'async' },
    { id: 'queue->worker', from: 'queue', to: 'worker', style: 'sync' },
    { id: 'worker->db', from: 'worker', to: 'db', style: 'sync' },
  ],
};

describe('diagram spec (gentle_core::genui::diagram)', () => {
  test('a spec is stored normalized as the desktop serializes it (Diagram::to_value)', () => {
    expect(normalize(base)).toEqual(normalized);
    expect(normalize({
      direction: 'tb',
      nodes: [{ id: 7, label: '  Seven  ', kind: 'Robot', status: 'nope', x: 10.5, y: -2.5, color: 'orange', icon: 'lambda',
        ref: 'src/./a/../b.rs:42-50' }, { id: 'b', x: 3 }],
      edges: [{ id: 'b->7', from: 'b', to: 7 }, { from: 'b', to: 7, style: 'DATA' }],
    })).toEqual({
      direction: 'TB', groups: [],
      nodes: [
        { id: '7', label: 'Seven', kind: 'service', x: 11, y: -3, ref: { path: 'src/b.rs', line: 42, endLine: 50 }, color: 'yellow',
          icon: 'square-function' },
        { id: 'b', label: 'b', kind: 'service' },
      ],
      edges: [
        { id: 'b->7', from: 'b', to: '7', style: 'sync' },
        { id: 'b->7#2', from: 'b', to: '7', style: 'data' },
      ],
    });
  });

  test('a spec with hard errors is not read', () => {
    expect(readDiagram({ nodes: [{ id: 'a', group: 'nope' }], edges: [{ from: 'a', to: 'ghost' }] })).toBeUndefined();
    expect(EDITABLE.diagram.apply({ nodes: {} }, { op: 'set_direction', direction: 'TB' })).toBe('"nodes" must be an array');
  });

  test('fresh ids skip the used ones', () => {
    const diagram = readDiagram(base)!;
    expect(freshGroupId(diagram, 'group')).toBe('group');
    expect(freshGroupId(readDiagram({ ...base, groups: [...(base.groups as Json[]), { id: 'group' }] })!, 'group')).toBe('group-2');
    expect(freshGroupId(diagram, 'Back End!')).toBe('back-end');
    expect(freshEdgeId(diagram, 'api', 'worker')).toBe('api->worker');
    expect(freshEdgeId(diagram, 'api', 'db')).toBe('api->db#2');
  });
});

describe('diagram changes (gentle_core::genui::changes)', () => {
  test('rename: one update_node with the new label', () => {
    const working = edited(base, { op: 'update_node', node: 'db', label: '  Orders  ' });
    expect(buildEvent('diagram', base, working)).toEqual({
      changes: [{ op: 'update_node', node: 'db', label: 'Orders' }],
      summary: ['renamed Orders DB to Orders'],
      spec: { ...normalized, nodes: (normalized.nodes as Json[]).map((node) => node.id === 'db' ? { ...node, label: 'Orders' } : node) },
    });
    expect(pendingCount('diagram', base, working)).toBe(1);
    // Back to its name: nothing pending.
    expect(pendingCount('diagram', base, edited(working, { op: 'update_node', node: 'db', label: 'Orders DB' }))).toBe(0);
  });

  test('description: updated and cleared', () => {
    const updated = edited(base, { op: 'update_node', node: 'db', description: 'all orders' });
    expect(buildEvent('diagram', base, updated)).toMatchObject({
      changes: [{ op: 'update_node', node: 'db', description: 'all orders' }], summary: ['updated Orders DB\'s description'],
    });
    const cleared = edited(base, { op: 'update_node', node: 'db', description: null });
    expect(buildEvent('diagram', base, cleared)).toMatchObject({
      changes: [{ op: 'update_node', node: 'db', description: null }], summary: ['cleared Orders DB\'s description'],
    });
  });

  test('connect: add_edge with its id, label and style', () => {
    const working = edited(base, { op: 'add_edge', edge: { id: 'api->worker', from: 'api', to: 'worker', label: 'spawns', style: 'data' } });
    const event = buildEvent('diagram', base, working);
    expect(event.changes).toEqual([{ op: 'add_edge', edge: { id: 'api->worker', from: 'api', to: 'worker', label: 'spawns', style: 'data' } }]);
    expect(event.summary).toEqual(['connected API → Worker (label: spawns)']);
    expect(event.spec.edges).toHaveLength(5);
    const plain = edited(base, { op: 'add_edge', edge: { id: 'db->queue', from: 'db', to: 'queue', style: 'sync' } });
    expect(buildEvent('diagram', base, plain).summary).toEqual(['connected Orders DB → Queue']);
  });

  test('edges: restyle, relabel and disconnect', () => {
    const working = edited(base,
      { op: 'update_edge', edge: 'api->queue', label: 'jobs' },
      { op: 'update_edge', edge: 'api->queue', style: 'sync' },
      { op: 'update_edge', edge: 'api->db', label: null },
      { op: 'remove_edge', edge: 'queue->worker' });
    expect(buildEvent('diagram', base, working)).toMatchObject({
      changes: [
        { op: 'remove_edge', edge: 'queue->worker' },
        { op: 'update_edge', edge: 'api->db', label: null },
        { op: 'update_edge', edge: 'api->queue', label: 'jobs', style: 'sync' },
      ],
      summary: ['disconnected Queue → Worker', 'removed the label of API → Orders DB',
        'relabeled API → Queue to “jobs”, made API → Queue sync'],
    });
  });

  test('a removed node takes its connections: one remove_node', () => {
    const working = edited(base, { op: 'remove_node', node: 'api' });
    expect(buildEvent('diagram', base, working)).toMatchObject({
      changes: [{ op: 'remove_node', node: 'api' }], summary: ['removed API (and its 2 connections)'],
    });
    expect((buildEvent('diagram', base, working).spec.edges as Json[]).map(({ id }) => id)).toEqual(['queue->worker', 'worker->db']);
    expect(buildEvent('diagram', base, edited(base, { op: 'remove_node', node: 'queue' })).summary)
      .toEqual(['removed Queue (and its 2 connections)']);
  });

  test('a retargeted edge is removed and added again', () => {
    const working = { ...normalized, edges: (normalized.edges as Json[]).map((edge) => edge.id === 'worker->db' ? { ...edge, to: 'api' } : edge) };
    expect(EDITABLE.diagram.diff(base, working).map(({ op }) => op)).toEqual(['remove_edge', 'add_edge']);
  });

  test('the desktop\'s sentences, with labels rather than ids (describes_changes_with_labels, without the move)', () => {
    const working = edited(base,
      { op: 'update_node', node: 'api', group: null },
      { op: 'update_node', node: 'db', label: 'Orders' },
      { op: 'update_node', node: 'queue', status: 'planned' },
      { op: 'update_edge', edge: 'api->queue', label: 'jobs', style: 'sync' },
      { op: 'remove_edge', edge: 'queue->worker' },
      { op: 'add_edge', edge: { id: 'api->worker', from: 'api', to: 'worker', label: 'spawns', style: 'sync' } });
    const event = buildEvent('diagram', base, working);
    expect(event.changes).toEqual([
      { op: 'remove_edge', edge: 'queue->worker' },
      { op: 'update_node', node: 'api', group: null },
      { op: 'update_node', node: 'db', label: 'Orders' },
      { op: 'update_node', node: 'queue', status: 'planned' },
      { op: 'add_edge', edge: { id: 'api->worker', from: 'api', to: 'worker', label: 'spawns', style: 'sync' } },
      { op: 'update_edge', edge: 'api->queue', label: 'jobs', style: 'sync' },
    ]);
    expect(event.summary).toEqual([
      'disconnected Queue → Worker',
      'took API out of Backend',
      'renamed Orders DB to Orders',
      'set Queue\'s status to planned',
      'connected API → Worker (label: spawns)',
      'relabeled API → Queue to “jobs”, made API → Queue sync',
    ]);
  });

  test('groups and direction (groups_and_direction_round_trip)', () => {
    const working = edited(base,
      { op: 'remove_group', group: 'backend' },
      { op: 'add_group', group: { id: 'data', label: 'Data', description: 'stores' } },
      { op: 'update_node', node: 'db', group: 'data', kind: 'storage', status: 'deprecated', tech: 'Postgres', description: null },
      { op: 'update_node', node: 'queue', group: 'data' },
      { op: 'set_direction', direction: 'TB' });
    const event = buildEvent('diagram', base, working);
    expect(event.changes).toEqual([
      { op: 'remove_group', group: 'backend' },
      { op: 'add_group', group: { id: 'data', label: 'Data', description: 'stores' } },
      { op: 'set_direction', direction: 'TB' },
      { op: 'update_node', node: 'db', kind: 'storage', group: 'data', description: null, tech: 'Postgres', status: 'deprecated' },
      { op: 'update_node', node: 'queue', group: 'data' },
    ]);
    expect(event.summary).toEqual([
      'removed the group Backend (its 1 node is now ungrouped)',
      'created the group Data',
      'laid the diagram out top to bottom',
      'changed Orders DB\'s kind to storage, set Orders DB\'s status to deprecated, cleared Orders DB\'s description, ' +
        'updated Orders DB\'s tech to Postgres, moved Orders DB into Data',
      'moved Queue into Data',
    ]);
    expect(event.spec).toMatchObject({ direction: 'TB', groups: [{ id: 'data', label: 'Data', description: 'stores' }] });

    const renamed = edited(working, { op: 'update_group', group: 'data', label: 'Storage', description: null });
    expect(buildEvent('diagram', working, renamed)).toMatchObject({
      changes: [{ op: 'update_group', group: 'data', label: 'Storage', description: null }],
      summary: ['renamed the group Data to Storage, cleared the description of Storage'],
    });
    expect(buildEvent('diagram', base, edited(base, { op: 'set_direction', direction: 'TB' }, { op: 'set_direction', direction: 'LR' })).changes)
      .toEqual([]);
  });

  test('a node into a new group: add_group then update_node', () => {
    const working = edited(base,
      { op: 'add_group', group: { id: 'group', label: 'Datos' } },
      { op: 'update_node', node: 'db', group: 'group' });
    expect(buildEvent('diagram', base, working)).toMatchObject({
      changes: [{ op: 'add_group', group: { id: 'group', label: 'Datos' } }, { op: 'update_node', node: 'db', group: 'group' }],
      summary: ['created the group Datos', 'moved Orders DB into Datos'],
    });
  });

  test('refused changes say why and leave the diagram as it was', () => {
    const apply = (change: Json) => EDITABLE.diagram.apply(base, change);
    expect(apply({ op: 'update_node', node: 'nope', label: 'x' })).toBe('unknown node "nope"');
    expect(apply({ op: 'update_node', node: 'api', label: 'New', group: 'frontend' })).toBe('node "api": group "frontend" is not in groups');
    expect(apply({ op: 'remove_node', node: 'nope' })).toBe('unknown node "nope"');
    expect(apply({ op: 'add_edge', edge: { id: 'x', from: 'api', to: 'ghost', style: 'sync' } })).toBe('edge "x": node "ghost" does not exist');
    expect(apply({ op: 'add_edge', edge: { id: 'api->db', from: 'api', to: 'db', style: 'sync' } })).toBe('edge "api->db" already exists');
    expect(apply({ op: 'update_edge', edge: 'nope' })).toBe('unknown edge "nope"');
    expect(apply({ op: 'remove_edge', edge: 'nope' })).toBe('unknown edge "nope"');
    expect(apply({ op: 'add_group', group: { id: 'backend', label: 'B' } })).toBe('group "backend" already exists');
    expect(apply({ op: 'remove_group', group: 'nope' })).toBe('unknown group "nope"');
    // An empty name keeps the id, as the desktop's clean().
    expect((edited(base, { op: 'update_group', group: 'backend', label: '  ' }).groups as Json[])[0].label).toBe('backend');
  });

  test('a newer version from the agent takes the unsent edits (rebase)', () => {
    const working = edited(base, { op: 'update_node', node: 'db', label: 'Orders' });
    const next = { ...base, nodes: [...(base.nodes as Json[]), { id: 'cache', label: 'Cache', kind: 'cache' }] };
    const rebased = rebase(EDITABLE.diagram, base, working, next);
    expect((rebased.nodes as Json[]).map(({ label }) => label)).toEqual(['API', 'Orders', 'Queue', 'Worker', 'Cache']);
    expect(buildEvent('diagram', next, rebased).summary).toEqual(['renamed Orders DB to Orders']);
  });
});
