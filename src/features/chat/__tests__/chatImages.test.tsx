import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError, type Connection } from '../../../connection';
import type { ImageRef, Item } from '../../../protocol';
import { feedback } from '../../../feedback';
import { setLanguage } from '../../../strings';
import { ChatImagesProvider, ChatItem } from '..';
import { transcriptImage } from '../images/download';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return { StyleSheet, View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', Image: 'Image',
    Modal: 'Modal', Linking: { openURL: jest.fn() } };
});
jest.mock('../../../ui/Spinner', () => ({ Spinner: 'Spinner' }));
jest.mock('../../../feedback', () => ({ feedback: jest.fn() }));

// Node's hash without Node's types; an image's id is its SHA-256.
type NodeCrypto = { createHash(algorithm: 'sha256'): { update(data: Uint8Array): { digest(encoding: 'hex'): string } } };
const mockSha256 = (bytes: Uint8Array) =>
  jest.requireActual<NodeCrypto>('crypto').createHash('sha256').update(bytes).digest('hex');
const mockFromBase64 = (data: string) => Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
const toBase64 = (bytes: Uint8Array) => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

// An in-memory disk: uri -> bytes.
const mockDisk = new Map<string, Uint8Array>();
jest.mock('expo-file-system', () => {
  const join = (parts: ({ uri: string } | string)[]) =>
    parts.map((part) => typeof part === 'string' ? part : part.uri).join('/');
  class Directory {
    uri: string;
    constructor(...parts: ({ uri: string } | string)[]) { this.uri = join(parts); }
    create() {}
  }
  class File {
    uri: string;
    constructor(...parts: ({ uri: string } | string)[]) { this.uri = join(parts); }
    get exists() { return mockDisk.has(this.uri); }
    write(content: string, options?: { encoding?: string; append?: boolean }) {
      if (options?.encoding !== 'base64') throw new Error('expected base64');
      const previous = options.append ? mockDisk.get(this.uri) ?? new Uint8Array() : new Uint8Array();
      const bytes = mockFromBase64(content);
      const next = new Uint8Array(previous.length + bytes.length);
      next.set(previous);
      next.set(bytes, previous.length);
      mockDisk.set(this.uri, next);
    }
    delete() { mockDisk.delete(this.uri); }
    async digest() { return mockSha256(mockDisk.get(this.uri) ?? new Uint8Array()); }
    async move(destination: { uri: string }) {
      mockDisk.set(destination.uri, mockDisk.get(this.uri)!);
      mockDisk.delete(this.uri);
      this.uri = destination.uri;
    }
  }
  return { Directory, File, Paths: { cache: new Directory('file:///cache') } };
});

type Call = { method: string; params: Record<string, unknown>; resolve: (value: unknown) => void; reject: (error: unknown) => void };
let calls: Call[];
const connection = {
  generation: 1,
  request: jest.fn((method: string, params: Record<string, unknown>) =>
    new Promise((resolve, reject) => calls.push({ method, params, resolve, reject }))),
} as unknown as Connection;

const CHUNK = 524288;
let fill = 0;
/** Distinct bytes per call, so no test finds another's image in the cache. */
const picture = (size = 3000) => {
  const bytes = new Uint8Array(size).fill(++fill);
  const ref: ImageRef = { id: mockSha256(bytes), mime: 'image/png', size };
  return { bytes, ref, uri: `file:///cache/chat-images/${ref.id}` };
};
const chunk = (bytes: Uint8Array, offset: number) =>
  ({ data: toBase64(bytes.subarray(offset, offset + CHUNK)), offset, total: bytes.length, mime: 'image/png' });
const flush = () => act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); });
const pending = () => calls.filter((call) => call.resolve !== done);
const done = () => {};
/** Answers the call at `index` with the chunk of `bytes` it asks for. */
async function answer(index: number, bytes: Uint8Array) {
  const call = calls[index];
  const { resolve } = call;
  call.resolve = done;
  await act(async () => resolve(chunk(bytes, call.params.offset as number)));
  await flush();
}
/** Answers every new call for `bytes` (by its id, or any source) until the image is whole. */
async function serve(bytes: Uint8Array) {
  const id = mockSha256(bytes);
  for (let index = 0; index < calls.length; index++) {
    const { resolve, params: p } = calls[index];
    if (resolve !== done && (p.image === undefined || p.image === id)) await answer(index, bytes);
  }
}
const params = () => calls.map(({ method, params: p }) => ({ method, params: p }));

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  calls = [];
  mockDisk.clear();
  setLanguage('es');
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(async () => {
  act(() => root.unmount());
  // Every download ends, so the next test starts with free slots.
  for (const call of pending()) {
    const { reject } = call;
    call.resolve = done;
    reject(new RemoteError('not_found'));
  }
  await flush();
  setLanguage('es');
});

describe('download', () => {
  test('asks chunk after chunk until total, verifies and keeps the image by id', async () => {
    const { bytes, ref, uri } = picture(CHUNK * 2 + 10);
    const result = transcriptImage(connection, 1, 'a1', { image: ref }).promise;
    await flush();
    await serve(bytes);
    await expect(result).resolves.toBe(uri);
    expect(params()).toEqual([0, CHUNK, CHUNK * 2].map((offset) =>
      ({ method: 'transcript_image', params: { agentId: 'a1', image: ref.id, offset } })));
    expect(mockDisk.get(uri)).toEqual(bytes);
    // Cached: no second download, also for another agent.
    await expect(transcriptImage(connection, 1, 'a2', { image: ref }).promise).resolves.toBe(uri);
    expect(calls).toHaveLength(3);
  });

  test('an echoed offset that is not the one asked for fails without caching', async () => {
    const { bytes, ref, uri } = picture(CHUNK + 10);
    const result = transcriptImage(connection, 1, 'a1', { image: ref }).promise;
    const failure = expect(result).rejects.toMatchObject({ code: 'bad_response' });
    await flush();
    await answer(0, bytes);
    const { resolve } = calls[1];
    calls[1].resolve = done;
    await act(async () => resolve({ ...chunk(bytes, CHUNK), offset: CHUNK - 1 }));
    await failure;
    expect(mockDisk.has(uri)).toBe(false);
  });

  test('bytes that are not the referenced image fail', async () => {
    const { ref, uri } = picture(100);
    const result = transcriptImage(connection, 1, 'a1', { image: ref }).promise;
    const failure = expect(result).rejects.toMatchObject({ code: 'bad_response' });
    await flush();
    await answer(0, new Uint8Array(100).fill(255));
    await failure;
    expect(mockDisk.has(uri)).toBe(false);
  });

  test('a source whose total changes starts over from offset 0 and asks by src', async () => {
    const first = new Uint8Array(CHUNK + 5).fill(++fill);
    const { bytes: changed, uri } = picture(CHUNK + 50);
    const result = transcriptImage(connection, 1, 'a1', { src: 'docs/changing.png' }).promise;
    await flush();
    await answer(0, first);
    await answer(1, changed);
    await serve(changed);
    await expect(result).resolves.toBe(uri);
    expect(params().map(({ params: p }) => p)).toEqual([
      { agentId: 'a1', src: 'docs/changing.png', offset: 0 },
      { agentId: 'a1', src: 'docs/changing.png', offset: CHUNK },
      { agentId: 'a1', src: 'docs/changing.png', offset: 0 },
      { agentId: 'a1', src: 'docs/changing.png', offset: CHUNK },
    ]);
    expect(mockDisk.get(uri)).toEqual(changed);
  });

  test('a source is kept per agent for this session', async () => {
    const { bytes, uri } = picture();
    const first = transcriptImage(connection, 1, 'a1', { src: 'shot.png' }).promise;
    await flush();
    await serve(bytes);
    await expect(first).resolves.toBe(uri);
    await expect(transcriptImage(connection, 1, 'a1', { src: 'shot.png' }).promise).resolves.toBe(uri);
    expect(calls).toHaveLength(1);
    void transcriptImage(connection, 1, 'a2', { src: 'shot.png' }).promise.catch(() => {});
    await flush();
    expect(calls.map(({ params: p }) => p)).toEqual([
      { agentId: 'a1', src: 'shot.png', offset: 0 }, { agentId: 'a2', src: 'shot.png', offset: 0 }]);
  });

  test('concurrent asks share one download; at most two run at a time', async () => {
    const [a, b, c] = [picture(), picture(), picture()];
    const first = transcriptImage(connection, 1, 'a1', { image: a.ref }).promise;
    const again = transcriptImage(connection, 1, 'a1', { image: a.ref }).promise;
    const second = transcriptImage(connection, 1, 'a1', { image: b.ref }).promise;
    const third = transcriptImage(connection, 1, 'a1', { image: c.ref }).promise;
    await flush();
    expect(calls.map(({ params: p }) => p.image)).toEqual([a.ref.id, b.ref.id]);
    await answer(0, a.bytes);
    await expect(first).resolves.toBe(a.uri);
    await expect(again).resolves.toBe(a.uri);
    expect(calls.map(({ params: p }) => p.image)).toEqual([a.ref.id, b.ref.id, c.ref.id]);
    await answer(1, b.bytes);
    await answer(2, c.bytes);
    await expect(second).resolves.toBe(b.uri);
    await expect(third).resolves.toBe(c.uri);
  });

  test('an image released by everyone before its turn is never asked for', async () => {
    const [a, b, c] = [picture(), picture(), picture()];
    void transcriptImage(connection, 1, 'a1', { image: a.ref }).promise.catch(() => {});
    void transcriptImage(connection, 1, 'a1', { image: b.ref }).promise.catch(() => {});
    const waiting = transcriptImage(connection, 1, 'a1', { image: c.ref });
    const cancelled = expect(waiting.promise).rejects.toMatchObject({ code: 'cancelled' });
    waiting.release();
    await cancelled;
    await answer(0, a.bytes);
    await answer(1, b.bytes);
    expect(calls.map(({ params: p }) => p.image)).toEqual([a.ref.id, b.ref.id]);
  });
});

const render = (item: object) => act(() => root.render(
  <ChatImagesProvider connection={connection} generation={1} agentId="a1"><ChatItem item={item as Item} /></ChatImagesProvider>));
const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const labelled = (label: string) => root.container.queryAll((node) => node.props.accessibilityLabel === label &&
  typeof node.type === 'string');
const flat = (style: unknown) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
const leafTexts = () => nodes('Text').filter((node) => node.children.every((child) => typeof child === 'string'))
  .map((node) => node.children.join(''));

describe('rendering', () => {
  test('user images are numbered tiles over the text that open a viewer with a 44 dp close button', async () => {
    const [a, b] = [picture(), picture()];
    render({ kind: 'user', text: 'What is wrong?', images: [a.ref, b.ref] });
    await flush();
    expect(labelled('Imagen 1')).toHaveLength(1);
    expect(labelled('Imagen 2')).toHaveLength(1);
    expect(nodes('Spinner')).toHaveLength(2);
    // The tiles come before the text.
    const order = root.container.queryAll((node) => node.props.accessibilityLabel === 'Imagen 1' ||
      (node.type === 'Text' && node.children.join('') === 'What is wrong?')).map((node) => node.type);
    expect(order).toEqual(['Pressable', 'Text']);
    await serve(a.bytes);
    await serve(b.bytes);
    expect(nodes('Image').map((node) => node.props.source)).toEqual([{ uri: a.uri }, { uri: b.uri }]);
    expect(leafTexts()).toEqual(expect.arrayContaining(['1', '2']));
    const tile = labelled('Imagen 2')[0];
    expect(flat(tile.props.style({ pressed: false })).minHeight).toBeGreaterThanOrEqual(44);
    expect(nodes('Modal')).toHaveLength(0);
    act(() => tile.props.onPress());
    expect(nodes('Modal')).toHaveLength(1);
    expect(nodes('Modal')[0].queryAll((node) => node.type === 'Image')[0].props.source).toEqual({ uri: b.uri });
    const close = labelled('Cerrar imagen')[0];
    const closeStyle = flat(close.props.style({ pressed: false }));
    expect(closeStyle.minWidth).toBeGreaterThanOrEqual(44);
    expect(closeStyle.minHeight).toBeGreaterThanOrEqual(44);
    act(() => close.props.onPress());
    expect(nodes('Modal')).toHaveLength(0);
  });

  test('S1: a tile stays natively pressable while its image loads but taps only once it can open', async () => {
    jest.mocked(feedback).mockClear();
    const a = picture();
    render({ kind: 'user', text: 'x', images: [a.ref] });
    await flush();
    const tile = () => labelled('Imagen 1')[0];
    expect(tile().props.disabled).toBeUndefined();
    expect(tile().props.accessibilityState).toEqual({ disabled: true });
    act(() => tile().props.onPress());
    expect(nodes('Modal')).toHaveLength(0);
    expect(feedback).not.toHaveBeenCalled();
    await serve(a.bytes);
    expect(tile().props.disabled).toBeUndefined();
    act(() => tile().props.onPress());
    expect(nodes('Modal')).toHaveLength(1);
    expect(jest.mocked(feedback).mock.calls).toEqual([['tap']]);
    act(() => labelled('Cerrar imagen')[0].props.onPress());
    expect(nodes('Modal')).toHaveLength(0);
    expect(jest.mocked(feedback).mock.calls).toEqual([['tap'], ['tap']]);
  });

  test('a re-render with the same images downloads nothing again', async () => {
    const { bytes, ref } = picture();
    const item = { kind: 'user', text: 'x', images: [ref] };
    render(item);
    await flush();
    render({ ...item });
    await flush();
    expect(calls).toHaveLength(1);
    await serve(bytes);
    render({ ...item, text: 'x' });
    await flush();
    expect(calls).toHaveLength(1);
  });

  test('a failed image is an unavailable tile; an older desktop says to update it', async () => {
    const [a, b] = [picture(), picture()];
    render({ kind: 'user', text: 'x', images: [a.ref, b.ref] });
    await flush();
    await act(async () => calls[0].reject(new RemoteError('not_found')));
    await act(async () => calls[1].reject(new RemoteError('unknown_method')));
    calls.forEach((call) => { call.resolve = done; });
    await flush();
    expect(leafTexts()).toEqual(expect.arrayContaining(['Imagen no disponible', 'Actualiza Osdy Code Desktop para ver imágenes', 'x']));
    expect(nodes('Image')).toHaveLength(0);
  });

  test('a tool with images starts open and shows them in its card, at most 360 high', async () => {
    const { bytes, ref, uri } = picture();
    render({ kind: 'tool', callId: '1', name: 'screen', args: '{}', status: 'done', output: 'ok', images: [ref] });
    await flush();
    const card = root.container.queryAll((node) => node.props.testID === 'tool-card');
    expect(card).toHaveLength(1);
    await serve(bytes);
    const image = card[0].queryAll((node) => node.type === 'Image')[0];
    expect(image.props.source).toEqual({ uri });
    expect(flat(image.props.style).maxHeight).toBe(360);
    act(() => image.props.onLoad({ nativeEvent: { source: { width: 800, height: 400 } } }));
    expect(flat(card[0].queryAll((node) => node.type === 'Image')[0].props.style).aspectRatio).toBe(2);
    // Without images a finished tool stays folded.
    render({ kind: 'tool', callId: '2', name: 'screen', args: '{}', status: 'done', output: 'ok' });
    expect(root.container.queryAll((node) => node.props.testID === 'tool-card')).toHaveLength(0);
  });

  test('a Markdown image loads by its source and falls back to its alt text when the desktop has none', async () => {
    const { bytes, uri } = picture();
    render({ kind: 'assistant', streaming: false, blocks: [{ type: 'text', text: '![a chart](docs/chart.png)\n\n![gone](missing.png)' }] });
    await flush();
    expect(params().map(({ params: p }) => p)).toEqual([
      { agentId: 'a1', src: 'docs/chart.png', offset: 0 }, { agentId: 'a1', src: 'missing.png', offset: 0 }]);
    await answer(0, bytes);
    await act(async () => calls[1].reject(new RemoteError('not_found')));
    calls[1].resolve = done;
    await flush();
    expect(nodes('Image').map((node) => node.props.source)).toEqual([{ uri }]);
    expect(labelled('Imagen: a chart')).toHaveLength(1);
    expect(labelled('Imagen: gone')).toHaveLength(1);
    expect(leafTexts()).toContain('Imagen: gone');
  });

  test('an http(s) Markdown image is never asked for and shows its alt text', async () => {
    render({ kind: 'message', text: '![remote](https://example.com/a.png)\n\n![plain](HTTP://example.com/b.png)' });
    await flush();
    expect(calls).toHaveLength(0);
    expect(leafTexts()).toEqual(expect.arrayContaining(['Imagen: remote', 'Imagen: plain']));
  });

  test('English copy', async () => {
    setLanguage('en');
    const { ref } = picture();
    render({ kind: 'user', text: '', images: [ref] });
    await flush();
    expect(labelled('Image 1')).toHaveLength(1);
    await act(async () => calls[0].reject(new RemoteError('unknown_method')));
    calls[0].resolve = done;
    await flush();
    expect(leafTexts()).toContain('Update Osdy Code Desktop to see images');
  });
});
