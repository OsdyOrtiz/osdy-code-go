import type { ITheme } from '@xterm/xterm';
import type { TerminalSize } from '../../protocol';
import { alpha, mix } from '../../ui/palette';
import type { Theme } from '../../ui/theme';
import { isTerminalSize, terminalSizeLimits } from './session';
import { fitJs, xtermCss, xtermJs } from './xtermAssets';

export function terminalTheme({ palette, light }: Theme, speed: number) {
  const bright = (color: string) => mix(color, palette.fg, 0.3);
  return {
    background: palette.well, foreground: palette.fg,
    cursor: palette.accent, cursorAccent: palette.onAccent,
    selectionBackground: alpha(palette.accent, 0.32),
    selectionInactiveBackground: alpha(palette.accent, 0.2),
    scrollbarSliderBackground: alpha(palette.fg, 0.22),
    scrollbarSliderHoverBackground: alpha(palette.accent, 0.55),
    scrollbarSliderActiveBackground: alpha(palette.accent, 0.8),
    black: light ? palette.fg : palette.bg,
    red: palette.danger, green: palette.ok, yellow: palette.warn, blue: palette.brand,
    magenta: palette.magenta, cyan: palette.teal, white: light ? palette.bg : palette.fg,
    brightBlack: palette.muted,
    brightRed: bright(palette.danger), brightGreen: bright(palette.ok), brightYellow: bright(palette.warn),
    brightBlue: bright(palette.brand), brightMagenta: bright(palette.magenta), brightCyan: bright(palette.teal),
    brightWhite: light ? '#ffffff' : mix(palette.fg, '#ffffff', 0.65),
    blinkPeriod: speed ? 1 / speed : 0,
  } satisfies ITheme & { blinkPeriod: number };
}

type TerminalTheme = ReturnType<typeof terminalTheme>;
type NativeMessage =
  | { kind: 'write'; data: string }
  | ({ kind: 'reset'; snapshot: string } & TerminalSize)
  | ({ kind: 'resize' } & TerminalSize)
  | { kind: 'theme'; theme: TerminalTheme };

type PageMessage = { kind: 'ready' } | { kind: 'data'; data: string } | ({ kind: 'size' } & TerminalSize);

export function readTerminalMessage(raw: string): PageMessage | undefined {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const message = value as Record<string, unknown>;
  switch (message.kind) {
    case 'ready': return { kind: 'ready' };
    case 'data':
      if (typeof message.data === 'string' && message.data) return { kind: 'data', data: message.data };
      break;
    case 'size':
      if (isTerminalSize(message)) return { kind: 'size', cols: message.cols, rows: message.rows };
      break;
  }
}

const scriptJson = (value: NativeMessage | TerminalTheme) =>
  JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

export function injectTerminalMessage(message: NativeMessage): string {
  return `window.__osdyTerminal(${scriptJson(message)});true;`;
}

const bootstrap = (appearance: TerminalTheme) => `(() => {
  const host = document.getElementById('terminal');
  const { blinkPeriod, ...theme } = ${scriptJson(appearance)};
  const term = new Terminal({
    theme,
    fontFamily: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Roboto Mono", "Droid Sans Mono", monospace',
    fontSize: 14, lineHeight: 1.12, cursorStyle: 'bar', cursorWidth: 2, cursorBlink: true,
    linkHandler: { activate() {} },
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open(host);
  // Style the DOM renderer's blink without changing the cursor mode requested by the shell.
  function setCursorMotion(period) {
    const element = term.element;
    if (!element) return;
    element.classList.toggle('steady-cursor', period === 0);
    element.style.setProperty('--cursor-blink-period', period + 's');
  }
  setCursorMotion(blinkPeriod);
  const post = (message) => window.ReactNativeWebView.postMessage(JSON.stringify(message));
  // The desktop answers the program's queries itself; the phone's emulator stays silent so only
  // what the user types or pastes reaches the shell.
  const silent = () => true;
  const parser = term.parser;
  parser.registerCsiHandler({ final: 'n' }, silent);
  parser.registerCsiHandler({ prefix: '?', final: 'n' }, silent);
  parser.registerCsiHandler({ final: 'c' }, silent);
  parser.registerCsiHandler({ prefix: '>', final: 'c' }, silent);
  parser.registerCsiHandler({ prefix: '=', final: 'c' }, silent);
  parser.registerCsiHandler({ intermediates: '$', final: 'p' }, silent);
  parser.registerCsiHandler({ prefix: '?', intermediates: '$', final: 'p' }, silent);
  parser.registerCsiHandler({ prefix: '>', final: 'q' }, silent);
  parser.registerCsiHandler({ final: 't' }, silent);
  parser.registerDcsHandler({ intermediates: '$', final: 'q' }, silent);
  // The desktop's terminal ignores the old alternate-screen modes 47 and 1047; so does the phone, or the screens drift.
  const legacyAlternate = (params) => params.length === 1 && (params[0] === 47 || params[0] === 1047);
  parser.registerCsiHandler({ prefix: '?', final: 'h' }, legacyAlternate);
  parser.registerCsiHandler({ prefix: '?', final: 'l' }, legacyAlternate);
  for (const osc of [4, 10, 11, 12]) parser.registerOscHandler(osc, (data) => data.split(';').includes('?'));
  // Focus reports come from the emulator (focus mode, even inside a combined mode set), never from typing.
  term.onData((data) => { if (data !== '\x1b[I' && data !== '\x1b[O') post({ kind: 'data', data }); });

  // xterm parses writes asynchronously. Apply a resize or reset only after earlier bytes have parsed.
  let pending = Promise.resolve();
  const enqueue = (run) => { pending = pending.then(run); };
  const write = (data) => new Promise((done) => term.write(data, done));
  window.__osdyTerminal = (message) => enqueue(() => {
    const { kind, cols, rows } = message;
    switch (kind) {
      case 'write': return write(Uint8Array.from(atob(message.data), (character) => character.charCodeAt(0)));
      case 'reset':
        term.reset();
        term.resize(cols, rows);
        return write(message.snapshot);
      case 'resize': term.resize(cols, rows); break;
      case 'theme': {
        const { blinkPeriod, ...theme } = message.theme;
        term.options.theme = theme;
        host.style.backgroundColor = theme.background;
        setCursorMotion(blinkPeriod);
        break;
      }
    }
  });

  let lastFit;
  function measure() {
    if (!host.clientWidth || !host.clientHeight) return;
    const measured = fit.proposeDimensions();
    if (!measured || !Number.isFinite(measured.cols) || !Number.isFinite(measured.rows)) return;
    const cols = Math.max(${terminalSizeLimits.minCols}, Math.min(${terminalSizeLimits.maxCols}, measured.cols));
    const rows = Math.max(${terminalSizeLimits.minRows}, Math.min(${terminalSizeLimits.maxRows}, measured.rows));
    if (lastFit?.cols === cols && lastFit.rows === rows) return;
    lastFit = { cols, rows };
    enqueue(() => {
      term.resize(cols, rows);
      post({ kind: 'size', cols, rows });
    });
  }
  // Observe the viewport, not xterm's onResize: a desktop-driven resize must not echo as a phone resize.
  new ResizeObserver(measure).observe(host);
  post({ kind: 'ready' });
  measure();
})();`;

/** A local document with app-owned appearance. Terminal output is delivered to xterm, never interpolated here. */
export function terminalDocument(appearance: TerminalTheme): string {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<style>${xtermCss}
  html, body { margin: 0; padding: 0; overflow: hidden; }
  #terminal { position: absolute; inset: 0; overflow: hidden; }
  #terminal > .xterm { height: 100%; box-sizing: border-box; padding: 8px; }
  #terminal .xterm-scrollable-element > .scrollbar > .slider { border-radius: 999px; }
  #terminal .xterm-cursor-blink { animation-duration: var(--cursor-blink-period, 1s) !important; }
  #terminal .steady-cursor .xterm-cursor-blink { animation: none !important; }
  @media (prefers-reduced-motion: reduce) {
    #terminal .xterm-cursor-blink { animation: none !important; }
  }
</style></head><body><div id="terminal"></div>
<script>${xtermJs}</script><script>${fitJs}</script><script>${bootstrap(appearance)}</script>
</body></html>`;
}
