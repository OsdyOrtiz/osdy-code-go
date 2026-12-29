// Records inside the Relay's Noise session (osdy-code-desktop docs/remote-protocol.md,
// "Relay transport"), mirroring the Desktop's core::remote::relay.
import { MAX_FRAME_BYTES } from '../protocol';

/** The largest binary message the relay forwards, and Noise's own limit. */
export const MAX_MESSAGE = 65_535;
/** ChaChaPoly's tag on every Noise transport message. */
export const TAG = 16;
/** The largest decrypted record: a kind byte and its body. */
export const MAX_RECORD = MAX_MESSAGE - TAG;

const TEXT_END = 0x00;
const TEXT_MORE = 0x01;
const PING = 0x02;
export const PONG = 0x03;
const CLOSE = 0x04;

export type Record =
  | { kind: 'text'; text: string }
  | { kind: 'ping' }
  | { kind: 'pong' }
  | { kind: 'close'; code: number };

// Hermes's TextDecoder support is not guaranteed (connection.ts avoids TextEncoder for the same
// reason), so UTF-8 is coded here. JSON.stringify output is well-formed UTF-16.
export function utf8Encode(text: string): Uint8Array {
  const out: number[] = [];
  for (const character of text) {
    const code = character.codePointAt(0)!;
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return Uint8Array.from(out);
}

/** Strict UTF-8 (no overlongs, surrogates or values past U+10FFFF); throws on anything else. */
export function utf8Decode(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length;) {
    const first = bytes[i];
    const length = first < 0x80 ? 1 : first >= 0xc2 && first < 0xe0 ? 2 : first >= 0xe0 && first < 0xf0 ? 3
      : first >= 0xf0 && first < 0xf5 ? 4 : 0;
    if (!length || i + length > bytes.length) throw new Error('Invalid UTF-8');
    let code = length === 1 ? first : first & (0xff >> (length + 1));
    for (let j = 1; j < length; j++) {
      const next = bytes[i + j];
      if ((next & 0xc0) !== 0x80) throw new Error('Invalid UTF-8');
      code = (code << 6) | (next & 0x3f);
    }
    const minimum = [0, 0, 0x80, 0x800, 0x10000][length];
    if (code < minimum || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) throw new Error('Invalid UTF-8');
    text += String.fromCodePoint(code);
    i += length;
  }
  return text;
}

/** One JSON frame cut into records that each fit one Noise message. */
export function textRecords(text: string): Uint8Array[] {
  const bytes = utf8Encode(text);
  const body = MAX_RECORD - 1;
  const records: Uint8Array[] = [];
  for (let start = 0; start < bytes.length || records.length === 0; start += body) {
    const chunk = bytes.subarray(start, start + body);
    const record = new Uint8Array(chunk.length + 1);
    record[0] = start + body < bytes.length ? TEXT_MORE : TEXT_END;
    record.set(chunk, 1);
    records.push(record);
  }
  return records;
}

/** Reassembles JSON frames from records, bounded to one v1 frame. Throws on a malformed record. */
export class Reassembly {
  private frame?: Uint8Array;
  private size = 0;

  push(record: Uint8Array): Record | null {
    if (record.length === 0 || record.length > MAX_RECORD) throw new Error('Malformed record');
    const kind = record[0];
    const body = record.subarray(1);
    if (kind === TEXT_END || kind === TEXT_MORE) {
      if (this.size + body.length > MAX_FRAME_BYTES) throw new Error('Frame too large');
      if (kind === TEXT_MORE && !body.length) return null;
      if (!this.frame && kind === TEXT_END) return { kind: 'text', text: utf8Decode(body) };
      // Bound storage by bytes, not by the number of fragments.
      this.frame ??= new Uint8Array(MAX_FRAME_BYTES);
      this.frame.set(body, this.size);
      this.size += body.length;
      if (kind === TEXT_MORE) return null;
      const frame = this.frame.subarray(0, this.size);
      this.frame = undefined;
      this.size = 0;
      return { kind: 'text', text: utf8Decode(frame) };
    }
    if (kind === PING && body.length === 0) return { kind: 'ping' };
    if (kind === PONG && body.length === 0) return { kind: 'pong' };
    if (kind === CLOSE && body.length >= 2) {
      utf8Decode(body.subarray(2));
      return { kind: 'close', code: (body[0] << 8) | body[1] };
    }
    throw new Error('Malformed record');
  }
}
