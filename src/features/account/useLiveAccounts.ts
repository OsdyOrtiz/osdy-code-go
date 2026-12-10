import { useEffect, useState } from 'react';
import type { Connection, ConnectionStatus } from '../../connection';
import type { Accounts } from '../../protocol';
import { isTranscriptEvent, type Listen } from '../../screens/remoteEvents';
import { reduceTranscript, type Transcript } from '../../transcript';

/**
 * Subscribes to one agent while mounted to read its osdy-gentle accounts feed (docs/remote-protocol.md#events,
 * Phase 4). `accounts` is undefined while waiting for the snapshot and null when the desktop does not send it.
 */
export function useLiveAccounts({ agentId, status, connection, listen }: {
  agentId?: string; status: ConnectionStatus; connection: Connection; listen: Listen;
}): { accounts: Accounts | null | undefined; failed: boolean } {
  const generation = connection.generation;
  const key = `${agentId}:${generation}`;
  const [received, setReceived] = useState<{ key: string; transcript: Transcript }>();
  const [failed, setFailed] = useState<string>();

  useEffect(() => {
    if (agentId === undefined || status !== 'connected') return;
    let active = true;
    let awaitingSnapshot = true;
    const unlisten = listen(connection, (frame) => {
      if (!active || generation !== connection.generation || !isTranscriptEvent(frame) || frame.data.agentId !== agentId) return;
      if (frame.event === 'snapshot') awaitingSnapshot = false;
      if (!awaitingSnapshot) setReceived((current) => {
        const previous = current?.key === key ? current.transcript : undefined;
        const next = reduceTranscript(previous, frame);
        return next === previous || !next ? current : { key, transcript: next };
      });
    });
    void connection.request('subscribe', { agentId }, { generation }).catch(() => {
      if (active && awaitingSnapshot && generation === connection.generation) setFailed(key);
    });
    return () => {
      active = false;
      unlisten();
      void connection.request('unsubscribe', { agentId }, { generation }).catch(() => {});
    };
  }, [agentId, connection, generation, key, listen, status]);

  const transcript = status === 'connected' && received?.key === key ? received.transcript : undefined;
  return { accounts: transcript ? transcript.accounts ?? null : undefined, failed: failed === key };
}
