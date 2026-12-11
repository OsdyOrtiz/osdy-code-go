import {
  Bridge, capabilities, DENIED, hostContext, INVALID_PARAMS, INVALID_REQUEST, METHOD_NOT_FOUND, PARSE_ERROR,
  PROTOCOL_VERSION, rpcError, toolInput, toolResult, type PagePalette,
} from '../html/bridge';

// Ported from osdy-code-desktop crates/core/src/genui/apps.rs tests.

const bridge = () => new Bridge({
  name: 'osdy-code-go', version: '1.0.0', capabilities: capabilities({}), context: { theme: 'dark', displayMode: 'inline' },
});
type Message = { id?: unknown; result?: Record<string, unknown>; error?: { code: number; message: string };
  method?: string; params?: Record<string, unknown> };
const send = (b: Bridge, message: unknown) => b.receive(JSON.stringify(message));
const first = (step: { post: unknown[] }) => step.post[0] as Message;
const code = (step: { post: unknown[] }) => first(step).error?.code;

function handshake(b: Bridge) {
  send(b, { jsonrpc: '2.0', id: 1, method: 'ui/initialize', params: {
    protocolVersion: PROTOCOL_VERSION, appInfo: { name: 't', version: '1' }, appCapabilities: {} } });
  send(b, { jsonrpc: '2.0', method: 'ui/notifications/initialized' });
}

test('initialize answers with the host context and capabilities', () => {
  const b = bridge();
  const step = send(b, { jsonrpc: '2.0', id: 'a', method: 'ui/initialize', params: {
    protocolVersion: '2099-01-01', appInfo: { name: 't', version: '1' }, appCapabilities: { availableDisplayModes: ['inline'] } } });
  expect(step.ask).toBeUndefined();
  const result = first(step).result!;
  expect(first(step).id).toBe('a');
  expect(result.protocolVersion).toBe(PROTOCOL_VERSION);
  expect(result.hostInfo).toEqual({ name: 'osdy-code-go', version: '1.0.0' });
  expect((result.hostContext as Record<string, unknown>).theme).toBe('dark');
  const caps = result.hostCapabilities as Record<string, unknown>;
  expect(caps.openLinks).toEqual({});
  expect(caps.serverTools).toBeUndefined();
  expect(caps.sandbox).toEqual({ csp: {} });
  expect(b.ready).toBe(false);
});

test('notifications wait for initialized', () => {
  const b = bridge();
  expect(b.notify('ui/notifications/tool-input', toolInput({ n: 1 }))).toBeUndefined();
  expect(b.setContext({ theme: 'light' })).toBeUndefined();
  send(b, { jsonrpc: '2.0', id: 1, method: 'ui/initialize', params: {} });
  const step = send(b, { jsonrpc: '2.0', method: 'ui/notifications/initialized' });
  expect(step.ask).toEqual({ type: 'ready' });
  expect(step.post).toHaveLength(1);
  expect(first(step).method).toBe('ui/notifications/tool-input');
  expect(first(step).params).toEqual({ arguments: { n: 1 } });
  const now = b.notify('ui/notifications/tool-result', toolResult('t', {})) as Message;
  expect(now).toEqual({ jsonrpc: '2.0', method: 'ui/notifications/tool-result',
    params: { content: [{ type: 'text', text: 't' }], structuredContent: {} } });
  // A new handshake is a new page: not ready until it says so.
  send(b, { jsonrpc: '2.0', id: 2, method: 'ui/initialize', params: {} });
  expect(b.ready).toBe(false);
  b.reset();
  expect(b.notify('x', {})).toBeUndefined();
});

test('host context changes send only the difference', () => {
  const b = bridge();
  handshake(b);
  expect(b.setContext({ theme: 'dark', displayMode: 'inline' })).toBeUndefined();
  expect(b.setContext({ theme: 'light', displayMode: 'inline' })).toEqual({
    jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { theme: 'light' } });
});

test('messages and context go to the app', () => {
  const b = bridge();
  handshake(b);
  const step = send(b, { jsonrpc: '2.0', id: 7, method: 'ui/message', params: {
    role: 'user', content: [{ type: 'text', text: 'Pick B' }, { type: 'image', data: '' }] } });
  expect(step.ask).toEqual({ type: 'message', id: 7, text: 'Pick B\n[image omitted]' });
  const single = send(b, { jsonrpc: '2.0', id: 8, method: 'ui/message', params: {
    role: 'user', content: { type: 'text', text: 'hi' } } });
  expect(single.ask).toEqual({ type: 'message', id: 8, text: 'hi' });
  const context = send(b, { jsonrpc: '2.0', id: 9, method: 'ui/update-model-context', params: {
    content: [{ type: 'text', text: 'slider=3' }], structuredContent: { v: 3 } } });
  expect(context.ask).toEqual({ type: 'context', id: 9, content: [{ type: 'text', text: 'slider=3' }], structured: { v: 3 } });
  const bare = send(b, { jsonrpc: '2.0', id: 10, method: 'ui/update-model-context', params: {} });
  expect(bare.ask).toEqual({ type: 'context', id: 10, content: [] });
});

test('bad requests get JSON-RPC errors', () => {
  const b = bridge();
  expect(code(b.receive('{not json'))).toBe(PARSE_ERROR);
  expect(code(send(b, { id: 1, method: 'ping' }))).toBe(INVALID_REQUEST);
  expect(code(send(b, { jsonrpc: '2.0', id: 2, method: 'ui/message', params: { role: 'assistant', content: [] } })))
    .toBe(INVALID_PARAMS);
  expect(code(send(b, { jsonrpc: '2.0', id: 3, method: 'ui/message', params: { role: 'user', content: [] } })))
    .toBe(INVALID_PARAMS);
  const long = send(b, { jsonrpc: '2.0', id: 3, method: 'ui/message', params: {
    role: 'user', content: [{ type: 'text', text: 'a'.repeat(16 * 1024 + 1) }] } });
  expect(first(long).error).toEqual({ code: INVALID_PARAMS, message: 'Invalid message format: longer than 16 KiB' });
  for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'https://', 'https://a b', 'intent://x', 'tel:1',
    `https://a.dev/${'x'.repeat(2048)}`]) {
    const step = send(b, { jsonrpc: '2.0', id: 4, method: 'ui/open-link', params: { url } });
    expect([url, first(step).error]).toEqual([url, { code: INVALID_PARAMS, message: 'Invalid URL: only http(s) links open' }]);
    expect(step.ask).toBeUndefined();
  }
  expect(code(send(b, { jsonrpc: '2.0', id: 5, method: 'ui/update-model-context', params: { content: 'x' } })))
    .toBe(INVALID_PARAMS);
  expect(code(send(b, { jsonrpc: '2.0', id: 5, method: 'ui/update-model-context', params: { structuredContent: [1] } })))
    .toBe(INVALID_PARAMS);
  const tools = send(b, { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'x' } });
  expect(code(tools)).toBe(METHOD_NOT_FOUND);
  expect(first(tools).error?.message).toContain('no MCP server');
  const unknown = send(b, { jsonrpc: '2.0', id: 6, method: 'ui/download-file' });
  expect(first(unknown).error).toEqual({ code: METHOD_NOT_FOUND, message: 'Method not found: ui/download-file' });
  // Notifications never get an answer, even unknown ones.
  expect(send(b, { jsonrpc: '2.0', method: 'x/y' })).toEqual({ post: [] });
  expect(rpcError(1, DENIED, 'no')).toEqual({ jsonrpc: '2.0', id: 1, error: { code: -32000, message: 'no' } });
});

test('links, size, ping and display mode', () => {
  const b = bridge();
  const link = send(b, { jsonrpc: '2.0', id: 1, method: 'ui/open-link', params: { url: ' https://example.com/a ' } });
  expect(link.ask).toEqual({ type: 'openLink', id: 1, url: 'https://example.com/a' });
  expect(send(b, { jsonrpc: '2.0', id: 1, method: 'ui/open-link', params: { url: 'HTTP://example.com' } }).ask)
    .toEqual({ type: 'openLink', id: 1, url: 'HTTP://example.com' });
  const size = send(b, { jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { width: 300, height: 420.5 } });
  expect(size.ask).toEqual({ type: 'resize', width: 300, height: 420.5 });
  expect(send(b, { jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { height: -1 } }))
    .toEqual({ post: [] });
  expect(first(send(b, { jsonrpc: '2.0', id: 2, method: 'ping' })).result).toEqual({});
  const mode = send(b, { jsonrpc: '2.0', id: 3, method: 'ui/request-display-mode', params: { mode: 'pip' } });
  expect(first(mode).result).toEqual({ mode: 'inline' });
});

test("the host context carries the phone's theme as the standard variables", () => {
  const palette: PagePalette = {
    dark: true, background: '#111111', raised: '#222222', well: '#000000', fg: '#eeeeee', muted: '#aaaaaa',
    faint: '#777777', border: '#333333', borderStrong: '#444444', accent: '#ff66aa', info: '#66aaff',
    success: '#66cc88', danger: '#ff5555', warning: '#ffaa33', fontSans: 'system-ui, sans-serif',
    fontMono: 'Menlo, monospace', rem: 16,
  };
  const context = hostContext({ palette, width: 360.4, maxHeight: 900, locale: 'es' });
  const vars = (context.styles as { variables: Record<string, string> }).variables;
  expect(context.theme).toBe('dark');
  expect(vars['--color-background-primary']).toBe('#111111');
  expect(vars['--color-ring-primary']).toBe('#ff66aa');
  expect(vars['--color-background-info']).toBe('color-mix(in srgb, #66aaff 14%, transparent)');
  expect(vars['--font-text-md-size']).toBe('14px');
  expect(vars['--font-heading-3xl-line-height']).toBe('42px');
  expect(vars['--border-radius-sm']).toBe('6px');
  expect(context.containerDimensions).toEqual({ width: 360, maxHeight: 900 });
  expect(context.displayMode).toBe('inline');
  expect(context.platform).toBe('mobile');
  expect(context.deviceCapabilities).toEqual({ touch: true, hover: false });
  expect(context.locale).toBe('es');
  expect((context.toolInfo as { tool: { name: string } }).tool.name).toBe('gentle_ui');
  // Every standard variable is filled.
  expect(Object.keys(vars)).toHaveLength(54 + 22);
});
