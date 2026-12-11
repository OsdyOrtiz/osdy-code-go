import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import type { Surface } from '../../../protocol';
import { setLanguage } from '../../../strings';
import { alpha } from '../../../ui/palette';
import { colors, DEFAULT_THEME, setTheme, themes } from '../../../ui/theme';
import { SurfaceCard } from '..';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return { StyleSheet, View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView' };
});
jest.mock('../mermaidScript', () => ({ mermaidScript: () => 'window.mermaid={};' }));

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  root = createRoot();
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
  setTheme(DEFAULT_THEME);
});
const lightTheme = themes.find((theme) => theme.light)!;

const render = (surface: Partial<Surface>) =>
  act(() => root.render(<SurfaceCard surface={{ id: 's', version: 1, kind: 'table', spec: {}, ...surface }} />));
const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const texts = () => nodes('Text').filter((node) => node.children.every((child) => typeof child === 'string'))
  .map((node) => node.children.join(''));
const textNode = (text: string) => nodes('Text').find((node) => node.children.join('') === text);
const flat = (style: unknown) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
const byTestId = (id: string) => root.container.queryAll((node) => node.props.testID === id);

test('the card header shows the title, the kind and the version', () => {
  render({ kind: 'table', title: 'Opciones', version: 3, spec: { columns: [], rows: [] } });
  expect(texts()).toEqual(expect.arrayContaining(['Opciones', 'Tabla', 'v3']));
  expect(byTestId('genui-card')[0].props.accessibilityLabel).toBe('Tabla: Opciones');
  expect(byTestId('genui-icon')).toHaveLength(1);
});

test('a table shows its columns, rows sorted as the spec says, status chips and scrolls sideways', () => {
  render({ kind: 'table', spec: {
    columns: [{ key: 'name', label: 'Nombre' }, { key: 'state', label: 'Estado', type: 'status' }, { key: 'n', type: 'number' }],
    rows: [
      { id: 'a', cells: { name: 'Alfa', state: 'Build failed', n: 2 } },
      { id: 'b', cells: { name: 'Beta', state: 'done', n: 10 } },
      { id: 'c', cells: ['Gamma', 'in progress', 1] },
    ],
    sort: { column: 'n', direction: 'desc' },
    selection: ['b'],
  } });
  expect(texts()).toEqual(expect.arrayContaining(['Nombre', 'Estado', 'n ▼']));
  const order = ['Beta', 'Alfa', 'Gamma'].map((name) => texts().indexOf(name));
  expect(order).toEqual([...order].sort((x, y) => x - y));
  expect(flat(textNode('Build failed')?.props.style).color).toBe(colors.danger);
  expect(flat(textNode('done')?.props.style).color).toBe(colors.ok);
  expect(flat(textNode('in progress')?.props.style).color).toBe(colors.brand);
  expect(nodes('ScrollView').some((node) => node.props.horizontal === true)).toBe(true);
  expect(flat(byTestId('genui-row-b')[0].props.style).backgroundColor).toBe(alpha(colors.accent, 0.12));
});

test('a long table shows its first 100 rows and how many more there are', () => {
  const rows = Array.from({ length: 130 }, (_, n) => ({ id: `r${n}`, cells: { v: `row ${n}` } }));
  render({ kind: 'table', spec: { columns: ['v'], rows } });
  expect(texts()).toContain('row 99');
  expect(texts()).not.toContain('row 100');
  expect(texts()).toContain('30 filas más');
});

test('a form shows every field with its value or default, read-only', () => {
  render({ kind: 'form', spec: {
    description: 'Elegí las opciones',
    submitLabel: 'Mandar',
    fields: [
      { id: 'name', type: 'text', label: 'Nombre', required: true, placeholder: 'Tu nombre' },
      { id: 'size', type: 'select', label: 'Tamaño', options: ['S', { value: 'm', label: 'M' }], default: 'm' },
      { id: 'tags', type: 'multiselect', label: 'Tags', options: ['a', 'b'] },
      { id: 'ok', type: 'checkbox', label: 'Acepto' },
      { id: 'level', type: 'slider', label: 'Nivel', min: 0, max: 10 },
      { id: 'when', type: 'date', label: 'Fecha', help: 'AAAA-MM-DD' },
    ],
    values: { tags: ['b'], ok: true, level: 7, when: '2026-05-01' },
  } });
  expect(texts()).toEqual(expect.arrayContaining(['Elegí las opciones', 'Nombre *', 'Tu nombre', 'Tamaño', 'Tags',
    'Acepto', 'Nivel', '7', 'Fecha', 'AAAA-MM-DD', '2026-05-01', 'Mandar']));
  expect(byTestId('genui-choice-size-m')[0].props.accessibilityState).toEqual({ selected: true, disabled: true });
  expect(byTestId('genui-choice-size-S')[0].props.accessibilityState).toEqual({ selected: false, disabled: true });
  expect(byTestId('genui-choice-tags-b')[0].props.accessibilityState).toEqual({ checked: true, disabled: true });
  expect(byTestId('genui-choice-ok')[0].props.accessibilityState).toEqual({ checked: true, disabled: true });
  expect(byTestId('genui-submit')[0].props.accessibilityState).toEqual({ disabled: true });
  expect(nodes('Pressable')).toHaveLength(0);
});

test('a submitted form says so', () => {
  render({ kind: 'form', spec: { fields: [{ id: 'a', type: 'text', label: 'A' }], values: { a: 'x' }, submitted: true } });
  expect(texts()).toEqual(expect.arrayContaining(['x', 'Enviado']));
});

test('a checklist shows its items, nested items and each status', () => {
  render({ kind: 'checklist', spec: { run: true, items: [
    { id: 'a', label: 'Preparar', done: true },
    { id: 'b', label: 'Construir', status: 'running', note: 'en eso', items: [
      { id: 'b1', label: 'Compilar', status: 'failed' }, { id: 'b2', label: 'Probar', status: 'skipped' }] },
    'Publicar',
  ] } });
  expect(texts()).toEqual(expect.arrayContaining(['Preparar', 'Construir', 'en eso', 'Compilar', 'Probar', 'Publicar',
    'Plan ejecutable', '1/5 hechos']));
  const status = (id: string) => byTestId(`genui-item-${id}`)[0].props.accessibilityLabel;
  expect(status('a')).toBe('Preparar · Hecho');
  expect(status('b')).toBe('Construir · En curso');
  expect(status('b1')).toBe('Compilar · Falló');
  expect(status('b2')).toBe('Probar · Salteado');
  expect(status('publicar')).toBe('Publicar · Pendiente');
  expect(flat(byTestId('genui-item-b1')[0].props.style).marginLeft).toBeGreaterThan(0);
});

test('a kanban board scrolls its columns sideways and shows cards and limits', () => {
  render({ kind: 'kanban', spec: {
    columns: [{ id: 'todo', label: 'Por hacer' }, { id: 'doing', label: 'En curso', limit: 2 }],
    cards: [
      { id: 'c1', title: 'Login', column: 'doing', tags: ['auth'], assignee: 'ana' },
      { id: 'c2', title: 'Logout', column: 'doing', description: 'Cerrar sesión' },
      { id: 'c3', title: 'Signup', column: 'doing' },
      { id: 'c4', title: 'Docs' },
    ],
  } });
  expect(nodes('ScrollView').some((node) => node.props.horizontal === true)).toBe(true);
  expect(texts()).toEqual(expect.arrayContaining(['Por hacer', 'En curso', '3/2', 'Login', 'auth', 'ana', 'Logout',
    'Cerrar sesión', 'Signup', 'Docs']));
  expect(flat(textNode('3/2')?.props.style).color).toBe(colors.danger);
  const todo = byTestId('genui-column-todo')[0];
  expect(todo.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''))).toContain('Docs');
});

test('a chart draws the desktop SVG (light colors) on a light theme', () => {
  setTheme(lightTheme.name);
  render({ kind: 'chart', spec: { type: 'bar', series: [{ name: 'a', values: [1] }] },
    export: { svg: '<svg viewBox="0 0 400 200"><rect/></svg>' } });
  const svg = nodes('SvgXml');
  expect(svg).toHaveLength(1);
  expect(svg[0].props.xml).toBe('<svg viewBox="0 0 400 200"><rect/></svg>');
  expect(flat(svg[0].parent?.props.style).aspectRatio).toBe(2);
});

test('on a dark theme a chart is drawn natively in its colors; an unreadable spec falls back to the SVG on a light panel', () => {
  const exported = { svg: '<svg viewBox="0 0 400 200"><rect/></svg>' };
  render({ kind: 'chart', spec: { type: 'bar', series: [{ name: 'a', values: [1] }] }, export: exported });
  expect(nodes('SvgXml')).toHaveLength(0);
  render({ kind: 'chart', spec: 'nonsense', export: exported });
  expect(nodes('SvgXml')).toHaveLength(1);
  expect(flat(nodes('SvgXml')[0].parent?.props.style).backgroundColor).toBe(lightTheme.palette.surface);
});

test('without an SVG, a bar chart is drawn natively with its legend', () => {
  render({ kind: 'chart', spec: { type: 'bar', labels: ['ene', 'feb'], unit: 'ms',
    series: [{ name: 'p50', values: [10, 20] }, { name: 'p99', values: [30, 40] }] } });
  expect(nodes('SvgXml')).toHaveLength(0);
  expect(nodes('Rect').length).toBeGreaterThanOrEqual(4);
  expect(texts()).toEqual(expect.arrayContaining(['p50', 'p99', 'ene', 'feb', '40 ms']));
});

test('without an SVG, a line chart draws one path per series', () => {
  render({ kind: 'chart', spec: { type: 'line', series: [{ name: 'a', values: [1, 3, 2] }, { name: 'b', values: [2, 2, 2] }] } });
  expect(nodes('Path').filter((node) => node.props.testID === 'genui-series')).toHaveLength(2);
});

test('a review shows its files, hunks with added and removed lines, and decisions', () => {
  render({ kind: 'review', spec: { summary: 'Arreglo', files: [{ path: 'src/a.ts', status: 'modified', hunks: [
    { id: 'h1', oldStart: 3, newStart: 3, header: 'function a', decision: 'accepted', comment: 'ok',
      lines: [{ kind: 'context', text: 'keep' }, { kind: 'del', text: 'old' }, '+new'] },
    { id: 'h2', oldStart: 20, newStart: 20, applied: true, lines: ['-x'] },
    { id: 'h3', oldStart: 40, newStart: 40, decision: 'rejected', lines: ['+y'] },
    { id: 'h4', oldStart: 60, newStart: 60, lines: ['+z'] },
  ] }] } });
  expect(texts()).toEqual(expect.arrayContaining(['Arreglo', 'src/a.ts', 'modificado', '+3', '−2',
    '@@ -3 +3 @@ function a', 'keep', 'old', 'new', 'ok', 'Aceptado', 'Aplicado', 'Rechazado', 'Sin decidir',
    '3 de 4 bloques decididos']));
  const row = (text: string) => textNode(text)?.parent;
  expect(flat(row('old')?.props.style).backgroundColor).toBe(alpha(colors.danger, 0.08));
  expect(flat(row('new')?.props.style).backgroundColor).toBe(alpha(colors.ok, 0.08));
});

test.each(['diagram', 'sequence', 'erd', 'state', 'timeline'])('a %s draws the desktop Mermaid in a WebView', (kind) => {
  render({ kind, spec: {}, export: { mermaid: 'flowchart LR\n  a --> b' } });
  const web = nodes('WebView');
  expect(web).toHaveLength(1);
  expect(web[0].props.source.html).toContain('window.mermaid={};');
  expect(web[0].props.source.html).toContain('flowchart LR');
  expect(web[0].props.scalesPageToFit ?? true).toBe(true);
  expect(web[0].props.javaScriptEnabled).toBe(true);
  // Navigation never leaves the page.
  expect(web[0].props.onShouldStartLoadWithRequest({ url: 'https://example.com', navigationType: 'click' })).toBe(false);
});

test('a WebView grows to the height its page reports, within bounds', () => {
  render({ kind: 'sequence', spec: {}, export: { mermaid: 'sequenceDiagram' } });
  const height = () => flat(nodes('WebView')[0].props.style).height;
  act(() => nodes('WebView')[0].props.onMessage({ nativeEvent: { data: JSON.stringify({ type: 'size', height: 333 }) } }));
  expect(height()).toBe(333);
  act(() => nodes('WebView')[0].props.onMessage({ nativeEvent: { data: JSON.stringify({ type: 'size', height: 99999 }) } }));
  expect(height()).toBeLessThanOrEqual(640);
  act(() => nodes('WebView')[0].props.onMessage({ nativeEvent: { data: 'garbage' } }));
  expect(height()).toBeLessThanOrEqual(640);
});

test('a diagram prefers the desktop SVG on a light theme, its themed Mermaid on a dark one', () => {
  const exported = { svg: '<svg><g id="layout"/></svg>', mermaid: 'flowchart LR' };
  setTheme(lightTheme.name);
  render({ kind: 'diagram', spec: {}, export: exported });
  let html = nodes('WebView')[0].props.source.html as string;
  expect(html).toContain('<g id="layout"/>');
  expect(html).not.toContain('window.mermaid={};');
  setTheme(DEFAULT_THEME);
  render({ kind: 'diagram', spec: {}, export: { ...exported } });
  html = nodes('WebView')[0].props.source.html as string;
  expect(html).toContain('window.mermaid={};');
  expect(html).not.toContain('<g id="layout"/>');
});

test('a dark theme shows a diagram SVG without Mermaid on a light page', () => {
  render({ kind: 'diagram', spec: {}, export: { svg: '<svg><g id="layout"/></svg>' } });
  const html = nodes('WebView')[0].props.source.html as string;
  expect(html).toContain('<g id="layout"/>');
  expect(html).toContain(`background:${lightTheme.palette.surface}`);
});

test('a canvas kind without a drawing from the desktop says so', () => {
  render({ kind: 'timeline', spec: { tasks: [] } });
  expect(nodes('WebView')).toHaveLength(0);
  expect(texts()).toContain('El escritorio no envió el dibujo de esta superficie.');
});

test('html waits for the next stage; unknown kinds keep a placeholder', () => {
  render({ kind: 'html', spec: { html: '<p>hi</p>' } });
  expect(texts()).toContain('HTML interactivo — se abre en la próxima etapa');
  expect(nodes('WebView')).toHaveLength(0);
  render({ kind: 'hologram', title: 'Futuro', spec: {} });
  expect(texts()).toEqual(expect.arrayContaining(['Futuro', 'Tipo de superficie no compatible: hologram']));
});

test('a closed surface shows as closed; one dropped to fit the frame is too large to show', () => {
  render({ kind: 'table', title: 'Viejo', spec: null, closed: true });
  expect(texts()).toEqual(expect.arrayContaining(['Viejo', 'Cerrada', 'Esta superficie se cerró.']));
  render({ kind: 'html', spec: null, truncated: true });
  expect(texts()).toContain('Demasiado grande para mostrarse aquí.');
  expect(texts()).not.toContain('HTML interactivo — se abre en la próxima etapa');
});

test('an unreadable spec says so instead of failing', () => {
  render({ kind: 'table', spec: 'nonsense' });
  expect(texts()).toContain('No se pudo leer esta superficie.');
});

test('English copy', () => {
  setLanguage('en');
  render({ kind: 'review', title: 'R', spec: { files: [{ path: 'a', hunks: [{ id: 'h', oldStart: 1, newStart: 1, lines: ['+a'] }] }] } });
  expect(texts()).toEqual(expect.arrayContaining(['Change review', 'Undecided', '0 of 1 hunk decided']));
  render({ kind: 'html', spec: {} });
  expect(texts()).toContain('Interactive HTML — opens in the next stage');
});
