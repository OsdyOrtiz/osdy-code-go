import type { ItemStatus } from '../../protocol';
import { chatCopy, type ToolTitle } from './copy';
import { lineDiff, splitLines, type DiffLine } from './diff';

export type ToolIcon = 'code' | 'file' | 'pen' | 'search' | 'folder' | 'list' | 'monitor' | 'users' | 'globe' | 'wrench';

/** What a tool step shows, after the desktop's `card_spec` and `card_texts` (session/view.rs). */
export type ToolCard = {
  icon: ToolIcon;
  title: string;
  subject: string;
  chip?: string;
  added?: number;
  removed?: number;
  /** The code well: a command or file body, or the edit's diff. */
  input?: { text: string } | { diff: DiffLine[] };
  /** Empty for a successful edit or write: its result is only a receipt. */
  output: string;
  /** A failed step starts open; every other step starts folded. */
  openByDefault: boolean;
};

type Args = Record<string, unknown>;

/** The desktop's `text::first_line`: the first line, cut to `max` characters, marked when more follows. */
export function firstLine(text: string, max: number) {
  const lines = splitLines(text);
  const line = lines[0] ?? '';
  const chars = Array.from(line);
  if (chars.length > max) return `${chars.slice(0, max).join('')}…`;
  return lines.length > 1 ? `${line} …` : line;
}

export function toolIcon(name: string): ToolIcon {
  if (['bash', 'bash_background', 'monitor', 'codemode'].includes(name)) return 'code';
  if (name === 'read') return 'file';
  if (name === 'edit' || name === 'write') return 'pen';
  if (name === 'grep' || name === 'find') return 'search';
  if (name === 'ls') return 'folder';
  if (name === 'todo') return 'list';
  if (name === 'screen') return 'monitor';
  if (name.startsWith('subagent')) return 'users';
  if (name.startsWith('web') || name.includes('fetch') || name.includes('browser') || name.includes('search')) return 'globe';
  return 'wrench';
}

const languages: Record<string, string> = {
  rs: 'rust', ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', py: 'python', md: 'markdown', mdx: 'markdown',
  json: 'json', jsonl: 'json', jsonc: 'json', toml: 'toml', yaml: 'yaml', yml: 'yaml',
  sh: 'bash', bash: 'bash', zsh: 'bash', fish: 'bash', go: 'go', swift: 'swift', kt: 'kotlin', kts: 'kotlin',
  java: 'java', rb: 'ruby', lua: 'lua', c: 'c', h: 'c', cc: 'c++', cpp: 'c++', cxx: 'c++', hpp: 'c++', cs: 'c#',
  css: 'css', scss: 'css', html: 'html', htm: 'html', sql: 'sql',
};

export function languageForPath(path: string): string | undefined {
  const file = path.split(/[/\\]/).at(-1) ?? path;
  const dot = file.lastIndexOf('.');
  return dot < 0 ? undefined : languages[file.slice(dot + 1).toLowerCase()];
}

/** The interpreter a shell command runs, for the card chip. */
export function commandLanguage(command: string) {
  const first = command.trim().split(/\s+/)[0] ?? '';
  const program = first.split('/').at(-1) ?? first;
  if (program.startsWith('python')) return 'python';
  if (['node', 'bun', 'deno'].includes(program)) return 'javascript';
  return program === 'ruby' ? 'ruby' : 'bash';
}

function parseArgs(text: string): Args | undefined {
  try {
    const data: unknown = JSON.parse(text);
    return data && typeof data === 'object' && !Array.isArray(data) ? data as Args : undefined;
  } catch {
    // Arguments cut at 16 KiB are not valid JSON.
    return undefined;
  }
}

const text = (args: Args, key: string) => {
  const value = args[key];
  return typeof value === 'string' && value.trim() ? value : undefined;
};

/** The edit's diff from its arguments: `oldText`/`newText`, or each of `edits`. */
function editDiff(args: Args): DiffLine[] | undefined {
  const edits = Array.isArray(args.edits) ? args.edits : [args];
  const pairs = edits.flatMap((edit: unknown) => {
    if (!edit || typeof edit !== 'object') return [];
    const { oldText, newText } = edit as Args;
    return typeof oldText === 'string' && typeof newText === 'string' ? [[oldText, newText] as const] : [];
  });
  return pairs.length ? pairs.flatMap(([before, after]) => lineDiff(before, after)) : undefined;
}

function summary(name: string, args: Args) {
  const arg = (key: string) => text(args, key) ?? '';
  const titles = chatCopy().tools;
  const known: Record<string, [ToolTitle, string]> = {
    bash: ['Bash', firstLine(arg('command'), 120)],
    edit: ['Edit', arg('path') || arg('file_path')],
    write: ['Write', arg('path') || arg('file_path')],
    read: ['Read', arg('path') || arg('file_path')],
    grep: ['Grep', arg('pattern')],
    find: ['Find', arg('pattern')],
    ls: ['List', arg('path')],
    todo: ['Todo', arg('action')],
  };
  const entry = known[name];
  if (entry) return { title: titles[entry[0]], subject: entry[1] };
  return { title: '', subject: '' };
}

/** The card data of a tool item; `name` is matched without case, like the phone's working word. */
export function toolCard(rawName: string, argsText: string, status: ItemStatus, output: string): ToolCard {
  const name = rawName.toLowerCase();
  const args = parseArgs(argsText);
  const openByDefault = status === 'failed';
  const fallbackTitle = (rawName.charAt(0).toUpperCase() + rawName.slice(1)).replace(/_/g, ' ');
  if (!args) return { icon: toolIcon(name), title: fallbackTitle, subject: firstLine(argsText, 120), output, openByDefault };

  const arg = (key: string) => text(args, key);
  const commandLike = ['bash', 'bash_background', 'monitor', 'codemode'].includes(name);
  let { title, subject } = summary(name, args);
  if (!title) {
    title = fallbackTitle;
    const key = ['path', 'command', 'query', 'url', 'pattern', 'prompt', 'task'].find((k) => typeof args[k] === 'string');
    subject = key ? firstLine(args[key] as string, 120) : '';
  }

  let input: ToolCard['input'];
  if (['bash', 'bash_background', 'monitor'].includes(name)) input = wrap(arg('command'));
  else if (name === 'codemode') input = wrap(arg('code') ?? arg('command'));
  else if (name === 'write') input = wrap(arg('content'));
  else if (name === 'edit') {
    const diff = editDiff(args);
    input = diff && { diff };
  }

  const path = arg('path') ?? arg('file_path') ?? '';
  let chip = ['bash', 'bash_background', 'monitor'].includes(name) ? commandLanguage(arg('command') ?? '') :
    name === 'codemode' ? arg('language') ?? 'code' :
    ['read', 'edit', 'write'].includes(name) ? languageForPath(path) :
    name.startsWith('subagent') ? arg('agent') : undefined;
  const description = arg('description');
  if (commandLike && description) title = firstLine(description, 80);
  if (commandLike && input && 'text' in input) subject = firstLine(input.text, 120);
  // A chip that only repeats the title is noise.
  if (chip?.toLowerCase() === title.toLowerCase()) chip = undefined;

  let added: number | undefined;
  let removed: number | undefined;
  if (input && 'diff' in input) {
    added = input.diff.filter((line) => line.sign === '+').length;
    removed = input.diff.filter((line) => line.sign === '-').length;
  } else if (name === 'write' && typeof args.content === 'string') {
    added = splitLines(args.content).length;
  }
  const receipt = (name === 'edit' || name === 'write') && input && status !== 'failed';
  return { icon: toolIcon(name), title, subject, chip, added, removed, input, output: receipt ? '' : output, openByDefault };
}

const wrap = (value: string | undefined) => value === undefined ? undefined : { text: value };
