import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Surface } from '../../protocol';
import type { GenUiActions } from './context';
import { buildEvent, EDITABLE, pendingCount, rebase, type EditableKind, type Json } from './edits';
import { isRecord } from './edits/util';

/** A card's edits: what it shows (the agent's version plus unsent edits) and how they reach the agent. */
export type Editor = {
  /** The spec as the user sees it. */
  spec: Json;
  /** The agent's version the edits apply to. */
  base: Json;
  pending: number;
  /** An event is on its way: controls are disabled and the card shows it as sent. */
  sending: boolean;
  /** The last event was taken. */
  sent: boolean;
  /** Why the last event didn't reach the agent or was refused; its edits stay pending (Retry sends them again). */
  error?: string;
  /** Why the last edit couldn't be made here. */
  refused?: string;
  /** Applies one change (and sends at once when `now`, or `now` says so of the result); false when refused or busy. */
  edit(change: Json, options?: { now?: boolean | ((working: Json, base: Json) => boolean) }): boolean;
  send(): void;
  discard(): void;
  refuse(message: string | undefined): void;
};

type State = {
  surface: Surface; working: Json; sending: boolean; sent: boolean; error?: string; refused?: string;
};

const specOf = (surface: Surface): Json => isRecord(surface.spec) ? surface.spec : {};

/**
 * The desktop's `PanelView` send cycle for one surface: edits build up on a working copy (`Edits`), are sent with
 * `genui_event`, shown as sent while in flight, the outcome's `current` is adopted; a refused or undelivered event
 * keeps its edits pending with the reason (Retry or Discard) and asks the desktop for that surface again. A newer
 * version from the agent (a stale send's, too) replays the unsent edits on it.
 */
export function useEditor(surface: Surface, kind: EditableKind, actions: GenUiActions): Editor {
  const [state, setState] = useState<State>(() => ({ surface, working: specOf(surface), sending: false, sent: false }));
  let current = state;
  if (state.surface !== surface && !state.sending) {
    current = { ...state, surface, working: rebase(EDITABLE[kind], specOf(state.surface), state.working, specOf(surface)) };
    setState(current);
  }
  const latest = useRef(current);
  useLayoutEffect(() => { latest.current = current; });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const update = useCallback((next: State) => {
    latest.current = next;
    if (mounted.current) setState(next);
  }, []);

  const sendFrom = useCallback((from: State) => {
    const base = specOf(from.surface);
    const event = buildEvent(kind, base, from.working);
    if (!event.changes.length || from.sending) return;
    const sending: State = { ...from, sending: true, sent: false, error: undefined, refused: undefined };
    update(sending);
    actions.send({ id: from.surface.id, version: from.surface.version, ...event }).then((outcome) => {
      if (outcome.ok) {
        actions.adopt(outcome.current);
        update({ surface: outcome.current, working: specOf(outcome.current), sending: false, sent: true });
        return;
      }
      // As the desktop's `SendState::Failed`: the edits stay pending to retry or discard; the surface is asked for
      // again, and a newer version (a stale send) takes them through the rebase.
      update({ ...latest.current, sending: false, sent: false, error: outcome.error });
      actions.refetch(from.surface.id);
    });
  }, [actions, kind, update]);

  const edit = useCallback((change: Json, options?: { now?: boolean | ((working: Json, base: Json) => boolean) }) => {
    const from = latest.current;
    if (from.sending) return false;
    const applied = EDITABLE[kind].apply(from.working, change);
    if (typeof applied === 'string') {
      update({ ...from, refused: applied });
      return false;
    }
    const next: State = { ...from, working: applied, refused: undefined, error: undefined, sent: false };
    update(next);
    const sendNow = options?.now;
    if (typeof sendNow === 'function' ? sendNow(applied, specOf(from.surface)) : sendNow) sendFrom(next);
    return true;
  }, [kind, sendFrom, update]);

  const send = useCallback(() => sendFrom(latest.current), [sendFrom]);
  const discard = useCallback(() => {
    const now = latest.current;
    if (!now.sending) update({ ...now, working: specOf(now.surface), refused: undefined, error: undefined });
  }, [update]);
  const refuse = useCallback((message: string | undefined) => update({ ...latest.current, refused: message }), [update]);

  const base = specOf(current.surface);
  return {
    spec: current.working,
    base,
    pending: pendingCount(kind, base, current.working),
    sending: current.sending,
    sent: current.sent,
    error: current.error,
    refused: current.refused,
    edit,
    send,
    discard,
    refuse,
  };
}
