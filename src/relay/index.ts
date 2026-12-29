import { getRandomValues } from 'expo-crypto';
import type { RelayQr } from '../qr';
import { encodeBase64Url } from './keys';

/** How to reach a computer over the internet relay. Keep in platform-protected storage only; never log it. */
export type RelayEndpoint = {
  /** The relay's `<host[:port]>`, always dialed over `wss://`. */
  relay: string;
  /** The Desktop's admission public key, 64 lowercase hex: the relay's routing handle. */
  route: string;
  /** The Desktop's pinned X25519 Noise public key, unpadded base64url. */
  key: string;
  /** The phone's Ed25519 admission seed from the QR, unpadded base64url: every later connection signs with it. */
  invite: string;
  /** The phone's X25519 Noise static private key, unpadded base64url. */
  privateKey: string;
};

/** The endpoint of a scanned QR, with the phone's fresh Noise private key and without the one-use pairing code. */
export function createRelayEndpoint({ relay, route, key, invite }: RelayQr): RelayEndpoint {
  return { relay, route, key, invite, privateKey: encodeBase64Url(getRandomValues(new Uint8Array(32))) };
}
