import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { RemoteError, type Connection } from '../../connection';
import type { Memory, SyncDone } from '../../protocol';
import { engramCopy } from './copy';
import {
  isMemories, isMemory, isSyncDone, memoriesParams, problemOf, RECENT_PAGE, reduceSync, type Listing, type Problem,
} from './model';

type List = { project?: string | null; items: Memory[]; more: boolean; loading: boolean; problem?: Problem };
/** `row`: the list's row, shown until `memory` (with its content) arrives. */
type Detail = { row: Memory; memory?: Memory; problem?: Problem };

/**
 * An agent's Engram memories as the desktop's Memory screen reads them (docs/remote-protocol.md, Engram):
 * `engram_memories`, `engram_memory`, `engram_sync` and `engram_unignore`. Only the latest list or detail
 * request's answer is shown; the caller remounts it for another agent or connection.
 */
export function useEngram({ agentId, connection, generation }: {
  agentId: string; connection: Connection; generation: number;
}) {
  const [listing, setListing] = useState<Listing>({ scope: 'project', query: '', shown: RECENT_PAGE });
  const [list, setList] = useState<List>({ items: [], more: false, loading: true });
  const [detail, setDetail] = useState<Detail>();
  const [sync, dispatch] = useReducer(reduceSync, { syncing: false, unignoring: false });
  const latest = useRef({ list: 0, detail: 0 });

  const load = useCallback(async (next: Listing) => {
    const id = ++latest.current.list;
    setListing(next);
    // The rows stay while the next page or listing loads, as on the desktop.
    setList((current) => ({ ...current, loading: true, problem: undefined }));
    try {
      const result = await connection.request('engram_memories', memoriesParams(agentId, next), { generation });
      if (id !== latest.current.list) return;
      if (!isMemories(result)) throw new RemoteError('bad_response');
      setList({ project: result.project, items: result.items, more: !!result.more, loading: false });
    } catch (cause) {
      if (id !== latest.current.list) return;
      setList((current) => ({ project: current.project, items: [], more: false, loading: false,
        problem: problemOf(cause, engramCopy().loadFailed) }));
    }
  }, [agentId, connection, generation]);

  useEffect(() => {
    const requests = latest.current;
    void load({ scope: 'project', query: '', shown: RECENT_PAGE });
    return () => { requests.list += 1; requests.detail += 1; };
  }, [load]);

  async function open(memory: Memory) {
    const id = ++latest.current.detail;
    setDetail({ row: memory });
    try {
      const result = await connection.request('engram_memory', { agentId, id: memory.id }, { generation });
      if (id !== latest.current.detail) return;
      if (!isMemory(result)) throw new RemoteError('bad_response');
      setDetail({ row: memory, memory: result });
    } catch (cause) {
      if (id === latest.current.detail) setDetail({ row: memory, problem: problemOf(cause, engramCopy().detailFailed) });
    }
  }

  function close() {
    latest.current.detail += 1;
    setDetail(undefined);
  }

  /** A request that fails shows as a failed strip line with the desktop's message. */
  async function run(method: 'engram_sync' | 'engram_unignore', fallback: string): Promise<SyncDone> {
    try {
      const result = await connection.request(method, { agentId }, { generation });
      if (!isSyncDone(result)) throw new RemoteError('bad_response');
      return result;
    } catch (cause) {
      const problem = problemOf(cause, fallback);
      return { ok: false, message: problem === 'outdated' ? engramCopy().outdated : problem.text };
    }
  }

  async function runSync() {
    if (sync.syncing) return;
    dispatch({ type: 'sync' });
    dispatch({ type: 'synced', done: await run('engram_sync', engramCopy().syncFailed) });
  }

  async function unignore() {
    if (sync.syncing || sync.unignoring || sync.strip?.ignored === undefined) return;
    dispatch({ type: 'unignore' });
    dispatch({ type: 'unignored', done: await run('engram_unignore', engramCopy().unignoreFailed) });
  }

  return {
    listing, list, detail, sync, load, open, close, runSync, unignore,
    dismiss: () => dispatch({ type: 'dismiss' }),
  };
}
