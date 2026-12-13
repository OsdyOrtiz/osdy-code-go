import { Directory, File, Paths } from 'expo-file-system';
import { RemoteError, type Connection } from '../../connection';
import { isPalSprite } from '../../screens/remoteEvents';

/** The desktop offers no sheet over 16 MiB. */
const maxSheetBytes = 16 * 1024 * 1024;

// One download per sheet, shared by the live logo and catalog previews.
const downloads = new Map<string, Promise<string>>();

/**
 * The file URI of the Pal sheet named `sprite` (its SHA-256), from the cache or downloaded with `pal_sprite` chunks.
 * Rejects with the desktop's error: `not_found` once the Pal changed, `unknown_method` on an older desktop.
 */
export function palSheet(connection: Connection, generation: number, sprite: string): Promise<string> {
  // The digest is also the cache filename, including for catalog previews.
  if (!/^[0-9a-f]{64}$/.test(sprite)) return Promise.reject(new RemoteError('bad_response'));
  let download = downloads.get(sprite);
  if (!download) {
    download = fetchSheet(connection, generation, sprite).finally(() => downloads.delete(sprite));
    downloads.set(sprite, download);
  }
  return download;
}

async function fetchSheet(connection: Connection, generation: number, sprite: string): Promise<string> {
  const folder = new Directory(Paths.cache, 'pal');
  const sheet = new File(folder, sprite);
  if (sheet.exists) return sheet.uri;
  folder.create({ intermediates: true, idempotent: true });
  // Written beside the sheet and moved into place once whole and verified, so the cache never holds part of one.
  const part = new File(folder, `${sprite}.part`);
  let offset = 0;
  let total: number | undefined;
  do {
    const chunk = await connection.request('pal_sprite', { sprite, offset }, { generation });
    if (!isPalSprite(chunk) || chunk.offset !== offset || chunk.total > maxSheetBytes ||
      (total !== undefined && chunk.total !== total)) throw new RemoteError('bad_response');
    total = chunk.total;
    const size = base64Size(chunk.data);
    if (size === 0 || offset + size > total) throw new RemoteError('bad_response');
    part.write(chunk.data, { encoding: 'base64', append: offset > 0 });
    offset += size;
  } while (offset < total);
  if (await part.digest('SHA-256') !== sprite) throw new RemoteError('bad_response');
  await part.move(sheet);
  return sheet.uri;
}

function base64Size(data: string): number {
  if (data.length % 4 !== 0) return 0;
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
  return data.length / 4 * 3 - padding;
}
