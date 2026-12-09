import { useState } from 'react';
import { composerCapabilities, composerPreview, type ComposerSelection, type PreviewAttachment } from '../../preview/composer';

export function useComposerPreview() {
  const [selection, setSelection] = useState<ComposerSelection>(composerCapabilities.selection);
  const [context, setContext] = useState(composerCapabilities.context);
  const [attachments, setAttachments] = useState<PreviewAttachment[]>([]);
  const [attaching, setAttaching] = useState(false);
  const [sheet, setSheet] = useState<'model' | 'context' | null>(null);

  async function attach() {
    if (attaching) return;
    setAttaching(true);
    try {
      const attachment = await composerPreview.attach();
      setAttachments((pending) => pending.some(({ id }) => id === attachment.id) ? pending : [...pending, attachment]);
    } finally {
      setAttaching(false);
    }
  }

  function removeAttachment(id: string) {
    setAttachments((pending) => pending.filter((attachment) => attachment.id !== id));
  }

  async function compact() {
    const result = await composerPreview.compact(context);
    setContext(result.context);
  }

  const { models, efforts, quota } = composerCapabilities;
  return { models, efforts, quota, selection, setSelection, context, compact, attachments, attaching, attach, removeAttachment, sheet, setSheet };
}
