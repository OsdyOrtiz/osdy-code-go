import { readFileSync, writeFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const shared = (file) => read('../../go-desktop-parity/src/' + file);
const manifest = JSON.parse(read('../design.json'));
const css = read('pairing.css');
const symbols = shared('badge-symbol.html') + shared('icons.html');
const wordmark = shared('wordmark.svg.html');
const desktop = 'Estudio Norte';
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const badge = (extra = '') => `<svg class="badge ${extra}" aria-hidden="true"><use href="#osdy-badge"/></svg>`;
const tag = '<p class="tag">Conocimiento de Senior,<br>Corazón de Junior</p>';
const pixel = (d) => `<svg viewBox="0 0 9 9" aria-hidden="true"><path d="${d}"/></svg>`;
const paw = pixel('M2 0h2v2H2zM5 0h2v2H5zM0 2h2v2H0zM7 2h2v2H7zM3 4h3v1h1v2H6v1H3V7H2V5h1z');
const heart = pixel('M1 1h2v1h1v1h1V2h1V1h2v1h1v3H8v1H7v1H6v1H3V7H2V6H1V5H0V2h1z');
const pixels = `<div class="pixels">${paw}${heart}${paw}</div>`;
const brand = `<div class="brand" aria-label="Osdy Code Go">${badge()}${wordmark}${tag}</div>`;
const btn = (href, text, ico = '', ghost = false) => `<a class="cta${ghost ? ' ghost' : ''}" href="#${href}">${ico ? icon(ico) : ''}${text}</a>`;
const action = (value, text, ico = '') => `<button class="cta" type="button" data-action="${value}">${ico ? icon(ico) : ''}${text}</button>`;
const heading = (tag, title, copy = '') => `<div class="heading"><div class="eyebrow">${tag}</div><h3>${title}</h3>${copy ? `<p>${copy}</p>` : ''}</div>`;
const deck = (...children) => `<footer class="deck">${children.join('')}</footer>`;
const content = (html, classes = '') => `<div class="content ${classes}">${html}</div>`;
const card = (html, classes = '') => `<div class="card ${classes}">${html}</div>`;
const desk = (status) => `<div class="desk"><span class="tile">${icon('monitor')}</span><span><strong>${desktop}</strong><small>${status}</small></span></div>`;
const steps = ['Prepará', 'Escaneá', 'Confirmá'];
const stepper = (current) => `<ol class="steps" aria-label="Pasos para vincular el escritorio">${steps.map((step, i) => `<li${current === i ? ' aria-current="step"' : current > i ? ' class="done"' : ''}><b aria-hidden="true">${current > i ? '✓' : '0' + (i+1)}</b>${step}</li>`).join('')}</ol>`;
const top = (title, meta, kind = 'monitor') => `<header class="top"><span>${icon(kind)} ${title}</span><span class="eyebrow">${meta}</span></header>`;
const speaker = `<div class="speaker">${badge()}<span>El mapache</span></div>`;
const remoteHint = '<p>Abrí <strong>Acceso remoto</strong> en Osdy Code Desktop y mostrá el QR de vinculación.</p>';
const guide = card('<strong>Osdy Code Desktop → Acceso remoto</strong><p>Mostrá el QR de vinculación antes de abrir la cámara.</p>', 'guide');
const instructions = {
  guided: `${brand}${heading('Primer vínculo', 'Aún no hay escritorios vinculados', 'Vinculá tu escritorio para seguir tus agentes desde el teléfono.')}${guide}`,
  scanner: `${brand}${pixels}<div class="band">${heading('Sin escritorios vinculados', 'Del escritorio al teléfono', 'Si ya tenés el QR listo, podés ir directo a la cámara.')}</div><div class="note">${remoteHint}</div>`,
  welcome: `${brand}${pixels}${card(`${speaker}<h3>¿Vinculamos tu escritorio?</h3><p>Todavía no hay escritorios vinculados. Abrí <strong>Acceso remoto</strong> en Osdy Code Desktop y mostrá el QR. Lo escaneás desde acá.</p>`, 'bubble')}`,
};

// Stylized camera feed, deliberately not a scannable QR or a camera request.
const camera = (peek) => `<div class="viewfinder" role="img" aria-label="Vista de cámara simulada. El recuadro encuadra el QR del escritorio.">
  <svg class="camera-art" viewBox="0 0 390 410" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path fill="var(--sky1)" d="M0 0h390v410H0z"/><path fill="var(--sky2)" d="M0 316l390-54v148H0z"/><path fill="var(--sky3)" opacity=".55" d="M0 37l100-37h168L0 110zM263 0h127v60l-127 49z"/>
    <g transform="translate(49 86) rotate(-4 146 117)">
      <path fill="var(--well)" stroke="var(--muted)" d="M12 0h270a12 12 0 0112 12v197H0V12A12 12 0 0112 0Z"/>
      <path fill="var(--panel)" d="M12 12h270v184H12z"/><path fill="var(--raised)" d="M12 12h270v21H12z"/>
      <circle cx="24" cy="22" r="2" fill="var(--danger)"/><circle cx="32" cy="22" r="2" fill="var(--amber)"/><circle cx="40" cy="22" r="2" fill="var(--ok)"/>
      <path stroke="var(--muted)" opacity=".45" stroke-width="4" stroke-linecap="round" d="M25 49h49m-49 13h31m-31 15h43m-43 17h29m-29 17h42m-42 15h33m-33 16h45"/>
      <rect x="94" y="42" width="143" height="145" rx="8" fill="var(--surface)"/>
      <rect x="114" y="62" width="101" height="101" rx="6" fill="var(--fg)"/>
      <path fill="var(--well)" d="M124 72h26v26h-26zm55 0h26v26h-26zm-55 55h26v26h-26zm35-55h10v17h-10zm0 27h18v10h-18zm-34 9h14v8h-14zm60 2h20v8h-20zm-30 9h11v12h12v-8h8v19h-22v11h-9zm39 10h11v24h-13v-10h2z"/>
      <path fill="var(--fg)" d="M130 78h14v14h-14zm55 0h14v14h-14zm-55 55h14v14h-14z"/>
      <path fill="var(--raised)" d="M0 209h294l22 14v5H-22v-5z"/><path fill="var(--border)" d="M108 212h74l-6 5h-62z"/>
    </g>
    <path fill="var(--sky0)" opacity=".30" d="M0 0h390v410H0z"/>
  </svg>
  <div class="reticle" aria-hidden="true"><svg viewBox="0 0 100 100"><path stroke-width="1.5" d="M2 23V8a6 6 0 016-6h15m54 0h15a6 6 0 016 6v15m0 54v15a6 6 0 01-6 6H77m-54 0H8a6 6 0 01-6-6V77"/><path stroke-width=".5" opacity=".55" d="M10 50h80"/></svg></div>
  <span class="camera-label">CÁMARA SIMULADA</span>${peek ? badge('peek') : ''}
</div>`;
const scanTitle = heading('Vinculación', 'Escaneá el QR', 'Enfocá el código de vinculación. La lectura es automática.');
const panels = {
  guided: content(`${scanTitle}${camera(false)}${guide}`),
  scanner: content(`${camera(true)}<div class="preview-caption">${scanTitle}<div class="note">${remoteHint}</div></div>`),
  welcome: content(`${speaker}${card(`${scanTitle}${remoteHint}`, 'bubble')}${camera(false)}`),
};
const scanAlt = (title, text, footer, state, error = false) => `<div class="panel" data-scan="${state}" hidden>${content(`${card(`${error ? `<div class="status error">${icon('bolt')} QR rechazado</div>` : `<div class="status">${icon('shield')} Permiso de cámara</div>`}<h3>${title}</h3><p>${text}</p>`, state === 'qr-error' ? 'error' : '')}`, 'middle')}${deck(footer, btn('desktops','Cancelar','',true))}</div>`;
const scan = (mode) => `
  ${top('Escanear QR','Cámara','grid')}${mode === 'guided' ? stepper(1) : ''}
  <div class="panel scan-panel" data-scan="camera">${panels[mode]}${deck(action('scan','Simular lectura del QR','grid'),btn('desktops','Cancelar','',true))}</div>
  ${scanAlt('Activá la cámara','Permití el acceso a la cámara para escanear el QR de vinculación.', action('camera','Permitir acceso a la cámara'), 'permission')}
  ${scanAlt('Cámara sin permiso','Permití el acceso a la cámara en los ajustes del teléfono y volvé a intentar.', '', 'denied')}
  ${scanAlt('Este no es un QR de vinculación','Usá el QR que aparece en Acceso remoto de Osdy Code Desktop.', action('camera','Volver a escanear','grid'), 'qr-error', true)}`;
const confirmCopy = `<h3>Confirmá este teléfono en ${desktop}</h3><p>Aceptá la solicitud en Osdy Code Desktop para completar el vínculo.</p>`;
const conn = `<div class="connection">${desk('Esperando respuesta del escritorio')}<hr class="rule"><div class="status" role="status">${icon('bolt')} Conectando…</div><div class="progress" role="progressbar" aria-label="Conexión en curso"></div></div>`;
const confirms = {
  guided: content(`${heading('Último paso', 'Confirmá este teléfono')}<div class="guide card"><strong>En ${desktop}</strong><p>Aceptá la solicitud en Osdy Code Desktop para completar el vínculo.</p></div>${conn}${pixels}`, 'middle'),
  scanner: content(`${heading('QR leído', 'Esperando confirmación')}<div class="band">${conn}</div><div class="heading">${confirmCopy}</div>`, 'middle'),
  welcome: content(`${speaker}${card(confirmCopy, 'bubble')}${conn}${pixels}`, 'middle'),
};
const confirm = (mode) => `
  ${top('Vincular escritorio','Confirmar','shield')}${mode === 'guided' ? stepper(2) : ''}
  <div class="panel" data-confirm="connecting">${confirms[mode]}${deck(btn('desktops','Cancelar','',true))}</div>
  <div class="panel" data-confirm="saving" hidden>${content(card(`${desk('Confirmación recibida')}<div class="status" role="status">${icon('bolt')} Guardando escritorio…</div><div class="progress" role="progressbar" aria-label="Guardado en curso"></div><p>No se puede cancelar mientras se guarda el vínculo.</p>`), 'middle')}${deck('<button class="cta ghost" type="button" disabled>Cancelar</button>')}</div>
  <div class="panel" data-confirm="failed" hidden>${content(card(`<div class="status error">${icon('bolt')} No se completó la vinculación</div><h3>El QR ya no sirve</h3><p>La solicitud se rechazó o el código venció. Mostrá un QR nuevo en ${desktop} y volvé a escanear.</p>`), 'middle')}${deck(action('retry','Volver a escanear','grid'),btn('desktops','Cancelar','',true))}</div>`;
const outcomes = {
  guided: `${pixels}${heading('Vinculación completa','Escritorio vinculado','Ya podés abrir tu escritorio desde el teléfono.')}${card(desk('Conectado por Tailscale'))}`,
  scanner: `${heading('Conectado por Tailscale','Escritorio vinculado')}<div class="band">${desk('Listo para abrir')}</div>`,
  welcome: `${badge()}${pixels}${card(`${heading('Vinculación completa','¡Ya están conectados!', 'Tu escritorio ya está vinculado. Abrilo cuando quieras para ver tus agentes.')}${desk('Conectado por Tailscale')}`, 'bubble')}`,
};
const bottomNav = `<div class="nav" aria-label="Barra de navegación ilustrada"><span>${icon('bolt')}Inicio</span><span>${icon('history')}Historial</span><span>${icon('plus')}Nueva sesión</span><span>${icon('monitor')}Escritorios</span><span>${icon('user')}Cuenta</span></div>`;
const result = (mode) => `
  <div class="panel outcome" data-result="linked">${top('Escritorios','Vinculado')}${content(outcomes[mode],`middle ${mode === 'welcome' ? 'center' : ''}`)}${deck(action('home','Abrir escritorio','right'))}</div>
  <div class="panel" data-result="home" hidden>${top('Inicio','Conectado por Tailscale','bolt')}${content(`<div class="home-hero">${badge()}<div><h3>¡Buenas!</h3><p>Estás en Inicio de ${desktop}.</p></div></div>${card('<strong>Espacios de trabajo</strong><p>No hay espacios de trabajo abiertos.</p>')}`)}${bottomNav}</div>`;

const phone = (id, number, title, html) => `<section aria-labelledby="label-${id}">
  <h2 class="frame-label" id="label-${id}"><span>${number} /</span> ${title}</h2>
  <article id="${id}" class="phone" aria-labelledby="label-${id}" tabindex="-1">
    <div class="sb" aria-hidden="true"><span>9:41</span><span>▂▄▆ ◔</span></div>${html}<div class="home-ind" aria-hidden="true"></div>
  </article>
</section>`;
const script = `
(() => {
  const preview = document.getElementById('preview');
  const show = (group, name) => document.querySelectorAll('[data-' + group + ']').forEach(node => {
    node.hidden = node.dataset[group] !== name;
  });
  const jump = id => document.getElementById(id).focus();
  const render = () => {
    const value = preview.value;
    show('scan', ['permission', 'denied', 'qr-error'].includes(value) ? value : 'camera');
    show('confirm', ['saving', 'failed'].includes(value) ? value : 'connecting');
    show('result', value === 'home' ? 'home' : 'linked');
  };
  preview.addEventListener('change', render);
  document.addEventListener('click', e => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    const anchor = e.target.closest('a[href^="#"]');
    if (anchor) { e.preventDefault(); preview.value = 'normal'; render(); jump(anchor.hash.slice(1)); }
    if (!action) return;
    preview.value = action === 'home' ? 'home' : 'normal';
    render();
    jump(action === 'scan' ? 'confirm' : action === 'home' ? 'result' : 'scan');
  });
})();`;
const preview = `<label class="preview" for="preview">Estado de maqueta <select id="preview">
  <option value="normal">Flujo principal</option><option value="permission">Cámara · pedir permiso</option><option value="denied">Cámara · permiso denegado</option><option value="qr-error">Cámara · QR rechazado</option><option value="saving">Confirmación · guardando</option><option value="failed">Confirmación · rechazada o vencida</option><option value="home">Resultado · Inicio</option>
</select></label>`;

for (const [index, board] of manifest.artboards.entries()) {
  const mode = ['guided','scanner','welcome'][index];
  const first = top('Escritorios','Vinculación') + (mode === 'guided' ? stepper(0) : '') +
    content(instructions[mode], mode === 'guided' ? '' : 'middle') + deck(btn('scan','Vincular un escritorio','grid'));
  const html = `<!doctype html>
<html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${board.title} · Vincular un escritorio</title><style>${css}</style></head>
<body>${symbols}<main class="${mode}">
<header class="mast"><div><div class="kicker">OSDY CODE GO / VINCULACIÓN / 0${index+1}</div><h1>${board.title}</h1><p>${board.tradeoff}</p></div>${preview}</header>
<div class="phones">
${phone('desktops','01','Escritorios sin vincular', first)}
${phone('scan','02','Escanear QR', scan(mode))}
${phone('confirm','03','Confirmar en el escritorio', confirm(mode))}
${phone('result','04','Escritorio vinculado → Inicio', result(mode))}
</div>
</main><script>${script}</script></body></html>\n`;
  if (/%%\w+%%|https?:\/\/(?!www\.w3\.org\/)/i.test(html)) throw new Error('Invalid HTML: ' + board.file);
  writeFileSync(new URL('../' + board.file, import.meta.url), html);
  console.log(board.file, html.length);
}
