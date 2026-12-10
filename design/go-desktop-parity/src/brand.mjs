import fs from 'node:fs';
const B = '/Users/osdy/Documents/GitHub/osdy-code-desktop/crates/app/assets/brand';
const inner = (s) => s.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const pathOf = (f) => { const s = fs.readFileSync(`${B}/badge/${f}.svg`, 'utf8'); const m = s.match(/<path[^>]*\/>/); return m[0].replace(/ id="[^"]*"/, ''); };
const layers = [['disc',null,'#15162a'],['blue-fur',1,'#739bfd'],['inner-ears',1,'#71779f'],['amber-tuft',1,'#e3aa69'],['brows-and-cheeks',1,'#b4c3f8'],['muzzle',1,'#c3cef9'],['nose',1,'#16182b'],['code-eyes',1,'#74cbfd']];
let badge = `<svg class="badge-art" viewBox="0 0 384 384" aria-hidden="true"><defs><clipPath id="bd-disc"><circle cx="192" cy="192" r="137"/></clipPath></defs>`;
badge += `<circle cx="192" cy="192" r="137" fill="#15162a"/><g clip-path="url(#bd-disc)"><g transform="translate(54.06 46.8) scale(0.22)">`;
for (const [f,, c] of layers.slice(1)) badge += `<g fill="${c}">${pathOf(f)}</g>`;
badge += `</g></g>`;
badge += `<g class="eyes-closed"><path d="M156 200 L134 213 L156 226 M227 200 L249 213 L227 226" fill="none" stroke="#15162a" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/><path d="M135 213 H155 M228 213 H248" fill="none" stroke="#74cbfd" stroke-width="7" stroke-linecap="round"/></g>`;
badge += `<g class="eye-wink"><path d="M156 200 L134 213 L156 226" fill="none" stroke="#15162a" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/><path d="M135 219 H155" fill="none" stroke="#74cbfd" stroke-width="7" stroke-linecap="round"/></g></svg>`;
const glyphs = ['osdy-o','osdy-s','osdy-d','osdy-y','code-c','code-o','code-d','code-e'];
let wm = `<svg class="wordmark-art" viewBox="4 45 1130 229" aria-hidden="true"><defs>`;
let uses = '';
glyphs.forEach((g, i) => {
  const s = fs.readFileSync(`${B}/glyphs/${g}.svg`, 'utf8');
  const defs = s.match(/<defs>([\s\S]*?)<\/defs>/)[1].replace(/id="glyph-/g, `id="${g}-glyph-`);
  wm += defs;
  const u = [...s.matchAll(/<use[^>]*\/>/g)].map(m => m[0].replace(/xlink:href="#glyph-/g, `href="#${g}-glyph-`).replace(/ fill="[^"]*"/,'')).join('');
  uses += `<g class="glyph" data-k="${i}" fill="${g.startsWith('osdy') ? '#7aa2f7' : '#bb9af7'}">${u}</g>`;
});
wm += `</defs>${uses}<rect class="wm-cursor" x="1017.29" y="224.7" width="98" height="17.45" fill="#e0af68"/></svg>`;
fs.writeFileSync('/tmp/osdy-design/badge.svg.html', badge);
fs.writeFileSync('/tmp/osdy-design/wordmark.svg.html', wm);
console.log(badge.length, wm.length);
// symbol version for repeated small badges
const sym = badge.replace('<svg class="badge-art" viewBox="0 0 384 384" aria-hidden="true">', '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><symbol id="osdy-badge" viewBox="0 0 384 384">').replace(/<\/svg>$/, '</symbol></svg>').replace(/<g class="eyes-closed">[\s\S]*?<\/g><g class="eye-wink">/, '<g class="eye-wink" style="opacity:0">');
fs.writeFileSync('/tmp/osdy-design/badge-symbol.html', sym);
