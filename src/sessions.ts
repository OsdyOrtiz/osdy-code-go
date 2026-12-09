import type { Session } from './protocol';

export function appendPage(list: readonly Session[], page: readonly Session[]): Session[] {
  const seen = new Set(list.map(({ id }) => id));
  const sessions = [...list];
  for (const session of page) {
    if (seen.has(session.id)) continue;
    seen.add(session.id);
    sessions.push(session);
  }
  return sessions;
}
