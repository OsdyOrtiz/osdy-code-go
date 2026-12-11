import { useCallback, useEffect, useRef, useState } from 'react';
import { openBrowserAsync } from 'expo-web-browser';
import { RemoteError, type Connection } from '../../connection';
import type { Preview } from '../../protocol';
import { previewsCopy } from './copy';
import { isOpened, isPreviews, previewProblem, type Problem } from './model';

type List = { previews: Preview[]; loading: boolean; problem?: Problem };
export type PreviewRow = { busy: boolean; problem?: Problem };

/**
 * An agent's dev-server previews (docs/remote-protocol.md, Previews): `list_previews` when mounted and on refresh,
 * `open_preview` on every open (its URL works once, so it is never kept) and then the system browser. Only the latest
 * list answer is shown; answers arriving after unmount or for another agent or connection are dropped.
 */
export function usePreviews({ agentId, connection, generation }: {
  agentId: string; connection: Connection; generation: number;
}) {
  const [list, setList] = useState<List>({ previews: [], loading: true });
  const [rows, setRows] = useState<Record<string, PreviewRow>>({});
  const [scope, setScope] = useState({ agentId, connection, generation });
  if (scope.agentId !== agentId || scope.connection !== connection || scope.generation !== generation) {
    setScope({ agentId, connection, generation });
    setRows({});
    setList({ previews: list.previews, loading: true });
  }
  const latest = useRef({ list: 0, epoch: 0 });

  const load = useCallback(() => {
    const id = ++latest.current.list;
    return connection.request('list_previews', { agentId }, { generation }).then((result) => {
      if (id !== latest.current.list) return;
      if (!isPreviews(result)) throw new RemoteError('bad_response');
      setList({ previews: result.previews, loading: false });
    }).catch((cause: unknown) => {
      if (id === latest.current.list) setList({ previews: [], loading: false, problem: previewProblem(cause, 'list') });
    });
  }, [agentId, connection, generation]);

  useEffect(() => {
    const requests = latest.current;
    void load();
    return () => { requests.list += 1; requests.epoch += 1; };
  }, [load]);

  function refresh() {
    // The rows stay while the list reloads.
    setList((current) => ({ previews: current.previews, loading: true }));
    return load();
  }

  const busy = useRef(new Set<string>());
  async function open(preview: Preview) {
    if (busy.current.has(preview.id)) return;
    busy.current.add(preview.id);
    const epoch = latest.current.epoch;
    const settle = (row: PreviewRow) => {
      if (epoch === latest.current.epoch) setRows((current) => ({ ...current, [preview.id]: row }));
    };
    settle({ busy: true });
    try {
      let url: string;
      try {
        const result = await connection.request('open_preview', { agentId, previewId: preview.id }, { generation });
        if (!isOpened(result)) throw new RemoteError('bad_response');
        url = result.url;
      } catch (cause) {
        settle({ busy: false, problem: previewProblem(cause, 'open') });
        return;
      }
      if (epoch !== latest.current.epoch) return;
      try {
        await openBrowserAsync(url);
        settle({ busy: false });
      } catch {
        settle({ busy: false, problem: { text: previewsCopy().browserFailed } });
      }
    } finally {
      busy.current.delete(preview.id);
    }
  }

  return { list, rows, refresh, open };
}
