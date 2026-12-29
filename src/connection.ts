import { hostRoute, type Route } from './host';
import { CloseCode, MAX_FRAME_BYTES, PROTOCOL_VERSION, type Method, type Request, type Results } from './protocol';
import type { RelayEndpoint } from './relay';
import { RelayLink } from './relay/link';

type Opening = { token: string } | { pairing: Omit<Extract<Request, { method: 'pair' }>['params'], 'protocol'> };
export type Target = { host: string; port: number } | { relay: RelayEndpoint };
type TerminalReason = 'revoked' | 'pairing_failed' | 'unsupported_protocol';
export type ConnectionStatus = 'connecting' | 'connected' | 'waiting' | 'closed' | `closed:${TerminalReason}`;

type Callbacks = {
  onStatus?: (status: ConnectionStatus) => void;
  onEvent?: (frame: { event: string; data: unknown }) => void;
  onPaired?: (token: string, result: Results['pair']) => void;
  onOpened?: (result: Results['hello']) => void;
};

/** What a request needs from a direct WebSocket or a relay circuit. */
type Link = { send(text: string): void; close(): void };

type Pending = {
  timer: ReturnType<typeof setTimeout>;
  resolve: (result: unknown) => void;
  reject: (error: RemoteError) => void;
};

const backoff = [1_000, 2_000, 5_000, 10_000, 30_000];
const requestTimeout = 15_000;
const pairingTimeout = 150_000;

export class RemoteError extends Error {
  constructor(public readonly code: string, message = code, public readonly data?: unknown) {
    super(message);
    this.name = 'RemoteError';
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isOpened(result: unknown): result is Results['hello'] {
  return isObject(result) && isObject(result.device) &&
    typeof result.device.id === 'string' && result.device.id.length > 0 &&
    isObject(result.desktop) && typeof result.desktop.name === 'string' &&
    typeof result.desktop.version === 'string';
}

// Count UTF-8 without requiring TextEncoder or allocating a byte buffer on native.
export function fitsUtf8(text: string, limit: number): boolean {
  let bytes = 0;
  for (const character of text) {
    const code = character.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    if (bytes > limit) return false;
  }
  return true;
}

export class Connection {
  private socket?: Link;
  private status: ConnectionStatus = 'closed';
  private started = false;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private attempt = 0;
  private nextId = 0;
  private authenticatedGeneration = 0;
  private latestPal: unknown;
  private readonly pending = new Map<string, Pending>();
  private readonly listeners = new Set<Pick<Callbacks, 'onStatus' | 'onEvent'>>();

  constructor(
    private readonly desktop: Target,
    private opening: Opening,
    private readonly callbacks: Callbacks,
  ) {}

  start(): void {
    if (this.started) return;
    this.started = true;
    this.connect();
  }

  retryNow(): void {
    if (this.status !== 'waiting') return;
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    this.connect();
  }

  close(): void {
    this.started = true;
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    this.detach(true);
    this.setStatus('closed');
  }

  /** Observe the current status and future status/event frames without replacing the owner's callbacks. */
  listen(listener: Pick<Callbacks, 'onStatus' | 'onEvent'>): () => void {
    this.listeners.add(listener);
    listener.onStatus?.(this.status);
    return () => { this.listeners.delete(listener); };
  }

  get route(): Route {
    return 'relay' in this.desktop ? 'relay' : hostRoute(this.desktop.host);
  }

  get generation(): number {
    return this.authenticatedGeneration;
  }

  /** The data of the last `pal` event since this generation authenticated, unvalidated; undefined before one. */
  get pal(): unknown {
    return this.latestPal;
  }

  request<M extends Method>(
    method: M, params?: Extract<Request, { method: M }>['params'], options?: { generation?: number },
  ): Promise<Results[M]> {
    if (this.status !== 'connected' || !this.socket ||
      (options?.generation !== undefined && options.generation !== this.generation)) {
      return Promise.reject(new RemoteError('disconnected', 'Not connected'));
    }
    const socket = this.socket;
    return new Promise((resolve, reject) => {
      this.send(socket, method, params, requestTimeout, (result) => resolve(result as Results[M]), reject);
    });
  }

  private setStatus(status: ConnectionStatus): void {
    this.status = status;
    this.callbacks.onStatus?.(status);
    for (const listener of this.listeners) listener.onStatus?.(this.status);
  }

  private connect(): void {
    try {
      this.socket = 'relay' in this.desktop ? this.openRelay(this.desktop.relay) : this.openDirect(this.desktop);
    } catch {
      this.afterDrop();
      return;
    }
    this.setStatus('connecting');
  }

  private openDirect({ host, port }: { host: string; port: number }): Link {
    const socket = new WebSocket(`ws://${host}:${port}/v1`);
    socket.onopen = () => {
      if (this.socket === socket) this.authenticate(socket);
    };
    socket.onmessage = ({ data }) => {
      if (this.socket === socket && typeof data === 'string') this.receive(data);
    };
    socket.onclose = ({ code }) => this.dropped(socket, code);
    return socket;
  }

  private openRelay(endpoint: RelayEndpoint): Link {
    const link: RelayLink = new RelayLink(endpoint, {
      onOpen: () => {
        if (this.socket === link) this.authenticate(link);
      },
      onText: (text) => {
        if (this.socket === link) this.receive(text);
      },
      // Only the computer's own encrypted close carries a code; the relay's never does.
      onClose: (code) => this.dropped(link, code),
    });
    return link;
  }

  private dropped(socket: Link, code?: number): void {
    if (this.socket !== socket) return;
    this.detach(false);
    this.afterDrop(code);
  }

  private authenticate(socket: Link): void {
    const opening = this.opening;
    const pairing = 'pairing' in opening;
    const params = pairing ? opening.pairing : opening;
    this.send(socket, pairing ? 'pair' : 'hello', { protocol: PROTOCOL_VERSION, ...params },
      pairing ? pairingTimeout : requestTimeout,
      (result) => {
        if (!isOpened(result)) {
          this.failAttempt();
          return;
        }
        let paired: Results['pair'] | undefined;
        if (pairing) {
          if (!('token' in result) || typeof result.token !== 'string' || !result.token) {
            this.failAttempt();
            return;
          }
          paired = { ...result, token: result.token };
          this.opening = { token: result.token };
        }
        this.attempt = 0;
        this.authenticatedGeneration++;
        this.latestPal = undefined;
        this.setStatus('connected');
        if (paired) this.callbacks.onPaired?.(paired.token, paired);
        this.callbacks.onOpened?.(result);
      },
      (error) => {
        if (this.socket !== socket) return;
        const code = error.code === 'unsupported_protocol' ? CloseCode.UnsupportedProtocol
          : error.code === 'pairing_refused' || error.code === 'pairing_expired' ? CloseCode.PairingFailed
          : error.code === 'unauthorized' ? CloseCode.Unauthorized : undefined;
        this.failAttempt(code);
      },
    );
  }

  private send(
    socket: Link, method: Method, params: unknown, timeout: number,
    resolve: Pending['resolve'], reject: Pending['reject'],
  ): void {
    const id = String(this.nextId + 1);
    let frame: string;
    try {
      frame = JSON.stringify({ id, method, params });
    } catch {
      this.nextId++;
      this.failAttempt();
      reject(new RemoteError('disconnected', 'Connection lost'));
      return;
    }
    if (!fitsUtf8(frame, MAX_FRAME_BYTES)) {
      reject(new RemoteError('too_large'));
      return;
    }
    this.nextId++;
    const timer = setTimeout(() => {
      this.pending.delete(id);
      reject(new RemoteError('timeout', 'No answer from the desktop'));
    }, timeout);
    this.pending.set(id, { timer, resolve, reject });
    try {
      socket.send(frame);
    } catch {
      this.failAttempt();
    }
  }

  private receive(data: string): void {
    let frame: unknown;
    try {
      frame = JSON.parse(data);
    } catch {
      return;
    }
    if (!isObject(frame)) return;
    if (typeof frame.event === 'string' && !('id' in frame)) {
      // Connection-wide and sent right after hello, often before any screen listens.
      if (frame.event === 'pal') this.latestPal = frame.data;
      const event = { ...frame, event: frame.event, data: frame.data };
      this.callbacks.onEvent?.(event);
      for (const listener of this.listeners) listener.onEvent?.(event);
      return;
    }
    if (typeof frame.id !== 'string') return;
    const call = this.pending.get(frame.id);
    if (!call) return;
    const hasResult = 'result' in frame;
    const hasError = 'error' in frame;
    if (hasResult === hasError) return;
    let error: RemoteError | undefined;
    if (hasError) {
      const { error: rpcError } = frame;
      if (!isObject(rpcError) || typeof rpcError.code !== 'string' || typeof rpcError.message !== 'string') return;
      error = new RemoteError(rpcError.code, rpcError.message, rpcError.data);
    }
    this.pending.delete(frame.id);
    clearTimeout(call.timer);
    if (error) call.reject(error);
    else call.resolve(frame.result);
  }

  private detach(closeSocket: boolean): void {
    const socket = this.socket;
    this.socket = undefined;
    for (const { timer, reject } of this.pending.values()) {
      clearTimeout(timer);
      reject(new RemoteError('disconnected', 'Connection lost'));
    }
    this.pending.clear();
    if (closeSocket) socket?.close();
  }

  private failAttempt(code?: number): void {
    this.detach(true);
    this.afterDrop(code);
  }

  private afterDrop(code?: number): void {
    if (code === CloseCode.Unauthorized) this.setStatus('closed:revoked');
    else if (code === CloseCode.UnsupportedProtocol) this.setStatus('closed:unsupported_protocol');
    else if (code === CloseCode.PairingFailed || 'pairing' in this.opening) this.setStatus('closed:pairing_failed');
    else {
      const delay = backoff[this.attempt];
      this.attempt = Math.min(this.attempt + 1, backoff.length - 1);
      this.retryTimer = setTimeout(() => this.retryNow(), delay);
      this.setStatus('waiting');
    }
  }
}
