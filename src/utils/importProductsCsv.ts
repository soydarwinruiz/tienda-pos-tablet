import { ProductInput } from '../types/pos';

// Compatible con el CSV exportado por TiendaPOS. Los campos entre comillas pueden incluir comas y saltos de línea.
export function readCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"') {
      if (quoted && input[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      row.push(value.trim()); value = '';
    } else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      row.push(value.trim()); value = '';
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else {
      value += ch;
    }
  }
  if (quoted) throw new Error('CSV inválido: comillas sin cerrar.');
  row.push(value.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

export function importProductsCsv(text: string): ProductInput[] {
  const rows = readCsvRows(text);
  if (rows.length < 2) throw new Error('El CSV no contiene productos.');
  const headers = rows[0].map(x => x.toLowerCase());
  const field = (row: string[], label: string) => row[headers.indexOf(label.toLowerCase())]?.trim() ?? '';
  for (const required of ['Nombre', 'Precio_Venta', 'Stock']) {
    if (!headers.includes(required.toLowerCase())) throw new Error('Falta la columna ' + required);
  }
  const numeric = (v: string, label: string, index: number) => {
    const n = Number(v.replace(',', '.'));
    if (v !== '' && (!Number.isFinite(n) || n < 0)) throw new Error(`Fila ${index}: valor inválido en ${label}.`);
    return v === '' ? 0 : n;
  };
  return rows.slice(1).map((row, i) => {
    const name = field(row, 'Nombre');
    if (!name) throw new Error(`Fila ${i + 2}: falta el nombre.`);
    const price = numeric(field(row, 'Precio_Venta'), 'Precio_Venta', i + 2);
    if (price <= 0) throw new Error(`Fila ${i + 2}: el precio debe ser positivo.`);
    return {
      name,
      barcode: field(row, 'Codigo_Barras'),
      category: field(row, 'Categoria') || 'General',
      unit: field(row, 'Unidad') || 'pza',
      costPrice: numeric(field(row, 'Precio_Costo'), 'Precio_Costo', i + 2),
      salePrice: price,
      stock: numeric(field(row, 'Stock'), 'Stock', i + 2),
      minStock: numeric(field(row, 'Stock_Minimo'), 'Stock_Minimo', i + 2),
      active: field(row, 'Activo').toUpperCase() !== 'NO',
    };
  });
}
