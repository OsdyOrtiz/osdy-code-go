// Pulso, the chosen Go reveal: design/go-rojo/03-pulso.html.
// Times are milliseconds after the amber underscore starts charging.
export const pulsoInk = { trace: '#74cbfd', violet: '#bb9af7' };
export const chargeMs = 120;
export const cursorGoneAt = chargeMs + 65;
export const pulseAt = 1180;
export const pulseStepMs = 84;
// The ~420 ms glitch: five abrupt holds of 84 ms each.
export const settleAt = pulseAt + 5 * pulseStepMs;

const traceDefs = [
  { kind: 'handoff', at: 120, ms: 90, x: 0, y: 0, d: 'M1070.97984 233.425 Q1106 233.425 1144 214' },
  { kind: 'contour', at: 210, ms: 390, x: 1068, y: 210, d: 'M76 4 C34 4 8 -20 8 -57 C8 -104 43 -142 93 -142 C117 -142 137 -135 147 -122 L123 -101 C116 -109 106 -114 92 -114 C63 -114 43 -90 43 -61 C43 -39 57 -25 80 -25 C91 -25 100 -27 108 -31 L113 -54 H83 L88 -80 H149 L136 -13 C118 -2 98 4 76 4 Z' },
  { kind: 'transfer', at: 600, ms: 80, x: 0, y: 0, d: 'M1144 214 Q1210 227 1276 213' },
  { kind: 'contour', at: 680, ms: 240, x: 1224, y: 210, d: 'M52 3 C24 3 5 -14 5 -40 C5 -73 29 -101 66 -101 C94 -101 113 -84 113 -57 C113 -24 88 3 52 3 Z' },
  { kind: 'transfer', at: 920, ms: 60, x: 0, y: 0, d: 'M1276 213 L1278 187' },
  { kind: 'contour', at: 980, ms: 155, x: 1224, y: 210, d: 'M54 -23 C71 -23 82 -38 82 -55 C82 -67 75 -75 64 -75 C47 -75 36 -60 36 -43 C36 -31 43 -23 54 -23 Z' },
] as const;

type Point = [number, number];

/** Polyline samples of the absolute M/L/H/Q/C/Z paths above, with the running length at each sample. */
function sample(d: string, dx: number, dy: number) {
  const tokens = d.match(/[A-Z]|-?\d*\.?\d+/g) ?? [];
  const points: Point[] = [];
  let i = 0;
  let command = '';
  const read = () => Number(tokens[i++]);
  const last = () => points[points.length - 1];
  const curve = (controls: Point[]) => {
    const start = last();
    for (let step = 1; step <= 12; step++) {
      const t = step / 12;
      // De Casteljau on the start point plus the controls.
      let row = [start, ...controls];
      while (row.length > 1) row = row.slice(1).map(([x, y], k) => [row[k][0] + (x - row[k][0]) * t, row[k][1] + (y - row[k][1]) * t]);
      points.push(row[0]);
    }
  };
  while (i < tokens.length) {
    if (/[A-Z]/.test(tokens[i])) command = tokens[i++];
    if (command === 'M' || command === 'L') points.push([read(), read()]);
    else if (command === 'H') points.push([read(), last()[1]]);
    else if (command === 'Q') curve([[read(), read()], [read(), read()]]);
    else if (command === 'C') curve([[read(), read()], [read(), read()], [read(), read()]]);
    else if (command === 'Z') { points.push(points[0]); command = ''; }
    else throw new Error(`Unsupported Pulso path command near ${tokens[i]}`);
  }
  const offset = points.map(([x, y]): Point => [x + dx, y + dy]);
  const lengths = offset.map(() => 0);
  for (let k = 1; k < offset.length; k++) {
    lengths[k] = lengths[k - 1] + Math.hypot(offset[k][0] - offset[k - 1][0], offset[k][1] - offset[k - 1][1]);
  }
  return { points: offset, lengths };
}

export const traces = traceDefs.map((trace) => {
  const { points, lengths } = sample(trace.d, trace.x, trace.y);
  return { ...trace, points, lengths, length: lengths[lengths.length - 1] };
});
export const drawEnd = traceDefs[traceDefs.length - 1].at + traceDefs[traceDefs.length - 1].ms;

/** The signal dot rides the tip of whichever trace is drawing: keyframes of time to x and y. */
export const signalTrack = traces.reduce((track, { at, ms, points, lengths, length }) => {
  points.forEach(([x, y], k) => {
    const time = at + ms * lengths[k] / length;
    if (track.time.length && time <= track.time[track.time.length - 1]) return;
    track.time.push(time);
    track.x.push(x);
    track.y.push(y);
  });
  return track;
}, { time: [] as number[], x: [] as number[], y: [] as number[] });

// Horizontal bands of Go, in lockup units, each thrown by an opposing offset then a rebound.
export const pulseSlices = [
  { y: 68, height: 42, ink: pulsoInk.trace, offset: -49, rebound: 42 },
  { y: 110, height: 48, ink: pulsoInk.violet, offset: 65, rebound: -51 },
  { y: 158, height: 56, ink: pulsoInk.trace, offset: -54, rebound: 37 },
];
export const pulseSliceX = 1068;
export const pulseSliceWidth = 280;
export const pulseShift = ({ offset, rebound }: { offset: number; rebound: number }, step: number) =>
  [offset, rebound, offset * .85, rebound * .63, offset * .48][step];
