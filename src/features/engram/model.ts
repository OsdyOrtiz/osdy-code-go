import { RemoteError } from '../../connection';
import type { EngramMemoriesParams, EngramScope, Memory, Results, SyncDone } from '../../protocol';

/** Memories the desktop's Memory screen adds per step while browsing (gentle_core::engram::RECENT_PAGE). */
export const RECENT_PAGE = 60;
/** The largest `engram_memories` limit. */
export const MAX_LIMIT = 1000;

export type SectionKind = 'what' | 'why' | 'where' | 'learned';
export type Section = { kind: SectionKind; body: string };

const sectionKinds: readonly string[] = ['what', 'why', 'where', 'learned'] satisfies SectionKind[];

/** `**What**:`, `**What:**` or `What:` (any case, indented): the section and the text after its colon. */
function sectionHeader(line: string): [SectionKind, string] | undefined {
  const trimmed = line.trimStart();
  let label: string;
  let rest: string;
  if (trimmed.startsWith('**')) {
    const open = trimmed.slice(2);
    const close = [open.indexOf('**:'), open.indexOf(':**')].find((at) => at >= 0);
    if (close === undefined) return undefined;
    [label, rest] = [open.slice(0, close), open.slice(close + 3)];
  } else {
    const colon = trimmed.indexOf(':');
    if (colon < 0) return undefined;
    [label, rest] = [trimmed.slice(0, colon), trimmed.slice(colon + 1)];
  }
  const kind = label.trim().toLowerCase();
  return sectionKinds.includes(kind) ? [kind as SectionKind, rest] : undefined;
}

/**
 * Engram's What / Why / Where / Learned sections, as the desktop's `parse_sections`: null when non-blank text comes
 * before the first section or none is found, so the content shows as plain Markdown. Empty sections are dropped.
 */
export function parseSections(content: string): Section[] | null {
  const sections: Section[] = [];
  let current: { kind: SectionKind; lines: string[] } | undefined;
  const push = () => {
    const body = current?.lines.join('\n').trim();
    if (current && body) sections.push({ kind: current.kind, body });
  };
  for (const line of content.split(/\r?\n/)) {
    const header = sectionHeader(line);
    if (header) {
      push();
      const first = header[1].trim();
      current = { kind: header[0], lines: first ? [first] : [] };
    } else if (current) {
      current.lines.push(line);
    } else if (line.trim()) {
      return null;
    }
  }
  push();
  return sections.length ? sections : null;
}

/** What the list shows: the scope, the search it was asked for (empty: the newest) and how many of the newest. */
export type Listing = { scope: EngramScope; query: string; shown: number };

export function memoriesParams(agentId: string, { scope, query, shown }: Listing): EngramMemoriesParams {
  const trimmed = query.trim();
  return trimmed ? { agentId, scope, query: trimmed } : { agentId, scope, limit: shown };
}

/** Browsing further asks again for 60 more of the newest, never past the protocol's limit. */
export const moreListing = (listing: Listing): Listing =>
  ({ ...listing, shown: Math.min(MAX_LIMIT, listing.shown + RECENT_PAGE) });

export const canLoadMore = (listing: Listing, more: boolean) =>
  more && !listing.query.trim() && listing.shown < MAX_LIMIT;

/** The desktop row's time: the first 16 characters (date and minutes), `T` as a space. */
export const updatedLabel = (updatedAt: string) => updatedAt.slice(0, 16).replace('T', ' ');

/** `outdated`: the desktop answered `unknown_method`. */
export type Problem = 'outdated' | { text: string };

/** The desktop's own message for the errors the protocol names; the fallback otherwise. */
export function problemOf(cause: unknown, fallback: string): Problem {
  const code = cause instanceof RemoteError ? cause.code : undefined;
  if (code === 'unknown_method') return 'outdated';
  return { text: (code === 'bad_request' || code === 'not_found' || code === 'not_ready') && cause instanceof Error &&
    cause.message ? cause.message : fallback };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value: unknown) => typeof value === 'string';
const isOptionalText = (value: unknown) => value === undefined || isText(value);

export function isMemory(value: unknown): value is Memory {
  return isRecord(value) && Number.isInteger(value.id) && isText(value.type) && isText(value.title) &&
    isOptionalText(value.project) && isOptionalText(value.scope) && isOptionalText(value.topicKey) &&
    Number.isInteger(value.revisionCount) && isText(value.createdAt) && isText(value.updatedAt) &&
    isOptionalText(value.content) && (value.truncated === undefined || value.truncated === true);
}

export function isMemories(value: unknown): value is Results['engram_memories'] {
  return isRecord(value) && (value.project === null || isText(value.project)) && Array.isArray(value.items) &&
    value.items.every(isMemory) && (value.more === undefined || value.more === true);
}

export function isSyncDone(value: unknown): value is SyncDone {
  return isRecord(value) && typeof value.ok === 'boolean' && isText(value.message) && isOptionalText(value.ignored);
}

/** The sync strip: the result line, the ignored warning, and Stop ignoring's own line. */
export type Strip = { ok: boolean; message: string; ignored?: string; unignored?: { ok: boolean; message: string } };
export type SyncState = { syncing: boolean; unignoring: boolean; strip?: Strip };
/** A request that failed arrives as a `SyncDone` with `ok: false` and the message to show. */
export type SyncAction =
  | { type: 'sync' } | { type: 'synced'; done: SyncDone }
  | { type: 'unignore' } | { type: 'unignored'; done: SyncDone }
  | { type: 'dismiss' };

/** The Memory screen's sync and Stop ignoring (desktop memory/mod.rs `sync`, `unignore`). */
export function reduceSync(state: SyncState, action: SyncAction): SyncState {
  switch (action.type) {
    case 'sync':
      // A new sync clears the last strip.
      return state.syncing ? state : { syncing: true, unignoring: state.unignoring };
    case 'synced': {
      const { ok, message, ignored } = action.done;
      return { ...state, syncing: false, strip: { ok, message, ...(ignored !== undefined && { ignored }) } };
    }
    case 'unignore':
      return state.syncing || state.unignoring || state.strip?.ignored === undefined ? state
        : { ...state, unignoring: true };
    case 'unignored': {
      if (!state.strip) return { ...state, unignoring: false };
      const { ok, message, ignored } = action.done;
      // Only a Stop ignoring that left nothing ignoring `.engram/` removes the warning.
      const strip = ok && ignored === undefined ? { ok: state.strip.ok, message: state.strip.message } : state.strip;
      return { ...state, unignoring: false, strip: { ...strip, unignored: { ok, message } } };
    }
    case 'dismiss':
      return { syncing: state.syncing, unignoring: state.unignoring };
  }
}
