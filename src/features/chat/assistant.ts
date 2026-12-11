import type { Item } from '../../protocol';

export type AssistantPart =
  | { kind: 'thinking'; text: string; live: boolean; index: number }
  | { kind: 'answer'; text: string; index: number };

type Assistant = Extract<Item, { kind: 'assistant' }>;

/**
 * What an assistant message shows, like the desktop: thoughts with text (the newest one live while it streams), and
 * the answer only once the message ends, whole; while it streams the working indicator stands in for it.
 */
export function assistantParts({ blocks, streaming }: Assistant): AssistantPart[] {
  return blocks.flatMap((block, index): AssistantPart[] => {
    if (block.type === 'thinking') {
      return block.text.trim() ? [{ kind: 'thinking', text: block.text, live: streaming && index === blocks.length - 1, index }] : [];
    }
    return !streaming && block.text ? [{ kind: 'answer', text: block.text, index }] : [];
  });
}

/** Whether the newest item is an answer still being written, so the working indicator shows. */
export function answerStreaming(items: readonly Item[] | undefined) {
  const last = items?.at(-1);
  return last?.kind === 'assistant' && last.streaming;
}
