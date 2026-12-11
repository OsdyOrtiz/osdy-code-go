/** The narrowest a Markdown table column gets before the table scrolls sideways. */
export const MIN_COLUMN = 96;
/** A cell's horizontal padding (spacing.md on both sides). */
const PADDING = 16;

/**
 * One width per column, so every row lines up: each column's widest text sets its share, and the shares are scaled
 * to the `available` width. Columns never go below MIN_COLUMN; when that is still too wide, the table scrolls.
 */
export function tableWidths(columns: readonly (readonly string[])[], available: number, fontSize: number): number[] {
  const natural = columns.map((cells) =>
    Math.max(MIN_COLUMN, Math.max(0, ...cells.map((cell) => cell.length)) * fontSize * 0.55 + PADDING));
  if (available <= 0) return natural.map((width) => Math.round(Math.min(width, 240)));
  if (MIN_COLUMN * columns.length >= available) return natural.map(() => MIN_COLUMN);
  // Scale the shares to the width; a column scaled below the minimum keeps it and the rest share what is left.
  const fixed = new Set<number>();
  for (;;) {
    const room = available - fixed.size * MIN_COLUMN;
    const total = natural.reduce((sum, width, i) => (fixed.has(i) ? sum : sum + width), 0);
    const scaled = natural.map((width, i) => (fixed.has(i) ? MIN_COLUMN : (width * room) / total));
    const under = scaled.findIndex((width, i) => !fixed.has(i) && width < MIN_COLUMN);
    if (under < 0) return scaled.map(Math.floor);
    fixed.add(under);
  }
}
