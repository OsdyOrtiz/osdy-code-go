import { useSyncExternalStore } from 'react';
import type { ActivitySource } from '../../preview/activity';

export { ActivityDetail, ActivityPanel, ActivityPill } from './Activity';
export { ActivitySheet } from './ActivitySheet';

export function useActivity(source: ActivitySource) {
  return useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot);
}
