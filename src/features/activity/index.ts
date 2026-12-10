import { useSyncExternalStore } from 'react';
import type { ActivitySource } from '../../preview/activity';

export { ActivityDetail, ActivityPanel, SimulatedChip } from './Activity';

export function useActivity(source: ActivitySource) {
  return useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot);
}
