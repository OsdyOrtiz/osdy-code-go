import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RemoteError, type Connection } from '../../connection';
import type { Item, Surface } from '../../protocol';
import { readSurfaces, surfaceKey } from './model';

/** How long the transcript must stay still before surfaces are asked for again (a tool call and its result in a row). */
export const REFRESH_DELAY_MS = 300;

/** `outdated`: the desktop answered `unknown_method` (it has no `genui_surfaces`). */
export type SurfacesStatus = 'loading' | 'ready' | 'failed' | 'outdated';
export type SurfacesState = { surfaces: ReadonlyMap<string, Surface>; status: SurfacesStatus };
export type SurfaceActions = {
  /**
   * Takes the surface an edit's outcome holds (unless a newer version is already held); a list asked for before it
   * arrived doesn't take that surface back to its older version.
   */
  adopt(surface: Surface): void;
  /** Asks the desktop for one surface again (after a refused or undelivered edit) and takes its answer. */
  refetch(id: string): void;
};

const empty: ReadonlyMap<string, Surface> = new Map();

/**
 * An agent's gentle_ui surfaces as the desktop holds them (`genui_surfaces`): asked for when the opened chat holds a
 * `gentle_ui` call or `gentle-ui.event` message (a chat without any has no surfaces), and again whenever one appears
 * or changes, once the transcript stays still for {@link REFRESH_DELAY_MS}. Only the latest answer counts; answers after unmount or for another agent, connection or
 * generation are dropped. An old desktop is not asked again on the same connection.
 */
export function useSurfaces({ agentId, connection, generation, items }: {
  agentId: string; connection: Connection; generation: number; items?: readonly Item[];
}): SurfacesState & SurfaceActions {
  const [state, setState] = useState<SurfacesState>({ surfaces: empty, status: 'loading' });
  const [scope, setScope] = useState({ agentId, connection, generation });
  if (scope.agentId !== agentId || scope.connection !== connection || scope.generation !== generation) {
    setScope({ agentId, connection, generation });
    setState({ surfaces: empty, status: 'loading' });
  }
  const key = useMemo(() => surfaceKey(items), [items]);
  const latest = useRef({ request: 0, outdated: false });
  /** Versions adopted from edit outcomes that no list has reached yet, by surface id. */
  const adopted = useRef(new Map<string, number>());

  const fetchSurfaces = useMemo(() => () => {
    const id = ++latest.current.request;
    connection.request('genui_surfaces', { agentId }, { generation }).then((result) => {
      if (id !== latest.current.request) return;
      const surfaces = readSurfaces(result);
      if (!surfaces) throw new RemoteError('bad_response');
      setState((current) => ({ status: 'ready', surfaces: new Map(surfaces.map((surface) => {
        const pin = adopted.current.get(surface.id);
        const held = current.surfaces.get(surface.id);
        if (pin !== undefined && pin > surface.version && held?.version === pin) return [surface.id, held];
        adopted.current.delete(surface.id);
        return [surface.id, surface];
      })) }));
      // A spec dropped to fit the frame comes alone with `id`; one still too large alone stays truncated.
      for (const cut of surfaces.filter((surface) => surface.truncated === true)) {
        connection.request('genui_surfaces', { agentId, id: cut.id }, { generation }).then((alone) => {
          const full = readSurfaces(alone)?.find((surface) => surface.id === cut.id);
          if (id !== latest.current.request || !full || full.truncated === true) return;
          setState((current) => ({ ...current, surfaces: new Map(current.surfaces).set(full.id, full) }));
        }).catch(() => {
          // Unavailable: it keeps its "too large" line until the next refresh.
        });
      }
    }).catch((cause: unknown) => {
      if (id !== latest.current.request) return;
      const outdated = cause instanceof RemoteError && cause.code === 'unknown_method';
      if (outdated) latest.current.outdated = true;
      setState((current) => ({ surfaces: current.surfaces, status: outdated ? 'outdated' : 'failed' }));
    });
  }, [agentId, connection, generation]);

  // A new agent, connection or generation starts over; answers for the old one are dropped.
  useEffect(() => {
    const requests = latest.current;
    requests.outdated = false;
    adopted.current.clear();
    return () => { requests.request += 1; };
  }, [fetchSurfaces]);

  // The first time the chat holds surface items, ask at once; after that, once a changed key stays still.
  const asked = useRef<{ fetch: typeof fetchSurfaces; key: string }>(undefined);
  useEffect(() => {
    if (!key || latest.current.outdated) return;
    const seen = asked.current;
    if (seen?.fetch !== fetchSurfaces) {
      asked.current = { fetch: fetchSurfaces, key };
      fetchSurfaces();
      return;
    }
    if (seen.key === key) return;
    seen.key = key;
    const timer = setTimeout(fetchSurfaces, REFRESH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [fetchSurfaces, key]);

  const adopt = useCallback((surface: Surface) => {
    setState((current) => {
      const held = current.surfaces.get(surface.id);
      if (held && held.version > surface.version) return current;
      adopted.current.set(surface.id, surface.version);
      return { ...current, surfaces: new Map(current.surfaces).set(surface.id, surface) };
    });
  }, []);
  const refetch = useCallback((id: string) => {
    const request = latest.current.request;
    connection.request('genui_surfaces', { agentId, id }, { generation }).then((alone) => {
      const surface = readSurfaces(alone)?.find((found) => found.id === id);
      if (request !== latest.current.request || !surface || surface.truncated === true) return;
      adopted.current.delete(id);
      setState((current) => ({ ...current, surfaces: new Map(current.surfaces).set(surface.id, surface) }));
    }).catch(() => {
      // Unavailable: the card keeps what it has until the next refresh.
    });
  }, [agentId, connection, generation]);

  return useMemo(() => ({ ...state, adopt, refetch }), [state, adopt, refetch]);
}
