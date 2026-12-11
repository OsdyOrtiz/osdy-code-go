// The relay document an `html` page runs in, as the desktop's `genui/html-host.html`: the page is an
// `<iframe sandbox="allow-scripts">` (an opaque origin with scripts only: no same-origin access to the relay or the
// app, no popups, top navigation, forms, modals or downloads), and this document only relays its MCP Apps messages to
// the app and back. The WebView injects its native bridge into every frame, so the page could post to the app
// directly: the relay wraps what it forwards with a per-load nonce the page can't read (it is cross-origin), and the
// app drops anything else. Trust is bound to the iframe's first document (the page's srcdoc): the iframe's window
// outlives navigations, so once it loads another document the relay stops relaying both ways and tells the app.
// Remote frames are off on the phone (declared `frameDomains` are not honored): one could replace the page.

import { getRandomValues } from 'expo-crypto';

import { isRecord } from '../edits/util';
import { cspPolicy, type Csp } from './page';

/** The largest message relayed from the page (UTF-16 code units of its JSON). */
export const MAX_RELAYED = 128 * 1024;
/** Messages per second the relay forwards to the app; the rest are dropped before the native bridge. */
export const RELAY_RATE = 40;

/**
 * The relay's own policy: the page's (a srcdoc document inherits its parent's policy, so the relay must allow what
 * the page may do), with only the iframe's own document (`about:srcdoc`) allowed as a frame.
 */
export function relayPolicy(csp: Csp): string {
  return cspPolicy(csp).replace(/(^|; )frame-src [^;]*/, '$1frame-src about:');
}

/** Text safe inside a double-quoted attribute. */
const attribute = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
  .replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** JSON safe inside a script: no `<` can open or close a tag, no line separators. */
const scriptJson = (value: unknown) =>
  JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/**
 * The relay's script: forwards only what the iframe's window posts that is a JSON-RPC 2.0 object within
 * {@link MAX_RELAYED}, wrapped with the nonce; `__gentleDeliver` (not replaceable) posts the app's answers to the
 * iframe only. The iframe's second `load` (a navigation or reload) revokes both ways and posts `{relay, revoked}`.
 */
export function relayScript(nonce: string): string {
  return `(function () {
  var NONCE = ${scriptJson(nonce)};
  var MAX = ${MAX_RELAYED};
  var loads = 0;
  var windowStart = 0, inWindow = 0;
  var revoked = false;
  function view() {
    if (revoked) return null;
    var frame = document.getElementById("view");
    return frame ? frame.contentWindow : null;
  }
  function native(envelope) {
    var bridge = window.ReactNativeWebView;
    if (bridge && typeof bridge.postMessage === "function") bridge.postMessage(JSON.stringify(envelope));
  }
  document.addEventListener("load", function (event) {
    if (!event.target || event.target.id !== "view") return;
    loads += 1;
    if (loads > 1 && !revoked) { revoked = true; native({ relay: NONCE, revoked: true }); }
  }, true);
  window.addEventListener("message", function (event) {
    var source = view();
    if (!source || event.source !== source) return;
    var data = event.data;
    if (!data || typeof data !== "object" || Array.isArray(data) || data.jsonrpc !== "2.0") return;
    var text;
    try { text = JSON.stringify(data); } catch (e) { return; }
    if (typeof text !== "string" || text.length > MAX) return;
    var now = Date.now();
    if (now - windowStart >= 1000) { windowStart = now; inWindow = 0; }
    if (++inWindow > ${RELAY_RATE}) return;
    native({ relay: NONCE, message: text });
  });
  Object.defineProperty(window, "__gentleDeliver", {
    value: function (message) { var target = view(); if (target) target.postMessage(message, "*"); },
  });
})();`;
}

/** The relay document for one load of the page (`page`: the page's document, its own policy first). */
export function relayDocument({ page, csp, nonce, background }: {
  page: string; csp: Csp; nonce: string; background: string;
}): string {
  return '<!DOCTYPE html><html><head><meta charset="utf-8">' +
    `<meta http-equiv="Content-Security-Policy" content="${relayPolicy(csp)}">` +
    '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">' +
    `<style>html,body{margin:0;padding:0;height:100%;overflow:hidden;background:${background}}` +
    'iframe{display:block;width:100%;height:100%;border:0}</style></head><body>' +
    `<script>${relayScript(nonce)}</script>` +
    `<iframe id="view" sandbox="allow-scripts" allow="" referrerpolicy="no-referrer" srcdoc="${attribute(page)}"></iframe>` +
    '</body></html>';
}

/**
 * A message from the WebView: the page's JSON-RPC text when it came through the relay of this load (its nonce), is
 * a JSON-RPC 2.0 object and within the cap; `{revoked: true}` when that relay saw the iframe leave the page's
 * document; anything else is dropped.
 */
export function readRelayMessage(raw: unknown, nonce: string): string | { revoked: true } | undefined {
  if (!nonce || typeof raw !== 'string' || raw.length > MAX_RELAYED * 2 + 256) return undefined;
  let envelope: unknown;
  try {
    envelope = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isRecord(envelope) || envelope.relay !== nonce) return undefined;
  if (envelope.revoked === true) return { revoked: true };
  const { message } = envelope;
  if (typeof message !== 'string' || message.length > MAX_RELAYED) return undefined;
  try {
    const parsed: unknown = JSON.parse(message);
    return isRecord(parsed) && parsed.jsonrpc === '2.0' ? message : undefined;
  } catch {
    return undefined;
  }
}

/** The script that hands one message to the page. */
export const deliverScript = (message: unknown) => `window.__gentleDeliver(${scriptJson(message)});true;`;

/**
 * Whether the WebView may load `url`: the relay itself (`about:blank`) and the iframe's document (`about:srcdoc`).
 * Everything else, top document or frame (declared frame origins included), is refused.
 */
export function allowNavigation({ url }: { url: string; isTopFrame?: boolean }): boolean {
  return url === 'about:blank' || url === 'about:srcdoc';
}

/**
 * A fresh nonce for one load: 128 bits from `crypto.getRandomValues`, or undefined when the runtime has none (the
 * page then doesn't run: a guessable nonce would let it forge the relay).
 */
export function newNonce(): string | undefined {
  let bytes: Uint8Array;
  try {
    bytes = getRandomValues(new Uint8Array(16));
  } catch {
    return undefined;
  }
  return Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');
}
