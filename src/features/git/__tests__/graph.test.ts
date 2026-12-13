import type { GitCommit } from '../../../protocol';
import { initials, layoutGraph } from '../graph';

const commit = (hash: string, parents: string[]): GitCommit => ({
  hash, parents, subject: hash, author: 'Ana', time: 0, head: false, refs: [], coauthors: [],
});
const edge = (half: 'top' | 'bottom', from: number, to: number) => ({ half, from, to, color: Math.max(from, to) });

test('a linear history stays in one lane connected top to bottom', () => {
  expect(layoutGraph([commit('c', ['b']), commit('b', ['a']), commit('a', [])])).toEqual([
    { lane: 0, edges: [edge('bottom', 0, 0)] },
    { lane: 0, edges: [edge('top', 0, 0), edge('bottom', 0, 0)] },
    { lane: 0, edges: [edge('top', 0, 0)] },
  ]);
});

test('a merge opens a lane for its second parent that joins back at the fork point', () => {
  expect(layoutGraph([commit('m', ['a', 'b']), commit('b', ['a']), commit('a', [])])).toEqual([
    { lane: 0, edges: [edge('bottom', 0, 0), edge('bottom', 0, 1)] },
    { lane: 1, edges: [edge('top', 0, 0), edge('top', 1, 1), edge('bottom', 0, 0), edge('bottom', 1, 0)] },
    { lane: 0, edges: [edge('top', 0, 0)] },
  ]);
});

test('a second tip starts a new lane with no line above it and the freed lane is reused', () => {
  expect(layoutGraph([commit('x', ['a']), commit('y', ['a']), commit('a', ['z']), commit('w', ['z'])])).toEqual([
    { lane: 0, edges: [edge('bottom', 0, 0)] },
    { lane: 1, edges: [edge('top', 0, 0), edge('bottom', 0, 0), edge('bottom', 1, 0)] },
    { lane: 0, edges: [edge('top', 0, 0), edge('bottom', 0, 0)] },
    // `z` is beyond the loaded page: both lines continue down, and `w` takes the first free lane.
    { lane: 1, edges: [edge('top', 0, 0), edge('bottom', 0, 0), edge('bottom', 1, 0)] },
  ]);
});

test('initials come from the first two words of the author name', () => {
  expect([initials('Ana María López'), initials('osdy'), initials('  '), initials('élan vital')]).toEqual(['AM', 'O', '?', 'ÉV']);
});
