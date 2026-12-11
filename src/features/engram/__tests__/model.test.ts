import type { Request, SyncDone } from '../../../protocol';
import { RemoteError } from '../../../connection';
import {
  canLoadMore, isMemories, isMemory, isSyncDone, memoriesParams, moreListing, parseSections, problemOf, reduceSync,
  RECENT_PAGE, updatedLabel, type SyncState,
} from '../model';

describe('parseSections (desktop gentle_core::engram::parse_sections)', () => {
  test('bold and plain headers split into What, Why, Where and Learned', () => {
    const input = '**What**: Fixed N+1 query in UserList.\n**Why**: N+1 caused 200ms overhead\non every page load.\n' +
      '**Where:** internal/repo/user_list.go\nLearned: preload() avoids the N+1.';
    expect(parseSections(input)).toEqual([
      { kind: 'what', body: 'Fixed N+1 query in UserList.' },
      { kind: 'why', body: 'N+1 caused 200ms overhead\non every page load.' },
      { kind: 'where', body: 'internal/repo/user_list.go' },
      { kind: 'learned', body: 'preload() avoids the N+1.' },
    ]);
  });

  test('freeform Markdown, text before the first section or blank content fall back to null', () => {
    expect(parseSections('## Goal\nWorking on memory view\n\n- item 1')).toBeNull();
    expect(parseSections('Intro line\n**What**: something')).toBeNull();
    expect(parseSections('   \n  ')).toBeNull();
  });

  test('headers are case-insensitive, may be indented, start a body on later lines and drop empty sections', () => {
    expect(parseSections('\n  **WHAT**:\n- one\n- two\n**Why**:   \nwhere: here\r\n')).toEqual([
      { kind: 'what', body: '- one\n- two' },
      { kind: 'where', body: 'here' },
    ]);
    // Only the four labels are headers; other "Label:" lines belong to the section body.
    expect(parseSections('What: a\nNote: b')).toEqual([{ kind: 'what', body: 'a\nNote: b' }]);
  });
});

describe('engram_memories params', () => {
  test('an empty or blank query browses the newest page of the chosen scope', () => {
    expect(memoriesParams('a3', { scope: 'project', query: '', shown: RECENT_PAGE }))
      .toEqual({ agentId: 'a3', scope: 'project', limit: 60 });
    expect(memoriesParams('a3', { scope: 'all', query: '   ', shown: 120 }))
      .toEqual({ agentId: 'a3', scope: 'all', limit: 120 });
  });

  test('a query searches trimmed, without a limit', () => {
    expect(memoriesParams('a3', { scope: 'all', query: '  auth  ', shown: 120 }))
      .toEqual({ agentId: 'a3', scope: 'all', query: 'auth' });
  });

  test('load more asks again for 60 more, up to the protocol limit, only while browsing with more', () => {
    const browsing = { scope: 'project', query: '', shown: RECENT_PAGE } as const;
    expect(moreListing(browsing)).toEqual({ ...browsing, shown: 120 });
    expect(moreListing({ ...browsing, shown: 960 }).shown).toBe(1000);
    expect(canLoadMore(browsing, true)).toBe(true);
    expect(canLoadMore(browsing, false)).toBe(false);
    expect(canLoadMore({ ...browsing, shown: 1000 }, true)).toBe(false);
    expect(canLoadMore({ ...browsing, query: 'auth' }, true)).toBe(false);
  });

  test('the params are the protocol request type', () => {
    const request: Request = { id: '1', method: 'engram_memories',
      params: memoriesParams('a3', { scope: 'project', query: '', shown: RECENT_PAGE }) };
    const detail: Request = { id: '2', method: 'engram_memory', params: { agentId: 'a3', id: 7 } };
    const sync: Request[] = [{ id: '3', method: 'engram_sync', params: { agentId: 'a3' } },
      { id: '4', method: 'engram_unignore', params: { agentId: 'a3' } }];
    // @ts-expect-error The scope is "project" or "all".
    const wrong: Request = { id: '5', method: 'engram_memories', params: { agentId: 'a3', scope: 'mine' } };
    expect([request, detail, ...sync, wrong].map(({ method }) => method))
      .toEqual(['engram_memories', 'engram_memory', 'engram_sync', 'engram_unignore', 'engram_memories']);
  });
});

describe('results', () => {
  const row = { id: 7, type: 'decision', title: 'Use GPUI', project: 'osdy', scope: 'project', topicKey: 'arch/ui',
    revisionCount: 2, createdAt: '2026-01-01 10:00:00', updatedAt: '2026-01-02 10:05:00', future: 1 };

  test('memories, a detail and a sync result validate, ignoring unknown fields', () => {
    expect(isMemories({ project: 'osdy', items: [row], more: true, future: 'x' })).toBe(true);
    expect(isMemories({ project: null, items: [] })).toBe(true);
    expect(isMemory({ ...row, content: 'body', truncated: true })).toBe(true);
    expect(isMemory({ id: 1, type: '', title: '', revisionCount: 0, createdAt: '', updatedAt: '' })).toBe(true);
    expect(isSyncDone({ ok: true, message: 'Exported', ignored: 'git ignores .engram/' })).toBe(true);
  });

  test('malformed results are rejected', () => {
    expect(isMemories({ items: [] })).toBe(false);
    expect(isMemories({ project: 'osdy', items: [{ ...row, id: '7' }] })).toBe(false);
    expect(isMemories({ project: 'osdy', items: [row], more: false })).toBe(false);
    expect(isMemory({ ...row, revisionCount: undefined })).toBe(false);
    expect(isMemory({ ...row, content: 3 })).toBe(false);
    expect(isSyncDone({ ok: 'yes', message: '' })).toBe(false);
    expect(isSyncDone({ ok: true })).toBe(false);
  });

  test('a row shows its update time as the desktop: date and minutes', () => {
    expect(updatedLabel('2026-01-02 10:05:00')).toBe('2026-01-02 10:05');
    expect(updatedLabel('2026-01-02T10:05:00Z')).toBe('2026-01-02 10:05');
    expect(updatedLabel('')).toBe('');
  });

  test('errors become the desktop message, "update the desktop" for unknown_method, or the fallback', () => {
    expect(problemOf(new RemoteError('unknown_method'), 'x')).toBe('outdated');
    expect(problemOf(new RemoteError('not_ready', 'Engram is not running.'), 'x')).toEqual({ text: 'Engram is not running.' });
    expect(problemOf(new RemoteError('not_found', 'No agent a3'), 'x')).toEqual({ text: 'No agent a3' });
    expect(problemOf(new RemoteError('bad_request', 'query must be at most 512 bytes'), 'x'))
      .toEqual({ text: 'query must be at most 512 bytes' });
    expect(problemOf(new RemoteError('disconnected', 'Not connected'), 'x')).toEqual({ text: 'x' });
    expect(problemOf(new Error('boom'), 'x')).toEqual({ text: 'x' });
  });
});

describe('the sync strip', () => {
  const idle: SyncState = { syncing: false, unignoring: false };
  const ignored: SyncDone = { ok: true, message: 'Exported 3', ignored: 'git ignores .engram/ (.gitignore:1 (.*))' };

  test('sync clears the last strip, is busy, and shows its result', () => {
    const shown = { ...idle, strip: { ok: false, message: 'old' } };
    const busy = reduceSync(shown, { type: 'sync' });
    expect(busy).toEqual({ syncing: true, unignoring: false });
    expect(reduceSync(busy, { type: 'sync' })).toBe(busy);
    expect(reduceSync(busy, { type: 'synced', done: { ok: true, message: 'Exported 3' } }))
      .toEqual({ syncing: false, unignoring: false, strip: { ok: true, message: 'Exported 3' } });
    expect(reduceSync(busy, { type: 'synced', done: { ok: false, message: 'Engram is not installed.' } }))
      .toEqual({ syncing: false, unignoring: false, strip: { ok: false, message: 'Engram is not installed.' } });
  });

  test('Stop ignoring is busy, then clears the warning when nothing ignores .engram/ any more', () => {
    const synced = reduceSync({ ...idle, syncing: true }, { type: 'synced', done: ignored });
    expect(synced.strip).toEqual({ ok: true, message: 'Exported 3', ignored: ignored.ignored });
    const busy = reduceSync(synced, { type: 'unignore' });
    expect(busy.unignoring).toBe(true);
    expect(reduceSync(busy, { type: 'unignore' })).toBe(busy);
    expect(reduceSync(busy, { type: 'unignored', done: { ok: true, message: 'Added !.engram/' } })).toEqual({
      syncing: false, unignoring: false, strip: { ok: true, message: 'Exported 3', unignored: { ok: true, message: 'Added !.engram/' } },
    });
  });

  test('a rule still ignoring or a failed Stop ignoring keeps the warning and adds its line', () => {
    const busy = reduceSync(reduceSync({ ...idle, syncing: true }, { type: 'synced', done: ignored }), { type: 'unignore' });
    expect(reduceSync(busy, { type: 'unignored', done: { ok: true, message: 'still', ignored: '~/.gitignore:3 (.engram)' } }).strip)
      .toEqual({ ok: true, message: 'Exported 3', ignored: ignored.ignored, unignored: { ok: true, message: 'still' } });
    expect(reduceSync(busy, { type: 'unignored', done: { ok: false, message: 'not a git repository' } }).strip)
      .toEqual({ ok: true, message: 'Exported 3', ignored: ignored.ignored, unignored: { ok: false, message: 'not a git repository' } });
  });

  test('Stop ignoring needs the warning and waits for a sync; dismissing hides the strip', () => {
    expect(reduceSync(idle, { type: 'unignore' })).toBe(idle);
    const synced = reduceSync({ ...idle, syncing: true }, { type: 'synced', done: ignored });
    const syncing = { ...synced, syncing: true };
    expect(reduceSync(syncing, { type: 'unignore' })).toBe(syncing);
    expect(reduceSync(synced, { type: 'dismiss' })).toEqual(idle);
    // A Stop ignoring that ends after the strip was dismissed only ends the busy state.
    const dismissed = reduceSync(reduceSync(synced, { type: 'unignore' }), { type: 'dismiss' });
    expect(reduceSync(dismissed, { type: 'unignored', done: { ok: true, message: 'Added' } })).toEqual(idle);
  });
});
