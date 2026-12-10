import { View } from 'react-native';

type Rect = readonly [x: number, y: number, width: number, height: number, color: string];

// Merge horizontal runs once, so solid areas don't need a View per art pixel.
function sprite(rows: readonly string[], ink: Record<string, string>, centered = false) {
  const width = Math.max(...rows.map((row) => row.length));
  const rects: Rect[] = [];
  rows.forEach((row, y) => {
    const inset = centered ? Math.floor((width - row.length) / 2) : 0;
    for (let x = 0; x < row.length;) {
      let end = x + 1;
      while (row[end] === row[x]) end++;
      if (row[x] !== '.') rects.push([inset + x, y, end - x, 1, ink[row[x]]]);
      x = end;
    }
  });
  return { width, height: rows.length, rects };
}

export function Pixels({ art, pixel, x = 0, y = 0 }: {
  art: ReturnType<typeof sprite>; pixel: number; x?: number; y?: number;
}) {
  return <View style={{ position: 'absolute', left: x, top: y, width: art.width * pixel, height: art.height * pixel }}>
    {art.rects.map(([left, top, width, height, backgroundColor], index) => (
      <View key={index} style={{ position: 'absolute', left: left * pixel, top: top * pixel,
        width: width * pixel, height: height * pixel, backgroundColor }} />
    ))}
  </View>;
}

export const cloud = sprite([
  '.................hhhhhh', '..............vvvvvvvvvvvv', '......hhh....vvvvvvvvvvvvvvvv',
  '....vvvvvvvvvvvvvvvvvvvvvvvvvvvvv', '..mmmmmmvvvvvvvvvvvvvvvvvvvvvvvmm',
  'mmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm', '......ddddddddddddddddddddd',
], { h: '#c280b7', v: '#a984df', m: '#8150b1', d: '#633e8f' });

export const moon = sprite([
  'hhhhhh', 'hhpppppppp', 'hppppcppppps', 'ppppccppppppss', 'ppppppppppppps', 'pppppppccpppss',
  'ppppppcccppsss', 'pppcppppppssss', 'pppppppppsss', 'pppppsssss', 'ssssss',
], { h: '#dc946e', p: '#b66d69', s: '#995a70', c: '#9d6a80' }, true);

// Vermilion aerial, amber observation decks, open braces and a flared base.
export const tower = sprite([
  'p', 'p', 'r', 'r', 'p', 'p', 'rrr', 'ooo', 'ooo', 'ppp', 'yyyyy', 'rrrrr',
  'o.o', 'o.o', 'oro', 'rrr', 'o.r.o', 'oo.oo', 'r.r.r', 'ooooo',
  'rr...rr', 'r.r.r.r', 'o..r..o', 'r.r.r.r', 'rr...rr', 'ooooooooo', 'yyyyyyyyy', 'rryyyyyrr',
  'rr.....rr', 'or.r.r.ro', 'rr..o..rr', 'rr.r.r.rr', 'oo.r...r.oo', 'orr.....rro', 'ooooooooooo',
  'rr...r.r...rr', 'rr..r...r..rr', 'rr.r.....r.rr', 'oorrr.....rrroo', 'rrr.........rrr',
], { p: '#d68f70', r: '#bf544c', o: '#dd815d', y: '#e0af68' }, true);

export const petal = sprite(['..rh', '.rrh', 'drr.'], { r: '#f7768e', h: '#ff9ecf', d: '#a34071' });
export const meteor = sprite(['......ss', '....ssb.', '..ssb...', 'sbb.....'], { s: '#7364a5', b: '#c0caf5' });

const car = ['bbbbbbbbbbbbbbbbbb', 'cccccccccccccccccc', 'cwwcwwcwwcwwcwwccc',
  'cwwcwwcwwcwwcwwccc', 'cccccccccccccccccc', 'nnnnnnnnnnnnnnnnnn', 'cccccccccccccccccc'];
export const train = sprite(car.map((row) => `${row}.${row}.${row}`), {
  b: '#514879', c: '#2a2552', w: '#aeb7e4', n: '#69a9b2',
});
