import {
  allowNavigation, deliverScript, MAX_RELAYED, readRelayMessage, relayDocument, relayPolicy, relayScript,
} from '../html/relay';
import { cspPolicy, emptyCsp, parseCsp } from '../html/page';

const page = '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'"><p>hi</p>';
const doc = () => relayDocument({ page, csp: emptyCsp(), nonce: 'n0nce', background: '#123456' });

/** The decoded value of `name` on the relay's only iframe. */
function iframeAttribute(html: string, name: string): string | undefined {
  const tag = /<iframe\b([^>]*)>/.exec(html)?.[1] ?? '';
  const value = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  return value?.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

test('the relay embeds the page in an iframe sandboxed to scripts only, with its policy', () => {
  const html = doc();
  expect(html.match(/<iframe\b/g)).toHaveLength(1);
  expect(iframeAttribute(html, 'sandbox')).toBe('allow-scripts');
  expect(iframeAttribute(html, 'allow')).toBe('');
  expect(iframeAttribute(html, 'referrerpolicy')).toBe('no-referrer');
  expect(iframeAttribute(html, 'srcdoc')).toBe(page);
  for (const widening of ['allow-same-origin', 'allow-top-navigation', 'allow-popups', 'allow-forms', 'allow-modals',
    'allow-downloads']) {
    expect(html).not.toContain(widening);
  }
  expect(html).not.toMatch(/<iframe[^>]* src=/);
  // The relay's own policy comes before any script; the page keeps its own inside the srcdoc.
  const head = html.slice(0, html.indexOf('<script'));
  expect(head).toContain(`<meta http-equiv="Content-Security-Policy" content="${relayPolicy(emptyCsp())}">`);
  expect(html).toContain('background:#123456');
});

test("the relay's policy is the page's, with the iframe's own document allowed as a frame", () => {
  expect(relayPolicy(emptyCsp())).toBe(cspPolicy(emptyCsp()).replace("frame-src 'none'", 'frame-src about:'));
  const result = parseCsp({ frameDomains: ['https://*.youtube.com'], connectDomains: ['https://api.example.com'] });
  if (!result.ok) throw new Error();
  const policy = relayPolicy(result.value);
  expect(policy).toContain('frame-src about: https://*.youtube.com;');
  expect(policy).toContain('connect-src https://api.example.com;');
});

test("a page can't break out of the srcdoc attribute", () => {
  const evil = '"></iframe><script>window.ReactNativeWebView.postMessage("x")</script><iframe sandbox="allow-same-origin" \'';
  const html = relayDocument({ page: evil, csp: emptyCsp(), nonce: 'n', background: '#000' });
  expect(html.match(/<iframe\b/g)).toHaveLength(1);
  expect(html.match(/<script>/g)).toHaveLength(1);
  expect(iframeAttribute(html, 'srcdoc')).toBe(evil);
  expect(iframeAttribute(html, 'sandbox')).toBe('allow-scripts');
});

/** Runs the relay's script against a fake window with the iframe's window and the native bridge. */
function runRelay(nonce = 'n0nce') {
  const listeners: ((event: { source: unknown; data: unknown }) => void)[] = [];
  const frame = { postMessage: jest.fn() };
  const native = { postMessage: jest.fn() };
  const window: Record<string, unknown> = {
    ReactNativeWebView: native,
    addEventListener: (type: string, listener: (event: { source: unknown; data: unknown }) => void) => {
      if (type === 'message') listeners.push(listener);
    },
  };
  const document = { getElementById: (id: string) => id === 'view' ? { contentWindow: frame } : null };
  new Function('window', 'document', relayScript(nonce))(window, document);
  const dispatch = (source: unknown, data: unknown) => listeners.forEach((listener) => listener({ source, data }));
  return { window, frame, native, dispatch };
}

test("the relay forwards only the iframe's JSON-RPC 2.0 objects, under its size cap", () => {
  const { window, frame, native, dispatch } = runRelay();
  const request = { jsonrpc: '2.0', id: 1, method: 'ui/initialize', params: {} };
  dispatch(frame, request);
  expect(native.postMessage).toHaveBeenCalledTimes(1);
  expect(JSON.parse(native.postMessage.mock.calls[0][0] as string))
    .toEqual({ relay: 'n0nce', message: JSON.stringify(request) });

  native.postMessage.mockClear();
  dispatch(window, request); // not the iframe
  dispatch({ postMessage: jest.fn() }, request);
  dispatch(null, request);
  for (const bad of ['{"jsonrpc":"2.0"}', [request], null, 7, { id: 1, method: 'ping' }, { jsonrpc: '1.0', id: 1 }]) {
    dispatch(frame, bad);
  }
  dispatch(frame, { jsonrpc: '2.0', method: 'x', params: { pad: 'a'.repeat(MAX_RELAYED) } });
  expect(native.postMessage).not.toHaveBeenCalled();
});

test('the relay delivers messages only to the iframe', () => {
  const { window, frame } = runRelay();
  (window.__gentleDeliver as (message: unknown) => void)({ jsonrpc: '2.0', id: 1, result: {} });
  expect(frame.postMessage).toHaveBeenCalledWith({ jsonrpc: '2.0', id: 1, result: {} }, '*');
  // Not replaceable.
  expect(Object.getOwnPropertyDescriptor(window, '__gentleDeliver')?.writable).toBe(false);
  expect(Object.getOwnPropertyDescriptor(window, '__gentleDeliver')?.configurable).toBe(false);
});

test("the app reads only the relay's envelope: its nonce, a JSON-RPC 2.0 object, within the cap", () => {
  const message = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' });
  const envelope = (value: unknown) => JSON.stringify(value);
  expect(readRelayMessage(envelope({ relay: 'n0nce', message }), 'n0nce')).toBe(message);
  // The page itself may reach the native bridge (it is injected into every frame) but can't know the nonce.
  expect(readRelayMessage(envelope({ relay: 'guess', message }), 'n0nce')).toBeUndefined();
  expect(readRelayMessage(envelope({ message }), 'n0nce')).toBeUndefined();
  expect(readRelayMessage(message, 'n0nce')).toBeUndefined();
  expect(readRelayMessage('not json', 'n0nce')).toBeUndefined();
  expect(readRelayMessage(envelope({ relay: 'n0nce', message: '[1]' }), 'n0nce')).toBeUndefined();
  expect(readRelayMessage(envelope({ relay: 'n0nce', message: '{"jsonrpc":"1.0","id":1}' }), 'n0nce')).toBeUndefined();
  expect(readRelayMessage(envelope({ relay: 'n0nce', message: { jsonrpc: '2.0' } }), 'n0nce')).toBeUndefined();
  const big = JSON.stringify({ jsonrpc: '2.0', method: 'x', params: 'a'.repeat(MAX_RELAYED) });
  expect(readRelayMessage(envelope({ relay: 'n0nce', message: big }), 'n0nce')).toBeUndefined();
  expect(readRelayMessage(envelope({ relay: '', message }), '')).toBeUndefined();
});

test('every navigation is refused but the relay itself and the iframe document', () => {
  const csp = emptyCsp();
  expect(allowNavigation({ url: 'about:blank', isTopFrame: true }, csp)).toBe(true);
  expect(allowNavigation({ url: 'about:srcdoc', isTopFrame: false }, csp)).toBe(true);
  for (const url of ['https://evil.example.com/', 'http://localhost:8080', 'javascript:alert(1)', 'data:text/html,<p>',
    'file:///etc/passwd', 'intent://x#Intent;end', 'about:blank#x', 'blob:null/1']) {
    expect([url, allowNavigation({ url, isTopFrame: true }, csp)]).toEqual([url, false]);
    expect([url, allowNavigation({ url }, csp)]).toEqual([url, false]);
    expect([url, allowNavigation({ url, isTopFrame: false }, csp)]).toEqual([url, false]);
  }
  const result = parseCsp({ frameDomains: ['https://*.youtube.com'] });
  if (!result.ok) throw new Error();
  // A declared frame origin loads only inside the page (iOS tells frames apart), never as the top document.
  expect(allowNavigation({ url: 'https://www.youtube.com/embed/x', isTopFrame: false }, result.value)).toBe(true);
  expect(allowNavigation({ url: 'https://www.youtube.com/embed/x', isTopFrame: true }, result.value)).toBe(false);
  expect(allowNavigation({ url: 'https://www.youtube.com/embed/x' }, result.value)).toBe(false);
});

test('a delivery is one call with the message as a script-safe literal', () => {
  const script = deliverScript({ jsonrpc: '2.0', method: 'm', params: { text: '</script>\u2028' } });
  expect(script).toBe('window.__gentleDeliver({"jsonrpc":"2.0","method":"m","params":{"text":"\\u003c/script>\\u2028"}});true;');
});
