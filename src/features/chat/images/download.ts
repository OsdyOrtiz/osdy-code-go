import { RemoteError, type Connection } from '../../../connection';
import type { ImageRef } from '../../../protocol';
// A `transcript_image` chunk has the shape of a `pal_sprite` one: `{data, offset, total, mime}`.
import { isPalSprite as isImageChunk } from '../../../screens/remoteEvents';

/** An item's image by its reference, or an answer's Markdown image by its source. */
export type ImageSource = { image: ImageRef } | { src: string };

/** The desktop serves no Markdown image over 10 MiB. */
const maxSrcBytes = 10 * 1024 * 1024;
/** Downloads at a time; the rest wait their turn. */
const maxRunning = 2;
/** A file that keeps changing while it comes is given up after this many fresh starts. */
const maxRestarts = 3;

type Job = {
  key: string;
  run: () => Promise<string>;
  promise: Promise<string>;
  resolve: (uri: string) => void;
  reject: (error: unknown) => void;
  users: number;
  started: boolean;
};

// Images found this session (id, or agent + source -> file); earlier sessions' images are found on disk by id.
const sources = new Map<string, string>();
// One download per image, shared by every row that asks while it runs.
const jobs = new Map<string, Job>();
const waiting: Job[] = [];
let running = 0;
let parts = 0;

/** Whether the phone may ask the desktop for this source: never an `http(s)` URL, which the desktop doesn't fetch. */
export function servable(source: ImageSource) {
  return 'image' in source || !/^https?:/i.test(source.src.trim());
}

export function imageKey(agentId: string, source: ImageSource) {
  return 'image' in source ? source.image.id : `${agentId}\n${source.src}`;
}

/**
 * The file URI of an image, from the cache or downloaded with `transcript_image` chunks. Rejects with the desktop's
 * error (`not_found`, `unknown_method` on an older desktop), `bad_response`, or `cancelled` when every caller
 * released it before its turn. `release` when the image is no longer shown.
 */
export function transcriptImage(connection: Connection, generation: number, agentId: string, source: ImageSource):
  { promise: Promise<string>; release: () => void } {
  const key = imageKey(agentId, source);
  const known = sources.get(key);
  if (known) return { promise: Promise.resolve(known), release: () => {} };
  let job = jobs.get(key);
  if (!job) {
    let resolve!: Job['resolve'];
    let reject!: Job['reject'];
    const promise = new Promise<string>((ok, fail) => { resolve = ok; reject = fail; });
    job = { key, run: () => download(connection, generation, agentId, source), promise, resolve, reject, users: 0, started: false };
    jobs.set(key, job);
    waiting.push(job);
  }
  const own = job;
  own.users++;
  pump();
  let released = false;
  return {
    promise: own.promise,
    release: () => {
      if (released) return;
      released = true;
      own.users--;
      if (own.users > 0 || own.started) return;
      waiting.splice(waiting.indexOf(own), 1);
      jobs.delete(key);
      own.reject(new RemoteError('cancelled'));
    },
  };
}

function pump() {
  while (running < maxRunning && waiting.length) {
    const next = waiting.shift()!;
    next.started = true;
    running++;
    next.run().then((uri) => {
      sources.set(next.key, uri);
      next.resolve(uri);
    }, next.reject).finally(() => {
      running--;
      jobs.delete(next.key);
      pump();
    });
  }
}

async function download(connection: Connection, generation: number, agentId: string, source: ImageSource): Promise<string> {
  // Required on first use: suites with hand-built React Native mocks render the chat but can't load its bindings.
  const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const dir = new Directory(Paths.cache, 'chat-images');
  const ref = 'image' in source ? source.image : undefined;
  if (ref) {
    const kept = new File(dir, ref.id);
    if (kept.exists) return kept.uri;
  }
  dir.create({ intermediates: true, idempotent: true });
  // Written beside the cache and moved into place once whole and verified, so the cache never holds part of one.
  const part = new File(dir, `${++parts}.part`);
  const params = ref ? { agentId, image: ref.id } : { agentId, src: (source as { src: string }).src };
  let offset = 0;
  let total: number | undefined;
  let restarts = 0;
  for (;;) {
    const chunk = await connection.request('transcript_image', { ...params, offset }, { generation });
    if (!isImageChunk(chunk) || chunk.offset !== offset) throw new RemoteError('bad_response');
    if (total !== undefined && chunk.total !== total) {
      // The file changed while it came: start over.
      if (++restarts > maxRestarts) throw new RemoteError('bad_response');
      offset = 0;
      total = undefined;
      continue;
    }
    total = chunk.total;
    if (ref ? total !== ref.size : total > maxSrcBytes) throw new RemoteError('bad_response');
    const size = base64Size(chunk.data);
    if (size === 0 || offset + size > total) throw new RemoteError('bad_response');
    part.write(chunk.data, { encoding: 'base64', append: offset > 0 });
    offset += size;
    if (offset === total) break;
  }
  const digest = await part.digest('SHA-256');
  if (ref && digest !== ref.id) throw new RemoteError('bad_response');
  // Kept by its SHA-256, so a Markdown source that names a known image shares its file.
  const file = new File(dir, digest);
  if (file.exists) part.delete();
  else await part.move(file);
  return file.uri;
}

function base64Size(data: string): number {
  if (data.length % 4 !== 0) return 0;
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
  return data.length / 4 * 3 - padding;
}
