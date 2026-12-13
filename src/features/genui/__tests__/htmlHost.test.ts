import { expo } from '../../../../app.json';
import type { Surface } from '../../../protocol';
import type { EventOutcome } from '../events';
import {
  CARD_MAX_HEIGHT, CARD_MIN_HEIGHT, CONTEXT_QUIET_MS, HtmlHost, INBOUND_LIMIT, MAX_RESTARTS, RESIZE_COALESCE_MS,
  RESTART_BACKOFF_MS, type HostEffects,
} from '../html/host';

type Message = { jsonrpc: string; id?: unknown; method?: string; params?: Record<string, unknown>; result?: unknown;
  error?: { code: number; message: string } };

const surface = (spec: Record<string, unknown>, version = 1, title = 'Contador'): Surface =>
  ({ id: 'page', version, kind: 'html', title, spec });
const counter = { html: '<p>0</p>', data: { n: 0 } };

function setup(spec: Record<string, unknown> = counter, options: { send?: boolean } = {}) {
  const posted: Message[] = [];
  const timers: { fn: () => void; ms: number; cancelled: boolean }[] = [];
  const outcomes: ((outcome: EventOutcome) => void)[] = [];
  const links: { url: string; answer: (open: boolean) => void }[] = [];
  const effects = {
    post: jest.fn((message: unknown) => { posted.push(message as Message); }),
    send: options.send === false ? undefined : jest.fn(() => new Promise<EventOutcome>((resolve) => { outcomes.push(resolve); })),
    adopt: jest.fn(),
    confirmLink: jest.fn((url: string, answer: (open: boolean) => void) => { links.push({ url, answer }); }),
    openUrl: jest.fn(),
    changed: jest.fn(),
    setTimer: jest.fn((fn: () => void, ms: number) => {
      const timer = { fn, ms, cancelled: false };
      timers.push(timer);
      return () => { timer.cancelled = true; };
    }),
  } satisfies HostEffects;
  const host = new HtmlHost(surface(spec), { theme: 'dark' }, effects);
  const receive = (message: object) => host.receive(JSON.stringify({ jsonrpc: '2.0', ...message }));
  const handshake = () => {
    receive({ id: 1, method: 'ui/initialize', params: {} });
    receive({ method: 'ui/notifications/initialized' });
  };
  const fire = () => timers.filter((timer) => !timer.cancelled).splice(0).forEach((timer) => {
    timer.cancelled = true;
    timer.fn();
  });
  const settle = async (outcome: EventOutcome) => {
    outcomes.shift()!(outcome);
    await Promise.resolve();
    await Promise.resolve();
  };
  return { host, effects, posted, timers, links, receive, handshake, fire, settle };
}

test('initialize, then initialized, then the tool input and result with spec.data', () => {
  const { host, posted, receive } = setup();
  receive({ id: 1, method: 'ui/initialize', params: {} });
  expect(posted).toHaveLength(1);
  expect(posted[0].id).toBe(1);
  expect(posted[0].result).toMatchObject({ hostInfo: { name: 'osdy-code-go', version: expo.version } });
  const result = posted[0].result as { hostContext: unknown; hostCapabilities: { sandbox: unknown } };
  expect(result.hostContext).toEqual({ theme: 'dark' });
  expect(result.hostCapabilities.sandbox).toEqual({ csp: {} });
  receive({ method: 'ui/notifications/initialized' });
  expect(posted.slice(1)).toEqual([
    { jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: { n: 0 } } },
    { jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: {
      content: [{ type: 'text', text: 'HTML UI "Contador" (page, v1) shown by the agent\'s gentle_ui tool.' }],
      structuredContent: { n: 0 } } },
  ]);
  expect(host.load).toBe(1);
});

test('a data-only update reaches the running page without reloading it', () => {
  const { host, posted, handshake } = setup();
  handshake();
  posted.length = 0;
  expect(host.update(surface({ ...counter, data: { n: 5 } }, 2))).toBe('data');
  expect(host.load).toBe(1);
  expect(posted).toEqual([{ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: {
    content: [{ type: 'text', text: 'HTML UI "Contador" (page, v2) shown by the agent\'s gentle_ui tool.' }],
    structuredContent: { n: 5 } } }]);
  // A new version with the same page and data (a message the agent took) changes nothing.
  posted.length = 0;
  expect(host.update(surface({ ...counter, data: { n: 5 } }, 3))).toBe('none');
  expect(posted).toEqual([]);
});

test('data that changes before the handshake arrives with it', () => {
  const { host, posted, handshake } = setup();
  expect(host.update(surface({ ...counter, data: { n: 9 } }, 2))).toBe('data');
  expect(posted).toEqual([]);
  handshake();
  expect(posted.at(-1)?.params?.structuredContent).toEqual({ n: 9 });
  expect(posted.at(-2)?.params).toEqual({ arguments: { n: 9 } });
});

test('a new page or policy reloads it and the new page handshakes again', () => {
  const { host, posted, receive, handshake, fire } = setup({ ...counter, height: 200 });
  handshake();
  receive({ method: 'ui/notifications/size-changed', params: { height: 500 } });
  fire();
  expect(host.height).toBe(500);
  expect(host.update(surface({ ...counter, html: '<p>1</p>', height: 200 }, 2))).toBe('reload');
  expect(host.load).toBe(2);
  expect(host.height).toBe(200);
  posted.length = 0;
  // The old page's handshake is gone: nothing reaches the new page before it initializes.
  expect(host.update(surface({ html: '<p>1</p>', height: 200, data: { n: 1 } }, 3))).toBe('data');
  expect(posted).toEqual([]);
  expect(host.update(surface({ html: '<p>1</p>', height: 200, data: { n: 1 },
    csp: { connectDomains: ['https://api.example.com'] } }, 4))).toBe('reload');
  expect(host.load).toBe(3);
  expect(host.policy).toContain('connect-src https://api.example.com;');
});

test('a spec that does not parse shows its errors and runs nothing', () => {
  const { host } = setup({ html: '', data: 1 });
  expect(host.spec).toBeUndefined();
  expect(host.errors).toEqual(['spec.html is empty', 'spec.data must be an object']);
  expect(host.update(surface(counter, 2))).toBe('reload');
  expect(host.spec?.html).toBe('<p>0</p>');
});

test('the page sets its height within the card limits', () => {
  const { host, effects, receive, fire } = setup();
  expect(host.height).toBe(320);
  receive({ method: 'ui/notifications/size-changed', params: { height: 50 } });
  fire();
  expect(host.height).toBe(CARD_MIN_HEIGHT);
  receive({ method: 'ui/notifications/size-changed', params: { height: 5000 } });
  fire();
  expect(host.height).toBe(CARD_MAX_HEIGHT);
  receive({ method: 'ui/notifications/size-changed', params: { height: 300.4 } });
  fire();
  expect(host.height).toBe(300);
  effects.changed.mockClear();
  receive({ method: 'ui/notifications/size-changed', params: { width: 200 } });
  expect(host.height).toBe(300);
  expect(effects.changed).not.toHaveBeenCalled();
  expect(setup({ ...counter, height: 4000 }).host.height).toBe(CARD_MAX_HEIGHT);
});

test('ui/message goes to the agent as the desktop sends it, and the page hears when it arrived', async () => {
  const { host, effects, posted, receive, handshake, settle } = setup();
  handshake();
  posted.length = 0;
  receive({ id: 7, method: 'ui/message', params: { role: 'user', content: [{ type: 'text', text: 'Valor: 3' }] } });
  expect(effects.send).toHaveBeenCalledWith({
    id: 'page', version: 1, changes: [{ op: 'message', text: 'Valor: 3' }], summary: ['said: “Valor: 3”'], spec: counter,
  });
  expect(host.status).toEqual({ state: 'sending' });
  expect(posted).toEqual([]);
  // One message at a time.
  receive({ id: 8, method: 'ui/message', params: { role: 'user', content: { type: 'text', text: 'otra' } } });
  expect(posted).toEqual([{ jsonrpc: '2.0', id: 8, error: { code: -32000,
    message: 'Another message to the agent is still being sent' } }]);
  posted.length = 0;
  const current = surface(counter, 2);
  await settle({ ok: true, current });
  expect(posted).toEqual([{ jsonrpc: '2.0', id: 7, result: {} }]);
  expect(effects.adopt).toHaveBeenCalledWith(current);
  expect(host.status).toEqual({ state: 'sent' });
  // The next one carries the adopted version.
  receive({ id: 9, method: 'ui/message', params: { role: 'user', content: { type: 'text', text: 'x' } } });
  expect(effects.send).toHaveBeenLastCalledWith(expect.objectContaining({ version: 2 }));
});

test("a long message's summary shows its first 200 characters", () => {
  const { effects, receive, handshake } = setup();
  handshake();
  const text = 'é'.repeat(250);
  receive({ id: 7, method: 'ui/message', params: { role: 'user', content: { type: 'text', text } } });
  expect(effects.send).toHaveBeenCalledWith(expect.objectContaining({
    changes: [{ op: 'message', text }], summary: [`said: “${'é'.repeat(200)}…”`] }));
});

test('a message the agent did not get waits for Retry or Discard', async () => {
  const { host, effects, posted, receive, handshake, settle } = setup();
  handshake();
  receive({ id: 7, method: 'ui/message', params: { role: 'user', content: { type: 'text', text: 'hola' } } });
  posted.length = 0;
  await settle({ ok: false, error: 'No agent is running' });
  expect(host.status).toEqual({ state: 'failed', error: 'No agent is running' });
  expect(host.canRetry).toBe(true);
  expect(posted).toEqual([]);
  host.retry();
  expect(effects.send).toHaveBeenCalledTimes(2);
  expect(effects.send!.mock.calls[1]).toEqual(effects.send!.mock.calls[0]);
  await settle({ ok: false, error: 'Still down' });
  host.discard();
  expect(posted).toEqual([{ jsonrpc: '2.0', id: 7, error: { code: -32000, message: 'Still down' } }]);
  expect(host.status).toEqual({ state: 'idle' });
  expect(host.canRetry).toBe(false);
});

test('outside a chat the page cannot reach the agent', () => {
  const { posted, receive, handshake } = setup(counter, { send: false });
  handshake();
  posted.length = 0;
  receive({ id: 7, method: 'ui/message', params: { role: 'user', content: { type: 'text', text: 'hola' } } });
  expect(posted).toEqual([{ jsonrpc: '2.0', id: 7, error: { code: -32000, message: 'No agent to send to here' } }]);
});

test('model context is answered at once and sent once it stops changing', async () => {
  const { effects, posted, timers, receive, handshake, fire, settle } = setup();
  handshake();
  posted.length = 0;
  receive({ id: 3, method: 'ui/update-model-context', params: { content: [{ type: 'text', text: 'n=1' }] } });
  receive({ id: 4, method: 'ui/update-model-context', params: {
    content: [{ type: 'text', text: 'n=2' }], structuredContent: { n: 2 } } });
  expect(posted).toEqual([{ jsonrpc: '2.0', id: 3, result: {} }, { jsonrpc: '2.0', id: 4, result: {} }]);
  expect(timers.map((timer) => timer.ms)).toEqual([CONTEXT_QUIET_MS, CONTEXT_QUIET_MS]);
  expect(timers[0].cancelled).toBe(true);
  expect(effects.send).not.toHaveBeenCalled();
  fire();
  expect(effects.send).toHaveBeenCalledTimes(1);
  expect(effects.send).toHaveBeenCalledWith({ id: 'page', version: 1,
    changes: [{ op: 'context', content: [{ type: 'text', text: 'n=2' }], structuredContent: { n: 2 } }],
    summary: ['updated what the agent should know'], spec: counter });
  await settle({ ok: true, current: surface(counter, 1) });
});

test('ui/open-link asks the user and opens only http(s) links', () => {
  const { effects, posted, links, receive } = setup();
  receive({ id: 1, method: 'ui/open-link', params: { url: 'javascript:alert(1)' } });
  expect(posted.at(-1)?.error?.code).toBe(-32602);
  expect(effects.confirmLink).not.toHaveBeenCalled();

  receive({ id: 2, method: 'ui/open-link', params: { url: 'https://example.com/a' } });
  expect(effects.confirmLink).toHaveBeenCalledWith('https://example.com/a', expect.any(Function));
  receive({ id: 3, method: 'ui/open-link', params: { url: 'https://example.com/b' } });
  expect(posted.at(-1)).toEqual({ jsonrpc: '2.0', id: 3, error: { code: -32000,
    message: 'Another link is waiting for the user' } });
  links[0].answer(false);
  expect(posted.at(-1)).toEqual({ jsonrpc: '2.0', id: 2, error: { code: -32000, message: 'Link opening denied by user' } });
  expect(effects.openUrl).not.toHaveBeenCalled();
  links[0].answer(true); // answered already
  expect(effects.openUrl).not.toHaveBeenCalled();

  receive({ id: 4, method: 'ui/open-link', params: { url: 'https://example.com/c' } });
  links[1].answer(true);
  expect(posted.at(-1)).toEqual({ jsonrpc: '2.0', id: 4, result: {} });
  expect(effects.openUrl).toHaveBeenCalledWith('https://example.com/c');
});

test("a reloaded page doesn't get the old page's answers", async () => {
  const { host, effects, posted, links, receive, handshake, settle } = setup();
  handshake();
  receive({ id: 2, method: 'ui/open-link', params: { url: 'https://example.com/a' } });
  receive({ id: 7, method: 'ui/message', params: { role: 'user', content: { type: 'text', text: 'hola' } } });
  host.update(surface({ html: '<p>new</p>' }, 2));
  posted.length = 0;
  links[0].answer(true);
  expect(effects.openUrl).not.toHaveBeenCalled();
  await settle({ ok: true, current: surface({ html: '<p>new</p>' }, 3) });
  expect(posted).toEqual([]);
  expect(effects.adopt).not.toHaveBeenCalled();
  expect(host.status).toEqual({ state: 'idle' });
});

test('unknown requests get an error, the rest of the page is ignored once disposed', () => {
  const { host, posted, receive } = setup();
  receive({ id: 1, method: 'tools/call', params: {} });
  expect(posted.at(-1)?.error?.code).toBe(-32601);
  host.dispose();
  posted.length = 0;
  receive({ id: 2, method: 'ping' });
  expect(posted).toEqual([]);
  host.attach();
  receive({ id: 3, method: 'ping' });
  expect(posted).toEqual([{ jsonrpc: '2.0', id: 3, result: {} }]);
});

test('a page whose process went away loads again after a growing wait, then stops until the user retries', () => {
  const { host, effects, timers, fire } = setup();
  effects.changed.mockClear();
  const waits: number[] = [];
  for (let crash = 1; crash <= MAX_RESTARTS; crash += 1) {
    host.restart();
    expect(host.load).toBe(crash);
    waits.push(timers.at(-1)!.ms);
    fire();
    expect(host.load).toBe(crash + 1);
  }
  expect(waits).toEqual([RESTART_BACKOFF_MS, RESTART_BACKOFF_MS * 2, RESTART_BACKOFF_MS * 4]);
  expect(effects.changed).toHaveBeenCalled();
  // One crash too many: no more automatic loads, the card shows why and offers a retry.
  const count = timers.length;
  host.restart();
  expect(timers).toHaveLength(count);
  expect(host.load).toBe(MAX_RESTARTS + 1);
  expect(host.stopped).toBe('crashed');
  host.reloadPage();
  expect(host.stopped).toBeUndefined();
  expect(host.load).toBe(MAX_RESTARTS + 2);
  // The retry starts the count again.
  host.restart();
  expect(timers.at(-1)!.ms).toBe(RESTART_BACKOFF_MS);
});

test('the page gets at most INBOUND_LIMIT messages a second through; the rest are dropped', () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
  try {
    const { posted, receive } = setup();
    expect(INBOUND_LIMIT).toBeGreaterThan(0);
    for (let id = 1; id <= INBOUND_LIMIT + 5; id += 1) receive({ id, method: 'ping' });
    expect(posted.map((message) => message.id)).toEqual(Array.from({ length: INBOUND_LIMIT }, (_, n) => n + 1));
    now.mockReturnValue(1_000_000 + 1000);
    receive({ id: 99, method: 'ping' });
    expect(posted.at(-1)).toEqual({ jsonrpc: '2.0', id: 99, result: {} });
  } finally {
    now.mockRestore();
  }
});

test('size changes are coalesced: one height per quiet period, the latest wins', () => {
  const { host, effects, timers, receive, fire } = setup();
  effects.changed.mockClear();
  for (const height of [400, 500, 600, 700]) receive({ method: 'ui/notifications/size-changed', params: { height } });
  expect(host.height).toBe(320);
  expect(timers.filter((timer) => !timer.cancelled).map((timer) => timer.ms)).toEqual([RESIZE_COALESCE_MS]);
  fire();
  expect(host.height).toBe(700);
  expect(effects.changed).toHaveBeenCalledTimes(1);
});

test('pending model context is bound to its page: dropped on dispose and on reload', () => {
  const { host, effects, timers, receive, handshake } = setup();
  handshake();
  receive({ id: 3, method: 'ui/update-model-context', params: { content: [{ type: 'text', text: 'n=1' }] } });
  host.dispose();
  expect(timers.every((timer) => timer.cancelled)).toBe(true);
  expect(effects.send).not.toHaveBeenCalled();

  const other = setup();
  other.handshake();
  other.receive({ id: 3, method: 'ui/update-model-context', params: { content: [{ type: 'text', text: 'n=1' }] } });
  other.host.update(surface({ html: '<p>new</p>' }, 2));
  other.fire();
  expect(other.effects.send).not.toHaveBeenCalled();
});

test('an answer that arrives after the card went is not taken or shown', async () => {
  const { host, effects, posted, receive, handshake, settle } = setup();
  handshake();
  receive({ id: 7, method: 'ui/message', params: { role: 'user', content: { type: 'text', text: 'hola' } } });
  host.dispose();
  effects.changed.mockClear();
  posted.length = 0;
  await settle({ ok: true, current: surface(counter, 2) });
  expect(effects.adopt).not.toHaveBeenCalled();
  expect(effects.changed).not.toHaveBeenCalled();
  expect(posted).toEqual([]);
});

test('a page that left its document is stopped: no data, no answers, until the user loads it again', () => {
  const { host, effects, posted, receive, handshake } = setup();
  handshake();
  receive({ id: 2, method: 'ui/open-link', params: { url: 'https://example.com/a' } });
  effects.changed.mockClear();
  posted.length = 0;
  host.revoke();
  expect(host.stopped).toBe('navigated');
  expect(effects.changed).toHaveBeenCalled();
  receive({ id: 3, method: 'ping' });
  expect(host.update(surface({ ...counter, data: { secret: 1 } }, 2))).toBe('data');
  expect(posted).toEqual([]);
  const load = host.load;
  host.reloadPage();
  expect(host.stopped).toBeUndefined();
  expect(host.load).toBe(load + 1);
  handshake();
  expect(posted.at(-1)?.params?.structuredContent).toEqual({ secret: 1 });
});

test('a late send failure cannot change the replacement page status', async () => {
  const { host, effects, handshake, receive, settle } = setup();
  handshake();
  receive({ id: 7, method: 'ui/message', params: {
    role: 'user', content: { type: 'text', text: 'hola' },
  } });
  expect(host.update(surface({ html: '<p>replacement</p>' }, 2))).toBe('reload');
  effects.changed.mockClear();
  await settle({ ok: false, error: 'stale version' });
  expect(host.status).toEqual({ state: 'idle' });
  expect(effects.changed).not.toHaveBeenCalled();
});
