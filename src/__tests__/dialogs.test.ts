import { answerParams, isNewDialog, reduceDialogs, type DialogQueues } from '../dialogs';
import type { Dialog } from '../protocol';

const first: Dialog = { id: 'one', kind: 'confirm', title: 'Confirm', message: 'Continue?' };
const second: Dialog = { id: 'two', kind: 'input', title: 'Input', placeholder: 'Name' };
const select: Dialog = { id: 'three', kind: 'select', title: 'Select', options: ['  café\n', 'Other'], truncated: true };
const editor: Dialog = { id: 'four', kind: 'editor', title: 'Edit', prefill: 'Original' };

function open(state: DialogQueues, agentId: string, dialog: Dialog) {
  return reduceDialogs(state, { event: 'dialog_opened', data: { agentId, dialog } });
}

function close(state: DialogQueues, agentId: string, requestId: string) {
  return reduceDialogs(state, { event: 'dialog_closed', data: { agentId, requestId } });
}

const empty: DialogQueues = new Map();

describe('dialog queues', () => {
  test('appends opened dialogs in arrival order', () => {
    const opened = open(empty, 'a', first);
    expect(open(opened, 'a', second)).toEqual(new Map([['a', [first, second]]]));
    expect(opened).toEqual(new Map([['a', [first]]]));
    expect(empty.size).toBe(0);
  });

  test('replaces an existing request in place', () => {
    const state = open(open(empty, 'a', first), 'a', second);
    const updated = { ...first, message: 'Changed' };
    expect(open(state, 'a', updated)).toEqual(new Map([['a', [updated, second]]]));
    expect(state).toEqual(new Map([['a', [first, second]]]));
  });

  test('removes only the closed request, then removes the empty queue', () => {
    const state = open(open(empty, 'a', first), 'a', second);
    expect(close(state, 'a', 'missing')).toBe(state);
    const remaining = close(state, 'a', first.id);
    expect(remaining).toEqual(new Map([['a', [second]]]));
    expect(close(remaining, 'a', second.id)).toEqual(new Map());
  });

  test('keeps the same request ID separate across agents', () => {
    const state = open(open(empty, 'a', first), 'b', first);
    const updated = { ...first, title: 'Updated' };
    expect(open(state, 'b', updated)).toEqual(new Map([['a', [first]], ['b', [updated]]]));
    expect(close(state, 'a', first.id)).toEqual(new Map([['b', [first]]]));
  });

  test('reset clears every agent queue', () => {
    const state = open(open(empty, 'a', first), 'b', second);
    expect(reduceDialogs(state, { event: 'reset' })).toEqual(new Map());
    expect(state.size).toBe(2);
  });
});

test('a dialog is new unless the same request is already queued for the same agent', () => {
  const opened = (agentId: string, dialog: Dialog) => ({ event: 'dialog_opened' as const, data: { agentId, dialog } });
  const state = open(empty, 'a', first);
  expect(isNewDialog(empty, opened('a', first))).toBe(true);
  expect(isNewDialog(state, opened('a', { ...first, title: 'Updated' }))).toBe(false);
  expect(isNewDialog(state, opened('a', second))).toBe(true);
  expect(isNewDialog(state, opened('b', first))).toBe(true);
  expect(isNewDialog(close(state, 'a', first.id), opened('a', first))).toBe(true);
});

describe('dialog answers', () => {
  test.each([true, false])('confirm sends only confirmed: %s', (confirmed) => {
    expect(answerParams('a', first, { confirmed })).toEqual({ agentId: 'a', requestId: first.id, confirmed });
  });

  test('select sends only value, with the received option text unchanged', () => {
    const value = select.options[0];
    expect(answerParams('a', select, { value })).toEqual({ agentId: 'a', requestId: select.id, value: '  café\n' });
  });

  test.each([second, editor])('$kind sends only value, preserving whitespace', (dialog) => {
    const value = '  edited\n';
    expect(answerParams('a', dialog, { value })).toEqual({ agentId: 'a', requestId: dialog.id, value });
  });

  test.each([first, select, second, editor, { ...editor, truncated: true as const }])(
    '$kind can send only cancelled', (dialog) => {
      expect(answerParams('a', dialog, { cancelled: true })).toEqual({ agentId: 'a', requestId: dialog.id, cancelled: true });
    },
  );

  test('refuses a value for a truncated editor', () => {
    expect(answerParams('a', { ...editor, truncated: true }, { value: 'Incomplete' })).toBeUndefined();
  });

  test('refuses the wrong reply field for a kind or text outside the received options', () => {
    expect(answerParams('a', first, { value: 'Yes' })).toBeUndefined();
    expect(answerParams('a', second, { confirmed: true })).toBeUndefined();
    expect(answerParams('a', select, { value: 'café' })).toBeUndefined();
  });
});
