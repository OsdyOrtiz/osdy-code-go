import type { Item } from '../../../protocol';
import { homeKey, itemSurface, readSurfaces, surfaceHomes, surfaceKey } from '../model';

const tool = (callId: string, ui: unknown, status = 'done', name = 'gentle_ui') =>
  ({ kind: 'tool', callId, name, args: '{}', status, output: '', ...(ui !== undefined && { ui }) }) as Item;
const event = (ui: unknown, text = 'edited') =>
  ({ kind: 'message', text, type: 'gentle-ui.event', ...(ui !== undefined && { ui }) }) as Item;
const user = (text: string) => ({ kind: 'user', text }) as Item;

test('gentle_ui tool items and gentle-ui.event messages map to their surface and action', () => {
  expect(itemSurface(tool('c1', { id: 'arch', action: 'show' }))).toEqual({ id: 'arch', action: 'show', callId: 'c1' });
  expect(itemSurface(tool('c2', { id: 'arch', action: 'update' }))).toEqual({ id: 'arch', action: 'update', callId: 'c2' });
  expect(itemSurface(tool('c3', { id: 'arch', action: 'close' }))).toEqual({ id: 'arch', action: 'close', callId: 'c3' });
  expect(itemSurface(event({ id: 'arch', version: 3 }))).toEqual({ id: 'arch', action: 'event', version: 3, inserted: false });
  expect(itemSurface(tool('c4', { id: 'arch', action: 'update', version: 4 })))
    .toEqual({ id: 'arch', action: 'update', callId: 'c4', version: 4 });
  expect(itemSurface(event({ id: 'tpl', version: 1, inserted: true })))
    .toEqual({ id: 'tpl', action: 'event', version: 1, inserted: true });
});

test('items without a usable surface reference map to none', () => {
  expect(itemSurface(tool('c1', undefined))).toBeUndefined();
  expect(itemSurface(tool('c1', { id: 'arch', action: 'explode' }))).toBeUndefined();
  expect(itemSurface(tool('c1', { id: '', action: 'show' }))).toBeUndefined();
  expect(itemSurface(tool('c1', { id: 'arch', action: 'show' }, 'done', 'read'))).toBeUndefined();
  expect(itemSurface(event(undefined))).toBeUndefined();
  expect(itemSurface(event({ id: 'arch' }))).toBeUndefined();
  expect(itemSurface({ kind: 'message', text: 'x', type: 'other', ui: { id: 'a', version: 1 } } as Item)).toBeUndefined();
  expect(itemSurface(user('hi'))).toBeUndefined();
});

test('the refresh key changes with new or changed surface items and ignores everything else', () => {
  const base = [user('draw it'), tool('c1', { id: 'arch', action: 'show' }, 'running')];
  const key = surfaceKey(base);
  expect(surfaceKey([...base, user('thanks'), { kind: 'assistant', blocks: [], streaming: false } as Item])).toBe(key);
  expect(surfaceKey([user('draw it'), tool('c1', { id: 'arch', action: 'show' }, 'done')])).not.toBe(key);
  expect(surfaceKey([...base, tool('c2', { id: 'arch', action: 'update' })])).not.toBe(key);
  expect(surfaceKey([...base, event({ id: 'arch', version: 2 })])).not.toBe(key);
  // A result arriving gives the running show its surface and version.
  expect(surfaceKey([user('draw it'), tool('c1', { id: 'arch', action: 'show', version: 1 }, 'running')])).not.toBe(key);
  // An old desktop's items (no `ui`) still count: the transcript changed what the desktop holds.
  expect(surfaceKey([...base, tool('c3', undefined)])).not.toBe(key);
  expect(surfaceKey([user('a')])).toBe(surfaceKey([user('b'), user('c')]));
});

test('a surface lives at its latest gentle_ui item, or at the template message that inserted it', () => {
  const inserted = event({ id: 'tpl', version: 1, inserted: true });
  const items = [
    tool('c1', { id: 'arch', action: 'show', version: 1 }),
    tool('c2', { id: 'board', action: 'show', version: 1 }),
    tool('c3', { id: 'arch', action: 'update', version: 2 }),
    tool('c4', { id: 'board', action: 'update' }, 'failed'),
    tool('c5', { id: 'gone', action: 'show' }, 'failed'),
    inserted,
    event({ id: 'arch', version: 3 }),
  ];
  expect(Object.fromEntries(surfaceHomes(items))).toEqual({ arch: 't:c3', board: 't:c2', tpl: 'm:tpl:1' });
  expect(homeKey(items[2])).toBe('t:c3');
  expect(homeKey(inserted)).toBe('m:tpl:1');
  expect(surfaceHomes([inserted, tool('c6', { id: 'tpl', action: 'update', version: 2 })]).get('tpl')).toBe('t:c6');
});

test('surface lists keep the well-formed surfaces and reject other answers', () => {
  const good = { id: 'a', version: 2, kind: 'table', title: 'T', spec: { columns: [] } };
  const closed = { id: 'b', version: 3, kind: 'future', spec: null, closed: true, export: { svg: '<svg/>' } };
  expect(readSurfaces({ surfaces: [good, { id: 'x' }, closed, { id: 1, version: 1, kind: 'table' }] }))
    .toEqual([good, closed]);
  expect(readSurfaces({ surfaces: [] })).toEqual([]);
  expect(readSurfaces({})).toBeUndefined();
  expect(readSurfaces(null)).toBeUndefined();
});
