/** A small CommonMark/GFM subset for agent answers: what the desktop's transcript shows, parsed once per text. */
export type Inline =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'strong' | 'em' | 'del'; children: Inline[] }
  | { type: 'link'; href: string; children: Inline[] }
  | { type: 'image'; src: string; alt: string };

export type Block =
  | { type: 'heading'; level: number; content: Inline[] }
  | { type: 'paragraph'; content: Inline[] }
  | { type: 'code'; lang: string; code: string }
  | { type: 'list'; ordered: boolean; start: number; items: Block[][] }
  | { type: 'quote'; children: Block[] }
  | { type: 'rule' }
  | { type: 'table'; header: Inline[][]; rows: Inline[][][] };

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/;
const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^ {0,3}>\s?/;
const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])(\s+|$)/;
const DELIMITER_ROW = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

const indentOf = (line: string) => line.length - line.trimStart().length;
const blank = (line: string) => !line.trim();
const startsBlock = (line: string) =>
  FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || ITEM.test(line);

export function parseMarkdown(source: string): Block[] {
  return parseLines(source.replace(/\r\n?/g, '\n').split('\n'));
}

function parseLines(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (blank(line)) {
      i++;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const [, marker, lang] = fence;
      const body: string[] = [];
      i++;
      while (i < lines.length && !new RegExp(`^ {0,3}${marker[0] === '`' ? '`' : '~'}{${marker.length},}\\s*$`).test(lines[i])) {
        body.push(lines[i++]);
      }
      i++;
      blocks.push({ type: 'code', lang, code: body.join('\n') });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, content: parseInline(heading[2] ?? '') });
      i++;
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ type: 'rule' });
      i++;
      continue;
    }
    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && !blank(lines[i]) && (QUOTE.test(lines[i]) || !startsBlock(lines[i]))) {
        body.push(lines[i++].replace(QUOTE, ''));
      }
      blocks.push({ type: 'quote', children: parseLines(body) });
      continue;
    }
    if (ITEM.test(line)) {
      i = parseList(lines, i, blocks);
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && DELIMITER_ROW.test(lines[i + 1]) && lines[i + 1].includes('-')) {
      const header = cells(line);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && !blank(lines[i]) && lines[i].includes('|')) rows.push(cells(lines[i++]));
      blocks.push({ type: 'table', header, rows });
      continue;
    }
    const paragraph: string[] = [];
    let level = 0;
    while (i < lines.length && !blank(lines[i])) {
      const setext = /^ {0,3}(=+|-+)\s*$/.exec(lines[i]);
      if (setext && paragraph.length) {
        level = setext[1][0] === '=' ? 1 : 2;
        i++;
        break;
      }
      if (paragraph.length && startsBlock(lines[i])) break;
      paragraph.push(lines[i++]);
    }
    const content = parseInline(paragraph.map((part) => part.trim()).join('\n'));
    blocks.push(level ? { type: 'heading', level, content } : { type: 'paragraph', content });
  }
  return blocks;
}

/** One list from line `start`; returns the index after it. */
function parseList(lines: string[], start: number, blocks: Block[]) {
  const first = ITEM.exec(lines[start])!;
  const ordered = /\d/.test(first[2]);
  const kind = (marker: string) => ordered ? /\d/.test(marker) && marker.at(-1) === first[2].at(-1) : marker === first[2];
  const items: string[][] = [];
  let i = start;
  let content = 0;
  while (i < lines.length) {
    const line = lines[i];
    const item = ITEM.exec(line);
    if (item && (items.length === 0 || indentOf(line) < content)) {
      if (!kind(item[2])) break;
      content = item[1].length + item[2].length + Math.max(1, Math.min(4, item[3].length));
      items.push([line.slice(Math.min(line.length, content))]);
      i++;
      continue;
    }
    if (blank(line)) {
      // A blank line continues the list only when indented content or another item follows.
      const next = lines.slice(i + 1).find((candidate) => !blank(candidate));
      if (next === undefined || (indentOf(next) < content && !(ITEM.exec(next) && kind(ITEM.exec(next)![2])))) break;
      items[items.length - 1].push('');
      i++;
      continue;
    }
    if (indentOf(line) >= content) items[items.length - 1].push(line.slice(content));
    else if (startsBlock(line)) break;
    // A lazy continuation of the item's paragraph.
    else items[items.length - 1].push(line.trim());
    i++;
  }
  blocks.push({ type: 'list', ordered, start: ordered ? parseInt(first[2], 10) : 1, items: items.map(parseLines) });
  return i;
}

function cells(row: string): Inline[][] {
  let text = row.trim();
  if (text.startsWith('|')) text = text.slice(1);
  if (text.endsWith('|') && !text.endsWith('\\|')) text = text.slice(0, -1);
  // Split on pipes that are not escaped.
  return text.replace(/\\\|/g, '\u0000').split('|').map((cell) => parseInline(cell.trim().replace(/\u0000/g, '|')));
}

const PUNCTUATION = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/;
const URL = /^https?:\/\/[^\s<]*[^\s<.,:;"')\]!?]/;
const word = (char: string | undefined) => !!char && /[A-Za-z0-9\u00C0-\u024F]/.test(char);

export function parseInline(source: string): Inline[] {
  const out: Inline[] = [];
  let text = '';
  const push = (node: Inline) => {
    if (text) out.push({ type: 'text', text });
    text = '';
    out.push(node);
  };
  let i = 0;
  while (i < source.length) {
    const char = source[i];
    const rest = source.slice(i);
    if (char === '\\' && PUNCTUATION.test(source[i + 1] ?? '')) {
      text += source[i + 1];
      i += 2;
      continue;
    }
    if (char === '\n') {
      // A soft break reads as a space.
      text = text.replace(/ +$/, '') + ' ';
      i++;
      continue;
    }
    if (char === '`') {
      const run = /^`+/.exec(rest)![0];
      const end = source.indexOf(run, i + run.length);
      if (end > 0) {
        let code = source.slice(i + run.length, end).replace(/\n/g, ' ');
        if (code.length > 2 && code.startsWith(' ') && code.endsWith(' ')) code = code.slice(1, -1);
        push({ type: 'code', text: code });
        i = end + run.length;
        continue;
      }
      text += run;
      i += run.length;
      continue;
    }
    const link = char === '!' || char === '[' ? linkAt(source, i) : undefined;
    if (link) {
      push(link.node);
      i = link.end;
      continue;
    }
    const autolink = char === '<' ? /^<(https?:\/\/[^\s>]+)>/.exec(rest) : char === 'h' && !word(source[i - 1]) ? URL.exec(rest) : null;
    if (autolink) {
      const href = autolink[1] ?? autolink[0];
      push({ type: 'link', href, children: [{ type: 'text', text: href }] });
      i += autolink[0].length;
      continue;
    }
    const emphasis = char === '*' || char === '_' || char === '~' ? emphasisAt(source, i) : undefined;
    if (emphasis) {
      push(emphasis.node);
      i = emphasis.end;
      continue;
    }
    text += char;
    i++;
  }
  if (text) out.push({ type: 'text', text });
  return out;
}

function linkAt(source: string, at: number): { node: Inline; end: number } | undefined {
  const image = source[at] === '!';
  const open = image ? at + 1 : at;
  if (source[open] !== '[') return undefined;
  let depth = 0;
  let close = -1;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '\\') i++;
    else if (source[i] === '[') depth++;
    else if (source[i] === ']' && --depth === 0) {
      close = i;
      break;
    }
  }
  if (close < 0 || source[close + 1] !== '(') return undefined;
  const target = /^\(\s*(<[^>]*>|[^\s)]*)(?:\s+("[^"]*"|'[^']*'))?\s*\)/.exec(source.slice(close + 1));
  if (!target) return undefined;
  const href = target[1].replace(/^<|>$/g, '');
  const label = source.slice(open + 1, close);
  const end = close + 1 + target[0].length;
  return image ? { node: { type: 'image', src: href, alt: label }, end } :
    { node: { type: 'link', href, children: parseInline(label) }, end };
}

function emphasisAt(source: string, at: number): { node: Inline; end: number } | undefined {
  const char = source[at];
  const double = source[at + 1] === char;
  if (char === '~' && !double) return undefined;
  const marker = double ? char + char : char;
  const after = source[at + marker.length];
  if (!after || /\s/.test(after)) return undefined;
  // Underscores inside a word (snake_case) are text.
  if (char === '_' && word(source[at - 1])) return undefined;
  let search = at + marker.length;
  while (search < source.length) {
    const end = source.indexOf(marker, search);
    if (end < 0) return undefined;
    const valid = end > at + marker.length && !/\s/.test(source[end - 1]) &&
      (double || source[end + 1] !== char) && !(char === '_' && word(source[end + marker.length]));
    if (valid) {
      const type = char === '~' ? 'del' : double ? 'strong' : 'em';
      return { node: { type, children: parseInline(source.slice(at + marker.length, end)) }, end: end + marker.length };
    }
    search = end + (source[end + 1] === char ? 2 : 1);
  }
  return undefined;
}
