import { checklist } from './checklist';
import { form } from './form';
import { dispatch, dispatches, kanban } from './kanban';
import { review } from './review';
import { table } from './table';
import { summarize, type Editable, type Json } from './util';

/** The kinds the phone edits natively, with the desktop's change model for each. */
export const EDITABLE = { table, form, checklist, kanban, review } as Record<string, Editable>;
export type EditableKind = 'table' | 'form' | 'checklist' | 'kanban' | 'review';
export const isEditable = (kind: string): kind is EditableKind => kind in EDITABLE;

/** What `genui_event` carries for the edits from `base` to `working`: the changes, a sentence each and the whole spec. */
export type EditEvent = { changes: Json[]; summary: string[]; spec: Json };

/**
 * The event the desktop sends for these edits (`Edits::event_command`); a board adds a `dispatch` for each card the
 * edits drop into a `starts` column (`Body::event_command`).
 */
export function buildEvent(kind: EditableKind, base: Json, working: Json): EditEvent {
  const { changes, summary } = summarize(EDITABLE[kind], base, working);
  if (kind === 'kanban') {
    for (const card of dispatches(base, working)) {
      const made = dispatch(working, card);
      if (made) {
        changes.push(made.change);
        summary.push(made.line);
      }
    }
  }
  return { changes, summary, spec: working };
}

/** How many edits wait to be sent. */
export const pendingCount = (kind: EditableKind, base: Json, working: Json) => EDITABLE[kind].diff(base, working).length;

export { rebase, type Editable, type Json } from './util';
