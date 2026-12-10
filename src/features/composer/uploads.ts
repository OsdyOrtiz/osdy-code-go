import { RemoteError, type Connection } from '../../connection';
import type { Results } from '../../protocol';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Standard, padded base64 (the `upload_chunk` `data`). */
export function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index], b = bytes[index + 1], c = bytes[index + 2];
    out += alphabet[a >> 2] + alphabet[((a & 3) << 4) | ((b ?? 0) >> 4)] +
      (b === undefined ? '=' : alphabet[((b & 15) << 2) | ((c ?? 0) >> 6)]) +
      (c === undefined ? '=' : alphabet[c & 63]);
  }
  return out;
}

/** Shared with the caller: set `cancelled` to stop; `uploadId` is known once the desktop answers. */
export type UploadControl = { cancelled: boolean; uploadId?: string };
export type UploadSource = { name: string; size: number; read: (offset: number, length: number) => Promise<Uint8Array> };
export type Uploaded = Results['upload_end'] & { uploadId: string };

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Uploads one file (docs/remote-protocol.md#uploads): `upload_begin`, contiguous `upload_chunk`s of at most
 * `chunkSize` bytes from the offset the desktop last received, then `upload_end`. Resolves undefined once
 * cancelled; a cancel before the id arrived is sent here, later ones by whoever set `cancelled`.
 */
export async function uploadFile({ connection, generation, agentId, file, control, onProgress }: {
  connection: Connection; generation: number; agentId: string; file: UploadSource;
  control: UploadControl; onProgress: (received: number) => void;
}): Promise<Uploaded | undefined> {
  const begun: unknown = await connection.request('upload_begin', { agentId, name: file.name, size: file.size }, { generation });
  if (!isRecord(begun) || typeof begun.uploadId !== 'string' || !begun.uploadId ||
    !isCount(begun.chunkSize) || begun.chunkSize === 0) throw new RemoteError('bad_response');
  const { uploadId, chunkSize } = begun;
  control.uploadId = uploadId;
  if (control.cancelled) {
    await connection.request('upload_cancel', { uploadId }, { generation }).catch(() => {});
    return undefined;
  }
  let offset = 0;
  while (offset < file.size) {
    const bytes = await file.read(offset, Math.min(chunkSize, file.size - offset));
    if (control.cancelled) return undefined;
    const chunk: unknown = await connection.request('upload_chunk',
      { uploadId, offset, data: toBase64(bytes) }, { generation });
    if (!isRecord(chunk) || !isCount(chunk.received) || chunk.received <= offset || chunk.received > file.size) {
      throw new RemoteError('bad_response');
    }
    offset = chunk.received;
    onProgress(offset);
    if (control.cancelled) return undefined;
  }
  const ended: unknown = await connection.request('upload_end', { uploadId }, { generation });
  if (!isRecord(ended) || (ended.kind !== 'image' && ended.kind !== 'file') || typeof ended.name !== 'string' ||
    !isCount(ended.size)) throw new RemoteError('bad_response');
  return { uploadId, kind: ended.kind, name: ended.name, size: ended.size };
}
