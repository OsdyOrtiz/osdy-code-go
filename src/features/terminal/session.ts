import { fitsUtf8, RemoteError, type Connection } from '../../connection';
import type { TerminalSize } from '../../protocol';

export type TerminalEmulator = {
  reset(snapshot: string, size: TerminalSize): void;
  write(bytes: Uint8Array): void;
  resize(size: TerminalSize): void;
};

export type TerminalState =
  | { kind: 'connecting' | 'attached' | 'desktop-too-old' }
  | { kind: 'exited'; code: number | null };

type Attachment = { generation: number; offset?: number };

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const maxOutputBytes = 32 * 1024;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isOffset = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const inRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
export const terminalSizeLimits = { minCols: 2, maxCols: 500, minRows: 1, maxRows: 300 } as const;
export const isTerminalSize = (value: Record<string, unknown>): value is TerminalSize =>
  inRange(value.cols, terminalSizeLimits.minCols, terminalSizeLimits.maxCols) &&
  inRange(value.rows, terminalSizeLimits.minRows, terminalSizeLimits.maxRows);
/** What the desktop reports: its pane may be larger than the phone may ask for; refuse only absurd sizes. */
const isDesktopSize = (value: Record<string, unknown>): value is TerminalSize =>
  inRange(value.cols, 1, 10_000) && inRange(value.rows, 1, 10_000);
const sameSize = (a: TerminalSize, b: TerminalSize) => a.cols === b.cols && a.rows === b.rows;

// Decode without a text round trip: a UTF-8 character may span PTY frames.
function decodeOutput(data: unknown): Uint8Array | undefined {
  if (typeof data !== 'string' || data.length % 4 !== 0 || data.length > Math.ceil(maxOutputBytes / 3) * 4 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) return;
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
  const count = data.length / 4 * 3 - padding;
  if (count > maxOutputBytes) return;
  const bytes = new Uint8Array(count);
  for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
    const a = alphabet.indexOf(data[i]), b = alphabet.indexOf(data[i + 1]);
    const c = alphabet.indexOf(data[i + 2]), d = alphabet.indexOf(data[i + 3]);
    bytes[j] = (a << 2) | (b >> 4);
    if (j + 1 < count) bytes[j + 1] = (b << 4) | (c >> 2);
    if (j + 2 < count) bytes[j + 2] = (c << 6) | d;
  }
  return bytes;
}

/** One terminal view. Disposing detaches the connection without closing the desktop pane. */
export class TerminalSession {
  private readonly unlisten: () => void;
  private connected = false;
  private ended = false;
  private attachment?: Attachment;
  /** Kept independently of the desktop's size so input and re-attach can reclaim the phone's size. */
  private phoneSize?: TerminalSize;
  /** The terminal's size as last attached, sent or reported, for re-attaching without taking it over. */
  private terminalSize?: TerminalSize;
  /** The size the phone last claimed on the desktop; a passive re-attach leaves the phone's size unclaimed. */
  private claimedSize?: TerminalSize;
  private state: TerminalState = { kind: 'connecting' };

  constructor(
    private readonly connection: Connection,
    private readonly terminalId: string,
    private readonly emulator: TerminalEmulator,
    private readonly onState: (state: TerminalState) => void,
  ) {
    onState(this.state);
    this.unlisten = connection.listen({
      onStatus: (status) => {
        if (this.ended) return;
        this.connected = status === 'connected';
        if (this.connected) this.attach(true);
        else {
          this.attachment = undefined;
          this.setState({ kind: 'connecting' });
        }
      },
      onEvent: ({ event, data }) => {
        if (!this.attachment || !isRecord(data) || data.terminalId !== this.terminalId) return;
        const { generation } = this.attachment;
        // Results resolve promises. Let a preceding attach reply install its snapshot before this frame.
        void Promise.resolve().then(() => {
          const attachment = this.attachment;
          if (attachment?.generation === generation) this.receive(event, data, attachment);
        });
      },
    });
  }

  input(data: string): void {
    const attachment = this.attachment;
    if (attachment?.offset === undefined || !data || !fitsUtf8(data, 64 * 1024)) return;
    // Typing is using the terminal here: after a passive re-attach, take the phone's size back first.
    const phone = this.phoneSize;
    if (phone && !(this.claimedSize && sameSize(this.claimedSize, phone))) {
      this.emulator.resize(phone);
      this.sendSize(phone, attachment);
    }
    void this.connection.request('term_input', { terminalId: this.terminalId, data }, attachment).catch(() => {});
  }

  resize(size: TerminalSize): void {
    if (this.ended || !isTerminalSize(size) || (this.phoneSize && sameSize(this.phoneSize, size))) return;
    this.phoneSize = size;
    if (!this.attachment) this.attach();
    else if (this.attachment.offset !== undefined) this.sendSize(size, this.attachment);
  }

  dispose(): void {
    this.unlisten();
    this.ended = true;
    const attachment = this.attachment;
    this.attachment = undefined;
    if (attachment) void this.connection.request('term_detach', { terminalId: this.terminalId }, attachment).catch(() => {});
  }

  /**
   * `passive`: a re-attach the user didn't ask for (reconnect, gap, resync). It keeps the terminal's
   * current size so it doesn't take the size over from the desktop.
   */
  private attach(passive = false): void {
    const current = this.terminalSize;
    const keep = passive && current !== undefined && isTerminalSize(current);
    const size = keep ? current : this.phoneSize;
    const phoneAtAttach = this.phoneSize;
    if (!this.connected || !size || this.ended || !phoneAtAttach) return;
    const attachment: Attachment = { generation: this.connection.generation };
    this.attachment = attachment;
    this.setState({ kind: 'connecting' });
    void this.connection.request('term_attach', { terminalId: this.terminalId, ...size }, attachment).then((result: unknown) => {
      if (this.attachment !== attachment || !isRecord(result) || !isOffset(result.offset) ||
        typeof result.snapshot !== 'string') return;
      this.emulator.reset(result.snapshot, size);
      attachment.offset = result.offset;
      this.terminalSize = size;
      this.claimedSize = keep ? undefined : size;
      // A phone resize while attaching is the user's: apply it even after a passive attach.
      const resizedMeanwhile = keep && this.phoneSize && !sameSize(this.phoneSize, phoneAtAttach);
      if ((!keep || resizedMeanwhile) && this.phoneSize && !sameSize(this.phoneSize, size)) {
        this.emulator.resize(this.phoneSize);
        this.sendSize(this.phoneSize, attachment);
      }
      if (this.attachment === attachment) this.setState({ kind: 'attached' });
    }, (error: unknown) => {
      if (this.attachment !== attachment) return;
      this.attachment = undefined;
      if (!(error instanceof RemoteError)) return;
      if (error.code === 'unknown_method') this.finish({ kind: 'desktop-too-old' });
      else if (error.code === 'not_found') this.finish({ kind: 'exited', code: null });
    });
  }

  private sendSize(size: TerminalSize, attachment: Attachment): void {
    this.terminalSize = size;
    this.claimedSize = size;
    void this.connection.request('term_resize', { terminalId: this.terminalId, ...size }, attachment).catch(() => {});
  }

  private receive(event: string, data: Record<string, unknown>, attachment: Attachment): void {
    if (event === 'term_exit' && (data.code === null || (typeof data.code === 'number' && Number.isSafeInteger(data.code)))) {
      this.finish({ kind: 'exited', code: data.code });
      return;
    }
    if (attachment.offset === undefined) return;
    switch (event) {
      case 'term_resync':
        this.attach(true);
        break;
      case 'term_size':
        if (isDesktopSize(data)) {
          this.terminalSize = { cols: data.cols, rows: data.rows };
          this.emulator.resize(this.terminalSize);
        }
        break;
      case 'term_output': {
        if (!isOffset(data.offset)) return;
        const bytes = decodeOutput(data.data);
        if (!bytes || !isOffset(data.offset + bytes.length)) return;
        if (data.offset !== attachment.offset) this.attach(true);
        else {
          attachment.offset += bytes.length;
          this.emulator.write(bytes);
        }
        break;
      }
    }
  }

  private setState(state: TerminalState): void {
    if (this.state.kind === state.kind) return;
    this.state = state;
    this.onState(state);
  }

  private finish(state: TerminalState): void {
    this.ended = true;
    this.attachment = undefined;
    this.setState(state);
  }
}
