import { View } from 'react-native';
import type { Connection } from '../../connection';
import type { Activity } from '../../protocol';
import { themedStyles } from '../../ui/theme';
import { JobsSection } from './JobsSection';
import { PreviewsSection } from './PreviewsSection';

/** The agent's dev servers and their running background jobs, inside the panel. */
export function PreviewsTab({ activity, ...props }: {
  agentId: string; connection: Connection; generation: number; activity: Activity | null | undefined;
}) {
  return (
    <View style={styles.sections}>
      <PreviewsSection {...props} />
      <JobsSection {...props} activity={activity} />
    </View>
  );
}

const styles = themedStyles(() => ({
  sections: { gap: 20 },
}));
