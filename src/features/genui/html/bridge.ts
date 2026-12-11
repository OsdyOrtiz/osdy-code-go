// The host side of MCP Apps (SEP-1865, protocol `2026-01-26`), ported from osdy-code-desktop
// crates/core/src/genui/apps.rs: JSON-RPC 2.0 between the page (the "View") and the app. `Bridge.receive` answers what
// it can by itself (`ui/initialize`, `ping`, display modes, the methods a `gentle_ui` page has no server for) and hands
// the rest to the app as an `Ask`. Notifications to the page wait until it says `ui/notifications/initialized`.
// Pure: no I/O.

import { isRecord, same, type Json } from '../edits/util';
import { utf8Length } from './page';

export const PROTOCOL_VERSION = '2026-01-26';

/** JSON-RPC error codes. */
export const PARSE_ERROR = -32700;
export const INVALID_REQUEST = -32600;
export const METHOD_NOT_FOUND = -32601;
export const INVALID_PARAMS = -32602;
/** MCP Apps' "implementation-defined" error (denied, failed). */
export const DENIED = -32000;

/** The longest link `ui/open-link` accepts. */
const MAX_URL = 2048;
/** The longest `ui/message` text accepted, in bytes. */
export const MAX_MESSAGE = 16 * 1024;

export type RpcId = string | number;

/** What the page asked that the app must do. Requests carry the JSON-RPC id to answer. */
export type Ask =
  /** The handshake finished: send the tool input and result now. */
  | { type: 'ready' }
  /** `ui/message`: a user message for the agent. */
  | { type: 'message'; id: RpcId; text: string }
  /** `ui/update-model-context`: what the agent should know from now on (replaces the previous context). */
  | { type: 'context'; id: RpcId; content: unknown[]; structured?: Json }
  /** `ui/open-link` with an http(s) URL. */
  | { type: 'openLink'; id: RpcId; url: string }
  /** `ui/notifications/size-changed` (px). */
  | { type: 'resize'; width?: number; height?: number }
  /** `ui/notifications/request-teardown`: the page asks to be closed. */
  | { type: 'close' }
  /** `notifications/message`: a log line. */
  | { type: 'log'; level: string; data: unknown };

/** One message in: what to post back to the page right away, and what the app must do. */
export type Step = { post: Json[]; ask?: Ask };

export const reply = (id: RpcId | null, result: unknown): Json => ({ jsonrpc: '2.0', id, result });
export const rpcError = (id: RpcId | null, code: number, message: string): Json =>
  ({ jsonrpc: '2.0', id, error: { code, message } });

const isId = (id: unknown): id is RpcId => typeof id === 'string' || Number.isInteger(id);
const field = (value: unknown, key: string): unknown => isRecord(value) ? value[key] : undefined;

export class Bridge {
  private readonly hostInfo: Json;
  private capabilities: Json;
  /** The host context as last sent (or to send at `ui/initialize`). */
  private context: Json;
  private isReady = false;
  /** Notifications waiting for the handshake. */
  private queued: Json[] = [];

  constructor({ name, version, capabilities, context }: { name: string; version: string; capabilities: Json; context: Json }) {
    this.hostInfo = { name, version };
    this.capabilities = capabilities;
    this.context = { ...context };
  }

  /** The page finished the handshake. */
  get ready() {
    return this.isReady;
  }

  /** A new page instance loads: it handshakes again. */
  reset() {
    this.isReady = false;
    this.queued = [];
  }

  /** A message the page posted (its JSON text). */
  receive(raw: string): Step {
    let message: unknown;
    try {
      message = JSON.parse(raw);
    } catch {
      return { post: [rpcError(null, PARSE_ERROR, 'Parse error')] };
    }
    const rawId = field(message, 'id');
    const id = isId(rawId) ? rawId : undefined;
    const method = field(message, 'method');
    const name = typeof method === 'string' ? method : undefined;
    if (field(message, 'jsonrpc') !== '2.0') {
      return id !== undefined && name !== undefined
        ? { post: [rpcError(id, INVALID_REQUEST, 'Invalid Request: jsonrpc must be "2.0"')] } : { post: [] };
    }
    const params = field(message, 'params') ?? null;
    if (name !== undefined && id !== undefined) return this.request(name, id, params);
    if (name !== undefined) return this.notification(name, params);
    // A response: the phone never sends the page a request.
    return { post: [] };
  }

  private request(method: string, id: RpcId, params: unknown): Step {
    const post = (message: Json): Step => ({ post: [message] });
    const ask = (next: Ask): Step => ({ post: [], ask: next });
    switch (method) {
      // One protocol version is supported: whatever the page asks for, the answer is it. A new handshake is a new
      // page instance (a reload): it is ready only once it says so.
      case 'ui/initialize':
        this.isReady = false;
        return post(reply(id, {
          protocolVersion: PROTOCOL_VERSION, hostInfo: this.hostInfo, hostCapabilities: this.capabilities,
          hostContext: this.context,
        }));
      case 'ping':
        return post(reply(id, {}));
      case 'ui/request-display-mode':
        return post(reply(id, { mode: this.context.displayMode ?? 'inline' }));
      case 'ui/message': {
        const text = messageText(params);
        return text.ok ? ask({ type: 'message', id, text: text.text }) : post(rpcError(id, INVALID_PARAMS, text.error));
      }
      case 'ui/update-model-context': {
        const content = field(params, 'content');
        if (content !== undefined && content !== null && !Array.isArray(content)) {
          return post(rpcError(id, INVALID_PARAMS, 'content must be an array of content blocks'));
        }
        const structured = field(params, 'structuredContent');
        if (structured !== undefined && structured !== null && !isRecord(structured)) {
          return post(rpcError(id, INVALID_PARAMS, 'structuredContent must be an object'));
        }
        return ask({ type: 'context', id, content: Array.isArray(content) ? content : [],
          ...(isRecord(structured) && { structured }) });
      }
      case 'ui/open-link': {
        const url = field(params, 'url');
        const trimmed = typeof url === 'string' ? url.trim() : undefined;
        return trimmed !== undefined && isWebUrl(trimmed) ? ask({ type: 'openLink', id, url: trimmed })
          : post(rpcError(id, INVALID_PARAMS, 'Invalid URL: only http(s) links open'));
      }
      case 'tools/call': case 'tools/list': case 'resources/read': case 'resources/list':
      case 'resources/templates/list': case 'prompts/list':
        return post(rpcError(id, METHOD_NOT_FOUND, `${method} is not available: this view was shown by the agent's ` +
          'gentle_ui tool and has no MCP server (the host does not advertise serverTools/serverResources)'));
      default:
        return post(rpcError(id, METHOD_NOT_FOUND, `Method not found: ${method}`));
    }
  }

  private notification(method: string, params: unknown): Step {
    switch (method) {
      case 'ui/notifications/initialized': {
        this.isReady = true;
        const post = this.queued;
        this.queued = [];
        return { post, ask: { type: 'ready' } };
      }
      case 'ui/notifications/size-changed': {
        const size = (key: string) => {
          const value = field(params, key);
          return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
        };
        const width = size('width');
        const height = size('height');
        if (width === undefined && height === undefined) return { post: [] };
        return { post: [], ask: { type: 'resize', ...(width !== undefined && { width }),
          ...(height !== undefined && { height }) } };
      }
      case 'ui/notifications/request-teardown':
        return { post: [], ask: { type: 'close' } };
      case 'notifications/message': {
        const level = field(params, 'level');
        return { post: [], ask: { type: 'log', level: typeof level === 'string' ? level : 'info',
          data: field(params, 'data') ?? null } };
      }
      // Everything else (cancellations, unknown notifications) is ignored, as JSON-RPC allows.
      default:
        return { post: [] };
    }
  }

  /** A notification for the page: returned to post now, or queued until the handshake finishes (undefined). */
  notify(method: string, params: unknown): Json | undefined {
    const message = { jsonrpc: '2.0', method, params };
    if (this.isReady) return message;
    this.queued.push(message);
    return undefined;
  }

  /** The capabilities the next `ui/initialize` answers with. */
  setCapabilities(capabilities: Json) {
    this.capabilities = capabilities;
  }

  /**
   * The host context changed: the fields that differ, as a `ui/notifications/host-context-changed`. Nothing before
   * the handshake: `ui/initialize` sends the new context anyway.
   */
  setContext(context: Json): Json | undefined {
    const changed: Json = {};
    for (const [key, value] of Object.entries(context)) if (!same(this.context[key], value)) changed[key] = value;
    this.context = { ...context };
    if (!Object.keys(changed).length || !this.isReady) return undefined;
    return { jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: changed };
  }
}

/**
 * The capabilities a `gentle_ui` page gets: links (after the user confirms), text messages, model context and
 * logging; no server tools or resources. `csp` is the policy actually applied.
 */
export const capabilities = (csp: Json): Json => ({
  openLinks: {},
  logging: {},
  message: { text: {} },
  updateModelContext: { text: {}, structuredContent: {} },
  sandbox: { csp },
});

/** `ui/notifications/tool-input` params. */
export const toolInput = (args: unknown): Json => ({ arguments: args });

/** `ui/notifications/tool-result` params: a `CallToolResult` with the text the model saw and the page's data. */
export const toolResult = (text: string, structured: unknown): Json => ({
  content: [{ type: 'text', text }],
  structuredContent: structured,
});

/** Text blocks as text, other blocks named. */
const blockText = (block: unknown): string | undefined => {
  const type = field(block, 'type');
  if (typeof type !== 'string') return undefined;
  if (type !== 'text') return `[${type} omitted]`;
  const text = field(block, 'text');
  return typeof text === 'string' ? text : undefined;
};

/** The text of a `ui/message` (role `user`; text blocks joined, other blocks named). */
function messageText(params: unknown): { ok: true; text: string } | { ok: false; error: string } {
  if (field(params, 'role') !== 'user') return { ok: false, error: 'Invalid message format: role must be "user"' };
  const content = field(params, 'content');
  const blocks = Array.isArray(content) ? content : isRecord(content) ? [content] : undefined;
  if (!blocks) return { ok: false, error: 'Invalid message format: content must be content blocks' };
  const text = blocks.map(blockText).filter((part): part is string => part !== undefined && part.trim() !== '')
    .join('\n');
  if (!text.trim()) return { ok: false, error: 'Invalid message format: no text' };
  if (utf8Length(text) > MAX_MESSAGE) {
    return { ok: false, error: `Invalid message format: longer than ${MAX_MESSAGE / 1024} KiB` };
  }
  return { ok: true, text };
}

/** An http(s) link with something after the scheme, no whitespace, at most 2048 characters. */
export function isWebUrl(url: string): boolean {
  if (url.length > MAX_URL || /\s/.test(url)) return false;
  return ['http://', 'https://'].some((scheme) =>
    url.slice(0, scheme.length).toLowerCase() === scheme && url.length > scheme.length);
}

/** The app's look, as CSS colors and font families, for the page's theme variables. */
export type PagePalette = {
  dark: boolean;
  /** The page's own background. */
  background: string;
  raised: string;
  well: string;
  fg: string;
  muted: string;
  faint: string;
  border: string;
  borderStrong: string;
  accent: string;
  info: string;
  success: string;
  danger: string;
  warning: string;
  fontSans: string;
  fontMono: string;
  /** The interface's rem (px). */
  rem: number;
};

/** MCP Apps' standard theme variables (`HostContext.styles.variables`), named as the desktop fills them. */
export function styleVariables(p: PagePalette): Record<string, string> {
  const tint = (color: string) => `color-mix(in srgb, ${color} 14%, transparent)`;
  const px = (rem: number) => `${Math.round(rem * p.rem * 100) / 100}px`;
  const variables: Record<string, string> = {
    '--color-background-primary': p.background,
    '--color-background-secondary': p.raised,
    '--color-background-tertiary': p.well,
    '--color-background-inverse': p.fg,
    '--color-background-ghost': 'transparent',
    '--color-background-info': tint(p.info),
    '--color-background-danger': tint(p.danger),
    '--color-background-success': tint(p.success),
    '--color-background-warning': tint(p.warning),
    '--color-background-disabled': p.raised,
    '--color-text-primary': p.fg,
    '--color-text-secondary': p.muted,
    '--color-text-tertiary': p.faint,
    '--color-text-inverse': p.background,
    '--color-text-info': p.info,
    '--color-text-danger': p.danger,
    '--color-text-success': p.success,
    '--color-text-warning': p.warning,
    '--color-text-disabled': p.faint,
    '--color-text-ghost': p.faint,
    '--color-border-primary': p.borderStrong,
    '--color-border-secondary': p.border,
    '--color-border-tertiary': p.border,
    '--color-border-inverse': p.fg,
    '--color-border-ghost': 'transparent',
    '--color-border-info': p.info,
    '--color-border-danger': p.danger,
    '--color-border-success': p.success,
    '--color-border-warning': p.warning,
    '--color-border-disabled': p.border,
    '--color-ring-primary': p.accent,
    '--color-ring-secondary': p.muted,
    '--color-ring-inverse': p.background,
    '--color-ring-info': p.info,
    '--color-ring-danger': p.danger,
    '--color-ring-success': p.success,
    '--color-ring-warning': p.warning,
    '--font-sans': p.fontSans,
    '--font-mono': p.fontMono,
    '--font-weight-normal': '400',
    '--font-weight-medium': '500',
    '--font-weight-semibold': '600',
    '--font-weight-bold': '700',
    '--border-radius-xs': px(0.25),
    '--border-radius-sm': px(0.375),
    '--border-radius-md': px(0.5),
    '--border-radius-lg': px(0.75),
    '--border-radius-xl': px(1),
    '--border-radius-full': '9999px',
    '--border-width-regular': '1px',
    '--shadow-hairline': `0 0 0 1px ${p.border}`,
    '--shadow-sm': '0 1px 2px rgba(0,0,0,0.18)',
    '--shadow-md': '0 4px 12px rgba(0,0,0,0.22)',
    '--shadow-lg': '0 12px 32px rgba(0,0,0,0.28)',
  };
  // Text and heading sizes with their line heights (rem).
  for (const [name, size, line] of [
    ['text-xs', 0.75, 1.0], ['text-sm', 0.8125, 1.25], ['text-md', 0.875, 1.375], ['text-lg', 1.0, 1.5],
    ['heading-xs', 0.875, 1.25], ['heading-sm', 1.0, 1.375], ['heading-md', 1.125, 1.5], ['heading-lg', 1.25, 1.625],
    ['heading-xl', 1.5, 1.875], ['heading-2xl', 1.875, 2.25], ['heading-3xl', 2.25, 2.625],
  ] as const) {
    variables[`--font-${name}-size`] = px(size);
    variables[`--font-${name}-line-height`] = px(line);
  }
  return variables;
}

/** The `HostContext` for a page on the phone: theme and variables, shown inline in the chat, touch, its locale. */
export function hostContext({ palette, width, maxHeight, locale }: {
  palette: PagePalette; width: number; maxHeight: number; locale?: string;
}): Json {
  return {
    theme: palette.dark ? 'dark' : 'light',
    styles: { variables: styleVariables(palette) },
    displayMode: 'inline',
    availableDisplayModes: ['inline'],
    containerDimensions: { width: Math.round(width), maxHeight: Math.round(maxHeight) },
    userAgent: 'osdy-code-go',
    platform: 'mobile',
    deviceCapabilities: { touch: true, hover: false },
    toolInfo: { tool: {
      name: 'gentle_ui',
      description: 'Agent-written HTML shown in Osdy Code Go',
      inputSchema: { type: 'object' },
    } },
    ...(locale && { locale }),
  };
}
