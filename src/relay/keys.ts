// Key and route spellings shared by the QR, stored endpoints and the link.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function encodeBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = Math.min(4, Math.ceil(((bytes.length - i) * 8) / 6));
    for (let j = 0; j < chars; j++) out += alphabet[(n >> (18 - 6 * j)) & 63];
  }
  return out;
}

/** Exactly 32 bytes in canonical unpadded base64url (43 characters), else undefined. */
export function decodeKey(text: string): Uint8Array | undefined {
  if (!/^[A-Za-z0-9_-]{43}$/.test(text)) return undefined;
  const bytes = new Uint8Array(33);
  for (let i = 0; i < 44; i += 4) {
    const n = [0, 1, 2, 3].reduce((acc, j) => (acc << 6) | (i + j < 43 ? alphabet.indexOf(text[i + j]) : 0), 0);
    bytes.set([n >> 16, (n >> 8) & 255, n & 255], (i / 4) * 3);
  }
  // The last character carries two spare bits: anything there is a second spelling.
  if (bytes[32] !== 0) return undefined;
  return bytes.slice(0, 32);
}

export const isRoute = (text: string) => /^[0-9a-f]{64}$/.test(text);
