// The phone's side of one relay circuit (osdy-code-desktop docs/remote-relay.md): admission on the
// relay, Noise IK to the pinned Desktop key, then Remote JSON frames as encrypted records. The relay
// is untrusted: its messages and close codes can only end the circuit. Nothing here is logged: keys, seeds, tokens and records stay in memory.
import { ed25519 } from '@noble/curves/ed25519.js';
import { concatBytes } from '@noble/hashes/utils.js';
import type { RelayEndpoint } from '.';
import { isRelayHost } from '../host';
import { decodeKey, isRoute } from './keys';
import { initiateIK, type IKInitiator, type NoiseSession } from './noise';
import { MAX_MESSAGE, PONG, Reassembly, TAG, textRecords, utf8Encode } from './records';

/** Each opening message (challenge, ready, handshake reply) must arrive within this. */
const OPENING_TIMEOUT = 10_000;
/** The first answer may be `pair`, which waits for the person at the computer; `Connection` bounds each request. */
const FIRST_ANSWER_TIMEOUT = 150_000;
/** After it, the Desktop sends a record ping every 20 seconds; this much silence means it is gone. */
const SILENCE_TIMEOUT = 45_000;

export interface LinkHandlers {
  /** The encrypted session is up: send `pair` or `hello` now. */
  onOpen(): void;
  onText(text: string): void;
  /** The circuit ended. `code` is set only by an authenticated close record. */
  onClose(code?: number): void;
}

type Stage = 'connecting' | 'challenge' | 'ready' | 'handshake' | 'open' | 'ended';

function bytesOf(data: unknown): Uint8Array | undefined {
  return data instanceof ArrayBuffer ? new Uint8Array(data) : undefined;
}

function toBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export class RelayLink {
  private readonly socket: WebSocket;
  private readonly route: string;
  private readonly request: string;
  private readonly seed: Uint8Array;
  private readonly staticPrivate: Uint8Array;
  private readonly remoteStatic: Uint8Array;
  private stage: Stage = 'connecting';
  private timer?: ReturnType<typeof setTimeout>;
  private handshake?: IKInitiator;
  private session?: NoiseSession;
  private readonly inbound = new Reassembly();

  /** Throws, before any socket exists, on a malformed stored endpoint. */
  constructor(endpoint: RelayEndpoint, private readonly handlers: LinkHandlers) {
    const seed = decodeKey(endpoint.invite);
    const staticPrivate = decodeKey(endpoint.privateKey);
    const remoteStatic = decodeKey(endpoint.key);
    if (!isRoute(endpoint.route) || !seed || !staticPrivate || !remoteStatic || !isRelayHost(endpoint.relay)) {
      throw new Error('Invalid Relay endpoint');
    }
    this.seed = seed;
    this.staticPrivate = staticPrivate;
    this.remoteStatic = remoteStatic;
    this.route = endpoint.route;
    this.request = `connect ${endpoint.route}`;
    this.socket = new WebSocket(`wss://${endpoint.relay}/v1/phone/${endpoint.route}`);
    this.socket.binaryType = 'arraybuffer';
    this.socket.onopen = () => this.opened();
    this.socket.onmessage = ({ data }) => this.receive(data);
    this.socket.onclose = () => this.end();
    this.arm(OPENING_TIMEOUT);
  }

  /** Send one JSON frame as records. Ignored unless the encrypted session is open. */
  send(text: string): void {
    if (this.stage !== 'open' || !this.session) return;
    for (const record of textRecords(text)) this.write(this.session.seal(record));
  }

  /** Cancel at any stage. No handler runs afterwards. */
  close(): void {
    if (this.stage === 'ended') return;
    this.stage = 'ended';
    clearTimeout(this.timer);
    this.socket.close();
  }

  private arm(timeout: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.end(), timeout);
  }

  /** End the circuit once; only an authenticated close record supplies `code`. */
  private end(code?: number): void {
    if (this.stage === 'ended') return;
    this.close();
    this.handlers.onClose(code);
  }

  private write(bytes: Uint8Array): void {
    try {
      this.socket.send(toBuffer(bytes));
    } catch {
      this.end();
    }
  }

  private opened(): void {
    if (this.stage !== 'connecting') return;
    this.stage = 'challenge';
    try {
      this.socket.send(this.request);
    } catch {
      this.end();
    }
  }

  private receive(data: unknown): void {
    let deliver: (() => void) | undefined;
    try {
      deliver = this.step(data);
    } catch {
      // Failed decryption, replay, reordering, oversize or any protocol breach ends the circuit.
      this.end();
      return;
    }
    // Outside the try: a throwing handler is the caller's error, not a breach by the peer.
    deliver?.();
  }

  /** Advance on one message; returns the handler call it causes, if any. */
  private step(data: unknown): (() => void) | undefined {
    const bytes = bytesOf(data);
    switch (this.stage) {
      case 'challenge': {
        if (!bytes || bytes.length !== 32) throw new Error('Bad challenge');
        const proof = concatBytes(utf8Encode(`osdy-relay-v1:${this.request}:`), bytes);
        this.stage = 'ready';
        this.arm(OPENING_TIMEOUT);
        this.write(ed25519.sign(proof, this.seed));
        return undefined;
      }
      case 'ready': {
        const nonce = typeof data === 'string' ? /^ready ([0-9a-f]{32})$/.exec(data)?.[1] : undefined;
        if (!nonce) throw new Error('Bad control');
        this.handshake = initiateIK({
          staticPrivate: this.staticPrivate,
          remoteStatic: this.remoteStatic,
          prologue: utf8Encode(`relay-v1/${this.route}/ready ${nonce}`),
        });
        this.stage = 'handshake';
        this.arm(OPENING_TIMEOUT);
        this.write(this.handshake.writeFirst(new Uint8Array(0)));
        return undefined;
      }
      case 'handshake': {
        // `e` and an empty encrypted payload, nothing else.
        if (!bytes || bytes.length !== 32 + TAG || !this.handshake) throw new Error('Bad handshake');
        this.session = this.handshake.readSecond(bytes).session;
        this.handshake = undefined;
        this.stage = 'open';
        this.arm(FIRST_ANSWER_TIMEOUT);
        return () => this.handlers.onOpen();
      }
      case 'open': {
        if (!bytes || bytes.length < TAG || bytes.length > MAX_MESSAGE || !this.session) throw new Error('Bad record');
        const record = this.inbound.push(this.session.open(bytes));
        this.arm(SILENCE_TIMEOUT);
        if (record?.kind === 'text') {
          const { text } = record;
          return () => this.handlers.onText(text);
        }
        if (record?.kind === 'ping') this.write(this.session.seal(Uint8Array.of(PONG)));
        if (record?.kind === 'close') return () => this.end(record.code);
        return undefined;
      }
      default:
        throw new Error('Unexpected message');
    }
  }
}
