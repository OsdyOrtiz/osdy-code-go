import type { AnswerParams, Dialog, Event } from './protocol';

export type DialogQueues = ReadonlyMap<string, readonly Dialog[]>;
export type DialogEvent = Extract<Event, { event: 'dialog_opened' | 'dialog_closed' }>;

export function reduceDialogs(state: DialogQueues, frame: DialogEvent | { event: 'reset' }): DialogQueues {
  if (frame.event === 'reset') return state.size ? new Map() : state;

  const { agentId } = frame.data;
  const queue = state.get(agentId) ?? [];
  if (frame.event === 'dialog_opened') {
    const { dialog } = frame.data;
    const index = queue.findIndex(({ id }) => id === dialog.id);
    const next = index === -1 ? [...queue, dialog] : queue.map((item, i) => i === index ? dialog : item);
    return new Map(state).set(agentId, next);
  }

  const next = queue.filter(({ id }) => id !== frame.data.requestId);
  if (next.length === queue.length) return state;
  const result = new Map(state);
  if (next.length) result.set(agentId, next);
  else result.delete(agentId);
  return result;
}

/** Whether an opened dialog is absent from the queues: not an update of one already shown. */
export function isNewDialog(state: DialogQueues, { data: { agentId, dialog } }: Extract<DialogEvent, { event: 'dialog_opened' }>) {
  return !state.get(agentId)?.some(({ id }) => id === dialog.id);
}

export type DialogReply = { value: string } | { confirmed: boolean } | { cancelled: true };

export function answerParams(agentId: string, dialog: Dialog, reply: DialogReply): AnswerParams | undefined {
  const ids = { agentId, requestId: dialog.id };
  if ('cancelled' in reply) return { ...ids, cancelled: true };
  if (dialog.kind === 'confirm') return 'confirmed' in reply ? { ...ids, confirmed: reply.confirmed } : undefined;
  if (!('value' in reply) || (dialog.kind === 'editor' && dialog.truncated) ||
    (dialog.kind === 'select' && !dialog.options.includes(reply.value))) return undefined;
  return { ...ids, value: reply.value };
}
