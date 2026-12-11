/** The app colors a drawn surface uses, read from the active theme's roles. */
export type WebTheme = {
  light: boolean; background: string; foreground: string; muted: string; border: string; accent: string; raised: string;
};

/**
 * No network and nothing from outside: only the page's own script (by nonce; an SVG's or a label's scripts never
 * run), inline styles (Mermaid writes its own) and data: images and fonts.
 */
const policy = (nonce: string) => [
  "default-src 'none'", `script-src 'nonce-${nonce}'`, "style-src 'unsafe-inline'", 'img-src data:', 'font-src data:',
  "connect-src 'none'", "frame-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'",
].join('; ');

const attribute = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** JSON safe inside a script element: no `<` can open or close a tag. */
const scriptJson = (value: unknown) =>
  JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

// Reports the drawing's height (and later changes) so the card grows to fit it.
const sizeReporter = `
function post(message) { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(message)); }
function report() { post({ type: 'size', height: Math.ceil(document.documentElement.scrollHeight) }); }
if (window.ResizeObserver) new ResizeObserver(report).observe(document.body);
window.addEventListener('load', report);`;

function page({ theme, nonce, head = '', body, script }: {
  theme: WebTheme; nonce: string; head?: string; body: string; script: string;
}) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${attribute(policy(nonce))}">
<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=0.5, maximum-scale=5, user-scalable=yes">
<style>html,body{margin:0;padding:0;background:${theme.background};color:${theme.foreground};color-scheme:${theme.light ? 'light' : 'dark'};font-family:-apple-system,Roboto,sans-serif}
#view{padding:8px;overflow-x:auto}#view svg{display:block;max-width:100%;height:auto;margin:0 auto}
#error{color:${theme.muted};font-size:13px;white-space:pre-wrap;padding:8px}</style>${head}</head>
<body><div id="view">${body}</div>
<script nonce="${nonce}">${sizeReporter}${script}</script></body></html>`;
}

/** Mermaid's `base` theme in the app's colors. */
const mermaidTheme = (theme: WebTheme) => ({
  darkMode: !theme.light,
  background: theme.background,
  primaryColor: theme.raised,
  primaryTextColor: theme.foreground,
  primaryBorderColor: theme.accent,
  secondaryColor: theme.background,
  tertiaryColor: theme.background,
  lineColor: theme.muted,
  textColor: theme.foreground,
  noteBkgColor: theme.raised,
  noteTextColor: theme.foreground,
  noteBorderColor: theme.border,
  edgeLabelBackground: theme.background,
  labelBackground: theme.background,
  // Gantt (the timeline's export).
  sectionBkgColor: theme.background,
  altSectionBkgColor: theme.raised,
  gridColor: theme.border,
  doneTaskBkgColor: theme.border,
  doneTaskBorderColor: theme.muted,
  taskTextColor: theme.foreground,
  taskTextDarkColor: theme.foreground,
  taskTextLightColor: theme.foreground,
  taskTextOutsideColor: theme.foreground,
  todayLineColor: theme.accent,
  fontFamily: '-apple-system, Roboto, sans-serif',
  fontSize: '14px',
});

/**
 * A page drawing the desktop's Mermaid export with the bundled Mermaid (`script`, never fetched): the app's theme,
 * pinch zoom, its height reported as `{type: 'size', height}` and a failure as `{type: 'error', message}`. The diagram
 * text is data (JSON), drawn with Mermaid's strict security level.
 */
export function mermaidHtml({ source, script, theme, nonce }: {
  source: string; script: string; theme: WebTheme; nonce: string;
}): string {
  const render = `
var source = ${scriptJson(source)};
try {
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base',
    themeVariables: ${scriptJson(mermaidTheme(theme))} });
  mermaid.render('surface', source).then(function (out) {
    document.getElementById('view').innerHTML = out.svg;
    report();
  }).catch(function (error) { fail(error); });
} catch (error) { fail(error); }
function fail(error) {
  var box = document.createElement('div');
  box.id = 'error';
  box.textContent = String(error && error.message || error);
  document.getElementById('view').replaceChildren(box);
  post({ type: 'error', message: box.textContent });
  report();
}`;
  return page({ theme, nonce, head: `<script nonce="${nonce}">${script}</script>`, body: '', script: render });
}

/** A page showing the desktop's own SVG drawing as it is (no Mermaid), with the same theme, zoom and size reports. */
export function svgHtml({ svg, theme, nonce }: { svg: string; theme: WebTheme; nonce: string }): string {
  return page({ theme, nonce, body: svg, script: '' });
}
