// One `html` surface's page and what it asks, as the desktop's `HtmlView` (crates/app/src/features/genui/html.rs):
// `ui/message` and `ui/update-model-context` become `/gentle-ui:event` (through `genui_event`), `ui/open-link` asks the
// user first, `ui/notifications/size-changed` sizes the card. A data-only update reaches the running page as a new
// tool result; a new page or policy reloads it. Pure: the effects come in.

import { expo } from '../../../../app.json';
import type { GenUiEventParams, Surface } from '../../../protocol';
import type { EventOutcome } from '../events';
import { isRecord, same, type Json } from '../edits/util';
import { Bridge, capabilities, DENIED, isWebUrl, reply, rpcError, toolInput, toolResult, type Ask, type RpcId } from './bridge';
import { cspPolicy, cspValue, parseHtmlSpec, type HtmlSpec } from './page';

/** The card's height limits and its height until the page reports one (px). */
export const CARD_MIN_HEIGHT = 120;
export const CARD_MAX_HEIGHT = 900;
export const CARD_START_HEIGHT = 320;
/** Model context is sent once the page stops changing it for this long. */
export const CONTEXT_QUIET_MS = 800;
/** At most this many messages from one page per {@link INBOUND_WINDOW_MS}; the rest are dropped unanswered. */
export const INBOUND_LIMIT = 40;
export const INBOUND_WINDOW_MS = 1000;
/** Size changes within this long are one: the latest height wins (no resize ping-pong). */
export const RESIZE_COALESCE_MS = 200;
/** A crashed page loads again after this long, doubled per crash, at most {@link MAX_RESTARTS} times. */
export const RESTART_BACKOFF_MS = 500;
export const MAX_RESTARTS = 3;

export const HOST_NAME = 'osdy-code-go';
export const HOST_VERSION = expo.version;

export type HostEffects = {
  /** Hands one message to the running page. */
  post(message: Json): void;
  /** Sends a surface event to the agent; absent outside a chat. */
  send?: (params: Omit<GenUiEventParams, 'agentId'>) => Promise<EventOutcome>;
  /** The surface the extension took an event into. */
  adopt?: (surface: Surface) => void;
  /** Asks the user whether to open `url`. */
  confirmLink(url: string, answer: (open: boolean) => void): void;
  openUrl(url: string): void;
  /** What the card draws changed. */
  changed(): void;
  setTimer(run: () => void, ms: number): () => void;
};

export type SendStatus = { state: 'idle' } | { state: 'sending' } | { state: 'sent' } | { state: 'failed'; error: string };

type EventParams = Omit<GenUiEventParams, 'agentId'>;
/** A `ui/message` on its way: the page's request id (undefined once that page is gone) and the event. */
type PageMessage = { id?: RpcId; params: EventParams };
/** Why the page stopped: it left its srcdoc document, or its process crashed too often. */
export type StopReason = 'navigated' | 'crashed';
type Sending = ({ kind: 'message'; message: PageMessage } | { kind: 'context' }) & { load: number };

const clamp = (height: number) => Math.round(Math.min(CARD_MAX_HEIGHT, Math.max(CARD_MIN_HEIGHT, height)));
const specRecord = (spec: unknown): Json => isRecord(spec) ? spec : {};

export class HtmlHost {
  /** The current spec, when it parses. */
  spec?: HtmlSpec;
  /** Why the current spec can't run. */
  errors: string[] = [];
  /** Loads so far: each one is a new page instance. */
  load = 0;
  height = CARD_START_HEIGHT;
  status: SendStatus = { state: 'idle' };
  /** Set when the page no longer runs until the user loads it again ({@link reloadPage}). */
  stopped?: StopReason;

  private surface: Surface;
  private readonly bridge: Bridge;
  private inFlight?: Sending;
  /** A message the agent didn't get, kept for Retry (the page waits for its answer until then, or until Discard). */
  private unsent?: PageMessage;
  /** The page's latest model context, not sent yet. */
  private context?: { content: unknown[]; structured?: Json };
  private cancelContext?: () => void;
  /** A link the page wants opened, waiting for the user. */
  private link?: { id: RpcId; url: string; token: number };
  private links = 0;
  private disposed = false;
  /** This page's messages in the current window. */
  private inbound = { start: 0, count: 0 };
  /** A height waiting for the end of its {@link RESIZE_COALESCE_MS}. */
  private resize?: { height: number; cancel: () => void };
  /** Crashes since the user last loaded the page, and the pending automatic load. */
  private crashes = 0;
  private cancelRestart?: () => void;

  constructor(surface: Surface, context: Json, private readonly effects: HostEffects) {
    this.surface = surface;
    this.bridge = new Bridge({ name: HOST_NAME, version: HOST_VERSION, capabilities: capabilities({}), context });
    this.read(surface.spec);
    this.reload();
  }

  /** The page's policy, for the card's reach line and the relay. */
  get policy(): string | undefined {
    return this.spec && cspPolicy(this.spec.csp);
  }

  get canRetry(): boolean {
    return this.unsent !== undefined && this.inFlight === undefined;
  }

  private read(spec: unknown) {
    const parsed = parseHtmlSpec(spec);
    if (parsed.ok) {
      this.spec = parsed.value;
      this.errors = [];
    } else {
      this.spec = undefined;
      this.errors = parsed.errors;
    }
  }

  /** A new page instance: it handshakes again, the old one's requests can't be answered any more. */
  private reload() {
    this.load += 1;
    this.dropPage();
    // A send still on its way belonged to the old page: the new one starts with nothing sent.
    this.status = { state: 'idle' };
    this.bridge.setCapabilities(capabilities(this.spec ? cspValue(this.spec.csp) : {}));
    this.height = clamp(this.spec?.height ?? CARD_START_HEIGHT);
  }

  /** Forgets everything bound to the running page: its handshake, answers, pending context and size, its rate. */
  private dropPage() {
    this.bridge.reset();
    this.unsent = undefined;
    if (this.inFlight?.kind === 'message') this.inFlight.message.id = undefined;
    this.link = undefined;
    this.dropPending();
    this.inbound = { start: 0, count: 0 };
  }

  /** Cancels the page's waiting model context and size. */
  private dropPending() {
    this.cancelContext?.();
    this.cancelContext = undefined;
    this.context = undefined;
    this.resize?.cancel();
    this.resize = undefined;
  }

  /**
   * A newer version from the agent: a new page or policy reloads it (`reload`), new data reaches the running page as
   * a tool result (`data`).
   */
  update(surface: Surface): 'reload' | 'data' | 'none' {
    // A host belongs to one surface: another one gets its own card.
    if (surface.id !== this.surface.id) return 'none';
    const before = this.spec;
    this.surface = surface;
    this.read(surface.spec);
    const after = this.spec;
    const samePage = before !== undefined && after !== undefined && before.html === after.html &&
      same(before.csp, after.csp);
    if (!samePage) {
      if (before === undefined && after === undefined) return 'none';
      this.reload();
      this.effects.changed();
      return 'reload';
    }
    if (same(before.data, after.data)) return 'none';
    this.deliverResult();
    return 'data';
  }

  /** The host context changed (theme, width): the running page hears the difference. */
  setContext(context: Json) {
    const message = this.bridge.setContext(context);
    if (message) this.post(message);
  }

  private post(message: Json) {
    if (!this.disposed && !this.stopped) this.effects.post(message);
  }

  private resultText() {
    const { title, id, version } = this.surface;
    return `HTML UI "${title || 'HTML'}" (${id}, v${version}) shown by the agent's gentle_ui tool.`;
  }

  /** The page's data as a tool result (after the handshake only: the handshake sends it anyway). */
  private deliverResult() {
    if (!this.spec || !this.bridge.ready) return;
    const message = this.bridge.notify('ui/notifications/tool-result', toolResult(this.resultText(), this.spec.data));
    if (message) this.post(message);
  }

  /** One message from the page, already checked by the relay ({@link readRelayMessage}). */
  receive(raw: string) {
    if (this.disposed || !this.spec || this.stopped) return;
    const now = Date.now();
    if (now - this.inbound.start >= INBOUND_WINDOW_MS) this.inbound = { start: now, count: 0 };
    this.inbound.count += 1;
    if (this.inbound.count > INBOUND_LIMIT) return;
    const step = this.bridge.receive(raw);
    step.post.forEach((message) => this.post(message));
    if (step.ask) this.ask(step.ask);
  }

  private ask(ask: Ask) {
    switch (ask.type) {
      case 'ready': {
        const data = this.spec?.data ?? {};
        const input = this.bridge.notify('ui/notifications/tool-input', toolInput(data));
        if (input) this.post(input);
        this.deliverResult();
        return;
      }
      case 'message':
        return this.message(ask.id, ask.text);
      case 'context': {
        // Answered now; the agent gets the latest one when it stops changing.
        this.post(reply(ask.id, {}));
        this.context = { content: ask.content, ...(ask.structured && { structured: ask.structured }) };
        this.cancelContext?.();
        this.cancelContext = this.effects.setTimer(() => {
          this.cancelContext = undefined;
          this.sendContext();
        }, CONTEXT_QUIET_MS);
        return;
      }
      case 'openLink':
        return this.openLink(ask.id, ask.url);
      case 'resize': {
        if (ask.height === undefined) return;
        const height = clamp(ask.height);
        if (this.resize) {
          this.resize.height = height;
          return;
        }
        const pending = { height, cancel: () => {} };
        this.resize = pending;
        pending.cancel = this.effects.setTimer(() => {
          this.resize = undefined;
          if (pending.height === this.height) return;
          this.height = pending.height;
          this.effects.changed();
        }, RESIZE_COALESCE_MS);
        return;
      }
      // The card has no expanded view to collapse, and logs stay in the page.
      case 'close': case 'log':
        return;
    }
  }

  private event(changes: unknown[], summary: string[]): EventParams {
    const { id, version, spec } = this.surface;
    return { id, version, changes, summary, spec: specRecord(spec) };
  }

  private message(id: RpcId, text: string) {
    if (!this.effects.send) {
      this.post(rpcError(id, DENIED, 'No agent to send to here'));
      return;
    }
    if (this.inFlight || this.unsent) {
      this.post(rpcError(id, DENIED, 'Another message to the agent is still being sent'));
      return;
    }
    const chars = Array.from(text);
    const shown = chars.slice(0, 200).join('');
    const more = chars.length > 200 ? '…' : '';
    this.dispatch({ id, params: this.event([{ op: 'message', text }], [`said: “${shown}${more}”`]) });
  }

  private dispatch(message: PageMessage) {
    const sending: Sending = { kind: 'message', message, load: this.load };
    this.inFlight = sending;
    this.status = { state: 'sending' };
    this.effects.changed();
    void this.effects.send!(message.params).then((outcome) => this.settle(sending, outcome));
  }

  private sendContext() {
    if (this.inFlight || !this.context || !this.effects.send) return;
    const { content, structured } = this.context;
    this.context = undefined;
    const change: Json = { op: 'context', content, ...(structured && { structuredContent: structured }) };
    const sending: Sending = { kind: 'context', load: this.load };
    this.inFlight = sending;
    void this.effects.send(this.event([change], ['updated what the agent should know']))
      .then((outcome) => this.settle(sending, outcome));
  }

  private settle(sending: Sending, outcome: EventOutcome) {
    if (this.inFlight === sending) this.inFlight = undefined;
    // The card went: its answer goes nowhere (the chat's surfaces refresh on their own).
    if (this.disposed) return;
    // A send from a page that has since reloaded: its outcome belongs to that page, not to the replacement.
    if (sending.load !== this.load) {
      if (this.context && !this.cancelContext && !this.inFlight) this.sendContext();
      return;
    }
    if (outcome.ok) {
      // A message is a new version of the page's surface (same spec).
      if (outcome.current.version > this.surface.version) this.surface = { ...this.surface, version: outcome.current.version };
      this.effects.adopt?.(outcome.current);
    }
    if (sending.kind === 'message') {
      if (outcome.ok) {
        if (sending.message.id !== undefined) this.post(reply(sending.message.id, {}));
        this.status = { state: 'sent' };
      } else {
        // The page keeps waiting: Retry sends it again, Discard tells the page it didn't go.
        if (sending.message.id !== undefined) this.unsent = sending.message;
        this.status = { state: 'failed', error: outcome.error };
      }
    } else if (!outcome.ok) {
      this.status = { state: 'failed', error: outcome.error };
    }
    // The next send waits for this one.
    if (this.context && !this.cancelContext) this.sendContext();
    this.effects.changed();
  }

  /** Sends the message the agent didn't get again. */
  retry() {
    if (this.inFlight || !this.unsent || !this.effects.send) return;
    const message = this.unsent;
    this.unsent = undefined;
    this.dispatch(message);
  }

  /** Gives up on the message the agent didn't get: the page hears so. */
  discard() {
    const message = this.unsent;
    if (!message) return;
    this.unsent = undefined;
    const error = this.status.state === 'failed' ? this.status.error : 'Not sent';
    if (message.id !== undefined) this.post(rpcError(message.id, DENIED, error));
    this.status = { state: 'idle' };
    this.effects.changed();
  }

  private openLink(id: RpcId, url: string) {
    if (this.link) {
      this.post(rpcError(id, DENIED, 'Another link is waiting for the user'));
      return;
    }
    this.links += 1;
    const token = this.links;
    this.link = { id, url, token };
    this.effects.confirmLink(url, (open) => this.answerLink(token, open));
  }

  /** The user answered the page's link request (an answer for a page that is gone is dropped). */
  private answerLink(token: number, open: boolean) {
    const link = this.link;
    if (!link || link.token !== token) return;
    this.link = undefined;
    if (open && isWebUrl(link.url)) {
      this.post(reply(link.id, {}));
      this.effects.openUrl(link.url);
    } else {
      this.post(rpcError(link.id, DENIED, 'Link opening denied by user'));
    }
  }

  /**
   * The WebView's process went away: a fresh page instance after {@link RESTART_BACKOFF_MS} (doubled per crash);
   * past {@link MAX_RESTARTS} the page stops until the user loads it again.
   */
  restart() {
    if (this.disposed || !this.spec || this.stopped || this.cancelRestart) return;
    this.crashes += 1;
    if (this.crashes > MAX_RESTARTS) {
      this.stop('crashed');
      return;
    }
    this.cancelRestart = this.effects.setTimer(() => {
      this.cancelRestart = undefined;
      this.reload();
      this.effects.changed();
    }, RESTART_BACKOFF_MS * 2 ** (this.crashes - 1));
  }

  /** The relay saw the iframe leave the page's document: its trust and data go, the page stops. */
  revoke() {
    if (this.disposed || !this.spec || this.stopped) return;
    this.stop('navigated');
  }

  private stop(reason: StopReason) {
    this.stopped = reason;
    this.dropPage();
    this.effects.changed();
  }

  /** The user loads the page again: a fresh instance, the crash count starts over. */
  reloadPage() {
    if (this.disposed || !this.spec) return;
    this.cancelRestart?.();
    this.cancelRestart = undefined;
    this.crashes = 0;
    this.stopped = undefined;
    this.reload();
    this.effects.changed();
  }

  /** The card is on screen (again). */
  attach() {
    this.disposed = false;
  }

  /** The card goes: what the page left pending (model context, size, a reload) is cancelled, nothing reaches it any more. */
  dispose() {
    this.disposed = true;
    this.dropPending();
    this.cancelRestart?.();
    this.cancelRestart = undefined;
    this.link = undefined;
  }
}
