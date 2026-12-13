import { describe, expect, it } from 'vitest';
import { fitsFieldPair, salesLayout } from '../layout';

describe('Distribución del punto de venta', () => {
  it.each([
    [280, 1, false, 1],
    [320, 1, false, 2],
    [360, 1.4, false, 1],
    [600, 1, false, 3],
    [720, 1, false, 4],
    [768, 1, true, 2],
    [834, 1, true, 2],
    [1090, 1, true, 4],
    [768, 1.3, false, 3],
  ] as const)('ancho %i, escala %f', (width, scale, split, columns) => {
    expect(salesLayout(width, scale)).toMatchObject({ split, columns });
  });
});

describe('Campos del formulario de producto', () => {
  it.each([
    [0, 1, false],
    [284, 1, false],
    [360, 0.85, false],
    [413, 1, false],
    [414, 1, true],
    [500, 1.3, false],
    [616, 1.5, true],
    [616, 2, false],
  ] as const)('ancho interior %i, escala %f', (width, scale, expected) => {
    expect(fitsFieldPair(width, scale)).toBe(expected);
  });
});
