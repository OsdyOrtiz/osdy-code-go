// The initiator side of Noise_IK_25519_ChaChaPoly_SHA256, written step by step from the Noise
// Protocol Framework spec (revision 34, https://noiseprotocol.org/noise.html, sections 5 and 7.5).
// Every primitive comes from the audited noble libraries; this file only sequences them as the
// spec prescribes. Checked against the cacophony reference vector and against Rust snow.
import { chacha20poly1305 } from '@noble/ciphers/chacha.js';
import { x25519 } from '@noble/curves/ed25519.js';
import { expand, extract } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { concatBytes } from '@noble/hashes/utils.js';
import { getRandomValues } from 'expo-crypto';

const PROTOCOL = 'Noise_IK_25519_ChaChaPoly_SHA256';
const DHLEN = 32;
const TAG = 16;
const empty = new Uint8Array(0);

export interface IKKeys {
  /** The phone's X25519 static private key. */
  staticPrivate: Uint8Array;
  /** The Desktop's pinned X25519 static public key. */
  remoteStatic: Uint8Array;
  prologue: Uint8Array;
  /** Tests only: a fixed ephemeral key for reference vectors. Otherwise fresh from expo-crypto. */
  ephemeralPrivate?: Uint8Array;
}

/** Ordered transport cipher states: one per direction, empty associated data. */
export interface NoiseSession {
  seal(plaintext: Uint8Array): Uint8Array;
  /** Throws on failed authentication, which includes replay, reordering and truncation. */
  open(ciphertext: Uint8Array): Uint8Array;
}

export interface IKResult {
  payload: Uint8Array;
  session: NoiseSession;
  handshakeHash: Uint8Array;
}

export interface IKInitiator {
  /** `-> e, es, s, ss` with `payload`. */
  writeFirst(payload: Uint8Array): Uint8Array;
  /** `<- e, ee, se`, then Split(). */
  readSecond(message: Uint8Array): IKResult;
}

/** Spec 5.1. The nonce is 32 zero bits then the 64-bit little-endian counter. */
class CipherState {
  private n = 0;
  constructor(private readonly k: Uint8Array) {}

  private nonce(): Uint8Array {
    // 2^64-1 is reserved; a JS number stays exact up to 2^53, far beyond any real session.
    if (this.n >= Number.MAX_SAFE_INTEGER) throw new Error('Noise nonce exhausted');
    const nonce = new Uint8Array(12);
    const view = new DataView(nonce.buffer);
    view.setUint32(4, this.n % 0x1_0000_0000, true);
    view.setUint32(8, Math.floor(this.n / 0x1_0000_0000), true);
    return nonce;
  }

  encrypt(ad: Uint8Array, plaintext: Uint8Array): Uint8Array {
    const out = chacha20poly1305(this.k, this.nonce(), ad).encrypt(plaintext);
    this.n++;
    return out;
  }

  decrypt(ad: Uint8Array, ciphertext: Uint8Array): Uint8Array {
    // A failed decryption throws before the counter moves, and the session is then dropped.
    const out = chacha20poly1305(this.k, this.nonce(), ad).decrypt(ciphertext);
    this.n++;
    return out;
  }
}

/** Spec 4.3: HKDF with HMAC-SHA256, zero-length info, two outputs. Equal to RFC 5869. */
function hkdf2(chainingKey: Uint8Array, ikm: Uint8Array): [Uint8Array, Uint8Array] {
  const out = expand(sha256, extract(sha256, ikm, chainingKey), empty, 64);
  return [out.slice(0, 32), out.slice(32)];
}

/** Spec 5.2. */
class SymmetricState {
  private ck: Uint8Array;
  h: Uint8Array;
  private cipher?: CipherState;

  constructor() {
    // The protocol name is exactly HASHLEN (32) bytes, so h is the name itself.
    const name = new Uint8Array(PROTOCOL.length);
    for (let i = 0; i < PROTOCOL.length; i++) name[i] = PROTOCOL.charCodeAt(i);
    this.h = name;
    this.ck = name;
  }

  mixHash(data: Uint8Array): void {
    this.h = sha256(concatBytes(this.h, data));
  }

  mixKey(ikm: Uint8Array): void {
    const [ck, k] = hkdf2(this.ck, ikm);
    this.ck = ck;
    this.cipher = new CipherState(k);
  }

  encryptAndHash(plaintext: Uint8Array): Uint8Array {
    if (!this.cipher) throw new Error('Noise key missing');
    const ciphertext = this.cipher.encrypt(this.h, plaintext);
    this.mixHash(ciphertext);
    return ciphertext;
  }

  decryptAndHash(ciphertext: Uint8Array): Uint8Array {
    if (!this.cipher) throw new Error('Noise key missing');
    const plaintext = this.cipher.decrypt(this.h, ciphertext);
    this.mixHash(ciphertext);
    return plaintext;
  }

  split(): [CipherState, CipherState] {
    const [k1, k2] = hkdf2(this.ck, empty);
    return [new CipherState(k1), new CipherState(k2)];
  }
}

/** Start an IK handshake as initiator (spec 5.3, 7.5): `<- s`, `-> e, es, s, ss`, `<- e, ee, se`. */
export function initiateIK(keys: IKKeys): IKInitiator {
  const s = keys.staticPrivate;
  const rs = keys.remoteStatic;
  if (s.length !== DHLEN || rs.length !== DHLEN) throw new Error('Noise keys must be 32 bytes');
  const state = new SymmetricState();
  state.mixHash(keys.prologue);
  state.mixHash(rs);
  let e: Uint8Array | undefined;
  let step: 'write' | 'read' | 'done' = 'write';

  return {
    writeFirst(payload) {
      if (step !== 'write') throw new Error('Noise handshake out of order');
      step = 'read';
      e = keys.ephemeralPrivate ?? getRandomValues(new Uint8Array(DHLEN));
      const ePublic = x25519.getPublicKey(e);
      state.mixHash(ePublic);
      state.mixKey(x25519.getSharedSecret(e, rs));
      const sealedStatic = state.encryptAndHash(x25519.getPublicKey(s));
      state.mixKey(x25519.getSharedSecret(s, rs));
      return concatBytes(ePublic, sealedStatic, state.encryptAndHash(payload));
    },
    readSecond(message) {
      if (step !== 'read' || !e) throw new Error('Noise handshake out of order');
      step = 'done';
      if (message.length < DHLEN + TAG) throw new Error('Noise message too short');
      const re = message.slice(0, DHLEN);
      state.mixHash(re);
      state.mixKey(x25519.getSharedSecret(e, re));
      state.mixKey(x25519.getSharedSecret(s, re));
      const payload = state.decryptAndHash(message.slice(DHLEN));
      const [send, receive] = state.split();
      return {
        payload,
        handshakeHash: state.h,
        session: {
          seal: (plaintext) => send.encrypt(empty, plaintext),
          open: (ciphertext) => receive.decrypt(empty, ciphertext),
        },
      };
    },
  };
}
