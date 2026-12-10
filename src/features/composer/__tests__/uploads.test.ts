import { RemoteError, type Connection } from '../../../connection';
import { toBase64, uploadFile, type UploadControl } from '../uploads';

const request = jest.fn();
const connection = { generation: 4, request } as unknown as Connection;
// Reference codec: the runtime's own atob/btoa.
const decode = (data: string) => Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
const encode = (data: Uint8Array) => btoa(Array.from(data, (byte) => String.fromCharCode(byte)).join(''));
const bytes = (size: number) => Uint8Array.from({ length: size }, (_, index) => (index * 7 + 3) % 256);

// The desktop of docs/remote-protocol.md#uploads: 524288-byte chunks, `received` is the next offset.
function desktop(chunkSize = 524_288) {
  let received = 0;
  request.mockImplementation(async (method: string, params: Record<string, unknown>) => {
    if (method === 'upload_begin') return { uploadId: 'u1', chunkSize };
    if (method === 'upload_chunk') {
      received = (params.offset as number) + decode(params.data as string).length;
      return { received };
    }
    if (method === 'upload_end') return { kind: 'file', name: 'report.pdf', size: received };
    return {};
  });
}

function source(size: number) {
  const data = bytes(size);
  const read = jest.fn(async (offset: number, length: number) => data.slice(offset, offset + length));
  return { file: { name: 'report.pdf', size, read }, data, read };
}

beforeEach(() => request.mockReset());

test('base64 matches the standard encoding, padding included', () => {
  for (const size of [0, 1, 2, 3, 4, 5, 255, 1000]) {
    const data = bytes(size);
    expect(toBase64(data)).toBe(encode(data));
  }
});

test('sends contiguous chunks of at most chunkSize bytes with a partial last chunk, then ends', async () => {
  desktop();
  const { file, data, read } = source(700_000);
  const progress: number[] = [];
  const result = await uploadFile({ connection, generation: 4, agentId: 'a3', file, control: { cancelled: false },
    onProgress: (received) => progress.push(received) });

  expect(result).toEqual({ uploadId: 'u1', kind: 'file', name: 'report.pdf', size: 700_000 });
  expect(request.mock.calls.map(([method]) => method)).toEqual(['upload_begin', 'upload_chunk', 'upload_chunk', 'upload_end']);
  expect(request.mock.calls[0]).toEqual(['upload_begin', { agentId: 'a3', name: 'report.pdf', size: 700_000 }, { generation: 4 }]);
  const chunks = request.mock.calls.filter(([method]) => method === 'upload_chunk');
  expect(chunks.map(([, params]) => [params.uploadId, params.offset])).toEqual([['u1', 0], ['u1', 524_288]]);
  expect(chunks.map(([, , options]) => options)).toEqual([{ generation: 4 }, { generation: 4 }]);
  const decoded = chunks.map(([, params]) => decode(params.data));
  expect(decoded.map((chunk) => chunk.length)).toEqual([524_288, 175_712]);
  expect(decoded.flatMap((chunk) => Array.from(chunk))).toEqual(Array.from(data));
  expect(read.mock.calls).toEqual([[0, 524_288], [524_288, 175_712]]);
  expect(progress).toEqual([524_288, 700_000]);
  expect(request.mock.calls[3]).toEqual(['upload_end', { uploadId: 'u1' }, { generation: 4 }]);
});

test('follows the chunk size the desktop answers and ends an empty file without chunks', async () => {
  desktop(4);
  const { file } = source(10);
  await uploadFile({ connection, generation: 4, agentId: 'a3', file, control: { cancelled: false }, onProgress: () => {} });
  expect(request.mock.calls.filter(([method]) => method === 'upload_chunk').map(([, params]) => params.offset))
    .toEqual([0, 4, 8]);

  request.mockClear();
  await uploadFile({ connection, generation: 4, agentId: 'a3', file: source(0).file, control: { cancelled: false },
    onProgress: () => {} });
  expect(request.mock.calls.map(([method]) => method)).toEqual(['upload_begin', 'upload_end']);
});

test('a cancelled upload stops sending chunks; cancelled before the id arrives, it cancels on the desktop', async () => {
  desktop();
  const control: UploadControl = { cancelled: false };
  const { file } = source(1_200_000);
  const result = await uploadFile({ connection, generation: 4, agentId: 'a3', file, control,
    onProgress: () => { control.cancelled = true; } });
  expect(result).toBeUndefined();
  expect(control.uploadId).toBe('u1');
  expect(request.mock.calls.map(([method]) => method)).toEqual(['upload_begin', 'upload_chunk']);

  request.mockClear();
  const early: UploadControl = { cancelled: true };
  expect(await uploadFile({ connection, generation: 4, agentId: 'a3', file, control: early, onProgress: () => {} }))
    .toBeUndefined();
  expect(request.mock.calls).toEqual([
    ['upload_begin', { agentId: 'a3', name: 'report.pdf', size: 1_200_000 }, { generation: 4 }],
    ['upload_cancel', { uploadId: 'u1' }, { generation: 4 }],
  ]);
});

test('desktop errors and malformed answers reject', async () => {
  request.mockRejectedValueOnce(new RemoteError('bad_request', 'Upload u1 continues at offset 4'));
  await expect(uploadFile({ connection, generation: 4, agentId: 'a3', file: source(8).file,
    control: { cancelled: false }, onProgress: () => {} })).rejects.toMatchObject({ code: 'bad_request' });

  request.mockReset().mockResolvedValueOnce({ uploadId: 'u1', chunkSize: 4 }).mockResolvedValueOnce({ received: 99 });
  await expect(uploadFile({ connection, generation: 4, agentId: 'a3', file: source(8).file,
    control: { cancelled: false }, onProgress: () => {} })).rejects.toMatchObject({ code: 'bad_response' });
});
