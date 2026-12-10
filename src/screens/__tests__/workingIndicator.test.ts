import type { Item } from '../../protocol';
import { workingKind } from '../WorkingIndicator';

const tool = (name: string, status: 'running' | 'done') =>
  ({ kind: 'tool', callId: '1', name, args: '{}', status, output: '' }) as unknown as Item;

test('the working word follows the newest wire item, like the desktop row', () => {
  expect(workingKind(undefined)).toBe('thinking');
  expect(workingKind([{ kind: 'user', text: 'hola' } as Item])).toBe('thinking');
  expect(workingKind([{ kind: 'assistant', blocks: [{ type: 'thinking', text: '…' }], streaming: true } as unknown as Item]))
    .toBe('thinking');
  expect(workingKind([tool('Read', 'running')])).toBe('exploring');
  expect(workingKind([tool('grep', 'running')])).toBe('exploring');
  expect(workingKind([tool('edit', 'running')])).toBe('editing');
  expect(workingKind([tool('bash', 'running')])).toBe('running');
  expect(workingKind([{ kind: 'shell', command: 'npm test', status: 'running', output: '' } as unknown as Item])).toBe('running');
  expect(workingKind([tool('Read', 'done')])).toBe('working');
  expect(workingKind([{ kind: 'assistant', blocks: [{ type: 'text', text: 'ok' }], streaming: true } as unknown as Item]))
    .toBe('working');
});
