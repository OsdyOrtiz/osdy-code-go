// The Mapache from the desktop's Mapache Neon Tokyo scene (osdy-code-desktop themes/examples/mapache-neon-tokyo.json,
// MAPACHE.back: BACK_HEAD over the bomber's back with TAIL_CURL), seen from behind and reduced to its outline: ears,
// round head, shoulders, the seat and the bushy tail curling up on its right.
const BACK = [
  '.....##.................##......',
  '....####...............####.....',
  '....#####.............#####.....',
  '...#######.....###...######.....',
  '...########################.....',
  '...########################.....',
  '...########################.....',
  '...########################.....',
  '....######################......',
  '....######################......',
  '....#######################.....',
  '...########################.....',
  '...########################.....',
  '...########################.....',
  '..##########################....',
  '.############################...',
  '..##########################....',
  '#############################...',
  '.###########################....',
  '..##########################....',
  '...########################.....',
  '....######################......',
  '......##################........',
  '........##############..........',
  '.......################.........',
  '......##################........',
  '.....####################.......',
  '....######################..#...',
  '...###########################..',
  '..#############################.',
  '..#############################.',
  '..#############################.',
  '...#############################',
  '....###########################.',
  '.....##########################.',
  '......#########################.',
  '.......########################.',
  '......#########################.',
  '.....##########################.',
  '....##########################..',
  '....#########################...',
  '....#######################.....',
  '....#######....###########......',
  '.....#####.....##########.......',
];

const run = (x: number, y: number, length: number) => `M${x} ${y}h${length}v1h${-length}z`;

/**
 * The silhouette resampled to `rows` grid rows (nearest cell, same proportions), as SVG paths in grid units: `body`
 * fills every cell; `rim` marks the cells lit from the top and left, toward the city.
 */
export function raccoon(rows: number) {
  const width = Math.round((BACK[0].length * rows) / BACK.length);
  const cells = Array.from({ length: rows }, (_, y) => Array.from({ length: width }, (_, x) =>
    BACK[Math.floor(((y + 0.5) * BACK.length) / rows)][Math.floor(((x + 0.5) * BACK[0].length) / width)] === '#'));
  const filled = (x: number, y: number) => cells[y]?.[x] ?? false;
  let body = '';
  let rim = '';
  cells.forEach((row, y) => {
    for (let x = 0; x < width; x++) {
      if (!row[x]) continue;
      let end = x;
      while (filled(end + 1, y)) end++;
      body += run(x, y, end - x + 1);
      for (let k = x; k <= end; k++) if (!filled(k, y - 1) || !filled(k - 1, y)) rim += run(k, y, 1);
      x = end;
    }
  });
  return { width, height: rows, body, rim };
}
