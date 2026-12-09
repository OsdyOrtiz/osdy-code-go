import fs from 'node:fs';
const D = '/Users/osdy/Documents/GitHub/OsdyCodeGo/design';
const out = `${D}/go-desktop-parity`; fs.mkdirSync(out, { recursive: true });
const r = (f) => fs.readFileSync(`${new URL('.', import.meta.url).pathname}${f}`, 'utf8');
const parts = { BASECSS: r('base.css'), ICONS: r('icons.html'), BADGESYM: r('badge-symbol.html'), BADGE: r('badge.svg.html'), WORDMARK: r('wordmark.svg.html'), TRANSCRIPT: r('transcript.html') };
const fill = (s) => s.replace(/%%(\w+)%%/g, (_, k) => parts[k]);
const files = { '01-intro.tpl.html': `${out}/01-intro-guino.html`, '02-desktop-twin.tpl.html': `${out}/02-gemelo-desktop.html`, '03-warm-home.tpl.html': `${out}/03-inicio-calido.html`, '04-one-hand-deck.tpl.html': `${out}/04-consola-una-mano.html`, '05-combinado.tpl.html': `${out}/05-combinado.html`, 'system.tpl.html': `${D}/system.html` };
for (const [src, dst] of Object.entries(files)) { const h = fill(r(src)); if (/%%\w+%%/.test(h) || /https?:\/\/(?!www\.w3\.org)/.test(h)) throw new Error('bad ' + src); if (!fs.existsSync(dst) || fs.readFileSync(dst, 'utf8') !== h) fs.writeFileSync(dst, h); console.log(dst, h.length); }
