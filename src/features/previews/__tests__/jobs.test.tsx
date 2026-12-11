import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError, type Connection } from '../../../connection';
import type { Activity, Job } from '../../../protocol';
import { setLanguage } from '../../../strings';
import { PreviewsSheet } from '../PreviewsSheet';
import { useJobCancel } from '../useJobCancel';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    StyleSheet, Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View',
    useWindowDimensions: () => ({ width: 392, height: 800 }),
  };
});
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView' }));
jest.mock('../../../ui/Spinner', () => ({ Spinner: 'Spinner' }));

const agentId = 'a3';
const generation = 4;
const NOW = Date.UTC(2026, 6, 15, 12, 0);
const request = jest.fn();
const connection = { generation, request } as unknown as Connection;
const api: Job = { id: 'job-1', label: 'API backend :5092', status: 'running', startedAt: NOW - 125_000 };
const web: Job = { id: 'job-2', label: 'npm run dev', status: 'running' };
const done: Job = { id: 'job-3', label: 'old build', status: 'exited', exitCode: 0, startedAt: NOW - 9_000, endedAt: NOW };
const activityOf = (jobs: Job[]): Activity => ({ subagents: [], jobs, todos: [] });

type Handler = (params: Record<string, unknown>) => unknown;
let handlers: Record<string, Handler>;
let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  jest.clearAllMocks();
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  handlers = { list_previews: () => ({ previews: [{ id: 'p1', url: 'http://localhost:5173/' }] }), cancel_job: () => ({}) };
  request.mockImplementation(async (method: string, params: Record<string, unknown>) => {
    const result = handlers[method]?.(params);
    if (result instanceof Error) throw result;
    return result;
  });
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  jest.restoreAllMocks();
  setLanguage('es');
});

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};
const calls = (method: string) => request.mock.calls.filter(([name]) => name === method);

describe('useJobCancel', () => {
  let hook: ReturnType<typeof useJobCancel>;
  function Harness({ jobs }: { jobs: Job[] }) {
    hook = useJobCancel({ agentId, connection, generation, jobs });
    return null;
  }
  const render = (jobs: Job[]) => act(async () => { root.render(<Harness jobs={jobs} />); });
  const stop = (jobId: string) => act(async () => { void hook.stop(jobId); });

  test('sends cancel_job with the agent, the job and the generation; busy until the job leaves running', async () => {
    await render([api, web]);
    expect(hook.rows).toEqual({});
    await stop('job-1');
    expect(calls('cancel_job')).toEqual([['cancel_job', { agentId, jobId: 'job-1' }, { generation }]]);
    // `{}` only means the cancel was sent: the row stays busy until activity reports the end.
    expect(hook.rows['job-1']).toEqual({ busy: true });
    expect(hook.rows['job-2']).toBeUndefined();
    await stop('job-1');
    expect(calls('cancel_job')).toHaveLength(1);
    await render([{ ...api, status: 'exited', exitCode: 137 }, web]);
    expect(hook.rows['job-1']).toBeUndefined();
  });

  test('a job that disappears from activity drops its busy row', async () => {
    await render([api, web]);
    await stop('job-2');
    expect(hook.rows['job-2']).toEqual({ busy: true });
    await render([api]);
    expect(hook.rows['job-2']).toBeUndefined();
  });

  test.each([
    ['unsupported', new RemoteError('unsupported', 'cancel_job is not offered'), { text: 'Este agente no puede detener trabajos en segundo plano.' }],
    ['unknown_method', new RemoteError('unknown_method', 'Unknown method cancel_job'), 'outdated'],
    ['not_ready', new RemoteError('not_ready', 'The agent is not ready'), { text: 'The agent is not ready' }],
    ['not_found', new RemoteError('not_found', 'No agent a3'), { text: 'No agent a3' }],
    ['a code without a message', new RemoteError('timeout'), { text: 'No se pudo detener el trabajo.' }],
  ])('%s ends the busy state with its own line', async (_name, error, problem) => {
    handlers.cancel_job = () => error;
    await render([api, web]);
    await stop('job-1');
    expect(hook.rows['job-1']).toEqual({ busy: false, problem });
    expect(hook.rows['job-2']).toBeUndefined();
  });

  test('an answer arriving after unmount is dropped', async () => {
    const answer = deferred<unknown>();
    handlers.cancel_job = () => answer.promise;
    await render([api]);
    await stop('job-1');
    const last = hook;
    act(() => root.unmount());
    await act(async () => answer.reject(new RemoteError('not_ready', 'late')));
    expect(last.rows['job-1']).toEqual({ busy: true });
    root = createRoot({ textComponentTypes: ['Text'] });
  });
});

describe('the previews sheet', () => {
  const all = (match: (node: Root['container']) => boolean) => root.container.queryAll(match);
  const texts = () => all((node) => node.type === 'Text').map((node) => node.children.join(''));
  const control = (label: string) => {
    const targets = all((node) => node.type === 'Pressable' && node.props.accessibilityLabel === label);
    expect(targets).toHaveLength(1);
    return targets[0];
  };
  const press = (label: string) => act(async () => { control(label).props.onPress(); });
  const flat = (style: unknown) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
  const mount = (activity: Activity | null | undefined) => act(async () => {
    root.render(<PreviewsSheet agentId={agentId} connection={connection} generation={generation} activity={activity}
      onClose={jest.fn()} />);
  });

  test('lists the running jobs below the previews with a 44 dp Detener each; exited jobs are hidden', async () => {
    await mount(activityOf([api, done, web]));
    const all_ = texts();
    expect(all_).toEqual(expect.arrayContaining(['localhost:5173', 'Trabajos en segundo plano', 'API backend :5092', '2:05',
      'npm run dev']));
    expect(all_).not.toContain('old build');
    expect(all_.indexOf('localhost:5173')).toBeLessThan(all_.indexOf('Trabajos en segundo plano'));
    expect(all_.filter((text) => text === 'Detener')).toHaveLength(2);
    for (const label of ['Detener API backend :5092', 'Detener npm run dev']) {
      const style = flat(control(label).props.style({ pressed: false }));
      expect(style.minHeight).toBeGreaterThanOrEqual(44);
      expect(style.minWidth).toBeGreaterThanOrEqual(44);
    }
  });

  test('Detener sends cancel_job, shows Deteniendo… until the job exits, and errors stay on their row', async () => {
    await mount(activityOf([api, web]));
    await press('Detener API backend :5092');
    expect(calls('cancel_job')).toEqual([['cancel_job', { agentId, jobId: 'job-1' }, { generation }]]);
    expect(texts()).toContain('Deteniendo…');
    expect(control('Detener API backend :5092').props.accessibilityState).toEqual({ busy: true, disabled: true });
    expect(control('Detener npm run dev').props.accessibilityState).toEqual({ busy: false, disabled: false });

    handlers.cancel_job = () => new RemoteError('unknown_method');
    await press('Detener npm run dev');
    const row = all((node) => node.props.testID === 'job-job-2')[0];
    expect(row.queryAll((node) => node.type === 'Text').map((node) => node.children.join('')))
      .toContain('Actualiza Osdy Code Desktop para detener trabajos en segundo plano.');

    await mount(activityOf([{ ...api, status: 'exited', exitCode: 137 }, web]));
    expect(texts()).not.toContain('API backend :5092');
    expect(texts()).not.toContain('Deteniendo…');
  });

  test('without running jobs the section says so', async () => {
    await mount(activityOf([done]));
    expect(texts()).toEqual(expect.arrayContaining(['Trabajos en segundo plano', 'Sin trabajos corriendo.']));
    expect(texts()).not.toContain('Detener');
    await mount(null);
    expect(texts()).toContain('Sin trabajos corriendo.');
  });

  test('English copy', async () => {
    setLanguage('en');
    handlers.cancel_job = () => new RemoteError('unsupported', 'x');
    await mount(activityOf([api]));
    expect(texts()).toEqual(expect.arrayContaining(['Background jobs', 'Stop']));
    await press('Stop API backend :5092');
    expect(texts()).toContain('This agent cannot stop background jobs.');
    handlers.cancel_job = () => deferred<unknown>().promise;
    await press('Stop API backend :5092');
    expect(texts()).toContain('Stopping…');
    await mount(activityOf([]));
    expect(texts()).toContain('No jobs running.');
  });
});
