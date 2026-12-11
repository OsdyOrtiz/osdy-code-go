import type { Connection } from '../../connection';
import { ComposerSheet } from '../composer/parts';
import { previewsCopy } from './copy';
import { PreviewsSection } from './PreviewsSection';

/** The agent's dev-server previews in a sheet, opened from the chat header beside the agent panel button. */
export function PreviewsSheet({ onClose, ...props }: {
  agentId: string; connection: Connection; generation: number; onClose: () => void;
}) {
  return (
    <ComposerSheet title={previewsCopy().button} onClose={onClose}>
      <PreviewsSection {...props} />
    </ComposerSheet>
  );
}
