import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import type { CartItem, ProductInput } from '../../types/pos';
import { DEFAULT_SETTINGS } from '../../utils/posCalculations';
import {
  addCreditPayment, adjustProductStock, clearAllData, createStoreBackup, deleteProduct,
  loadCreditPayments, loadStockMovements, loadStoreSnapshot, receiveSupplierStock,
  recordSale, restoreBackup, saveProduct, saveSettings, voidSale,
} from '../posRepository';

const state = vi.hoisted(() => ({
  platform: { OS: 'android' },
  storage: new Map<string, string>(),
  failStorage: false,
  failSql: null as RegExp | null,
  database: undefined as DatabaseSync | undefined,
}));

vi.mock('react-native', () => ({ Platform: state.platform }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {
  getItem: async (key: string) => state.storage.get(key) ?? null,
  setItem: async (key: string, value: string) => {
    if (state.failStorage) { state.failStorage = false; throw new Error('Disco lleno'); }
    state.storage.set(key, value);
  },
} }));

type Value = string | number | null;
interface Bridge {
  execAsync: (sql: string) => Promise<void>;
  runAsync: (sql: string, ...values: Value[]) => Promise<unknown>;
  getFirstAsync: <T>(sql: string, ...values: Value[]) => Promise<T | null>;
  getAllAsync: <T>(sql: string, ...values: Value[]) => Promise<T[]>;
  withExclusiveTransactionAsync: (task: (transaction: Bridge) => Promise<void>) => Promise<void>;
}

// Exercise the actual repository SQL against SQLite, including real rollback behavior.
vi.mock('expo-sqlite', async () => {
  const { createRequire } = await import('node:module');
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  state.database = db;
  const bridge: Bridge = {
    execAsync: async sql => { db.exec(sql); },
    runAsync: async (sql, ...values) => {
      if (state.failSql?.test(sql)) { state.failSql = null; throw new Error('Fallo de escritura simulado'); }
      return db.prepare(sql).run(...values);
    },
    getFirstAsync: async <T>(sql: string, ...values: Value[]) => (db.prepare(sql).get(...values) ?? null) as T | null,
    getAllAsync: async <T>(sql: string, ...values: Value[]) => db.prepare(sql).all(...values) as T[],
    withExclusiveTransactionAsync: async task => {
      db.exec('BEGIN IMMEDIATE');
      try { await task(bridge); db.exec('COMMIT'); }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  };
  return { openDatabaseAsync: async () => bridge };
});



const product: ProductInput = {
  id: 'rice', barcode: '001', name: 'Arroz', category: 'Granos', unit: 'kg',
  costPrice: 2, salePrice: 10, stock: 10, minStock: 1, active: true,
};
const cart = (quantity = 1): CartItem[] => [{
  productId: 'rice', barcode: '001', name: 'Arroz', unit: 'kg', unitPrice: 10,
  costPrice: 2, quantity, discountPercent: 0, availableStock: 10,
}];
const saleInput = (quantity = 1, credit = false) => ({
  items: cart(quantity), globalDiscountPercent: 0, paymentMethod: credit ? 'credit' as const : 'cash' as const,
  amountPaid: credit ? 0 : 100, customerName: credit ? 'Ana' : '', notes: '',
});

beforeEach(async () => {
  state.platform.OS = 'android'; state.failSql = null; state.failStorage = false;
  state.storage.clear();
  await clearAllData();
});

describe('native repository with SQLite', () => {
  it('records initial stock, edits, supplier receipts and deletion with the correct balance', async () => {
    await saveProduct({ ...product, stock: 5 });
    await saveProduct({ ...product, stock: 3 });
    await saveProduct({ ...product, stock: 3, salePrice: 11 });
    expect((await loadStockMovements()).map(m => m.delta).sort((a, b) => a - b)).toEqual([-2, 5]);
    await receiveSupplierStock('rice', 0.125, 'Proveedor', 3);
    expect((await loadStoreSnapshot()).products[0]).toMatchObject({ stock: 3.125, costPrice: 3 });
    await deleteProduct('rice');
    const backup = await createStoreBackup();
    expect(backup.products).toHaveLength(0);
    expect(backup.stockMovements?.find(m => m.reference.includes('eliminado'))).toMatchObject({ delta: -3.125, stockAfter: 0 });
  });

  it('rolls back product and stock together when the audit insert fails', async () => {
    await saveProduct(product);
    state.failSql = /INSERT INTO stock_movements/;
    await expect(saveProduct({ ...product, stock: 4 })).rejects.toThrow('Fallo');
    expect((await loadStoreSnapshot()).products[0].stock).toBe(10);
    expect(await loadStockMovements()).toHaveLength(1);
  });

  it('serializes simultaneous sales and never oversells', async () => {
    await saveProduct({ ...product, stock: 1 });
    const results = await Promise.allSettled([
      recordSale(saleInput(), DEFAULT_SETTINGS), recordSale(saleInput(), DEFAULT_SETTINGS),
    ]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    const snapshot = await loadStoreSnapshot();
    expect(snapshot.products[0].stock).toBe(0);
    expect(snapshot.sales).toHaveLength(1);
  });

  it('keeps ticket sequence with the sale, despite stale settings or legacy storage failure', async () => {
    await saveProduct(product);
    state.failStorage = true;
    expect((await recordSale(saleInput(), DEFAULT_SETTINGS)).sale.ticketNumber).toBe('T-000001');
    expect((await recordSale(saleInput(), DEFAULT_SETTINGS)).sale.ticketNumber).toBe('T-000002');
    state.failStorage = false;
    state.failSql = /INSERT OR REPLACE INTO app_metadata/;
    await expect(recordSale(saleInput(), DEFAULT_SETTINGS)).rejects.toThrow('Fallo');
    let snapshot = await loadStoreSnapshot();
    expect(snapshot.sales).toHaveLength(2);
    expect(snapshot.products[0].stock).toBe(8);
    expect((await recordSale(saleInput(), DEFAULT_SETTINGS)).sale.ticketNumber).toBe('T-000003');
    snapshot = await loadStoreSnapshot();
    expect(snapshot.settings.nextTicketSeq).toBe(4);
  });

  it('rejects nonfinite amounts and rounds fractional stock consistently', async () => {
    await expect(saveProduct({ ...product, stock: NaN })).rejects.toThrow();
    await saveProduct({ ...product, stock: 1 });
    await expect(recordSale({ ...saleInput(), amountPaid: Infinity }, DEFAULT_SETTINGS)).rejects.toThrow();
    for (let index = 0; index < 10; index++) await recordSale(saleInput(0.1), DEFAULT_SETTINGS);
    expect((await loadStoreSnapshot()).products[0].stock).toBe(0);
    await expect(recordSale(saleInput(0.0001), DEFAULT_SETTINGS)).rejects.toThrow();
  });

  it('records an abono and cash together, rejects overpayments and blocks paid-credit voiding', async () => {
    await saveProduct(product);
    const { sale } = await recordSale(saleInput(10, true), DEFAULT_SETTINGS);
    const results = await Promise.allSettled([addCreditPayment(sale.id, 60, 'Primero'), addCreditPayment(sale.id, 60, 'Segundo')]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(await loadCreditPayments()).toHaveLength(1);
    const snapshot = await loadStoreSnapshot();
    expect(snapshot.cashMovements).toHaveLength(1);
    expect(snapshot.cashMovements[0]).toMatchObject({ amount: 60, reason: 'Abono T-000001 · Ana' });
    await expect(voidSale(sale.id)).rejects.toThrow('abonos');
    expect((await loadStoreSnapshot()).sales[0].status).toBe('completed');
    state.failSql = /INSERT INTO cash_movements/;
    await expect(addCreditPayment(sale.id, 10)).rejects.toThrow('Fallo');
    expect(await loadCreditPayments()).toHaveLength(1);
    await addCreditPayment(sale.id, 40);
    expect((await loadStoreSnapshot()).cashMovements).toHaveLength(2);
  });

  it('voids only once and restores inventory', async () => {
    await saveProduct(product);
    const { sale } = await recordSale(saleInput(2, true), DEFAULT_SETTINGS);
    await Promise.all([voidSale(sale.id), voidSale(sale.id)]);
    expect((await loadStoreSnapshot()).products[0].stock).toBe(10);
    expect((await loadStockMovements()).filter(m => m.type === 'void')).toHaveLength(1);
  });

  it('backs up more history than the screen limit and restores all records', async () => {
    await saveProduct(product);
    for (let index = 0; index < 170; index++) await adjustProductStock('rice', 1, 'delta');
    expect(await loadStockMovements()).toHaveLength(150);
    const backup = await createStoreBackup();
    expect(backup.stockMovements).toHaveLength(171);
    await clearAllData();
    await restoreBackup(backup);
    const restored = await createStoreBackup();
    expect(restored.products).toEqual(backup.products);
    expect(restored.stockMovements?.map(m => m.id).sort()).toEqual(backup.stockMovements?.map(m => m.id).sort());
  });

  it('preserves data and settings on failed restore, including failure after deletion', async () => {
    await saveProduct(product);
    const before = await createStoreBackup();
    await expect(restoreBackup({ ...before, products: [{ ...before.products[0], stock: -1 }] })).rejects.toThrow();
    expect((await loadStoreSnapshot()).products[0].stock).toBe(10);
    state.failSql = /INSERT INTO stock_movements/;
    await expect(restoreBackup({ ...before, settings: { ...before.settings, storeName: 'Otra tienda' } })).rejects.toThrow('Fallo');
    const after = await createStoreBackup();
    expect(after.settings).toEqual(before.settings);
    expect(after.products).toEqual(before.products);
    expect(after.stockMovements).toEqual(before.stockMovements);
  });

  it('migrates saved native settings and preserves them across later saves', async () => {
    state.database!.exec("DELETE FROM app_metadata WHERE key = 'settings'");
    state.storage.set('tienda_pos_settings_v1', JSON.stringify({ ...DEFAULT_SETTINGS, storeName: 'Tienda anterior' }));
    expect((await loadStoreSnapshot()).settings.storeName).toBe('Tienda anterior');
    await saveSettings({ ...DEFAULT_SETTINGS, storeName: 'Nombre actualizado' });
    expect((await loadStoreSnapshot()).settings.storeName).toBe('Nombre actualizado');
  });
});

describe('web fallback migration and atomic writes', () => {
  it('migrates old separate keys without losing payments or history', async () => {
    await saveProduct(product);
    const { sale } = await recordSale(saleInput(2, true), DEFAULT_SETTINGS);
    await addCreditPayment(sale.id, 5);
    const backup = await createStoreBackup();
    state.platform.OS = 'web';
    state.storage.set('tienda_pos_web_db_v1', JSON.stringify({ products: backup.products, sales: backup.sales, cashMovements: backup.cashMovements }));
    state.storage.set('tienda_pos_settings_v1', JSON.stringify(backup.settings));
    state.storage.set('tienda_pos_credit_payments_v1', JSON.stringify(backup.creditPayments));
    state.storage.set('tienda_pos_stock_audit_v1', JSON.stringify(backup.stockMovements));
    await adjustProductStock('rice', 1, 'delta');
    const migrated = await createStoreBackup();
    expect(migrated.creditPayments).toEqual(backup.creditPayments);
    expect(migrated.stockMovements).toHaveLength(3);
    expect(migrated.products[0].stock).toBe(9);
    const stored = JSON.parse(state.storage.get('tienda_pos_web_db_v1')!);
    expect(stored.settings.nextTicketSeq).toBe(2);
    expect(stored.creditPayments).toHaveLength(1);
  });

  it('keeps web payment and cash unchanged if storage fails and allows retry', async () => {
    state.platform.OS = 'web';
    await clearAllData(); await saveProduct(product);
    const { sale } = await recordSale(saleInput(10, true), DEFAULT_SETTINGS);
    state.failStorage = true;
    await expect(addCreditPayment(sale.id, 25)).rejects.toThrow('Disco lleno');
    expect(await loadCreditPayments()).toHaveLength(0);
    expect((await loadStoreSnapshot()).cashMovements).toHaveLength(0);
    const results = await Promise.allSettled([addCreditPayment(sale.id, 60), addCreditPayment(sale.id, 60)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect((await loadStoreSnapshot()).cashMovements[0].amount).toBe(60);
  });

  it('does not overwrite malformed local storage with demo data', async () => {
    state.platform.OS = 'web';
    state.storage.set('tienda_pos_web_db_v1', '{broken');
    await expect(loadStoreSnapshot()).rejects.toThrow();
    expect(state.storage.get('tienda_pos_web_db_v1')).toBe('{broken');
  });
});
