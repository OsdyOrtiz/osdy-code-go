import { useEffect, useRef, useState } from 'react';
import { watchAgentFeedback } from '../agentFeedback';
import type { Connection, ConnectionStatus } from '../connection';
import type { Activity } from '../protocol';
import { reduceTranscript, type Transcript } from '../transcript';
import { isTranscriptEvent, type Listen } from './remoteEvents';

/**
 * Subscribes Inicio to the given agents while mounted to read their live `activity`
 * (docs/remote-protocol.md#events, Phase 1). A change in the set only subscribes the added agents and
 * unsubscribes the removed ones. Returns undefined for an agent until its snapshot brings activity.
 */
export function useHomeActivity({ agentIds, status, connection, listen }: {
  agentIds: string[]; status: ConnectionStatus; connection: Connection; listen: Listen;
}): (agentId: string) => Activity | undefined {
  const generation = connection.generation;
  const idsKey = [...new Set(agentIds)].join('\n');
  const [received, setReceived] = useState<{ generation: number; transcripts: Record<string, Transcript> }>();
  const wanted = useRef(idsKey);
  const sync = useRef<(idsKey: string) => void>(undefined);

  // Declared before the subscription effect so its first sync reads the committed set.
  useEffect(() => {
    wanted.current = idsKey;
  }, [idsKey]);

  useEffect(() => {
    if (status !== 'connected') return;
    let active = true;
    const subscribed = new Set<string>();
    const awaitingSnapshot = new Set<string>();
    const drop = (agentId: string) => setReceived((current) => {
      if (current?.generation !== generation || !(agentId in current.transcripts)) return current;
      const { [agentId]: _, ...transcripts } = current.transcripts;
      return { generation, transcripts };
    });
    sync.current = (key) => {
      const next = new Set(key ? key.split('\n') : []);
      for (const agentId of [...subscribed]) {
        if (next.has(agentId)) continue;
        subscribed.delete(agentId);
        awaitingSnapshot.delete(agentId);
        drop(agentId);
        void connection.request('unsubscribe', { agentId }, { generation }).catch(() => {});
      }
      for (const agentId of next) {
        if (subscribed.has(agentId)) continue;
        subscribed.add(agentId);
        awaitingSnapshot.add(agentId);
        void connection.request('subscribe', { agentId }, { generation }).catch(() => {});
      }
    };
    const unwatch = watchAgentFeedback(connection, listen);
    const unlisten = listen(connection, (frame) => {
      if (!active || generation !== connection.generation || !isTranscriptEvent(frame)) return;
      const { agentId } = frame.data;
      if (!subscribed.has(agentId)) return;
      if (frame.event === 'snapshot') awaitingSnapshot.delete(agentId);
      if (awaitingSnapshot.has(agentId)) return;
      setReceived((current) => {
        const transcripts = current?.generation === generation ? current.transcripts : {};
        const previous = transcripts[agentId];
        const next = reduceTranscript(previous, frame);
        return next === previous || !next ? current : { generation, transcripts: { ...transcripts, [agentId]: next } };
      });
    });
    sync.current(wanted.current);
    return () => {
      active = false;
      sync.current = undefined;
      unlisten();
      unwatch();
      // If the socket dropped, its subscriptions are already gone.
      for (const agentId of subscribed) void connection.request('unsubscribe', { agentId }, { generation }).catch(() => {});
    };
  }, [connection, generation, listen, status]);

  useEffect(() => {
    sync.current?.(idsKey);
  }, [idsKey]);

  const transcripts = status === 'connected' && received?.generation === generation ? received.transcripts : undefined;
  return (agentId) => transcripts?.[agentId]?.activity;
}
