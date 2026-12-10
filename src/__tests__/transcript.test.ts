import { reduceTranscript } from '../transcript';
import type { Item } from '../protocol';

const agentId = 'a3';
const first: Item = { kind: 'user', text: 'First' };
const second: Item = { kind: 'message', text: 'Second' };
const replacement: Item = { kind: 'message', text: 'Replacement' };

function snapshot(epoch: number, omitted: number, items: Item[]) {
  return { event: 'snapshot', data: { agentId, epoch, omitted, items } } as const;
}

function patch(epoch: number, from: number, items: Item[], running: boolean) {
  return { event: 'patch', data: { agentId, epoch, from, items, running } } as const;
}

function initial() {
  return reduceTranscript(undefined, snapshot(1, 12, [first, second]))!;
}

it('replaces the transcript on snapshot, preserving running from the last patch', () => {
  const state = initial();
  expect(state).toStrictEqual({ epoch: 1, omitted: 12, items: [first, second], running: false });
  const running = reduceTranscript(state, patch(1, 14, [], true));
  const fitted = reduceTranscript(running, snapshot(1, 13, [replacement]));
  expect(fitted).toStrictEqual({ epoch: 1, omitted: 13, items: [replacement], running: true });
  expect(reduceTranscript(fitted, snapshot(2, 0, []))).toStrictEqual({
    epoch: 2, omitted: 0, items: [], running: true,
  });
});

it('ignores a patch from another epoch', () => {
  const state = initial();
  expect(reduceTranscript(state, patch(2, 12, [replacement], true))).toBe(state);
  expect(state).toStrictEqual({ epoch: 1, omitted: 12, items: [first, second], running: false });
});

it('uses the absolute from index to replace the suffix, including at the omitted boundary', () => {
  const state = initial();
  const patched = reduceTranscript(state, patch(1, 13, [replacement], true));
  expect(patched).toStrictEqual({ epoch: 1, omitted: 12, items: [first, replacement], running: true });
  expect(reduceTranscript(patched, patch(1, 12, [second], false))).toStrictEqual({
    epoch: 1, omitted: 12, items: [second], running: false,
  });
  expect(state).toStrictEqual({ epoch: 1, omitted: 12, items: [first, second], running: false });
});

it.each([11, 15])('ignores an out-of-range patch from %i', (from) => {
  const state = initial();
  expect(reduceTranscript(state, patch(1, from, [replacement], true))).toBe(state);
  expect(state).toStrictEqual({ epoch: 1, omitted: 12, items: [first, second], running: false });
});

it('only updates running for an empty patch at the end', () => {
  const state = initial();
  const running = reduceTranscript(state, patch(1, 14, [], true));
  expect(running).toStrictEqual({ ...state, running: true });
  expect(running?.items).toBe(state.items);
  expect(reduceTranscript(running, patch(1, 14, [], false))).toStrictEqual(state);
});

it('ignores a patch received before any snapshot', () => {
  expect(reduceTranscript(undefined, patch(1, 0, [first], true))).toBeUndefined();
});

it('keeps activity beside the transcript and replaces it only in the current epoch', () => {
  const activity = { subagents: [{ id: 's1', name: 'reviewer', status: 'running' }], jobs: [], todos: [] };
  const frame = snapshot(1, 12, [first, second]);
  const state = reduceTranscript(undefined, { ...frame, data: { ...frame.data, activity } });
  expect(state?.activity).toEqual(activity);
  expect(reduceTranscript(state, patch(1, 14, [], false))).toBe(state);
  const empty = { subagents: [], jobs: [], todos: [] };
  const wrong = patch(2, 14, [], false);
  expect(reduceTranscript(state, { ...wrong, data: { ...wrong.data, activity: empty } })).toBe(state);
  const update = patch(1, 14, [], false);
  const replaced = reduceTranscript(state, { ...update, data: { ...update.data, activity: empty } });
  expect(replaced?.activity).toEqual(empty);
  expect(replaced?.items).toBe(state?.items);
  expect(reduceTranscript(replaced, snapshot(2, 0, []))?.activity).toBeUndefined();
});

it('keeps git beside the transcript: a patch with git replaces it, without git keeps it', () => {
  const git = { branch: 'main', changes: [{ path: 'src/main.rs', status: 'modified' as const, added: 3, removed: 1 }] };
  const frame = snapshot(1, 12, [first, second]);
  const state = reduceTranscript(undefined, { ...frame, data: { ...frame.data, git } });
  expect(state?.git).toEqual(git);
  expect(reduceTranscript(state, patch(1, 14, [], false))).toBe(state);
  expect(reduceTranscript(state, patch(1, 14, [replacement], false))?.git).toEqual(git);
  const detached = { branch: null, changes: [] };
  const wrong = patch(2, 14, [], false);
  expect(reduceTranscript(state, { ...wrong, data: { ...wrong.data, git: detached } })).toBe(state);
  const update = patch(1, 14, [], false);
  const replaced = reduceTranscript(state, { ...update, data: { ...update.data, git: detached } });
  expect(replaced?.git).toEqual(detached);
  expect(replaced?.items).toBe(state?.items);
  expect(reduceTranscript(replaced, snapshot(2, 0, []))?.git).toBeUndefined();
});

it('keeps accounts and review beside the transcript: absent keeps them, null removes them', () => {
  const accounts = { active: 'Work', accounts: [
    { name: 'Work', active: true, binding: 'Daily', usage: '5h 68% left' }, { name: 'Personal', active: false },
  ] };
  const review = { state: 'enabled' as const, scope: 'default' as const };
  const frame = snapshot(1, 12, [first, second]);
  const state = reduceTranscript(undefined, { ...frame, data: { ...frame.data, accounts, review } });
  expect(state).toStrictEqual({ epoch: 1, omitted: 12, items: [first, second], running: false, accounts, review });
  // Absent on a patch: unchanged (the same state object when nothing else changed).
  expect(reduceTranscript(state, patch(1, 14, [], false))).toBe(state);
  expect(reduceTranscript(state, patch(1, 14, [replacement], false))).toMatchObject({ accounts, review });
  // Whole replacement, only in the current epoch.
  const switched = { active: 'Personal', accounts: [
    { name: 'Work', active: false, binding: 'Daily' }, { name: 'Personal', active: true },
  ], truncated: true as const };
  const changing = { state: 'enabled' as const, scope: 'default' as const, changing: true as const };
  const wrong = patch(2, 14, [], false);
  expect(reduceTranscript(state, { ...wrong, data: { ...wrong.data, accounts: switched, review: changing } })).toBe(state);
  const update = patch(1, 14, [], false);
  const replaced = reduceTranscript(state, { ...update, data: { ...update.data, accounts: switched, review: changing } });
  expect(replaced).toStrictEqual({ ...state, accounts: switched, review: changing });
  expect(replaced?.items).toBe(state?.items);
  // null: the feature is gone; the other one stays.
  const gone = reduceTranscript(replaced, { ...update, data: { ...update.data, accounts: null } });
  expect(gone).toStrictEqual({ epoch: 1, omitted: 12, items: [first, second], running: false, review: changing });
  const none = reduceTranscript(gone, { ...update, data: { ...update.data, review: null } });
  expect(none).toStrictEqual({ epoch: 1, omitted: 12, items: [first, second], running: false });
  // null for something already gone changes nothing.
  expect(reduceTranscript(none, { ...update, data: { ...update.data, accounts: null, review: null } })).toBe(none);
  // A new snapshot without them means the desktop does not offer them.
  expect(reduceTranscript(replaced, snapshot(2, 0, []))).toStrictEqual({ epoch: 2, omitted: 0, items: [], running: false });
});
