import type { Activity, Composer, Event, Git, Item } from './protocol';

export type TranscriptEvent = Extract<Event, { event: 'snapshot' | 'patch' }>;

export type Transcript = {
  epoch: number;
  omitted: number;
  items: Item[];
  running: boolean;
  activity?: Activity;
  git?: Git;
  composer?: Composer;
};

export function reduceTranscript(state: Transcript | undefined, frame: TranscriptEvent): Transcript | undefined {
  if (frame.event === 'snapshot') {
    const { epoch, omitted, items, activity, git, composer } = frame.data;
    return {
      epoch, omitted, items, running: state?.running ?? false,
      ...(activity && { activity }), ...(git && { git }), ...(composer && { composer }),
    };
  }

  const { epoch, from, items, running, activity, git, composer } = frame.data;
  if (!state || epoch !== state.epoch) return state;

  const offset = from - state.omitted;
  if (offset < 0 || offset > state.items.length) return state;
  const unchangedItems = offset === state.items.length && items.length === 0;
  if (unchangedItems && running === state.running && activity === undefined && git === undefined &&
    composer === undefined) return state;
  return {
    ...state,
    items: unchangedItems ? state.items : [...state.items.slice(0, offset), ...items],
    running,
    ...(activity && { activity }),
    ...(git && { git }),
    ...(composer && { composer }),
  };
}
