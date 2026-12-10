import { getDocumentAsync } from 'expo-document-picker';
import { File, FileMode } from 'expo-file-system';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker';

export type AttachSource = 'library' | 'camera' | 'files';
export type PickedFile = { uri: string; name: string; mimeType?: string };
/** A picked file open for reading: its exact size, and bytes from any offset. */
export type OpenedFile = { size: number; read: (offset: number, length: number) => Promise<Uint8Array>; close: () => void };

const lastSegment = (uri: string) => decodeURIComponent(uri.split(/[/\\]/).pop() || 'attachment');

/** The files the user picked; [] when cancelled; 'denied' without camera permission. */
export async function pickFiles(source: AttachSource): Promise<PickedFile[] | 'denied'> {
  if (source === 'files') {
    // Copied to the cache so expo-file-system can read it right away.
    const result = await getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    return result.canceled ? [] : result.assets.map(({ uri, name, mimeType }) => ({ uri, name: name || lastSegment(uri), mimeType }));
  }
  if (source === 'camera' && !(await requestCameraPermissionsAsync()).granted) return 'denied';
  const result = source === 'camera' ? await launchCameraAsync({ mediaTypes: ['images'] })
    : await launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true });
  return result.canceled ? [] : result.assets.map(({ uri, fileName, mimeType }) => ({ uri, name: fileName || lastSegment(uri), mimeType }));
}

/** Opens a picked file read-only; throws when it can't be read. */
export function openFile(uri: string): OpenedFile {
  const handle = new File(uri).open(FileMode.ReadOnly);
  const size = handle.size;
  if (size === null) {
    handle.close();
    throw new Error('unreadable');
  }
  return {
    size,
    async read(offset, length) {
      handle.offset = offset;
      return handle.readBytes(length);
    },
    close: () => handle.close(),
  };
}
