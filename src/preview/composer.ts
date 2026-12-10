// Attachments stay simulated until the protocol carries them (phase 3b); models, effort,
// context, plan limits and compaction are real (`Composer` in src/protocol.ts).
export type PreviewAttachment = { id: string; name: string; simulated: true };

const wait = () => new Promise<void>((resolve) => setTimeout(resolve, 250));

export const composerPreview = {
  async attach(): Promise<PreviewAttachment> {
    await wait();
    return { id: 'preview-sample', name: 'ejemplo.txt', simulated: true };
  },
};
