import type { Item } from '../../../protocol';
import { colors } from '../../../ui/theme';
import { answerStreaming, assistantParts } from '../assistant';
import { clipLines, lineDiff } from '../diff';
import { parseInline, parseMarkdown } from '../markdownSyntax';
import { noticeLook } from '../notice';
import { toolCard } from '../tools';

const args = (value: object) => JSON.stringify(value, null, 2);
const card = (name: string, value: object | string, status: 'running' | 'done' | 'failed' = 'done', output = 'ok') =>
  toolCard(name, typeof value === 'string' ? value : args(value), status, output);

describe('tool summaries follow the desktop (tools::summarize_in, card_spec)', () => {
  test('bash shows the command, its interpreter chip and the command well', () => {
    expect(card('bash', { command: 'cargo test\n--all' })).toMatchObject({
      icon: 'code', title: 'Bash', subject: 'cargo test …', chip: undefined, input: { text: 'cargo test\n--all' },
      output: 'ok', openByDefault: false,
    });
    expect(card('bash', { command: 'python run.py', description: 'Run the script' }))
      .toMatchObject({ title: 'Run the script', subject: 'python run.py', chip: 'python' });
    expect(card('bash', { command: 'x'.repeat(130) }).subject).toBe(`${'x'.repeat(120)}…`);
  });

  test('file tools show their path and language', () => {
    expect(card('read', { path: 'src/a.ts' })).toMatchObject({ icon: 'file', title: 'Leer', subject: 'src/a.ts', chip: 'typescript' });
    // Tool names in other casings and `file_path` keep showing the path.
    expect(card('Read', { file_path: 'src/a.ts' })).toMatchObject({ title: 'Leer', subject: 'src/a.ts' });
    expect(card('grep', { pattern: 'TODO' })).toMatchObject({ icon: 'search', title: 'Grep', subject: 'TODO' });
    expect(card('find', { pattern: '*.rs' })).toMatchObject({ icon: 'search', title: 'Buscar', subject: '*.rs' });
    expect(card('ls', { path: 'src' })).toMatchObject({ icon: 'folder', title: 'Lista', subject: 'src' });
  });

  test('edit computes the diff from its arguments with +/- counts and hides the receipt', () => {
    const edit = card('edit', { path: 'src/main.rs', oldText: 'a\nb\nc', newText: 'a\nB\nc\nd' });
    expect(edit).toMatchObject({ icon: 'pen', title: 'Editar', subject: 'src/main.rs', chip: 'rust', added: 2, removed: 1, output: '' });
    expect(edit.input).toEqual({ diff: [
      { sign: ' ', text: 'a' }, { sign: '-', text: 'b' }, { sign: '+', text: 'B' }, { sign: ' ', text: 'c' }, { sign: '+', text: 'd' },
    ] });
    const many = card('edit', { path: 'a.py', edits: [{ oldText: 'x', newText: 'y' }, { oldText: 'p\nq', newText: 'p' }] });
    expect(many).toMatchObject({ added: 1, removed: 2, chip: 'python' });
    expect(many.input).toEqual({ diff: [{ sign: '-', text: 'x' }, { sign: '+', text: 'y' }, { sign: ' ', text: 'p' }, { sign: '-', text: 'q' }] });
    // A failed edit opens and keeps its error.
    expect(card('edit', { path: 'a', oldText: 'a', newText: 'b' }, 'failed', 'no match'))
      .toMatchObject({ output: 'no match', openByDefault: true });
  });

  test('write shows its content with the line count', () => {
    expect(card('write', { path: 'notes.md', content: 'x\ny\n' })).toMatchObject({
      icon: 'pen', title: 'Escribir', subject: 'notes.md', chip: 'markdown', added: 2, removed: undefined,
      input: { text: 'x\ny\n' }, output: '',
    });
  });

  test('other tools use a known argument; unreadable arguments fall back to their text', () => {
    expect(card('web_search', { query: 'gpui' })).toMatchObject({ icon: 'globe', title: 'Web search', subject: 'gpui', input: undefined });
    expect(card('subagent_run', { agent: 'explorer', task: 'map it' }))
      .toMatchObject({ icon: 'users', title: 'Subagent run', subject: 'map it', chip: 'explorer' });
    expect(card('mystery', '{"path": "src/a', 'running')).toMatchObject({ icon: 'wrench', title: 'Mystery', subject: '{"path": "src/a' });
  });
});

test('line diffs mark removed and added lines', () => {
  expect(lineDiff('', 'a\nb')).toEqual([{ sign: '+', text: 'a' }, { sign: '+', text: 'b' }]);
  expect(lineDiff('a\r\nb', 'a\nb')).toEqual([{ sign: ' ', text: 'a' }, { sign: ' ', text: 'b' }]);
  expect(lineDiff('a\nb\nc', 'c')).toEqual([{ sign: '-', text: 'a' }, { sign: '-', text: 'b' }, { sign: ' ', text: 'c' }]);
});

test('wells clip a command from its head and an output from its tail', () => {
  const text = 'a\nb\nc\nd\n';
  expect(clipLines(text, 2, 'head')).toEqual({ shown: 'a\nb', hidden: 2 });
  expect(clipLines(text, 2, 'tail')).toEqual({ shown: 'c\nd', hidden: 2 });
  expect(clipLines(text, 9, 'tail')).toEqual({ shown: 'a\nb\nc\nd', hidden: 0 });
});

describe('streaming answers', () => {
  const assistant = (blocks: { type: 'text' | 'thinking'; text: string }[], streaming: boolean): Extract<Item, { kind: 'assistant' }> =>
    ({ kind: 'assistant', blocks, streaming });

  test('the answer text waits for the end; the newest thought is live', () => {
    const blocks = [{ type: 'thinking', text: 'hmm' }, { type: 'text', text: 'Partial' }] as const;
    expect(assistantParts(assistant([...blocks], true))).toEqual([{ kind: 'thinking', text: 'hmm', live: false, index: 0 }]);
    expect(assistantParts(assistant([blocks[0]], true))).toEqual([{ kind: 'thinking', text: 'hmm', live: true, index: 0 }]);
    expect(assistantParts(assistant([...blocks, { type: 'thinking', text: ' ' }], false))).toEqual([
      { kind: 'thinking', text: 'hmm', live: false, index: 0 }, { kind: 'answer', text: 'Partial', index: 1 },
    ]);
  });

  test('the working indicator shows while the newest answer streams', () => {
    expect(answerStreaming(undefined)).toBe(false);
    expect(answerStreaming([assistant([{ type: 'text', text: 'x' }], true)])).toBe(true);
    expect(answerStreaming([assistant([{ type: 'text', text: 'x' }], false)])).toBe(false);
    expect(answerStreaming([assistant([], true), { kind: 'user', text: 'hi' }])).toBe(false);
  });
});

test('notice severities map to the desktop icon and color roles', () => {
  expect(noticeLook('info')).toEqual({ icon: 'info', color: colors.muted, text: colors.muted, border: colors.border });
  expect(noticeLook('warning')).toMatchObject({ icon: 'alert', color: colors.warn, text: colors.warn });
  expect(noticeLook('error')).toMatchObject({ icon: 'x-circle', color: colors.danger, text: colors.danger });
  expect(noticeLook('error').border).toBe('rgba(224, 108, 117, 0.35)');
});

describe('Markdown', () => {
  test('blocks: headings, paragraphs, fences, lists, quotes, rules and tables', () => {
    const blocks = parseMarkdown([
      '# Title', '', 'One line', 'two lines', '', '```ts', 'const a = 1;', '', '```', '',
      '- first', '  - nested', '- second', '', '3. three', '4. four', '', '> quoted', '', '---',
      '', '| a | b |', '| --- | :-: |', '| 1 | `2` |', 'Setext', '===',
    ].join('\n'));
    expect(blocks).toEqual([
      { type: 'heading', level: 1, content: [{ type: 'text', text: 'Title' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'One line two lines' }] },
      { type: 'code', lang: 'ts', code: 'const a = 1;\n' },
      { type: 'list', ordered: false, start: 1, items: [
        [{ type: 'paragraph', content: [{ type: 'text', text: 'first' }] },
          { type: 'list', ordered: false, start: 1, items: [[{ type: 'paragraph', content: [{ type: 'text', text: 'nested' }] }]] }],
        [{ type: 'paragraph', content: [{ type: 'text', text: 'second' }] }],
      ] },
      { type: 'list', ordered: true, start: 3, items: [
        [{ type: 'paragraph', content: [{ type: 'text', text: 'three' }] }],
        [{ type: 'paragraph', content: [{ type: 'text', text: 'four' }] }],
      ] },
      { type: 'quote', children: [{ type: 'paragraph', content: [{ type: 'text', text: 'quoted' }] }] },
      { type: 'rule' },
      { type: 'table', header: [[{ type: 'text', text: 'a' }], [{ type: 'text', text: 'b' }]],
        rows: [[[{ type: 'text', text: '1' }], [{ type: 'code', text: '2' }]]] },
      { type: 'heading', level: 1, content: [{ type: 'text', text: 'Setext' }] },
    ]);
  });

  test('an unclosed fence runs to the end', () => {
    expect(parseMarkdown('~~~\nlet x')).toEqual([{ type: 'code', lang: '', code: 'let x' }]);
  });

  test('inline: code, emphasis, links, images and escapes', () => {
    expect(parseInline('Use `a*b*`, **bold _it_**, ~~old~~ and \\*stars\\*.')).toEqual([
      { type: 'text', text: 'Use ' }, { type: 'code', text: 'a*b*' }, { type: 'text', text: ', ' },
      { type: 'strong', children: [{ type: 'text', text: 'bold ' }, { type: 'em', children: [{ type: 'text', text: 'it' }] }] },
      { type: 'text', text: ', ' }, { type: 'del', children: [{ type: 'text', text: 'old' }] },
      { type: 'text', text: ' and *stars*.' },
    ]);
    expect(parseInline('See [the docs](https://x.dev "t") or https://a.io/b. ![logo](img.png)')).toEqual([
      { type: 'text', text: 'See ' },
      { type: 'link', href: 'https://x.dev', children: [{ type: 'text', text: 'the docs' }] },
      { type: 'text', text: ' or ' },
      { type: 'link', href: 'https://a.io/b', children: [{ type: 'text', text: 'https://a.io/b' }] },
      { type: 'text', text: '. ' }, { type: 'image', src: 'img.png', alt: 'logo' },
    ]);
    // Intraword underscores and unmatched markers stay literal.
    expect(parseInline('snake_case_name and 2 * 3')).toEqual([{ type: 'text', text: 'snake_case_name and 2 * 3' }]);
  });
});
