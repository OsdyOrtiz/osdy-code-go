import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import * as WebBrowser from 'expo-web-browser';
import { RemoteError, type Connection } from '../../../connection';
import { setLanguage } from '../../../strings';
import { PreviewsSection } from '..';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return { StyleSheet, Pressable: 'Pressable', Text: 'Text', View: 'View' };
});
jest.mock('../../../ui/Spinner', () => ({ Spinner: 'Spinner' }));

const agentId = 'a3';
const generation = 4;
const request = jest.fn();
const connection = { generation, request } as unknown as Connection;
const openBrowser = WebBrowser.openBrowserAsync as jest.Mock;
const vite = { id: 'p1', url: 'http://localhost:5173/' };
const next = { id: 'p2', url: 'http://127.0.0.1:3000/admin?x=1' };

type Handler = (params: Record<string, unknown>) => unknown;
let handlers: Record<string, Handler>;
let opens: number;
let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  jest.clearAllMocks();
  opens = 0;
  handlers = {
    list_previews: () => ({ previews: [next, vite] }),
    open_preview: ({ previewId }) => ({ url: `http://100.1.2.3:5000/__osdy_preview?token=t${++opens}&p=${String(previewId)}` }),
  };
  request.mockImplementation(async (method: string, params: Record<string, unknown>) => {
    const result = handlers[method]?.(params);
    if (result instanceof Error) throw result;
    return result;
  });
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
});

const mount = () => act(async () => {
  root.render(<PreviewsSection agentId={agentId} connection={connection} generation={generation} />);
});
const all = (match: (node: Root['container']) => boolean) => root.container.queryAll(match);
const texts = () => all((node) => node.type === 'Text').map((node) => node.children.join(''));
const control = (label: string) => {
  const targets = all((node) => node.type === 'Pressable' && node.props.accessibilityLabel === label);
  expect(targets).toHaveLength(1);
  return targets[0];
};
const press = (label: string) => act(async () => { control(label).props.onPress(); });
const calls = (method: string) => request.mock.calls.filter(([name]) => name === method);
const flat = (style: unknown) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};

test('lists the agent\'s previews newest first by host:port and path, with 44 dp targets', async () => {
  await mount();
  expect(calls('list_previews')).toEqual([['list_previews', { agentId }, { generation }]]);
  expect(texts()).toEqual(expect.arrayContaining(['127.0.0.1:3000/admin', 'localhost:5173']));
  expect(texts().indexOf('127.0.0.1:3000/admin')).toBeLessThan(texts().indexOf('localhost:5173'));
  for (const label of ['Abrir 127.0.0.1:3000/admin en el navegador', 'Abrir localhost:5173 en el navegador', 'Actualizar']) {
    const style = flat(control(label).props.style({ pressed: false }));
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(style.minWidth ?? 44).toBeGreaterThanOrEqual(44);
  }
});

test('shows the loading line, then the empty state when the agent has no dev server', async () => {
  const list = deferred<unknown>();
  handlers.list_previews = () => list.promise;
  await mount();
  expect(texts()).toContain('Buscando servidores…');
  await act(async () => list.resolve({ previews: [] }));
  expect(texts()).toContain('Sin servidores de desarrollo detectados. Cuando el agente inicie uno (por ejemplo con npm run dev), su dirección aparecerá aquí para abrirla en el navegador.');
  expect(texts()).not.toContain('Buscando servidores…');
});

test('tapping asks the desktop for a fresh one-time URL on every open and opens it in the system browser', async () => {
  await mount();
  await press('Abrir localhost:5173 en el navegador');
  await press('Abrir localhost:5173 en el navegador');
  expect(calls('open_preview')).toEqual([
    ['open_preview', { agentId, previewId: 'p1' }, { generation }],
    ['open_preview', { agentId, previewId: 'p1' }, { generation }],
  ]);
  expect(openBrowser.mock.calls.map(([url]) => url)).toEqual([
    'http://100.1.2.3:5000/__osdy_preview?token=t1&p=p1',
    'http://100.1.2.3:5000/__osdy_preview?token=t2&p=p1',
  ]);
});

test('a row is busy while it opens: spinner, busy state, repeated taps ignored, other rows usable', async () => {
  const opened = deferred<unknown>();
  handlers.open_preview = () => opened.promise;
  await mount();
  await press('Abrir localhost:5173 en el navegador');
  const row = control('Abrir localhost:5173 en el navegador');
  expect(row.props.accessibilityState).toEqual({ busy: true, disabled: true });
  expect(row.queryAll((node) => node.type === 'Spinner')).toHaveLength(1);
  expect(control('Abrir 127.0.0.1:3000/admin en el navegador').props.accessibilityState).toEqual({ busy: false, disabled: false });
  await press('Abrir localhost:5173 en el navegador');
  expect(calls('open_preview')).toHaveLength(1);
  await act(async () => opened.resolve({ url: 'http://100.1.2.3:5000/__osdy_preview?token=z&next=%2F' }));
  expect(openBrowser).toHaveBeenCalledWith('http://100.1.2.3:5000/__osdy_preview?token=z&next=%2F');
  expect(control('Abrir localhost:5173 en el navegador').props.accessibilityState).toEqual({ busy: false, disabled: false });
  expect(all((node) => node.type === 'Spinner')).toHaveLength(0);
});

test('a stopped dev server shows the desktop\'s message under that row only, cleared by the next good open', async () => {
  handlers.open_preview = () => new RemoteError('not_ready', 'The dev server is not running');
  await mount();
  await press('Abrir localhost:5173 en el navegador');
  expect(openBrowser).not.toHaveBeenCalled();
  expect(texts().filter((text) => text === 'The dev server is not running')).toHaveLength(1);
  const row = all((node) => node.props.testID === 'preview-p1')[0];
  expect(row.queryAll((node) => node.type === 'Text').map((node) => node.children.join('')))
    .toContain('The dev server is not running');

  handlers.open_preview = () => ({ url: 'http://100.1.2.3:5000/__osdy_preview?token=ok&next=%2F' });
  await press('Abrir localhost:5173 en el navegador');
  expect(texts()).not.toContain('The dev server is not running');
});

test('a missing preview and an old desktop show their own lines; a browser failure is reported', async () => {
  handlers.open_preview = () => new RemoteError('not_found', 'No preview p1');
  await mount();
  await press('Abrir localhost:5173 en el navegador');
  expect(texts()).toContain('Esta vista previa ya no está disponible. Actualiza la lista.');
  handlers.open_preview = () => new RemoteError('unknown_method');
  await press('Abrir 127.0.0.1:3000/admin en el navegador');
  expect(texts()).toContain('Actualiza Osdy Code Desktop para abrir las vistas previas.');

  handlers.open_preview = () => ({ url: 'http://100.1.2.3:5000/x' });
  openBrowser.mockRejectedValueOnce(new Error('no browser'));
  await press('Abrir localhost:5173 en el navegador');
  expect(texts()).toContain('No se pudo abrir el navegador.');
});

test('an old desktop answering unknown_method to the list asks to update it; Refresh asks again', async () => {
  handlers.list_previews = () => new RemoteError('unknown_method');
  await mount();
  expect(texts()).toContain('Actualiza Osdy Code Desktop para abrir las vistas previas.');
  handlers.list_previews = () => ({ previews: [vite] });
  await press('Actualizar');
  expect(calls('list_previews')).toHaveLength(2);
  expect(texts()).toContain('localhost:5173');
  expect(texts()).not.toContain('Actualiza Osdy Code Desktop para abrir las vistas previas.');
});

test('only the latest list answer is shown', async () => {
  const slow = deferred<unknown>();
  handlers.list_previews = () => slow.promise;
  await mount();
  handlers.list_previews = () => ({ previews: [vite] });
  await press('Actualizar');
  await act(async () => slow.resolve({ previews: [next] }));
  expect(texts()).toContain('localhost:5173');
  expect(texts()).not.toContain('127.0.0.1:3000/admin');
});

test('an answer arriving after the section closed is ignored', async () => {
  const opened = deferred<unknown>();
  handlers.open_preview = () => opened.promise;
  await mount();
  await press('Abrir localhost:5173 en el navegador');
  act(() => root.unmount());
  await act(async () => opened.resolve({ url: 'http://100.1.2.3:5000/x' }));
  expect(openBrowser).not.toHaveBeenCalled();
  root = createRoot({ textComponentTypes: ['Text'] });
});

test('English copy', async () => {
  setLanguage('en');
  handlers.list_previews = () => ({ previews: [] });
  await mount();
  expect(texts()).toContain('No dev servers detected. When the agent starts one (for example with npm run dev), its address shows up here to open in the browser.');
  control('Refresh');
});
