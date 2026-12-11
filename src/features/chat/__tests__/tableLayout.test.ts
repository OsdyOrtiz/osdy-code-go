import { MIN_COLUMN, tableWidths } from '../tableLayout';

const columns = [
  ['Prueba', 'La página se conecta con la app', 'Un mensaje de la página llega al agente'],
  ['Resultado', 'HANDSHAKE=yes', 'la tarjeta se detuvo y mostró "La página salió de su documento y se detuvo." con Reintentar'],
];
const sum = (widths: number[]) => widths.reduce((a, b) => a + b, 0);

test('a table that fits fills the width it is given', () => {
  const widths = tableWidths([['Name', 'a'], ['Value', 'b']], 700, 14);
  expect(sum(widths)).toBeLessThanOrEqual(700);
  expect(sum(widths)).toBeGreaterThan(700 - widths.length);
});

test('a table wider than the screen shrinks to it, the longest column the most', () => {
  const unfolded = tableWidths(columns, 800, 14);
  const folded = tableWidths(columns, 360, 14);
  expect(sum(folded)).toBeLessThanOrEqual(360);
  expect(sum(folded)).toBeGreaterThan(360 - columns.length);
  expect(folded.every((width) => width >= MIN_COLUMN)).toBe(true);
  expect(unfolded[1] - folded[1]).toBeGreaterThan(unfolded[0] - folded[0]);
});

test('a table whose columns cannot fit keeps them at the minimum and scrolls', () => {
  const many = Array.from({ length: 6 }, () => ['some long cell text here']);
  expect(tableWidths(many, 360, 14)).toEqual(Array(6).fill(MIN_COLUMN));
});
