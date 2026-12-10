import type { Item } from '../../protocol';
import { workingKind } from '../WorkingIndicator';

const tool = (name: string, status: 'running' | 'done') =>
  ({ kind: 'tool', callId: '1', name, args: '{}', status, output: '' }) as unknown as Item;

test('the working word follows the newest wire item, like the desktop row', () => {
  expect(workingKind(undefined)).toBe('thinking');
  expect(workingKind([{ kind: 'user', text: 'hola' } as Item])).toBe('thinking');
  expect(workingKind([{ kind: 'assistant', blocks: [{ type: 'thinking', text: '…' }], streaming: true } as unknown as Item]))
    .toBe('thinking');
  expect(workingKind([tool('Read', 'running')])).toBe('read');
  expect(workingKind([tool('grep', 'running')])).toBe('search');
  expect(workingKind([tool('edit', 'running')])).toBe('edit');
  expect(workingKind([tool('bash', 'running')])).toBe('command');
  expect(workingKind([tool('web_search', 'running')])).toBe('web');
  expect(workingKind([tool('spawn_agent', 'running')])).toBe('subagent');
  expect(workingKind([{ kind: 'shell', command: 'npm test', status: 'running', output: '' } as unknown as Item])).toBe('command');
  expect(workingKind([tool('Read', 'done')])).toBe('other');
  expect(workingKind([{ kind: 'assistant', blocks: [{ type: 'text', text: 'ok' }], streaming: true } as unknown as Item]))
    .toBe('other');
});

test('each action keeps the desktop sprite color', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { actionColors } = require('../PawMorph') as typeof import('../PawMorph');
  expect(Object.keys(actionColors)).toEqual(['thinking', 'read', 'edit', 'command', 'search', 'web', 'subagent', 'other']);
  expect(new Set(Object.values(actionColors)).size).toBe(8);
});
