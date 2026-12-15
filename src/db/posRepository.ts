import { CategoryChange, categoryList, changeCategories } from '../utils/categories';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';
import {
  BackupPayload,
  CartItem,
  CashMovement,
  CreditPayment,
  CashMovementType,
  PaymentMethod,
  Product,
  ProductInput,
  Sale,
  SaleItem,
  StoreSettings,
} from '../types/pos';
import {
  calculateCartTotals,
  calculateChange,
  calculateLineSubtotal,
  DEFAULT_SETTINGS,
  generateTicketNumber,
  roundMoney,
} from '../utils/posCalculations';
import { buildSeedProducts } from './seedData';

const SETTINGS_KEY = 'tienda_pos_settings_v1';
const WEB_STATE_KEY = 'tienda_pos_web_db_v1';
const SEEDED_FLAG_KEY = 'tienda_pos_seeded_v1';
const STOCK_AUDIT_WEB_KEY = 'tienda_pos_stock_audit_v1';
const CREDIT_WEB_KEY = 'tienda_pos_credit_payments_v1';

export type StockMovementType = 'adjustment' | 'sale' | 'void' | 'purchase';
export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  delta: number;
  stockAfter: number;
  type: StockMovementType;
  reference: string;
  createdAt: string;
}

async function appendWebStockMovements(movements: StockMovement[]): Promise<void> {
  if (!movements.length) return;
  const previous = await AsyncStorage.getItem(STOCK_AUDIT_WEB_KEY);
  const parsed = previous ? JSON.parse(previous) as StockMovement[] : [];
  await AsyncStorage.setItem(STOCK_AUDIT_WEB_KEY, JSON.stringify([...movements, ...parsed].slice(0, 2000)));
}

export async function loadStockMovements(limit = 150): Promise<StockMovement[]> {
  const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit)));
  if (Platform.OS === 'web') {
    const raw = await AsyncStorage.getItem(STOCK_AUDIT_WEB_KEY);
    return raw ? (JSON.parse(raw) as StockMovement[]).slice(0, safeLimit) : [];
  }
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string; product_id: string; product_name: string; delta: number;
    stock_after: number; type: StockMovementType; reference: string; created_at: string;
  }>('SELECT * FROM stock_movements ORDER BY created_at DESC LIMIT ?', safeLimit);
  return rows.map(row => ({
    id: row.id, productId: row.product_id, productName: row.product_name,
    delta: Number(row.delta), stockAfter: Number(row.stock_after),
    type: row.type, reference: row.reference, createdAt: row.created_at,
  }));
}


export interface StoreSnapshot {
  products: Product[];
  sales: Sale[];
  cashMovements: CashMovement[];
  settings: StoreSettings;
}

export interface RecordSaleInput {
  items: CartItem[];
  globalDiscountPercent: number;
  paymentMethod: PaymentMethod;
  amountPaid: number;
  customerName?: string;
  notes?: string;
}

export function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

interface ProductRow {
  id: string;
  barcode: string;
  name: string;
  category: string;
  unit: string;
  cost_price: number;
  sale_price: number;
  stock: number;
  min_stock: number;
  active: number;
  updated_at: string;
}

interface SaleRow {
  id: string;
  ticket_number: string;
  created_at: string;
  subtotal: number;
  discount_total: number;
  tax_rate: number;
  tax_amount: number;
  total: number;
  cost_total: number;
  payment_method: PaymentMethod;
  amount_paid: number;
  change_given: number;
  customer_name: string;
  notes: string;
  status: 'completed' | 'voided';
}

interface SaleItemRow {
  id: string;
  sale_id: string;
  product_id: string;
  product_name: string;
  barcode: string;
  quantity: number;
  unit_price: number;
  cost_price: number;
  discount_percent: number;
  subtotal: number;
}

interface CashMovementRow {
  id: string;
  type: CashMovementType;
  amount: number;
  reason: string;
  created_at: string;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('tienda_pos.db');
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS products (
          id TEXT PRIMARY KEY NOT NULL,
          barcode TEXT NOT NULL DEFAULT '',
          name TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'General',
          unit TEXT NOT NULL DEFAULT 'pza',
          cost_price REAL NOT NULL DEFAULT 0,
          sale_price REAL NOT NULL DEFAULT 0,
          stock REAL NOT NULL DEFAULT 0,
          min_stock REAL NOT NULL DEFAULT 0,
          active INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
        CREATE TABLE IF NOT EXISTS sales (
          id TEXT PRIMARY KEY NOT NULL,
          ticket_number TEXT NOT NULL,
          created_at TEXT NOT NULL,
          subtotal REAL NOT NULL,
          discount_total REAL NOT NULL DEFAULT 0,
          tax_rate REAL NOT NULL DEFAULT 0,
          tax_amount REAL NOT NULL DEFAULT 0,
          total REAL NOT NULL,
          cost_total REAL NOT NULL DEFAULT 0,
          payment_method TEXT NOT NULL,
          amount_paid REAL NOT NULL,
          change_given REAL NOT NULL DEFAULT 0,
          customer_name TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'completed'
        );
        CREATE TABLE IF NOT EXISTS sale_items (
          id TEXT PRIMARY KEY NOT NULL,
          sale_id TEXT NOT NULL,
          product_id TEXT NOT NULL,
          product_name TEXT NOT NULL,
          barcode TEXT NOT NULL DEFAULT '',
          quantity REAL NOT NULL,
          unit_price REAL NOT NULL,
          cost_price REAL NOT NULL DEFAULT 0,
          discount_percent REAL NOT NULL DEFAULT 0,
          subtotal REAL NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON sale_items(sale_id);
        CREATE TABLE IF NOT EXISTS stock_movements (
          id TEXT PRIMARY KEY NOT NULL,
          product_id TEXT NOT NULL,
          product_name TEXT NOT NULL,
          delta REAL NOT NULL,
          stock_after REAL NOT NULL,
          type TEXT NOT NULL,
          reference TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_stock_movements_time ON stock_movements(created_at DESC);
        CREATE TABLE IF NOT EXISTS credit_payments (
          id TEXT PRIMARY KEY NOT NULL,
          sale_id TEXT NOT NULL,
          amount REAL NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_credit_payments_sale ON credit_payments(sale_id);
        CREATE TABLE IF NOT EXISTS cash_movements (
          id TEXT PRIMARY KEY NOT NULL,
          type TEXT NOT NULL,
          amount REAL NOT NULL,
          reason TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

function mapProductRow(r: ProductRow): Product {
  return {
    id: r.id,
    barcode: r.barcode,
    name: r.name,
    category: r.category,
    unit: r.unit,
    costPrice: Number(r.cost_price),
    salePrice: Number(r.sale_price),
    stock: Number(r.stock),
    minStock: Number(r.min_stock),
    active: r.active === 1,
    updatedAt: r.updated_at,
  };
}

async function loadSettings(): Promise<StoreSettings> {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  if (!raw) {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(DEFAULT_SETTINGS));
    return { ...DEFAULT_SETTINGS };
  }
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<StoreSettings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(next: StoreSettings): Promise<StoreSettings> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  return next;
}

// --- Web storage fallback (AsyncStorage JSON) ---
async function readWebSnapshot(): Promise<StoreSnapshot> {
  const settings = await loadSettings();
  const raw = await AsyncStorage.getItem(WEB_STATE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<StoreSnapshot>;
      return {
        products: parsed.products ?? [],
        sales: parsed.sales ?? [],
        cashMovements: parsed.cashMovements ?? [],
        settings,
      };
    } catch {
      // fall through to seed
    }
  }

  const seededFlag = await AsyncStorage.getItem(SEEDED_FLAG_KEY);
  const products = seededFlag ? [] : buildSeedProducts();
  if (!seededFlag) {
    await AsyncStorage.setItem(SEEDED_FLAG_KEY, '1');
  }
  const initial: StoreSnapshot = {
    products,
    sales: [],
    cashMovements: [],
    settings,
  };
  await AsyncStorage.setItem(WEB_STATE_KEY, JSON.stringify({
    products: initial.products,
    sales: initial.sales,
    cashMovements: initial.cashMovements,
  }));
  return initial;
}

async function writeWebSnapshot(snapshot: Omit<StoreSnapshot, 'settings'>): Promise<void> {
  await AsyncStorage.setItem(WEB_STATE_KEY, JSON.stringify(snapshot));
}

// --- Native SQLite queries ---
async function readNativeSnapshot(): Promise<StoreSnapshot> {
  const db = await getDb();
  const settings = await loadSettings();

  let productRows = await db.getAllAsync<ProductRow>('SELECT * FROM products ORDER BY name ASC');
  const seededFlag = await AsyncStorage.getItem(SEEDED_FLAG_KEY);

  if (productRows.length === 0 && !seededFlag) {
    const seeds = buildSeedProducts();
    await db.withExclusiveTransactionAsync(async (txn) => {
      for (const p of seeds) {
        await txn.runAsync(
          `INSERT INTO products (id, barcode, name, category, unit, cost_price, sale_price, stock, min_stock, active, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          p.id,
          p.barcode,
          p.name,
          p.category,
          p.unit,
          p.costPrice,
          p.salePrice,
          p.stock,
          p.minStock,
          p.active ? 1 : 0,
          p.updatedAt
        );
      }
    });
    await AsyncStorage.setItem(SEEDED_FLAG_KEY, '1');
    productRows = await db.getAllAsync<ProductRow>('SELECT * FROM products ORDER BY name ASC');
  }

  const saleRows = await db.getAllAsync<SaleRow>('SELECT * FROM sales ORDER BY created_at DESC');
  const saleItemRows = await db.getAllAsync<SaleItemRow>('SELECT * FROM sale_items');
  const cashRows = await db.getAllAsync<CashMovementRow>(
    'SELECT * FROM cash_movements ORDER BY created_at DESC'
  );

  const itemsBySale = new Map<string, SaleItem[]>();
  for (const row of saleItemRows) {
    const list = itemsBySale.get(row.sale_id) ?? [];
    list.push({
      id: row.id,
      saleId: row.sale_id,
      productId: row.product_id,
      productName: row.product_name,
      barcode: row.barcode,
      quantity: Number(row.quantity),
      unitPrice: Number(row.unit_price),
      costPrice: Number(row.cost_price),
      discountPercent: Number(row.discount_percent),
      subtotal: Number(row.subtotal),
    });
    itemsBySale.set(row.sale_id, list);
  }

  const sales: Sale[] = saleRows.map((s) => ({
    id: s.id,
    ticketNumber: s.ticket_number,
    createdAt: s.created_at,
    subtotal: Number(s.subtotal),
    discountTotal: Number(s.discount_total),
    taxRate: Number(s.tax_rate),
    taxAmount: Number(s.tax_amount),
    total: Number(s.total),
    costTotal: Number(s.cost_total),
    paymentMethod: s.payment_method,
    amountPaid: Number(s.amount_paid),
    changeGiven: Number(s.change_given),
    customerName: s.customer_name,
    notes: s.notes,
    status: s.status,
    items: itemsBySale.get(s.id) ?? [],
  }));

  const cashMovements: CashMovement[] = cashRows.map((c) => ({
    id: c.id,
    type: c.type,
    amount: Number(c.amount),
    reason: c.reason,
    createdAt: c.created_at,
  }));

  return {
    products: productRows.map(mapProductRow),
    sales,
    cashMovements,
    settings,
  };
}

export async function loadStoreSnapshot(): Promise<StoreSnapshot> {
  if (Platform.OS === 'web') {
    return readWebSnapshot();
  }
  return readNativeSnapshot();
}

export async function saveProduct(input: ProductInput): Promise<Product> {
  const nowIso = new Date().toISOString();
  const cleanBarcode = input.barcode.trim();
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error('El nombre del producto es obligatorio.');
  }

  const product: Product = {
    id: input.id ?? createId('prod'),
    barcode: cleanBarcode,
    name: cleanName,
    category: input.category.trim() || 'General',
    unit: input.unit.trim() || 'pza',
    costPrice: roundMoney(Math.max(0, input.costPrice)),
    salePrice: roundMoney(Math.max(0, input.salePrice)),
    stock: Math.max(0, Math.round(input.stock * 1000) / 1000),
    minStock: Math.max(0, Math.round(input.minStock * 1000) / 1000),
    active: input.active,
    updatedAt: nowIso,
  };

  if (Platform.OS === 'web') {
    const snap = await readWebSnapshot();
    if (
      cleanBarcode &&
      snap.products.some((p) => p.barcode === cleanBarcode && p.id !== product.id)
    ) {
      throw new Error(`Ya existe otro producto con el código de barras ${cleanBarcode}.`);
    }
    const idx = snap.products.findIndex((p) => p.id === product.id);
    if (idx >= 0) snap.products[idx] = product;
    else snap.products.push(product);
    snap.products.sort((a, b) => a.name.localeCompare(b.name));
    await writeWebSnapshot({
      products: snap.products,
      sales: snap.sales,
      cashMovements: snap.cashMovements,
    });
    return product;
  }

  const db = await getDb();
  if (cleanBarcode) {
    const existing = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM products WHERE barcode = ? AND id != ?',
      cleanBarcode,
      product.id
    );
    if (existing) {
      throw new Error(`Ya existe otro producto con el código de barras ${cleanBarcode}.`);
    }
  }

  await db.runAsync(
    `INSERT INTO products (id, barcode, name, category, unit, cost_price, sale_price, stock, min_stock, active, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       barcode = excluded.barcode,
       name = excluded.name,
       category = excluded.category,
       unit = excluded.unit,
       cost_price = excluded.cost_price,
       sale_price = excluded.sale_price,
       stock = excluded.stock,
       min_stock = excluded.min_stock,
       active = excluded.active,
       updated_at = excluded.updated_at`,
    product.id,
    product.barcode,
    product.name,
    product.category,
    product.unit,
    product.costPrice,
    product.salePrice,
    product.stock,
    product.minStock,
    product.active ? 1 : 0,
    product.updatedAt
  );
  return product;
}

export async function adjustProductStock(
  productId: string,
  value: number,
  mode: 'delta' | 'set'
): Promise<number> {
  if (!Number.isFinite(value) || Math.abs(value) > 1000000000) {
    throw new Error('Cantidad de inventario inválida.');
  }
  const nowIso = new Date().toISOString();
  const normalized = (n: number) => Math.round(n * 1000) / 1000;

  if (Platform.OS === 'web') {
    const snap = await readWebSnapshot();
    const target = snap.products.find((p) => p.id === productId);
    if (!target) throw new Error('Producto no encontrado.');
    const original = target.stock;
    const nextStock = normalized(mode === 'delta' ? original + value : value);
    if (nextStock < 0) throw new Error('El ajuste dejaría existencias negativas.');
    target.stock = nextStock;
    target.updatedAt = nowIso;
    await writeWebSnapshot({
      products: snap.products,
      sales: snap.sales,
      cashMovements: snap.cashMovements,
    });
    if (nextStock !== original) {
      await appendWebStockMovements([{
        id: createId('stk'), productId, productName: target.name,
        delta: normalized(nextStock - original), stockAfter: nextStock,
        type: 'adjustment', reference: mode === 'set' ? 'Conteo físico' : 'Ajuste manual',
        createdAt: nowIso,
      }]).catch(() => {});
    }
    return nextStock;
  }

  const db = await getDb();
  let nextStock = 0;
  await db.withExclusiveTransactionAsync(async txn => {
    const row = await txn.getFirstAsync<{stock: number; name: string}>(
      'SELECT stock, name FROM products WHERE id = ?', productId
    );
    if (!row) throw new Error('Producto no encontrado.');
    const original = Number(row.stock);
    nextStock = normalized(mode === 'delta' ? original + value : value);
    if (nextStock < 0) throw new Error('El ajuste dejaría existencias negativas.');
    if (nextStock === original) return;
    await txn.runAsync('UPDATE products SET stock = ?, updated_at = ? WHERE id = ?',
      nextStock, nowIso, productId);
    await txn.runAsync(
      'INSERT INTO stock_movements (id, product_id, product_name, delta, stock_after, type, reference, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      createId('stk'), productId, row.name, normalized(nextStock - original),
      nextStock, 'adjustment', mode === 'set' ? 'Conteo físico' : 'Ajuste manual', nowIso
    );
  });
  return nextStock;
}

/**
 * Registra entrada de mercancía de un proveedor y el nuevo stock en una única transacción SQLite.
 * El proveedor se guarda como referencia del movimiento, sin crear un directorio de proveedores.
 */
export async function receiveSupplierStock(
  productId: string, quantity: number, supplier: string, unitCost: number
): Promise<void> {
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1e9 ||
      !Number.isFinite(unitCost) || unitCost < 0 || unitCost > 1e12 ||
      !supplier.trim()) {
    throw new Error('Proveedor, cantidad y costo deben ser válidos.');
  }
  const safeQty = Math.round(quantity * 1000) / 1000;
  if (safeQty <= 0) throw new Error('Cantidad demasiado pequeña.');
  const cost = roundMoney(unitCost);
  const now = new Date().toISOString();
  const reference = supplier.trim();
  if (Platform.OS === 'web') {
    const snap = await readWebSnapshot();
    const product = snap.products.find(p => p.id === productId);
    if (!product) throw new Error('Producto no encontrado.');
    product.stock = Math.round((product.stock + safeQty) * 1000) / 1000;
    product.costPrice = cost;
    product.updatedAt = now;
    await writeWebSnapshot({products: snap.products, sales: snap.sales, cashMovements: snap.cashMovements});
    await appendWebStockMovements([{
      id: createId('stk'), productId, productName: product.name,
      delta: safeQty, stockAfter: product.stock, type: 'purchase',
      reference, createdAt: now,
    }]).catch(() => {});
    return;
  }
  const db = await getDb();
  await db.withExclusiveTransactionAsync(async txn => {
    const product = await txn.getFirstAsync<{stock:number; name:string}>(
      'SELECT stock, name FROM products WHERE id = ?', productId
    );
    if (!product) throw new Error('Producto no encontrado.');
    const nextStock = Math.round((Number(product.stock) + safeQty) * 1000) / 1000;
    await txn.runAsync(
      'UPDATE products SET stock = ?, cost_price = ?, updated_at = ? WHERE id = ?',
      nextStock, cost, now, productId
    );
    await txn.runAsync(
      'INSERT INTO stock_movements (id, product_id, product_name, delta, stock_after, type, reference, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      createId('stk'), productId, product.name, safeQty, nextStock, 'purchase', reference, now
    );
  });
}

export async function deleteProduct(productId: string): Promise<void> {
  if (Platform.OS === 'web') {
    const snap = await readWebSnapshot();
    snap.products = snap.products.filter((p) => p.id !== productId);
    await writeWebSnapshot({
      products: snap.products,
      sales: snap.sales,
      cashMovements: snap.cashMovements,
    });
    return;
  }

  const db = await getDb();
  await db.runAsync('DELETE FROM products WHERE id = ?', productId);
}

export async function recordSale(
  input: RecordSaleInput,
  settings: StoreSettings
): Promise<{ sale: Sale; updatedSettings: StoreSettings }> {
  if (input.items.length === 0) {
    throw new Error('Agrega al menos un producto al carrito para cobrar.');
  }

  const totals = calculateCartTotals(
    input.items,
    input.globalDiscountPercent,
    settings.taxRatePercent,
    settings.taxIncluded
  );

  if (input.paymentMethod === 'credit' && !input.customerName?.trim()) {
    throw new Error('Las ventas fiadas requieren un nombre de cliente.');
  }
  const ids = new Set<string>();
  for (const item of input.items) {
    if (!Number.isFinite(item.quantity) || item.quantity <= 0 ||
        !Number.isFinite(item.unitPrice) || item.unitPrice < 0 ||
        !Number.isFinite(item.discountPercent) || item.discountPercent < 0 ||
        item.discountPercent > 100 || ids.has(item.productId)) {
      throw new Error('Los artículos del carrito contienen cantidades o precios inválidos.');
    }
    ids.add(item.productId);
  }
  const effectivePaid = input.paymentMethod === 'cash' ? input.amountPaid
    : input.paymentMethod === 'credit' ? 0 : totals.total;
  const paymentCheck = calculateChange(totals.total, effectivePaid);
  if (input.paymentMethod !== 'credit' && !paymentCheck.isSufficient) {
    throw new Error('El monto pagado es menor al total de la venta.');
  }

  const saleId = createId('sale');
  const nowIso = new Date().toISOString();
  const ticketNumber = generateTicketNumber(settings.nextTicketSeq);

  const saleItems: SaleItem[] = input.items.map((item) => {
    const line = calculateLineSubtotal(item);
    return {
      id: createId('sitem'),
      saleId,
      productId: item.productId,
      productName: item.name,
      barcode: item.barcode,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      costPrice: item.costPrice,
      discountPercent: item.discountPercent,
      subtotal: line.net,
    };
  });

  const sale: Sale = {
    id: saleId,
    ticketNumber,
    createdAt: nowIso,
    subtotal: totals.netSubtotal,
    discountTotal: totals.discountTotal,
    taxRate: settings.taxRatePercent,
    taxAmount: totals.taxAmount,
    total: totals.total,
    costTotal: totals.costTotal,
    paymentMethod: input.paymentMethod,
    amountPaid: roundMoney(effectivePaid),
    changeGiven: input.paymentMethod === 'cash' ? paymentCheck.change : 0,
    customerName: (input.customerName ?? '').trim(),
    notes: (input.notes ?? '').trim(),
    status: 'completed',
    items: saleItems,
  };

  if (Platform.OS === 'web') {
    const snap = await readWebSnapshot();
    for (const item of input.items) {
      const prod = snap.products.find((p) => p.id === item.productId);
      if (!prod) {
        throw new Error(`El producto "${item.name}" ya no existe en el inventario.`);
      }
      if (prod.stock < item.quantity) {
        throw new Error(`Stock insuficiente para "${prod.name}". Disponible: ${prod.stock}.`);
      }
    }
    for (const item of input.items) {
      const prod = snap.products.find((p) => p.id === item.productId)!;
      prod.stock -= item.quantity;
      prod.updatedAt = nowIso;
    }
    snap.sales.unshift(sale);
    await writeWebSnapshot({
      products: snap.products,
      sales: snap.sales,
      cashMovements: snap.cashMovements,
    });
    await appendWebStockMovements(input.items.map(item => {
      const prod = snap.products.find(p => p.id === item.productId)!;
      return { id: createId('stk'), productId: item.productId, productName: prod.name,
        delta: -item.quantity, stockAfter: prod.stock, type: 'sale' as const,
        reference: ticketNumber, createdAt: nowIso };
    })).catch(() => {});
    const updatedSettings = await saveSettings({
      ...settings,
      nextTicketSeq: settings.nextTicketSeq + 1,
    });
    return { sale, updatedSettings };
  }

  const db = await getDb();
  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const item of input.items) {
      const prod = await txn.getFirstAsync<{ stock: number; name: string }>(
        'SELECT stock, name FROM products WHERE id = ?',
        item.productId
      );
      if (!prod) {
        throw new Error(`El producto "${item.name}" ya no existe en el inventario.`);
      }
      if (Number(prod.stock) < item.quantity) {
        throw new Error(
          `Stock insuficiente para "${prod.name}". Disponible: ${Number(prod.stock)}.`
        );
      }
    }

    await txn.runAsync(
      `INSERT INTO sales (
        id, ticket_number, created_at, subtotal, discount_total, tax_rate, tax_amount,
        total, cost_total, payment_method, amount_paid, change_given, customer_name, notes, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      sale.id,
      sale.ticketNumber,
      sale.createdAt,
      sale.subtotal,
      sale.discountTotal,
      sale.taxRate,
      sale.taxAmount,
      sale.total,
      sale.costTotal,
      sale.paymentMethod,
      sale.amountPaid,
      sale.changeGiven,
      sale.customerName,
      sale.notes,
      sale.status
    );

    for (const si of saleItems) {
      await txn.runAsync(
        `INSERT INTO sale_items (
          id, sale_id, product_id, product_name, barcode, quantity, unit_price, cost_price, discount_percent, subtotal
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        si.id,
        si.saleId,
        si.productId,
        si.productName,
        si.barcode,
        si.quantity,
        si.unitPrice,
        si.costPrice,
        si.discountPercent,
        si.subtotal
      );

      await txn.runAsync(
        'UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ?',
        si.quantity, nowIso, si.productId
      );
      const updated = await txn.getFirstAsync<{stock: number}>('SELECT stock FROM products WHERE id = ?', si.productId);
      await txn.runAsync(
        'INSERT INTO stock_movements (id, product_id, product_name, delta, stock_after, type, reference, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        createId('stk'), si.productId, si.productName, -si.quantity,
        Number(updated?.stock ?? 0), 'sale', ticketNumber, nowIso
      );
    }
  });

  const updatedSettings = await saveSettings({
    ...settings,
    nextTicketSeq: settings.nextTicketSeq + 1,
  });
  return { sale, updatedSettings };
}

export async function voidSale(saleId: string): Promise<void> {
  const nowIso = new Date().toISOString();

  if (Platform.OS === 'web') {
    const snap = await readWebSnapshot();
    const sale = snap.sales.find((s) => s.id === saleId);
    if (!sale) throw new Error('Venta no encontrada.');
    if (sale.status === 'voided') return;
    if (sale.paymentMethod === 'credit' && (await loadCreditPayments()).some(p => p.saleId === saleId)) {
      throw new Error('Esta venta ya tiene abonos. No se puede anular sin conciliar los pagos.');
    }
    sale.status = 'voided';
    for (const item of sale.items) {
      const prod = snap.products.find((p) => p.id === item.productId);
      if (prod) {
        prod.stock += item.quantity;
        prod.updatedAt = nowIso;
      }
    }
    await writeWebSnapshot({
      products: snap.products,
      sales: snap.sales,
      cashMovements: snap.cashMovements,
    });
    await appendWebStockMovements(sale.items.flatMap(item => {
      const prod = snap.products.find(p => p.id === item.productId);
      return prod ? [{
        id: createId('stk'), productId: item.productId, productName: prod.name,
        delta: item.quantity, stockAfter: prod.stock, type: 'void' as const,
        reference: sale.ticketNumber, createdAt: nowIso,
      }] : [];
    })).catch(() => {});
    return;
  }

  const db = await getDb();
  await db.withExclusiveTransactionAsync(async (txn) => {
    const sale = await txn.getFirstAsync<{ status: string; ticket_number: string }>(
      'SELECT status, ticket_number FROM sales WHERE id = ?',
      saleId
    );
    if (!sale) throw new Error('Venta no encontrada.');
    if (sale.status === 'voided') return;
    const credited = await txn.getFirstAsync<{num: number}>(
      'SELECT COUNT(*) AS num FROM credit_payments WHERE sale_id = ?', saleId
    );
    if ((credited?.num ?? 0) > 0) {
      throw new Error('Esta venta ya tiene abonos. No se puede anular sin conciliar los pagos.');
    }

    const items = await txn.getAllAsync<{ product_id: string; quantity: number }>(
      'SELECT product_id, quantity FROM sale_items WHERE sale_id = ?',
      saleId
    );

    await txn.runAsync('UPDATE sales SET status = ? WHERE id = ?', 'voided', saleId);

    for (const item of items) {
      await txn.runAsync(
        'UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?',
        Number(item.quantity), nowIso, item.product_id
      );
      const product = await txn.getFirstAsync<{stock: number; name: string}>('SELECT stock, name FROM products WHERE id = ?', item.product_id);
      if (product) {
        await txn.runAsync(
          'INSERT INTO stock_movements (id, product_id, product_name, delta, stock_after, type, reference, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          createId('stk'), item.product_id, product.name, Number(item.quantity),
          Number(product.stock), 'void', sale.ticket_number, nowIso
        );
      }
    }
  });
}

export async function loadCreditPayments(): Promise<CreditPayment[]> {
  if (Platform.OS === 'web') {
    const raw = await AsyncStorage.getItem(CREDIT_WEB_KEY);
    return raw ? JSON.parse(raw) as CreditPayment[] : [];
  }
  const db = await getDb();
  const rows = await db.getAllAsync<{id:string; sale_id:string; amount:number; note:string; created_at:string}>(
    'SELECT * FROM credit_payments ORDER BY created_at DESC'
  );
  return rows.map(row => ({
    id: row.id, saleId: row.sale_id, amount: Number(row.amount),
    note: row.note, createdAt: row.created_at,
  }));
}

export async function addCreditPayment(
  saleId: string, amount: number, note = ''
): Promise<CreditPayment> {
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000) {
    throw new Error('El abono debe ser un valor positivo y válido.');
  }
  const payment: CreditPayment = {
    id: createId('abono'), saleId, amount: roundMoney(amount),
    note: note.trim(), createdAt: new Date().toISOString(),
  };
  if (payment.amount <= 0) throw new Error('El abono es demasiado pequeño.');
  const cash: CashMovement = {
    id: createId('cash'), type: 'in', amount: payment.amount,
    reason: 'Abono de fiado ' + saleId, createdAt: payment.createdAt,
  };
  if (Platform.OS === 'web') {
    const snap = await readWebSnapshot();
    const sale = snap.sales.find(s => s.id === saleId && s.status === 'completed' && s.paymentMethod === 'credit');
    if (!sale) throw new Error('Venta fiada no encontrada.');
    const previous = await loadCreditPayments();
    const paid = roundMoney(previous.filter(p => p.saleId === saleId).reduce((sum, p) => sum + p.amount, 0));
    if (payment.amount > roundMoney(sale.total - paid)) throw new Error('El abono supera el saldo pendiente.');
    await AsyncStorage.setItem(CREDIT_WEB_KEY, JSON.stringify([payment, ...previous]));
    snap.cashMovements.unshift(cash);
    await writeWebSnapshot({
      products: snap.products, sales: snap.sales, cashMovements: snap.cashMovements,
    });
    return payment;
  }
  const db = await getDb();
  await db.withExclusiveTransactionAsync(async txn => {
    const sale = await txn.getFirstAsync<{total:number; payment_method:string; status:string}>(
      'SELECT total, payment_method, status FROM sales WHERE id = ?', saleId
    );
    if (!sale || sale.status !== 'completed' || sale.payment_method !== 'credit') {
      throw new Error('Venta fiada no encontrada.');
    }
    const previous = await txn.getFirstAsync<{paid:number}>(
      'SELECT COALESCE(SUM(amount), 0) AS paid FROM credit_payments WHERE sale_id = ?', saleId
    );
    if (payment.amount > roundMoney(Number(sale.total) - Number(previous?.paid ?? 0))) {
      throw new Error('El abono supera el saldo pendiente.');
    }
    await txn.runAsync('INSERT INTO credit_payments (id, sale_id, amount, note, created_at) VALUES (?, ?, ?, ?, ?)',
      payment.id, payment.saleId, payment.amount, payment.note, payment.createdAt);
    await txn.runAsync('INSERT INTO cash_movements (id, type, amount, reason, created_at) VALUES (?, ?, ?, ?, ?)',
      cash.id, cash.type, cash.amount, cash.reason, cash.createdAt);
  });
  return payment;
}

export async function addCashMovement(
  type: CashMovementType,
  amount: number,
  reason: string
): Promise<CashMovement> {
  const movement: CashMovement = {
    id: createId('cash'),
    type,
    amount: roundMoney(Math.max(0, amount)),
    reason: reason.trim(),
    createdAt: new Date().toISOString(),
  };

  if (Platform.OS === 'web') {
    const snap = await readWebSnapshot();
    snap.cashMovements.unshift(movement);
    await writeWebSnapshot({
      products: snap.products,
      sales: snap.sales,
      cashMovements: snap.cashMovements,
    });
    return movement;
  }

  const db = await getDb();
  await db.runAsync(
    'INSERT INTO cash_movements (id, type, amount, reason, created_at) VALUES (?, ?, ?, ?, ?)',
    movement.id,
    movement.type,
    movement.amount,
    movement.reason,
    movement.createdAt
  );
  return movement;
}

export async function restoreBackup(payload: BackupPayload): Promise<StoreSnapshot> {
  const mergedSettings: StoreSettings = { ...DEFAULT_SETTINGS, ...payload.settings };
  await saveSettings(mergedSettings);
  await AsyncStorage.setItem(SEEDED_FLAG_KEY, '1');

  if (Platform.OS === 'web') {
    await writeWebSnapshot({
      products: payload.products,
      sales: payload.sales,
      cashMovements: payload.cashMovements,
    });
    await AsyncStorage.setItem(CREDIT_WEB_KEY, JSON.stringify(payload.creditPayments ?? []));
    await AsyncStorage.setItem(STOCK_AUDIT_WEB_KEY, '[]');
    return {
      products: payload.products,
      sales: payload.sales,
      cashMovements: payload.cashMovements,
      settings: mergedSettings,
    };
  }

  const db = await getDb();
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.execAsync('DELETE FROM credit_payments; DELETE FROM sale_items; DELETE FROM sales; DELETE FROM products; DELETE FROM cash_movements; DELETE FROM stock_movements;');

    for (const p of payload.products) {
      await txn.runAsync(
        `INSERT INTO products (id, barcode, name, category, unit, cost_price, sale_price, stock, min_stock, active, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        p.id,
        p.barcode,
        p.name,
        p.category,
        p.unit,
        p.costPrice,
        p.salePrice,
        p.stock,
        p.minStock,
        p.active ? 1 : 0,
        p.updatedAt
      );
    }

    for (const s of payload.sales) {
      await txn.runAsync(
        `INSERT INTO sales (
          id, ticket_number, created_at, subtotal, discount_total, tax_rate, tax_amount,
          total, cost_total, payment_method, amount_paid, change_given, customer_name, notes, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        s.id,
        s.ticketNumber,
        s.createdAt,
        s.subtotal,
        s.discountTotal,
        s.taxRate,
        s.taxAmount,
        s.total,
        s.costTotal,
        s.paymentMethod,
        s.amountPaid,
        s.changeGiven,
        s.customerName,
        s.notes,
        s.status
      );

      for (const si of s.items) {
        await txn.runAsync(
          `INSERT INTO sale_items (
            id, sale_id, product_id, product_name, barcode, quantity, unit_price, cost_price, discount_percent, subtotal
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          si.id,
          si.saleId,
          si.productId,
          si.productName,
          si.barcode,
          si.quantity,
          si.unitPrice,
          si.costPrice,
          si.discountPercent,
          si.subtotal
        );
      }
    }

    for (const credit of payload.creditPayments ?? []) {
      await txn.runAsync('INSERT INTO credit_payments (id, sale_id, amount, note, created_at) VALUES (?, ?, ?, ?, ?)',
        credit.id, credit.saleId, credit.amount, credit.note, credit.createdAt);
    }
    for (const m of payload.cashMovements) {
      await txn.runAsync(
        'INSERT INTO cash_movements (id, type, amount, reason, created_at) VALUES (?, ?, ?, ?, ?)',
        m.id,
        m.type,
        m.amount,
        m.reason,
        m.createdAt
      );
    }
  });

  return readNativeSnapshot();
}

export async function resetWithDemoCatalog(): Promise<StoreSnapshot> {
  const seeds = buildSeedProducts();
  const payload: BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: { ...DEFAULT_SETTINGS },
    products: seeds,
    sales: [],
    cashMovements: [],
  };
  return restoreBackup(payload);
}

export async function clearAllData(): Promise<StoreSnapshot> {
  const payload: BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: { ...DEFAULT_SETTINGS },
    products: [],
    sales: [],
    cashMovements: [],
  };
  return restoreBackup(payload);
}

export async function editCategories(change: CategoryChange) {
  const { settings, products, sales, cashMovements } = await loadStoreSnapshot();
  const from = change.type === 'add' ? undefined : change.from;
  const used = products.some(p => p.category === from);
  const result = changeCategories(categoryList(settings.categories, products), change, used);
  if (from && used) {
    const now = new Date().toISOString();
    if (Platform.OS === 'web') {
      await writeWebSnapshot({
        products: products.map(p => p.category === from
          ? { ...p, category: result.destination, updatedAt: now } : p),
        sales, cashMovements,
      });
    } else {
      const db = await getDb();
      await db.runAsync('UPDATE products SET category = ?, updated_at = ? WHERE category = ?',
        result.destination, now, from);
    }
  }
  await saveSettings({ ...settings, categories: result.names });
}
