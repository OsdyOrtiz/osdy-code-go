import { watchAgentFeedback } from '../agentFeedback';
import type { Connection } from '../connection';
import { feedback } from '../feedback';
import type { Item } from '../protocol';
import type { Listen, RemoteFrame } from '../screens/remoteEvents';

jest.mock('../feedback', () => ({ feedback: jest.fn() }));

let listeners: Set<(frame: RemoteFrame) => void>;
let listen: Listen;
let connection: { generation: number };
let unwatch: () => void;

beforeEach(() => {
  jest.mocked(feedback).mockClear();
  listeners = new Set();
  listen = jest.fn((_, listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  });
  connection = { generation: 1 };
  unwatch = watchAgentFeedback(connection as unknown as Connection, listen);
});
afterEach(() => unwatch());

const emit = (event: string, data: object) => { for (const listener of [...listeners]) listener({ event, data }); };
const user: Item = { kind: 'user', text: 'hola' };
const answer = (text: string, streaming = false, error?: string): Item =>
  ({ kind: 'assistant', blocks: [{ type: 'text', text }], streaming, ...(error !== undefined && { error }) });
const snapshot = (items: Item[] = [user], agentId = 'a') => emit('snapshot', { agentId, epoch: 1, omitted: 0, items });
const patch = (from: number, items: Item[], running: boolean, extra: object = {}) =>
  emit('patch', { agentId: 'a', epoch: 1, from, items, running, ...extra });
const calls = () => jest.mocked(feedback).mock.calls.map(([kind]) => kind);

test('a live run that ends with a finished answer gives success once, not while it streams', () => {
  snapshot();
  patch(1, [answer('Hol', true)], true);
  patch(1, [answer('Hola, listo', true)], true);
  expect(calls()).toEqual([]);
  patch(1, [answer('Hola, listo')], true);
  expect(calls()).toEqual([]);
  patch(2, [], false);
  expect(calls()).toEqual(['success']);
  // Repeated and stale frames change nothing.
  patch(2, [], false);
  patch(1, [answer('Hola, listo')], false);
  emit('patch', { agentId: 'a', epoch: 0, from: 1, items: [answer('otro')], running: false });
  expect(calls()).toEqual(['success']);
});

test('an answer that ends together with the run gives success', () => {
  snapshot();
  patch(1, [answer('listo')], false);
  expect(calls()).toEqual(['success']);
});

test('an agent error gives error; a stop, an empty answer or a cut answer gives nothing', () => {
  snapshot();
  patch(1, [answer('', false, 'No API key')], false);
  expect(calls()).toEqual(['error']);
  patch(2, [user, answer('a medias', true)], true);
  patch(3, [answer('a medias', false, 'Aborted')], false);
  patch(4, [user, answer('   ')], false);
  patch(6, [user, { kind: 'assistant', blocks: [{ type: 'thinking', text: 'pensando' }], streaming: false }], false);
  expect(calls()).toEqual(['error']);
});

test('running true→false without a live final answer gives nothing', () => {
  snapshot([user, answer('respuesta vieja')]);
  patch(2, [], true);
  patch(2, [], false);
  // An answer that announced tools is not the run's final answer.
  patch(2, [user, answer('voy a mirar'), { kind: 'tool', callId: 'c', name: 'bash', args: '{}', status: 'done', output: '' }], true);
  patch(5, [], false);
  expect(calls()).toEqual([]);
});

test('replays, malformed frames, unsubscribed agents and reconnects give nothing', () => {
  // A patch before its snapshot.
  patch(0, [user, answer('sin snapshot')], false);
  // A snapshot that replays a finished run.
  snapshot([user, answer('ya terminada')]);
  emit('patch', { agentId: 'a', epoch: 1, from: 2, items: [{ kind: 'assistant', streaming: 'no' }], running: false });
  snapshot();
  patch(1, [answer('casi', true)], true);
  // The connection reauthenticated: its old state is gone until a new snapshot.
  connection.generation = 2;
  patch(1, [answer('casi')], false);
  expect(calls()).toEqual([]);
});

test('watchers share one listener per connection, so a result plays once, and stop with the last one', () => {
  const second = watchAgentFeedback(connection as unknown as Connection, listen);
  expect(listen).toHaveBeenCalledTimes(1);
  snapshot();
  patch(1, [answer('listo')], false);
  expect(calls()).toEqual(['success']);
  unwatch();
  unwatch();
  expect(listeners.size).toBe(1);
  second();
  expect(listeners.size).toBe(0);
  snapshot();
  patch(1, [answer('otra')], false);
  expect(calls()).toEqual(['success']);
});
