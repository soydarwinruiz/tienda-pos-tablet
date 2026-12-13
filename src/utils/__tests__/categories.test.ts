import { expect, it } from 'vitest';
import { categoryList, changeCategories, categoryName } from '../categories';

it('conserva las categorías antiguas y permite quitar las predeterminadas', () => {
  expect(categoryList(undefined, [{ category: 'Ropa' }])).toContain('Ropa');
  expect(categoryList([], [])).toEqual([]);
  expect(categoryList(['Ropa'], [])).toEqual(['Ropa']);
});

it('agrega y renombra sin duplicar nombres', () => {
  const { names } = changeCategories([], { type: 'add', name: '  Calzado ' }, false);
  expect(names).toEqual(['Calzado']);
  expect(categoryName('calzado', names)).toBe('Calzado');
  expect(changeCategories(names, { type: 'rename', from: 'Calzado', name: 'Zapatos' }, true))
    .toEqual({ names: ['Zapatos'], destination: 'Zapatos' });
  for (const name of ['calzado', ' ', 'Todas', 'Todos']) {
    expect(() => changeCategories(names, { type: 'add', name }, false)).toThrow();
  }
});

it('exige un destino válido solo cuando hay productos', () => {
  const names = ['Pan', 'Postres'];
  const change = { type: 'remove', from: 'Pan', destination: '' } as const;
  expect(() => changeCategories(names, change, true)).toThrow();
  expect(changeCategories(names, change, false).names).toEqual(['Postres']);
  expect(changeCategories(names, { ...change, destination: 'Postres' }, true))
    .toEqual({ names: ['Postres'], destination: 'Postres' });
});
