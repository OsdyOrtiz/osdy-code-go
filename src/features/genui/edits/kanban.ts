// A board's edits as the desktop's `gentle_core::genui::kanban` makes them: `order {column, cards}` moves cards between
// and within columns. A column's `limit` only flags it (more cards are allowed), as on the desktop. Cards dropped into a
// `starts` column add one `dispatch` each (`Board::dispatches`, `kanban::dispatch`) and go to the agent at once.

import { clone, isRecord, list, listNames, str, truncate, type Editable, type Json } from './util';

export type KanbanChange = { op: 'order'; column: string; cards: string[] };

type Column = { id: string; label: string; limit?: number; starts: boolean };
type Card = Json & { id: string; title: string; column: string };

export function columnsOf(spec: Json): Column[] {
  return list(spec.columns).flatMap((raw): Column[] => {
    if (!isRecord(raw) || !str(raw.id)) return [];
    const limit = typeof raw.limit === 'number' && raw.limit > 0 ? raw.limit : undefined;
    return [{ id: raw.id as string, label: str(raw.label) || (raw.id as string), ...(limit && { limit }), starts: raw.starts === true }];
  });
}

const cardsOf = (spec: Json): Card[] => list(spec.cards).filter((card): card is Card =>
  isRecord(card) && typeof card.id === 'string' && typeof card.title === 'string' && typeof card.column === 'string');

/** Ids of `column`'s cards, top to bottom. */
export const idsOf = (spec: Json, column: string) => cardsOf(spec).filter((card) => card.column === column).map(({ id }) => id);
const cardOf = (spec: Json, id: string) => cardsOf(spec).find((card) => card.id === id);
const labelOf = (spec: Json, column: string) => columnsOf(spec).find(({ id }) => id === column)?.label ?? column;

/** `Board::dropped`: `column`'s order with `card` put at `index` among the column's other cards. */
export function dropped(spec: Json, card: string, column: string, index: number): string[] {
  const ids = idsOf(spec, column).filter((id) => id !== card);
  ids.splice(Math.min(index, ids.length), 0, card);
  return ids;
}

/** Cards grouped by column in column order (stable within a column). */
function group(spec: Json, cards: Card[]): Card[] {
  const at = (card: Card) => columnsOf(spec).findIndex(({ id }) => id === card.column);
  return cards.map((card, index) => ({ card, index })).sort((a, b) => at(a.card) - at(b.card) || a.index - b.index)
    .map(({ card }) => card);
}

export const kanban: Editable<KanbanChange> = {
  diff(old, next) {
    const changes: KanbanChange[] = [];
    let sim = old;
    for (const { id: column } of columnsOf(next)) {
      const wanted = idsOf(next, column);
      const now = idsOf(sim, column).filter((id) => cardOf(next, id)?.column === column);
      if (now.join('\n') !== wanted.join('\n')) {
        const change: KanbanChange = { op: 'order', column, cards: wanted };
        const applied = kanban.apply(sim, change);
        if (typeof applied !== 'string') sim = applied;
        changes.push(change);
      }
    }
    return changes;
  },

  apply(spec, change) {
    if (!columnsOf(spec).some(({ id }) => id === change.column)) return `unknown column "${change.column}"`;
    const missing = change.cards.find((id) => !cardOf(spec, id));
    if (missing !== undefined) return `unknown card "${missing}"`;
    const next = clone(spec);
    const rest = cardsOf(next).filter((card) => !change.cards.includes(card.id));
    const moved = change.cards.map((id) => ({ ...cardOf(next, id)!, column: change.column }));
    // Listed first, then the column's others, at its place.
    let at = rest.findIndex((card) => card.column === change.column);
    if (at < 0) at = rest.length;
    rest.splice(at, 0, ...moved);
    next.cards = group(next, rest);
    return next;
  },

  describe(change, before, after) {
    const target = labelOf(after, change.column);
    const name = (id: string) => {
      const card = cardOf(after, id) ?? cardOf(before, id);
      return card ? `“${truncate(card.title, 60)}”` : id;
    };
    const moves = change.cards.flatMap((id) => {
      const from = cardOf(before, id)?.column;
      return from !== undefined && from !== change.column ? [`${name(id)} from ${labelOf(before, from)}`] : [];
    });
    return moves.length ? `moved ${listNames(moves, 5)} to ${target}` : `reordered ${target}`;
  },
};

/**
 * `Board::dispatches`: cards `working` has in a `starts` column that `base` had elsewhere (or didn't have) and that
 * have no subagent yet.
 */
export function dispatches(base: Json, working: Json): string[] {
  const starts = (spec: Json, column: string) => columnsOf(spec).some(({ id, starts: yes }) => id === column && yes);
  return cardsOf(working).filter((card) => card.agentId == null && starts(working, card.column))
    .filter((card) => {
      const before = cardOf(base, card.id);
      return !before || !starts(base, before.column);
    }).map(({ id }) => id);
}

/** `kanban::dispatch`: `{op: "dispatch", card, column, agent?}` and its sentence. */
export function dispatch(spec: Json, id: string): { change: Json; line: string } | undefined {
  const card = cardOf(spec, id);
  if (!card) return undefined;
  const agent = isRecord(card.agent) ? card.agent : undefined;
  const name = agent && str(agent.name);
  const who = name ? `the ${name} subagent` : 'a subagent';
  return {
    change: { op: 'dispatch', card: card.id, column: card.column, ...(agent && { agent }) },
    line: `asked the agent to dispatch ${who} for “${truncate(card.title, 60)}” (${labelOf(spec, card.column)})`,
  };
}
