// The `html` kind's spec and the Content-Security-Policy its page runs under, ported from osdy-code-desktop
// crates/core/src/genui/html.rs: no network, no nested frames and no remote resources unless the spec declares the
// origins; inline scripts and styles allowed.

import { isRecord, type Json } from '../edits/util';

/** The largest page accepted, in bytes. */
export const MAX_HTML = 512 * 1024;
/** Preferred heights outside this range (px) are clamped. */
export const MIN_HEIGHT = 120;
export const MAX_HEIGHT = 2000;
/** At most this many origins per CSP list. */
const MAX_ORIGINS = 20;

export type Parsed<T> = { ok: true; value: T } | { ok: false; errors: string[] };

/** Origins the page may reach (MCP Apps `McpUiResourceCsp`), each checked by {@link originSource}. */
export type Csp = {
  /** fetch/XHR/WebSocket (`connect-src`). */
  connect: string[];
  /** Scripts, styles, images, fonts and media. */
  resources: string[];
  /** Nested iframes (`frame-src`). */
  frames: string[];
  /** `<base href>` (`base-uri`). */
  baseUris: string[];
};

export const emptyCsp = (): Csp => ({ connect: [], resources: [], frames: [], baseUris: [] });

const CSP_KEYS = [
  ['connectDomains', 'connect'], ['resourceDomains', 'resources'], ['frameDomains', 'frames'],
  ['baseUriDomains', 'baseUris'],
] as const;

/** The UTF-8 length of `text`, as the desktop measures it. */
export function utf8Length(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** An MCP Apps `csp` object: unknown keys are ignored, a bad origin is an error. */
export function parseCsp(value: unknown): Parsed<Csp> {
  if (value === null || value === undefined) return { ok: true, value: emptyCsp() };
  if (!isRecord(value)) return { ok: false, errors: ['spec.csp must be an object'] };
  const errors: string[] = [];
  const list = (key: string): string[] => {
    if (!(key in value)) return [];
    const items = value[key];
    if (!Array.isArray(items)) {
      errors.push(`spec.csp.${key} must be an array of origins`);
      return [];
    }
    if (items.length > MAX_ORIGINS) errors.push(`spec.csp.${key} lists ${items.length} origins, at most ${MAX_ORIGINS}`);
    const origins: string[] = [];
    for (const item of items.slice(0, MAX_ORIGINS)) {
      const origin = typeof item === 'string' ? originSource(item) : undefined;
      if (origin === undefined) {
        errors.push(`spec.csp.${key}: ${JSON.stringify(item)} is not an origin like https://api.example.com`);
      } else if (!origins.includes(origin)) {
        origins.push(origin);
      }
    }
    return origins;
  };
  const csp = emptyCsp();
  for (const [key, field] of CSP_KEYS) csp[field] = list(key);
  return errors.length ? { ok: false, errors } : { ok: true, value: csp };
}

/** Back to the MCP Apps shape (for the host capabilities' `sandbox.csp`). */
export function cspValue(csp: Csp): Json {
  const value: Json = {};
  for (const [key, field] of CSP_KEYS) if (csp[field].length) value[key] = [...csp[field]];
  return value;
}

/**
 * The policy for the page, per the MCP Apps host rules: the declared origins and nothing else; with none declared,
 * exactly the spec's restrictive default (plus `data:`/`blob:` media, `object-src` and `form-action` closed).
 */
export function cspPolicy(csp: Csp): string {
  const withOrigins = (base: string, extra: string[]) => [base, ...extra].join(' ');
  const orNone = (list: string[], fallback: string) => list.length ? list.join(' ') : fallback;
  return [
    "default-src 'none'",
    withOrigins("script-src 'self' 'unsafe-inline'", csp.resources),
    withOrigins("style-src 'self' 'unsafe-inline'", csp.resources),
    withOrigins("img-src 'self' data: blob:", csp.resources),
    withOrigins("font-src 'self' data:", csp.resources),
    withOrigins("media-src 'self' data: blob:", csp.resources),
    `connect-src ${orNone(csp.connect, "'none'")}`,
    `frame-src ${orNone(csp.frames, "'none'")}`,
    "object-src 'none'",
    `base-uri ${orNone(csp.baseUris, "'self'")}`,
    "form-action 'none'",
  ].join('; ');
}

/** Whether a frame may load `url`: one of the declared frame origins. */
export const allowsFrame = (csp: Csp, url: string) => csp.frames.some((origin) => originMatches(origin, url));

/** One `html` spec: `{ html, height?, csp?, data? }`. */
export type HtmlSpec = {
  html: string;
  /** The height the page prefers (px), until it reports its own size. */
  height?: number;
  csp: Csp;
  /** What the page gets as the tool's input and `structuredContent`; an object (empty when the spec has none). */
  data: Json;
};

export function parseHtmlSpec(spec: unknown): Parsed<HtmlSpec> {
  if (!isRecord(spec)) return { ok: false, errors: ['spec must be an object with an html string'] };
  const errors: string[] = [];
  let html = '';
  if (typeof spec.html !== 'string') {
    errors.push('spec.html must be a string with the page');
  } else if (!spec.html.trim()) {
    errors.push('spec.html is empty');
  } else {
    const bytes = utf8Length(spec.html);
    if (bytes > MAX_HTML) errors.push(`spec.html is ${Math.ceil(bytes / 1024)} KiB, at most ${MAX_HTML / 1024} KiB`);
    else html = spec.html;
  }
  const height = typeof spec.height === 'number' && Number.isFinite(spec.height)
    ? Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, spec.height)) : undefined;
  const csp = parseCsp(spec.csp);
  if (!csp.ok) errors.push(...csp.errors);
  let data: Json = {};
  if (isRecord(spec.data)) data = spec.data;
  else if (spec.data !== undefined && spec.data !== null) errors.push('spec.data must be an object');
  // Declared frame origins are checked but not honored on the phone: a remote frame could replace the page and
  // inherit the relay's trust (frame-src stays 'none').
  return errors.length ? { ok: false, errors } : { ok: true, value: {
    html, ...(height !== undefined && { height }), csp: csp.ok ? { ...csp.value, frames: [] } : emptyCsp(), data } };
}

/** Whether a parse failure is only the page being over {@link MAX_HTML}. */
export const tooLarge = (errors: string[]) => errors.length > 0 &&
  errors.every((error) => /^spec\.html is \d+ KiB, at most \d+ KiB$/.test(error));

/**
 * The page as served: the policy as a `<meta>` first thing in the document, then `baseCss` (the host's defaults:
 * text color, font, color scheme), which any style of the page overrides.
 */
export function pageDocument(spec: HtmlSpec, baseCss: string): string {
  const head = `<meta http-equiv="Content-Security-Policy" content="${cspPolicy(spec.csp)}">` +
    `<style>${baseCss.replace(/<\//g, '<\\/')}</style>`;
  return withHead(spec.html, head);
}

/** `html` with `head` before any of its content: right after the doctype when there is one, else first. */
export function withHead(html: string, head: string): string {
  const rest = html.replace(/^[\ufeff \t\r\n]+/, '');
  const start = html.length - rest.length;
  const end = rest.indexOf('>');
  if (rest.slice(0, 9).toLowerCase() === '<!doctype' && end >= 0) {
    const at = start + end + 1;
    return `${html.slice(0, at)}${head}${html.slice(at)}`;
  }
  return `${head}${html}`;
}

const labelOk = (label: string) => label.length > 0 && label.length <= 63 && /^[A-Za-z0-9-]+$/.test(label) &&
  !label.startsWith('-') && !label.endsWith('-');

/**
 * `text` as a CSP source if it is a web origin (optionally with a path): `https://host[:port]`, `wss://…`, a `*.`
 * wildcard subdomain, or plain `http://`/`ws://` on loopback only. Keywords, schemes alone, `*` and anything with
 * quotes, spaces or separators are refused, so a spec can't widen the policy beyond the origins it names.
 */
export function originSource(input: string): string | undefined {
  const text = input.trim().replace(/\/+$/, '');
  const split = text.indexOf('://');
  if (split < 0) return undefined;
  const scheme = text.slice(0, split).toLowerCase();
  const rest = text.slice(split + 3);
  const slash = rest.indexOf('/');
  const authority = slash < 0 ? rest : rest.slice(0, slash);
  const path = slash < 0 ? '' : rest.slice(slash);
  const colon = authority.lastIndexOf(':');
  const host = (colon < 0 ? authority : authority.slice(0, colon)).toLowerCase();
  const port = colon < 0 ? undefined : authority.slice(colon + 1);
  const name = host.startsWith('*.') ? host.slice(2) : host;
  if (!name.split('.').every(labelOk)) return undefined;
  if (port !== undefined && (!/^\d+$/.test(port) || Number(port) > 65535)) return undefined;
  if (!/^[A-Za-z0-9/\-._~%]*$/.test(path)) return undefined;
  const loopback = (name === 'localhost' || name === '127.0.0.1') && name === host;
  const secure = scheme === 'https' || scheme === 'wss';
  const plain = scheme === 'http' || scheme === 'ws';
  // A wildcard needs a registrable name under it (not `*.com`).
  if (host.startsWith('*.') && !name.includes('.')) return undefined;
  if (!(secure || (plain && loopback))) return undefined;
  return `${scheme}://${host}${port !== undefined ? `:${port}` : ''}${path}`;
}

/** Whether `url` falls under the CSP source `origin` (scheme, host with an optional `*.` wildcard, port, path prefix). */
function originMatches(origin: string, url: string): boolean {
  const at = origin.indexOf('://');
  const urlAt = url.indexOf('://');
  if (at < 0 || urlAt < 0) return false;
  if (url.slice(0, urlAt).toLowerCase() !== origin.slice(0, at)) return false;
  const split = (text: string): [string, string] => {
    const end = text.search(/[/?#]/);
    return end < 0 ? [text.toLowerCase(), ''] : [text.slice(0, end).toLowerCase(), text.slice(end)];
  };
  const [authority, path] = split(origin.slice(at + 3));
  const [urlAuthority, urlPath] = split(url.slice(urlAt + 3));
  let hostOk: boolean;
  if (authority.startsWith('*.')) {
    const base = authority.slice(2);
    const sub = urlAuthority.endsWith(base) ? urlAuthority.slice(0, urlAuthority.length - base.length) : undefined;
    hostOk = sub !== undefined && sub.length > 1 && sub.endsWith('.');
  } else {
    hostOk = urlAuthority === authority;
  }
  return hostOk && urlPath.startsWith(path);
}
