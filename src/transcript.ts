import type { Event, Item } from './protocol';

export type TranscriptEvent = Extract<Event, { event: 'snapshot' | 'patch' }>;

export type Transcript = {
  epoch: number;
  omitted: number;
  items: Item[];
  running: boolean;
};

export function reduceTranscript(state: Transcript | undefined, frame: TranscriptEvent): Transcript | undefined {
  if (frame.event === 'snapshot') {
    const { epoch, omitted, items } = frame.data;
    return { epoch, omitted, items, running: state?.running ?? false };
  }

  const { epoch, from, items, running } = frame.data;
  if (!state || epoch !== state.epoch) return state;

  const offset = from - state.omitted;
  if (offset < 0 || offset > state.items.length) return state;
  if (offset === state.items.length && items.length === 0) {
    return running === state.running ? state : { ...state, running };
  }
  return { ...state, items: [...state.items.slice(0, offset), ...items], running };
}
