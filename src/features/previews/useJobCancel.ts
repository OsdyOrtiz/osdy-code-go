import { useEffect, useRef, useState } from 'react';
import type { Connection } from '../../connection';
import type { Job } from '../../protocol';
import { jobProblem, type Problem } from './model';

export type JobRow = { busy: boolean; problem?: Problem };

/**
 * Stops an agent's background jobs (docs/remote-protocol.md, `cancel_job`). Its `{}` only means the cancel was sent,
 * so a row stays busy until `jobs` (the agent's activity) no longer reports that job running; a row whose job left
 * running is dropped. Answers arriving after unmount or for another agent or connection are ignored.
 */
export function useJobCancel({ agentId, connection, generation, jobs }: {
  agentId: string; connection: Connection; generation: number; jobs: readonly Job[];
}) {
  const [rows, setRows] = useState<Record<string, JobRow>>({});
  const [scope, setScope] = useState({ agentId, connection, generation });
  const epoch = useRef(0);
  const busy = useRef(new Set<string>());
  if (scope.agentId !== agentId || scope.connection !== connection || scope.generation !== generation) {
    setScope({ agentId, connection, generation });
    setRows({});
  }
  const running = new Set(jobs.filter(({ status }) => status === 'running').map(({ id }) => id));
  const left = Object.keys(rows).filter((id) => !running.has(id));
  if (left.length) {
    setRows((current) => Object.fromEntries(Object.entries(current).filter(([id]) => running.has(id))));
  }

  useEffect(() => {
    const current = epoch;
    const pending = busy.current;
    return () => { current.current += 1; pending.clear(); };
  }, [agentId, connection, generation]);

  async function stop(jobId: string) {
    if (busy.current.has(jobId) || rows[jobId]?.busy) return;
    busy.current.add(jobId);
    const started = epoch.current;
    const settle = (row: JobRow) => {
      if (started === epoch.current) setRows((current) => ({ ...current, [jobId]: row }));
    };
    settle({ busy: true });
    try {
      await connection.request('cancel_job', { agentId, jobId }, { generation });
    } catch (cause) {
      settle({ busy: false, problem: jobProblem(cause) });
    } finally {
      if (started === epoch.current) busy.current.delete(jobId);
    }
  }

  return { rows, stop };
}
