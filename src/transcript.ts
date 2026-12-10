import type { Accounts, Activity, Composer, Event, Git, Item, Review } from './protocol';

export type TranscriptEvent = Extract<Event, { event: 'snapshot' | 'patch' }>;

export type Transcript = {
  epoch: number;
  omitted: number;
  items: Item[];
  running: boolean;
  activity?: Activity;
  git?: Git;
  composer?: Composer;
  accounts?: Accounts;
  review?: Review;
};

export function reduceTranscript(state: Transcript | undefined, frame: TranscriptEvent): Transcript | undefined {
  if (frame.event === 'snapshot') {
    const { epoch, omitted, items, activity, git, composer, accounts, review } = frame.data;
    return {
      epoch, omitted, items, running: state?.running ?? false,
      ...(activity && { activity }), ...(git && { git }), ...(composer && { composer }),
      ...(accounts && { accounts }), ...(review && { review }),
    };
  }

  const { epoch, from, items, running, activity, git, composer, accounts, review } = frame.data;
  if (!state || epoch !== state.epoch) return state;

  const offset = from - state.omitted;
  if (offset < 0 || offset > state.items.length) return state;
  const unchangedItems = offset === state.items.length && items.length === 0;
  // Accounts and review: absent keeps them, null removes them (the desktop no longer has them).
  const accountsChanged = accounts !== undefined && (accounts !== null || state.accounts !== undefined);
  const reviewChanged = review !== undefined && (review !== null || state.review !== undefined);
  if (unchangedItems && running === state.running && activity === undefined && git === undefined &&
    composer === undefined && !accountsChanged && !reviewChanged) return state;
  const next: Transcript = {
    ...state,
    items: unchangedItems ? state.items : [...state.items.slice(0, offset), ...items],
    running,
    ...(activity && { activity }),
    ...(git && { git }),
    ...(composer && { composer }),
  };
  if (accountsChanged) {
    if (accounts) next.accounts = accounts;
    else delete next.accounts;
  }
  if (reviewChanged) {
    if (review) next.review = review;
    else delete next.review;
  }
  return next;
}
