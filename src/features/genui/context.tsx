import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { Connection } from '../../connection';
import type { GenUiEventParams, Item } from '../../protocol';
import { sendEvent, type EventOutcome } from './events';
import { surfaceHomes } from './model';
import { useSurfaces, type SurfaceActions, type SurfacesState } from './useSurfaces';

export type GenUi = SurfacesState & {
  /** Each surface's home: the call id of its latest show, where its card is drawn. */
  homes: ReadonlyMap<string, string>;
};

/** What a card needs to send its edits: stable while the agent, connection and generation stay. */
export type GenUiActions = SurfaceActions & {
  /** Whose surfaces these are: a card that holds pending work is remounted when they change. */
  agentId: string;
  generation: number;
  send(params: Omit<GenUiEventParams, 'agentId'>): Promise<EventOutcome>;
};

const GenUiContext = createContext<GenUi | null>(null);
const GenUiActionsContext = createContext<GenUiActions | null>(null);

/** The chat's gentle_ui surfaces for its rows: fetched from the desktop and kept fresh with the transcript `items`. */
export function GenUiProvider({ agentId, connection, generation, items, children }: {
  agentId: string; connection: Connection; generation: number; items?: readonly Item[]; children: ReactNode;
}) {
  const { surfaces, status, adopt, refetch } = useSurfaces({ agentId, connection, generation, items });
  // Rows re-render only when what they draw changes, not on every transcript patch.
  const homesKey = useMemo(() => JSON.stringify([...surfaceHomes(items)]), [items]);
  const homes = useMemo(() => new Map(JSON.parse(homesKey) as [string, string][]), [homesKey]);
  const value = useMemo(() => ({ surfaces, status, homes }), [surfaces, status, homes]);
  const actions = useMemo<GenUiActions>(() => ({
    agentId, generation, adopt, refetch, send: (params) => sendEvent(connection, generation, { agentId, ...params }),
  }), [adopt, refetch, agentId, connection, generation]);
  return (
    <GenUiActionsContext.Provider value={actions}>
      <GenUiContext.Provider value={value}>{children}</GenUiContext.Provider>
    </GenUiActionsContext.Provider>
  );
}

/** The chat's surfaces, or null outside a {@link GenUiProvider}. */
export const useGenUi = () => useContext(GenUiContext);

/** How a card sends its edits, or null outside a {@link GenUiProvider} (the card is then read-only). */
export const useGenUiActions = () => useContext(GenUiActionsContext);
