export type DiffLine = { sign: '+' | '-' | ' '; text: string };

/** Lines the way Rust's `str::lines` reads them: no final empty line, `\r\n` as one break. */
export function splitLines(text: string): string[] {
  const lines = text.split('\n').map((line) => line.endsWith('\r') ? line.slice(0, -1) : line);
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

// Past this many cells the comparison costs too much on a phone: the edit shows as a whole replacement.
const MAX_CELLS = 1_000_000;

/** A line diff of `before` → `after` (longest common subsequence), removed lines before added ones. */
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = splitLines(before);
  const b = splitLines(after);
  if (a.length * b.length > MAX_CELLS) {
    return [...a.map((text) => ({ sign: '-' as const, text })), ...b.map((text) => ({ sign: '+' as const, text }))];
  }
  // common[i][j]: the longest common subsequence of a[i..] and b[j..].
  const width = b.length + 1;
  const common = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i * width + j] = a[i] === b[j] ? common[(i + 1) * width + j + 1] + 1 :
        Math.max(common[(i + 1) * width + j], common[i * width + j + 1]);
    }
  }
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      lines.push({ sign: ' ', text: a[i] });
      i++;
      j++;
    } else if (common[(i + 1) * width + j] >= common[i * width + j + 1]) {
      lines.push({ sign: '-', text: a[i++] });
    } else {
      lines.push({ sign: '+', text: b[j++] });
    }
  }
  while (i < a.length) lines.push({ sign: '-', text: a[i++] });
  while (j < b.length) lines.push({ sign: '+', text: b[j++] });
  return lines;
}

/** The first (`head`) or last (`tail`) `max` lines of `text`, like the desktop's code wells, and how many were hidden. */
export function clipLines(text: string, max: number, from: 'head' | 'tail') {
  const lines = splitLines(text.trimEnd());
  const hidden = Math.max(0, lines.length - max);
  const shown = hidden === 0 ? lines : from === 'head' ? lines.slice(0, max) : lines.slice(hidden);
  return { shown: shown.join('\n'), hidden };
}
