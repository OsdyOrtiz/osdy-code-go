import { isInventory } from '../remoteEvents';

test('inventory accepts legacy and grouped v1 frames but rejects malformed group fields', () => {
  const workspace = { id: 'w', name: 'Repo', root: '/repo', tabs: [] };
  const group = { id: 'g', name: 'Team', collapsed: true, badge: { icon: 'folder' } };
  expect(isInventory({ workspaces: [workspace] })).toBe(true);
  expect(isInventory({ workspaces: [workspace], groups: [] })).toBe(true);
  expect(isInventory({ workspaces: [{ ...workspace, group: 'g' }], groups: [group] })).toBe(true);
  expect(isInventory({ workspaces: [workspace], groups: [{ ...group, collapsed: 'true' }] })).toBe(false);
  expect(isInventory({ workspaces: [{ ...workspace, group: null }], groups: [] })).toBe(false);
});
