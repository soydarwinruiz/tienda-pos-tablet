import { describe, expect, it } from 'vitest';
import { buildBackupPayload, parseBackupPayload } from '../exportFormats';
import { DEFAULT_SETTINGS } from '../posCalculations';
import { validateBackupPayload } from '../backupValidation';

const product = { id: 'p', barcode: '123', name: 'Producto', category: 'General', unit: 'pza',
  costPrice: 2, salePrice: 4, stock: 5, minStock: 1, active: true, updatedAt: '2026-12-28T15:00:00Z' };

const backup = () => buildBackupPayload([product], [], [], DEFAULT_SETTINGS);

describe('backup validation before destructive restore', () => {
  it('accepts legacy version 1 without optional ledgers', () => {
    const { creditPayments, stockMovements, ...legacy } = backup();
    expect(creditPayments).toEqual([]); expect(stockMovements).toEqual([]);
    const restored = validateBackupPayload({ ...legacy, version: 1 });
    expect(restored.creditPayments).toEqual([]);
    expect(restored.stockMovements).toEqual([]);
  });
  it('preserves a full inventory ledger in version 2', () => {
    const payload = { ...backup(), stockMovements: [{ id: 'm', productId: 'deleted-product', productName: 'Anterior',
      delta: -3, stockAfter: 0, type: 'adjustment', reference: 'Eliminado', createdAt: '2026-12-28T16:00:00Z' }] };
    expect(parseBackupPayload(JSON.stringify(payload)).stockMovements).toEqual(payload.stockMovements);
  });
  it.each([
    { version: 99 }, { products: [product, product] }, { products: [{ ...product, stock: -1 }] },
    { products: [{ ...product, costPrice: Infinity }] }, { products: [{ ...product, stock: '5' }] },
    { stockMovements: {} }, { creditPayments: 'broken' }, { settings: { ...DEFAULT_SETTINGS, taxIncluded: 'yes' } },
    { settings: { ...DEFAULT_SETTINGS, nextTicketSeq: 0 } },
    { creditPayments: [{ id: 'c', saleId: 'missing', amount: 5, note: '', createdAt: '2026-12-28T15:00:00Z' }] },
  ])('rejects invalid data instead of silently discarding it (%j)', invalid => {
    expect(() => validateBackupPayload({ ...backup(), ...invalid })).toThrow();
  });
});
