import { useState } from 'react';
import { composerPreview, type PreviewAttachment } from '../../preview/composer';

/** Attachments stay simulated until the protocol carries them (phase 3b). */
export function useComposerPreview() {
  const [attachments, setAttachments] = useState<PreviewAttachment[]>([]);
  const [attaching, setAttaching] = useState(false);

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

  return { attachments, attaching, attach, removeAttachment };
}
