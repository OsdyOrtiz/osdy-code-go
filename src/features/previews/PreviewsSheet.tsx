import { View } from 'react-native';
import type { Connection } from '../../connection';
import type { Activity } from '../../protocol';
import { themedStyles } from '../../ui/theme';
import { ComposerSheet } from '../composer/parts';
import { previewsCopy } from './copy';
import { JobsSection } from './JobsSection';
import { PreviewsSection } from './PreviewsSection';

/**
 * The agent's dev-server previews in a sheet, opened from the chat header beside the agent panel button, with its
 * running background jobs below to stop them.
 */
export function PreviewsSheet({ onClose, activity, ...props }: {
  agentId: string; connection: Connection; generation: number; activity: Activity | null | undefined; onClose: () => void;
}) {
  return (
    <ComposerSheet title={previewsCopy().button} onClose={onClose}>
      <View style={styles.sections}>
        <PreviewsSection {...props} />
        <JobsSection {...props} activity={activity} />
      </View>
    </ComposerSheet>
  );
}

const styles = themedStyles(() => ({
  sections: { gap: 20 },
}));
