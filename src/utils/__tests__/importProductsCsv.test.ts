import { describe, expect, it } from 'vitest';
import { importProductsCsv, readCsvRows } from '../importProductsCsv';

describe('importación CSV', () => {
  it('acepta comas y saltos de línea dentro de comillas', () => {
    const rows = readCsvRows('Nombre,Stock\r\n"Arroz, blanco",3\r\n"Harina\nde trigo",1');
    expect(rows).toEqual([['Nombre','Stock'], ['Arroz, blanco','3'], ['Harina\nde trigo','1']]);
  });

  it('importa productos y cantidades decimales', () => {
    const csv = 'Nombre,Precio_Venta,Stock,Codigo_Barras,Unidad\nArroz,4800,1.25,123,kg';
    expect(importProductsCsv(csv)[0]).toMatchObject({
      name: 'Arroz', salePrice: 4800, stock: 1.25, barcode: '123', unit: 'kg',
    });
  });

  it('rechaza columnas obligatorias ausentes o precios negativos', () => {
    expect(() => importProductsCsv('Nombre,Stock\nArroz,1')).toThrow('Precio_Venta');
    expect(() => importProductsCsv('Nombre,Precio_Venta,Stock\nArroz,-3,1')).toThrow();
  });
});
