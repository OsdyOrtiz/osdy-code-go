import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError, type Connection } from '../../../connection';
import type { Item, Surface } from '../../../protocol';
import { useSurfaces, type SurfaceActions, type SurfacesState } from '../useSurfaces';

const agentId = 'a1';
const request = jest.fn();
const connection = { request } as unknown as Connection;
const other = { request } as unknown as Connection;

const surface = (id: string, version: number): Surface => ({ id, version, kind: 'table', title: id, spec: {} });
const show = (callId: string, id: string, status = 'done') =>
  ({ kind: 'tool', callId, name: 'gentle_ui', args: '{}', status, output: '', ui: { id, action: 'show' } }) as Item;
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};

let state: SurfacesState & SurfaceActions;
function Probe({ onState, ...props }: {
  connection: Connection; generation: number; items?: Item[]; onState: (value: SurfacesState & SurfaceActions) => void;
}) {
  onState(useSurfaces({ agentId, ...props }));
  return null;
}

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  jest.useFakeTimers();
  request.mockReset();
  request.mockResolvedValue({ surfaces: [surface('t', 1)] });
  root = createRoot();
});
afterEach(() => {
  act(() => root.unmount());
  jest.useRealTimers();
});

const mount = (props: { connection?: Connection; generation?: number; items?: Item[] } = {}) => act(async () => {
  root.render(<Probe connection={props.connection ?? connection} generation={props.generation ?? 1} items={props.items}
    onState={(value) => { state = value; }} />);
});
const settle = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
const calls = () => request.mock.calls;

const running = [show('c1', 't', 'running')];
const finished = [show('c1', 't', 'done')];

test('fetches the surfaces when the opened chat holds surface items, and shows them', async () => {
  await mount({ items: running });
  expect(calls()).toEqual([['genui_surfaces', { agentId }, { generation: 1 }]]);
  expect(state.status).toBe('ready');
  expect(state.surfaces.get('t')).toEqual(surface('t', 1));
});

test('a chat without surface items asks nothing until one appears, then asks at once', async () => {
  await mount();
  await mount({ items: [{ kind: 'user', text: 'hola' } as Item] });
  await settle(1000);
  expect(calls()).toHaveLength(0);
  await mount({ items: [{ kind: 'user', text: 'hola' } as Item, ...running] });
  expect(calls()).toHaveLength(1);
});

test('a new or changed surface item fetches again once, after a quiet moment; other items do not', async () => {
  await mount({ items: running });
  request.mockResolvedValue({ surfaces: [surface('t', 2)] });
  await mount({ items: finished });
  await mount({ items: [...finished, show('c2', 't')] });
  expect(calls()).toHaveLength(1);
  await settle(299);
  expect(calls()).toHaveLength(1);
  await settle(1);
  expect(calls()).toHaveLength(2);
  expect(state.surfaces.get('t')?.version).toBe(2);

  await mount({ items: [...finished, show('c2', 't'), { kind: 'user', text: 'nice' } as Item] });
  await settle(1000);
  expect(calls()).toHaveLength(2);
});

test('only the latest answer is shown: a slow earlier answer is dropped', async () => {
  const slow = deferred<unknown>();
  request.mockReturnValueOnce(slow.promise);
  await mount({ items: running });
  request.mockResolvedValueOnce({ surfaces: [surface('t', 5)] });
  await mount({ items: finished });
  await settle(300);
  await act(async () => slow.resolve({ surfaces: [surface('t', 4)] }));
  expect(state.surfaces.get('t')?.version).toBe(5);
});

test('an answer arriving after the chat closed is ignored, and no pending refresh runs', async () => {
  const slow = deferred<unknown>();
  request.mockReturnValueOnce(slow.promise);
  await mount({ items: running });
  await mount({ items: finished });
  const seen = state;
  act(() => root.unmount());
  await act(async () => slow.resolve({ surfaces: [surface('t', 9)] }));
  await settle(1000);
  expect(state).toBe(seen);
  expect(calls()).toHaveLength(1);
  root = createRoot();
});

test('a new connection or generation starts over and drops answers for the old one', async () => {
  const slow = deferred<unknown>();
  request.mockReturnValueOnce(slow.promise);
  await mount({ items: running });
  request.mockResolvedValueOnce({ surfaces: [surface('n', 1)] });
  await mount({ connection: other, generation: 2, items: running });
  expect(calls().at(-1)).toEqual(['genui_surfaces', { agentId }, { generation: 2 }]);
  await act(async () => slow.resolve({ surfaces: [surface('old', 1)] }));
  expect([...state.surfaces.keys()]).toEqual(['n']);
});

test('an old desktop answering unknown_method is outdated and is not asked again until the connection changes', async () => {
  request.mockRejectedValue(new RemoteError('unknown_method'));
  await mount({ items: running });
  expect(state.status).toBe('outdated');
  await mount({ items: finished });
  await settle(1000);
  expect(calls()).toHaveLength(1);
  await mount({ items: finished, generation: 2 });
  expect(calls()).toHaveLength(2);
});

test('a failed fetch keeps the surfaces it had', async () => {
  await mount({ items: running });
  request.mockRejectedValueOnce(new RemoteError('not_ready'));
  await mount({ items: finished });
  await settle(300);
  expect(state.status).toBe('failed');
  expect(state.surfaces.get('t')?.version).toBe(1);
});

test('a surface cut from the list to fit the frame is asked for alone and filled in', async () => {
  const cut = { id: 'page', version: 2, kind: 'html', spec: null, truncated: true };
  const full = { id: 'page', version: 2, kind: 'html', spec: { html: '<p>hi</p>' } };
  request.mockImplementation(async (_method: string, params: { id?: string }) =>
    params.id ? { surfaces: [full] } : { surfaces: [surface('t', 1), cut] });
  await mount({ items: running });
  expect(calls()).toEqual([
    ['genui_surfaces', { agentId }, { generation: 1 }],
    ['genui_surfaces', { agentId, id: 'page' }, { generation: 1 }],
  ]);
  expect(state.surfaces.get('page')).toEqual(full);
  expect(state.surfaces.get('t')).toEqual(surface('t', 1));
});

test('a surface still too large alone stays truncated; a lone answer for an older list is dropped', async () => {
  const cut = { id: 'page', version: 2, kind: 'html', spec: null, truncated: true };
  const lone = deferred<unknown>();
  request.mockImplementation((_method: string, params: { id?: string }) =>
    params.id ? lone.promise : Promise.resolve({ surfaces: [cut] }));
  await mount({ items: running });
  request.mockImplementation(async (_method: string, params: { id?: string }) =>
    params.id ? { surfaces: [cut] } : { surfaces: [{ ...cut, version: 3 }] });
  await mount({ items: finished });
  await settle(300);
  await act(async () => lone.resolve({ surfaces: [{ id: 'page', version: 2, kind: 'html', spec: { html: 'old' } }] }));
  expect(state.surfaces.get('page')).toEqual({ ...cut, version: 3 });
});

test('an edit\'s adopted outcome is not taken back by a list asked for before it; a later list moves on', async () => {
  const slow = deferred<unknown>();
  await mount({ items: running });
  request.mockReturnValueOnce(slow.promise);
  await mount({ items: finished });
  await settle(300);
  await act(async () => state.adopt(surface('t', 2)));
  expect(state.surfaces.get('t')?.version).toBe(2);
  await act(async () => slow.resolve({ surfaces: [surface('t', 1)] }));
  expect(state.surfaces.get('t')?.version).toBe(2);
  request.mockResolvedValueOnce({ surfaces: [surface('t', 3)] });
  await mount({ items: [...finished, show('c2', 't')] });
  await settle(300);
  expect(state.surfaces.get('t')?.version).toBe(3);
  // An older outcome never replaces a newer surface.
  await act(async () => state.adopt(surface('t', 2)));
  expect(state.surfaces.get('t')?.version).toBe(3);
});

test('refetch asks for one surface alone and takes the desktop\'s answer', async () => {
  await mount({ items: running });
  request.mockResolvedValueOnce({ surfaces: [surface('t', 4)] });
  await act(async () => state.refetch('t'));
  expect(calls().at(-1)).toEqual(['genui_surfaces', { agentId, id: 't' }, { generation: 1 }]);
  expect(state.surfaces.get('t')?.version).toBe(4);
});
