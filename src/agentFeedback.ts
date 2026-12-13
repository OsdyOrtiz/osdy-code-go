import type { Connection } from './connection';
import { feedback, type FeedbackKind } from './feedback';
import type { Item } from './protocol';
import { isTranscriptEvent, type Listen, type RemoteFrame } from './screens/remoteEvents';
import { reduceTranscript, type Transcript } from './transcript';

type Assistant = Extract<Item, { kind: 'assistant' }>;
type Tracked = { transcript: Transcript; ended?: number };
type Watch = { count: number; unlisten: () => void };

// The desktop marks a stop the person asked for this way (gentle_core transcript, `stopReason: "aborted"`).
const STOPPED = 'Aborted';

/** The agent's result for its final answer: an error, a non-empty answer, or nothing (stopped or empty). */
function outcome(item: Assistant): FeedbackKind | undefined {
  if (item.error !== undefined) return item.error === STOPPED ? undefined : 'error';
  return item.blocks.some(({ type, text }) => type === 'text' && text.trim()) ? 'success' : undefined;
}

/**
 * Follows the subscribed agents' transcripts on one connection and gives the agent's result once a run ends
 * with an answer that finished live here. Snapshots (replays) only reset; stale, malformed and repeated
 * patches change nothing.
 */
function tracker(connection: Connection) {
  let generation = connection.generation;
  const agents = new Map<string, Tracked>();
  return (frame: RemoteFrame) => {
    if (generation !== connection.generation) {
      generation = connection.generation;
      agents.clear();
    }
    if (!isTranscriptEvent(frame)) return;
    const { agentId } = frame.data;
    if (frame.event === 'snapshot') {
      const transcript = reduceTranscript(undefined, frame);
      if (transcript) agents.set(agentId, { transcript });
      return;
    }
    const tracked = agents.get(agentId);
    if (!tracked) return;
    const previous = tracked.transcript;
    const next = reduceTranscript(previous, frame);
    if (!next || next === previous) return;
    tracked.transcript = next;
    frame.data.items.forEach((item, index) => {
      const at = frame.data.from + index;
      const before = previous.items[at - previous.omitted];
      // An answer this patch ended, or that arrived already finished; not one the phone already had finished.
      if (item.kind === 'assistant' && !item.streaming && !(before?.kind === 'assistant' && !before.streaming)) {
        tracked.ended = at;
      }
    });
    const last = next.items.at(-1);
    if (next.running || tracked.ended !== next.omitted + next.items.length - 1 ||
      last?.kind !== 'assistant' || last.streaming) return;
    tracked.ended = undefined;
    const kind = outcome(last);
    if (kind) feedback(kind);
  };
}

const watches = new WeakMap<Connection, Watch>();

/**
 * Gives the agent's result (success or error) for the connection's subscribed agents while any screen watches.
 * Inicio and the chat share one watch per connection, so a result plays once.
 */
export function watchAgentFeedback(connection: Connection, listen: Listen): () => void {
  let watch = watches.get(connection);
  if (!watch) {
    watch = { count: 0, unlisten: listen(connection, tracker(connection)) };
    watches.set(connection, watch);
  }
  watch.count++;
  const current = watch;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--current.count > 0) return;
    current.unlisten();
    if (watches.get(connection) === current) watches.delete(connection);
  };
}
