import { useCallback, useEffect, useRef, useState } from 'react';
import { RemoteError, type Connection, type ConnectionStatus } from '../../connection';
import type { ProfileActionParams, ProfileActionResult, Profiles } from '../../protocol';
import { isProfileActionResult, isProfiles } from '../../screens/remoteEvents';
import { profilesCopy } from './copy';

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type ProfileAction = DistributiveOmit<ProfileActionParams, 'agentId'>;

/** `outdated`: the desktop answered `unknown_method`. */
export type ProfilesProblem = 'outdated' | { text: string; uncertain?: boolean };

/** The desktop's own message for the errors the protocol names; a generic one otherwise. */
function problemOf(cause: unknown, fallback: string): ProfilesProblem {
  const code = cause instanceof RemoteError ? cause.code : undefined;
  if (code === 'unknown_method') return 'outdated';
  return { text: (code === 'bad_request' || code === 'not_found' || code === 'not_ready') && cause instanceof Error &&
    cause.message ? cause.message : fallback };
}

/** Reads an agent's model profiles with `get_profiles` and runs `profile_action` (docs/remote-protocol.md). */
export function useProfiles({ agentId, status, connection }: {
  agentId?: string; status: ConnectionStatus; connection: Connection;
}) {
  const generation = connection.generation;
  const key = `${agentId}:${generation}`;
  const [loaded, setLoaded] = useState<{ key: string; state?: Profiles; problem?: ProfilesProblem }>();
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  // Asks the desktop. The effect reads for a new key or connection, where nothing earlier is shown to clear.
  const read = useCallback((keepShown: boolean) => {
    if (agentId === undefined || status !== 'connected') return Promise.resolve();
    const id = ++latest.current;
    return (async () => {
      try {
        const result = await connection.request('get_profiles', { agentId }, { generation });
        if (id !== latest.current) return;
        if (!isProfiles(result)) throw new RemoteError('bad_response');
        setLoaded({ key, state: result });
      } catch (cause) {
        if (id !== latest.current || keepShown) return;
        setLoaded({ key, problem: problemOf(cause, profilesCopy().loadFailed) });
      }
    })();
  }, [agentId, connection, generation, key, status]);

  const load = useCallback(async (keepShown = false) => {
    if (agentId === undefined || status !== 'connected') return;
    if (!keepShown) setLoaded((current) => current?.key === key ? { key, state: current.state } : undefined);
    await read(keepShown);
  }, [agentId, key, read, status]);

  useEffect(() => {
    void read(false);
    return () => { latest.current += 1; };
  }, [read]);

  /** Runs one operation; resolves the result, or the problem to show in place. */
  async function act(action: ProfileAction): Promise<ProfileActionResult | ProfilesProblem> {
    if (agentId === undefined || busy) return { text: profilesCopy().actionFailed };
    setBusy(true);
    const id = ++latest.current;
    try {
      const result = await connection.request('profile_action', { agentId, ...action }, { generation });
      if (!isProfileActionResult(result)) throw new RemoteError('bad_response');
      if (id === latest.current) setLoaded({ key, state: result.state });
      return result;
    } catch (cause) {
      const problem = problemOf(cause, profilesCopy().actionFailed);
      if (problem === 'outdated') setLoaded({ key, problem });
      // The operation may still finish on the desktop: read the screen again (remote-protocol.md, Answers).
      else if (cause instanceof RemoteError && cause.code === 'not_ready') {
        void load(true);
        return { ...problem, uncertain: true };
      }
      return problem;
    } finally {
      setBusy(false);
    }
  }

  const current = status === 'connected' && loaded?.key === key ? loaded : undefined;
  return { state: current?.state, problem: current?.problem, busy, load, act };
}
