import { mermaidHtml, svgHtml, type WebTheme } from '../mermaid';

const dark: WebTheme = { light: false, background: '#241f3d', foreground: '#c0caf5', muted: '#9096bc', border: '#373054',
  accent: '#bb9af7', raised: '#2e2849' };
const light: WebTheme = { ...dark, light: true, background: '#ffffff', foreground: '#111111' };
const script = 'window.mermaid={initialize(){},render(){}};';

const csp = (html: string) => /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)?.[1] ?? '';

test('the page bundles Mermaid inline and never reaches the network', () => {
  const html = mermaidHtml({ source: 'flowchart LR\n  a --> b', script, theme: dark, nonce: 'n1' });
  expect(html).toContain(`<script nonce="n1">${script}</script>`);
  expect(html).not.toMatch(/<script[^>]* src=/);
  expect(html).not.toMatch(/https?:\/\//);
  const policy = csp(html);
  expect(policy).toContain("default-src 'none'");
  expect(policy).toContain("script-src 'nonce-n1'");
  expect(policy).toContain("connect-src 'none'");
  expect(policy).not.toContain('unsafe-eval');
});

test('the diagram text travels as data: a closing script tag in it cannot break out', () => {
  const source = 'flowchart LR\n  a["</script><script>alert(1)</script>"] --> b';
  const html = mermaidHtml({ source, script, theme: dark, nonce: 'n1' });
  expect(html.match(/<\/script>/gi)).toHaveLength(2);
  const data = /var source = (".*?");/s.exec(html)?.[1];
  expect(JSON.parse(data!.replace(/\\u003c/g, '<'))).toBe(source);
  expect(html).toContain("securityLevel: 'strict'");
});

test('the theme follows the app: dark or light, its colors, pinch zoom allowed', () => {
  const darkPage = mermaidHtml({ source: 'stateDiagram-v2', script, theme: dark, nonce: 'n' });
  expect(darkPage).toContain('"darkMode":true');
  expect(darkPage).toContain('"primaryTextColor":"#c0caf5"');
  expect(darkPage).toContain('background:#241f3d');
  expect(darkPage).toContain('user-scalable=yes');
  const lightPage = mermaidHtml({ source: 'stateDiagram-v2', script, theme: light, nonce: 'n' });
  expect(lightPage).toContain('"darkMode":false');
  expect(lightPage).toContain('background:#ffffff');
});

test('the page reports its height and errors to the app', () => {
  const html = mermaidHtml({ source: 'gantt', script, theme: dark, nonce: 'n' });
  expect(html).toContain('ReactNativeWebView.postMessage');
  expect(html).toContain("type: 'size'");
  expect(html).toContain("type: 'error'");
});

test('a desktop SVG is drawn as is, without Mermaid, and its own scripts cannot run', () => {
  const svg = '<svg viewBox="0 0 10 10"><script>alert(1)</script><rect width="10" height="10"/></svg>';
  const html = svgHtml({ svg, theme: dark, nonce: 'n2' });
  expect(html).toContain('<rect width="10" height="10"/>');
  expect(html).not.toContain('mermaid');
  expect(csp(html)).toContain("script-src 'nonce-n2'");
  // Only the page's own script carries the nonce.
  expect(html.match(/nonce="n2"/g)).toHaveLength(1);
});
