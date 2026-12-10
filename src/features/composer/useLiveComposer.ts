import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { RemoteError, type Connection } from '../../connection';
import type { Composer, Model } from '../../protocol';
import { composerCopy } from './copy';

type Sheet = 'model' | 'effort' | 'context' | 'usage';
/** A requested level: shown while pending, and once accepted until the next composer state arrives. */
type Requested = { level: string; accepted?: Composer | null };
type State = {
  scope: string;
  requested?: Requested;
  modelPending: boolean;
  compactPending: boolean;
  error?: { sheet: Sheet; text: string };
};

/**
 * The desktop's composer state for one agent and its commands (docs/remote-protocol.md#requests:
 * set_model, set_thinking_level, compact). The model changes when the desktop's next patch says so;
 * the thinking level moves at once and goes back if the desktop refuses it.
 */
export function useLiveComposer({ composer, agentId, connection, generation }: {
  /** undefined while waiting for the snapshot; null when the desktop does not send it. */
  composer: Composer | null | undefined;
  agentId: string;
  connection: Connection;
  generation: number;
}) {
  const scope = `${agentId}:${generation}`;
  const initial: State = { scope, modelPending: false, compactPending: false };
  const [stored, setStored] = useState<State>(initial);
  const state = stored.scope === scope ? stored : initial;
  const [sheet, setSheetState] = useState<Sheet | null>(null);
  const latest = useRef({ composer, scope, level: 0 });
  useLayoutEffect(() => {
    latest.current.composer = composer;
    latest.current.scope = scope;
  }, [composer, scope]);

  // Changes from a request made for another agent or connection are dropped.
  const update = useCallback((from: string, change: (state: State) => State) => setStored((current) =>
    from !== latest.current.scope ? current
      : change(current.scope === from ? current : { scope: from, modelPending: false, compactPending: false })), []);

  const setSheet = useCallback((next: Sheet | null) => {
    setSheetState(next);
    update(scope, (current) => ({ ...current, error: undefined }));
  }, [scope, update]);

  const selectModel = useCallback(async (model: Model) => {
    const from = scope;
    update(from, (current) => ({ ...current, modelPending: true, error: undefined }));
    try {
      await connection.request('set_model',
        { agentId, model: model.id, ...(model.provider !== undefined && { provider: model.provider }) }, { generation });
      update(from, (current) => ({ ...current, modelPending: false }));
    } catch {
      update(from, (current) => ({ ...current, modelPending: false,
        error: { sheet: 'model', text: composerCopy().modelFailed } }));
    }
  }, [agentId, connection, generation, scope, update]);

  const selectLevel = useCallback(async (level: string) => {
    const from = scope;
    const run = ++latest.current.level;
    update(from, (current) => ({ ...current, requested: { level }, error: undefined }));
    try {
      await connection.request('set_thinking_level', { agentId, level }, { generation });
      if (run === latest.current.level) {
        update(from, (current) => ({ ...current, requested: { level, accepted: latest.current.composer ?? null } }));
      }
      return from === latest.current.scope;
    } catch {
      if (run === latest.current.level) {
        update(from, (current) => ({ ...current, requested: undefined,
          error: { sheet: 'effort', text: composerCopy().levelFailed } }));
      }
      return false;
    }
  }, [agentId, connection, generation, scope, update]);

  const compact = useCallback(async () => {
    const from = scope;
    update(from, (current) => ({ ...current, compactPending: true, error: undefined }));
    try {
      await connection.request('compact', { agentId }, { generation });
      update(from, (current) => ({ ...current, compactPending: false }));
    } catch (error) {
      const t = composerCopy();
      const busy = error instanceof RemoteError && error.code === 'not_ready';
      update(from, (current) => ({ ...current, compactPending: false,
        error: { sheet: 'context', text: busy ? t.compactBusy : t.compactFailed } }));
    }
  }, [agentId, connection, generation, scope, update]);

  const { requested } = state;
  const level = requested && (requested.accepted === undefined || requested.accepted === (composer ?? null))
    ? requested.level : composer?.thinkingLevel;
  return {
    sheet, setSheet, level, selectModel, selectLevel, compact,
    modelPending: state.modelPending,
    compacting: !!composer?.compacting || state.compactPending,
    errorFor: (shown: Sheet) => state.error?.sheet === shown ? state.error.text : undefined,
  };
}
