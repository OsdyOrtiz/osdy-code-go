import {
  allowsFrame, cspPolicy, cspValue, emptyCsp, MAX_HTML, MIN_HEIGHT, originSource, pageDocument, parseCsp, parseHtmlSpec,
  withHead,
} from '../html/page';

// Ported from osdy-code-desktop crates/core/src/genui/html.rs tests.

const parsed = (spec: unknown) => {
  const result = parseHtmlSpec(spec);
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.value;
};
const errors = (spec: unknown) => {
  const result = parseHtmlSpec(spec);
  return result.ok ? [] : result.errors;
};

test('a spec reads html, height, csp and data', () => {
  const spec = parsed({
    html: '<p>hi</p>', height: 50,
    csp: { connectDomains: ['https://api.example.com/'], other: 1 },
    data: { n: 1 },
  });
  expect(spec.height).toBe(MIN_HEIGHT);
  expect(spec.csp.connect).toEqual(['https://api.example.com']);
  expect(spec.data).toEqual({ n: 1 });

  const bare = parsed({ html: 'x' });
  expect(bare.height).toBeUndefined();
  expect(bare.data).toEqual({});
  expect(bare.csp).toEqual(emptyCsp());
  expect(parsed({ html: 'x', height: 99999 }).height).toBe(2000);
});

test('spec errors are readable', () => {
  expect(errors('<p>')).toEqual(['spec must be an object with an html string']);
  expect(errors({ html: ' ', data: [1], csp: { connectDomains: ['*'], frameDomains: 'x' } })).toEqual([
    'spec.html is empty',
    'spec.csp.connectDomains: "*" is not an origin like https://api.example.com',
    'spec.csp.frameDomains must be an array of origins',
    'spec.data must be an object',
  ]);
  expect(errors({ html: 'a'.repeat(MAX_HTML + 1) })).toEqual(['spec.html is 513 KiB, at most 512 KiB']);
  expect(errors({ html: 3 })).toEqual(['spec.html must be a string with the page']);
  expect(errors({ html: 'x', csp: [] })).toEqual(['spec.csp must be an object']);
});

test('the html limit counts UTF-8 bytes, as the desktop does', () => {
  expect(errors({ html: 'é'.repeat(MAX_HTML / 2) })).toEqual([]);
  expect(errors({ html: `${'é'.repeat(MAX_HTML / 2)}x` })).toEqual(['spec.html is 513 KiB, at most 512 KiB']);
});

test('origins are web origins only', () => {
  expect(originSource('https://cdn.jsdelivr.net')).toBe('https://cdn.jsdelivr.net');
  expect(originSource('HTTPS://*.Example.com/')).toBe('https://*.example.com');
  expect(originSource('wss://rt.example.com:8443')).toBe('wss://rt.example.com:8443');
  expect(originSource('http://localhost:5173')).toBe('http://localhost:5173');
  expect(originSource('https://x.dev/lib/v1')).toBe('https://x.dev/lib/v1');
  for (const bad of [
    '*', 'https:', "'unsafe-eval'", 'data:', 'http://example.com', 'https://*.com', 'https://a.com; script-src *',
    "https://a.com 'unsafe-eval'", 'https://a.com:99999', 'javascript://x', 'https://a.com/"', 'https://a.com:',
    'http://*.localhost', 'https://-a.com',
  ]) {
    expect([bad, originSource(bad)]).toEqual([bad, undefined]);
  }
});

test('more than 20 origins in a list is an error', () => {
  const many = Array.from({ length: 21 }, (_, n) => `https://a${n}.example.com`);
  const result = parseCsp({ resourceDomains: many });
  expect(result.ok).toBe(false);
  expect(!result.ok && result.errors).toEqual(['spec.csp.resourceDomains lists 21 origins, at most 20']);
});

test('the default policy is the spec default, closed', () => {
  expect(cspPolicy(emptyCsp())).toBe("default-src 'none'; script-src 'self' 'unsafe-inline'; " +
    "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; " +
    "connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'");
});

test('declared origins open only their directives', () => {
  const result = parseCsp({
    connectDomains: ['https://api.example.com'],
    resourceDomains: ['https://cdn.example.com'],
    frameDomains: ['https://*.youtube.com'],
    baseUriDomains: ['https://base.example.com', 'https://base.example.com/'],
  });
  if (!result.ok) throw new Error(result.errors.join());
  const csp = result.value;
  const policy = cspPolicy(csp);
  expect(policy).toContain('connect-src https://api.example.com;');
  expect(policy).toContain("script-src 'self' 'unsafe-inline' https://cdn.example.com;");
  expect(policy).toContain("img-src 'self' data: blob: https://cdn.example.com;");
  expect(policy).toContain('frame-src https://*.youtube.com;');
  expect(policy).toContain('base-uri https://base.example.com;');
  expect(allowsFrame(csp, 'https://www.youtube.com/embed/x')).toBe(true);
  expect(allowsFrame(csp, 'https://youtube.com.evil.dev/')).toBe(false);
  expect(allowsFrame(csp, 'http://www.youtube.com/')).toBe(false);
  expect(cspValue(csp).connectDomains).toEqual(['https://api.example.com']);
  expect(cspValue(emptyCsp())).toEqual({});
});

test('the policy meta goes after the doctype', () => {
  const meta = '<meta>';
  expect(withHead('\n<!DOCTYPE html><html>', meta)).toBe(`\n<!DOCTYPE html>${meta}<html>`);
  expect(withHead('<div>', meta)).toBe(`${meta}<div>`);
  expect(withHead('<!-- x --><p>', meta)).toBe(`${meta}<!-- x --><p>`);
  const page = pageDocument(parsed({ html: '<!doctype html><p>' }), 'body{color:#fff}</style><script>');
  expect(page.startsWith(
    '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\';')).toBe(true);
  expect(page).toContain('<style>body{color:#fff}<\\/style><script></style><p>');
});
