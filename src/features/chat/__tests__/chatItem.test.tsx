import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import type { Item } from '../../../protocol';
import { strings } from '../../../strings';
import { alpha } from '../../../ui/palette';
import { colors } from '../../../ui/theme';
import { ChatItem } from '..';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return { StyleSheet, View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', Linking: { openURL: jest.fn() } };
});
// These rendering tests do not access files; their React Native fixture cannot load native file bindings.
jest.mock('expo-file-system', () => ({}));

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  root = createRoot();
});
afterEach(() => act(() => root.unmount()));

const render = (item: object) => act(() => root.render(<ChatItem item={item as Item} />));
const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const leafTexts = () => nodes('Text').filter((node) => node.children.every((child) => typeof child === 'string'))
  .map((node) => node.children.join(''));
const flat = (style: unknown) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
const press = (label: string) => act(() => {
  const target = nodes('Pressable').filter((node) => node.props.accessibilityLabel === label);
  expect(target).toHaveLength(1);
  target[0].props.onPress();
});
const tool = (name: string, args: object, status: string, output: string) =>
  ({ kind: 'tool', callId: '1', name, args: JSON.stringify(args), status, output, durationMs: 1200 });

test('a failed edit starts open with its colored diff, counts, error and status', () => {
  render(tool('edit', { path: 'src/a.ts', oldText: 'old', newText: 'new' }, 'failed', 'no match'));
  expect(leafTexts()).toEqual(expect.arrayContaining(['Editar', 'typescript', 'src/a.ts', '+1', '−1', 'no match', strings.itemStatus.failed]));
  const row = (sign: string) => nodes('Text').find((node) => node.children.join('') === sign)?.parent;
  expect(flat(row('−')?.props.style).backgroundColor).toBe(alpha(colors.danger, 0.08));
  expect(flat(row('+')?.props.style).backgroundColor).toBe(alpha(colors.ok, 0.08));
});

test('a finished step is one quiet line that unfolds into its card', () => {
  render(tool('read', { path: 'src/a.ts' }, 'done', 'contents'));
  expect(nodes('View').some((node) => node.props.testID === 'tool-card')).toBe(false);
  expect(leafTexts()).not.toContain('contents');
  const label = ['Leer', 'src/a.ts', 'typescript', strings.itemStatus.done, strings.durationMs(1200)].join(' · ');
  press(label);
  expect(nodes('View').some((node) => node.props.testID === 'tool-card')).toBe(true);
  expect(leafTexts()).toContain('contents');
  // Every step row is a 44 dp touch target.
  expect(flat(nodes('Pressable').find((node) => node.props.accessibilityLabel === label)?.props.style({ pressed: false })).minHeight)
    .toBe(44);
});

test('a write shows its content well; a long output shows its tail until expanded', () => {
  render(tool('write', { path: 'notes.md', content: 'line one\nline two' }, 'done', 'Wrote'));
  press(['Escribir', 'notes.md', 'markdown', '2 añadidas, 0 quitadas', strings.itemStatus.done, strings.durationMs(1200)].join(' · '));
  expect(leafTexts()).toEqual(expect.arrayContaining(['+2', 'line one\nline two']));
  expect(leafTexts()).not.toContain('Wrote');

  const output = Array.from({ length: 10 }, (_, n) => `out ${n}`).join('\n');
  render({ kind: 'shell', command: 'npm test', output, status: 'done' });
  expect(leafTexts()).toEqual(expect.arrayContaining(['Terminal', 'bash', 'npm test', output.split('\n').slice(2).join('\n')]));
  press('Mostrar 2 líneas anteriores');
  expect(leafTexts()).toContain(output);
});

test('a live thought is open; notices are full-width severity cards', () => {
  render({ kind: 'assistant', blocks: [{ type: 'thinking', text: 'mulling' }], streaming: true });
  expect(leafTexts()).toEqual(expect.arrayContaining(['Pensando…', 'mulling']));
  render({ kind: 'notice', severity: 'warning', text: 'Careful' });
  const card = nodes('View').find((node) => node.props.testID === 'notice-card');
  expect(card?.props.accessibilityLabel).toBe(`${strings.severity.warning}: Careful`);
  expect(flat(card?.props.style).borderColor).toBe(alpha(colors.warn, 0.35));
  expect(flat(nodes('Text').find((node) => node.children.join('') === 'Careful')?.props.style).color).toBe(colors.warn);
});

test('a background job notice is one quiet line that opens onto the last 6 lines of its output', () => {
  const output = Array.from({ length: 10 }, (_, n) => `log ${n}`).join('\n');
  render({ kind: 'message', text: output, type: 'gentle-jobs.notice',
    details: { gentleJobs: { label: 'API backend :5092', status: 'exited', exitCode: 134 } } });
  expect(leafTexts()).toEqual(expect.arrayContaining(['API backend :5092', 'exit 134']));
  expect(leafTexts().some((text) => text.includes('log'))).toBe(false);
  const badge = nodes('Text').find((node) => node.children.join('') === 'exit 134');
  expect(flat(badge?.props.style).color).toBe(colors.danger);
  const label = 'API backend :5092 · exit 134';
  expect(flat(nodes('Pressable').find((node) => node.props.accessibilityLabel === label)?.props.style({ pressed: false })).minHeight)
    .toBe(44);

  press(label);
  const card = nodes('View').find((node) => node.props.testID === 'custom-card');
  expect(flat(card?.props.style).borderColor).toBe(alpha(colors.danger, 0.35));
  expect(leafTexts()).toContain(output.split('\n').slice(4).join('\n'));
  expect(leafTexts()).not.toContain(output);
  press('Mostrar 4 líneas anteriores');
  expect(leafTexts()).toContain(output);
});

test('a helper message opens onto its first lines; a message without a type keeps its Markdown card', () => {
  render({ kind: 'message', text: 'one\ntwo', type: 'gentle-agents.message', details: { gentleAgents: { agent: 'worker' } } });
  press('Mensaje de worker');
  expect(leafTexts()).toContain('one\ntwo');
  expect(flat(nodes('View').find((node) => node.props.testID === 'custom-card')?.props.style).borderColor).toBe(colors.border);

  render({ kind: 'message', text: 'plain **output**' });
  expect(nodes('View').some((node) => node.props.testID === 'custom-card')).toBe(false);
  expect(nodes('Pressable')).toHaveLength(0);
  expect(leafTexts()).toEqual(expect.arrayContaining(['output']));
});

test('a Markdown image shows its alt text placeholder; unknown kinds keep the placeholder', () => {
  render({ kind: 'message', text: '![a chart](chart.png)' });
  expect(nodes('View').find((node) => node.props.accessibilityRole === 'image')?.props.accessibilityLabel).toBe('Imagen: a chart');
  render({ kind: 'future_item' });
  expect(leafTexts()).toEqual([strings.unsupportedItem]);
});

test('a Markdown table lines its columns up and resizes them with the screen', () => {
  render({ kind: 'assistant', blocks: [{ type: 'text', text: '| A | B |\n|---|---|\n| short | a much longer cell than the other one |\n| x | y |' }] });
  const cells = () => nodes('Text').filter((node) => node.props.selectable && flat(node.props.style).width !== undefined);
  const widths = () => cells().map((node) => flat(node.props.style).width as number);
  const layout = (width: number) => act(() => {
    const table = nodes('View').find((node) => node.props.onLayout);
    table!.props.onLayout({ nativeEvent: { layout: { width, height: 100 } } });
  });
  layout(800);
  const unfolded = widths();
  expect(unfolded).toHaveLength(6);
  expect(unfolded[2]).toBe(unfolded[0]);
  expect(unfolded[4]).toBe(unfolded[0]);
  expect(unfolded[0] + unfolded[1]).toBeGreaterThan(790);
  layout(360);
  const folded = widths();
  expect(folded[0] + folded[1]).toBeLessThan(360);
  expect(folded[0] + folded[1]).toBeGreaterThan(350);
  expect(folded[3]).toBe(folded[1]);
});
