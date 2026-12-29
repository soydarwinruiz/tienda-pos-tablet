import { BackupPayload, StoreSettings } from '../types/pos';
import { DEFAULT_SETTINGS, roundMoney } from './posCalculations';

type RecordValue = Record<string, unknown>;

function record(value: unknown, label: string): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label}: se esperaba un registro válido.`);
  }
  return value as RecordValue;
}

function textField(row: RecordValue, key: string, label: string, required = false): string {
  const value = row[key];
  if (typeof value !== 'string' || (required && !value.trim())) {
    throw new Error(`${label}: el campo ${key} no es válido.`);
  }
  return value;
}

function numberField(row: RecordValue, key: string, label: string, min = 0, max = 1e12): number {
  const value = row[key];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label}: el campo ${key} no es un número válido.`);
  }
  return value;
}

function dateField(row: RecordValue, key: string, label: string): void {
  const value = textField(row, key, label, true);
  if (!Number.isFinite(Date.parse(value))) throw new Error(`${label}: fecha inválida.`);
}

function enumField(row: RecordValue, key: string, values: string[], label: string): void {
  if (!values.includes(textField(row, key, label))) {
    throw new Error(`${label}: ${key} no reconocido.`);
  }
}

function list(value: unknown, label: string, optional = false): unknown[] {
  if (value === undefined && optional) return [];
  if (!Array.isArray(value)) throw new Error(`${label}: se esperaba una lista.`);
  return value;
}

function uniqueId(row: RecordValue, ids: Set<string>, label: string): string {
  const id = textField(row, 'id', label, true);
  if (ids.has(id)) throw new Error(`${label}: identificador repetido ${id}.`);
  ids.add(id);
  return id;
}

/** Validate the entire backup before a restore is allowed to change any data. */
export function validateBackupPayload(value: unknown): BackupPayload {
  const root = record(value, 'Respaldo');
  const version = root.version === undefined ? 1 : root.version;
  if (version !== 1 && version !== 2) {
    throw new Error('Versión de respaldo no compatible. Actualiza la aplicación antes de restaurar.');
  }
  const settingsRecord = record(root.settings, 'Ajustes');
  const settings = { ...DEFAULT_SETTINGS, ...settingsRecord } as StoreSettings;
  const checkedSettings = settings as unknown as RecordValue;
  for (const key of ['storeName', 'storeAddress', 'storePhone', 'taxId', 'currencySymbol', 'receiptFooter']) {
    textField(checkedSettings, key, 'Ajustes', key === 'storeName' || key === 'currencySymbol');
  }
  numberField(checkedSettings, 'taxRatePercent', 'Ajustes', 0, 100);
  const seq = numberField(checkedSettings, 'nextTicketSeq', 'Ajustes', 1, 1e9);
  if (!Number.isInteger(seq) || typeof settings.taxIncluded !== 'boolean') {
    throw new Error('Ajustes: numeración de tickets o impuestos inválidos.');
  }
  if (settings.categories !== undefined &&
      (!Array.isArray(settings.categories) || settings.categories.some(c => typeof c !== 'string' || !c.trim()))) {
    throw new Error('Ajustes: categorías inválidas.');
  }

  const products = list(root.products, 'Productos');
  const productIds = new Set<string>();
  const barcodes = new Set<string>();
  for (const [index, value] of products.entries()) {
    const label = `Producto ${index + 1}`;
    const row = record(value, label);
    uniqueId(row, productIds, label);
    for (const key of ['name', 'category', 'unit']) textField(row, key, label, true);
    const barcode = textField(row, 'barcode', label);
    if (barcode && barcodes.has(barcode)) throw new Error(`${label}: código de barras repetido.`);
    if (barcode) barcodes.add(barcode);
    for (const key of ['costPrice', 'salePrice']) numberField(row, key, label);
    for (const key of ['stock', 'minStock']) numberField(row, key, label, 0, 1e9);
    if (typeof row.active !== 'boolean') throw new Error(`${label}: estado inválido.`);
    dateField(row, 'updatedAt', label);
  }

  const sales = list(root.sales, 'Ventas');
  const saleIds = new Set<string>();
  const itemIds = new Set<string>();
  const creditTotals = new Map<string, number>();
  for (const [index, value] of sales.entries()) {
    const label = `Venta ${index + 1}`;
    const row = record(value, label);
    const id = uniqueId(row, saleIds, label);
    textField(row, 'ticketNumber', label, true);
    for (const key of ['customerName', 'notes']) textField(row, key, label);
    for (const key of ['subtotal', 'discountTotal', 'taxAmount', 'total', 'costTotal', 'amountPaid', 'changeGiven']) {
      numberField(row, key, label);
    }
    numberField(row, 'taxRate', label, 0, 100);
    enumField(row, 'paymentMethod', ['cash', 'card', 'transfer', 'credit'], label);
    enumField(row, 'status', ['completed', 'voided'], label);
    dateField(row, 'createdAt', label);
    if (row.paymentMethod === 'credit' && row.status === 'completed') creditTotals.set(id, row.total as number);
    for (const value of list(row.items, `${label}, artículos`)) {
      const item = record(value, `${label}, artículo`);
      uniqueId(item, itemIds, label);
      if (textField(item, 'saleId', label) !== id) throw new Error(`${label}: artículo asociado a otra venta.`);
      textField(item, 'productId', label, true);
      textField(item, 'productName', label, true);
      textField(item, 'barcode', label);
      if (numberField(item, 'quantity', label, 0, 1e9) <= 0) throw new Error(`${label}: cantidad inválida.`);
      for (const key of ['unitPrice', 'costPrice', 'subtotal']) numberField(item, key, label);
      numberField(item, 'discountPercent', label, 0, 100);
    }
  }

  const cashMovements = list(root.cashMovements, 'Caja');
  const cashIds = new Set<string>();
  for (const value of cashMovements) {
    const row = record(value, 'Movimiento de caja');
    uniqueId(row, cashIds, 'Caja');
    enumField(row, 'type', ['open', 'in', 'out', 'close'], 'Caja');
    numberField(row, 'amount', 'Caja');
    textField(row, 'reason', 'Caja');
    dateField(row, 'createdAt', 'Caja');
  }

  const creditPayments = list(root.creditPayments, 'Abonos', true);
  const paymentIds = new Set<string>();
  const paidBySale = new Map<string, number>();
  for (const value of creditPayments) {
    const row = record(value, 'Abono');
    uniqueId(row, paymentIds, 'Abono');
    const saleId = textField(row, 'saleId', 'Abono', true);
    if (!creditTotals.has(saleId)) throw new Error('Abono sin una venta fiada vigente en el respaldo.');
    const amount = numberField(row, 'amount', 'Abono');
    if (roundMoney(amount) <= 0) throw new Error('Abono: importe inválido.');
    textField(row, 'note', 'Abono');
    dateField(row, 'createdAt', 'Abono');
    const paid = roundMoney((paidBySale.get(saleId) ?? 0) + amount);
    if (paid > roundMoney(creditTotals.get(saleId)!)) throw new Error('Los abonos superan el total de una venta fiada.');
    paidBySale.set(saleId, paid);
  }

  const stockMovements = list(root.stockMovements, 'Historial de inventario', true);
  const stockIds = new Set<string>();
  for (const value of stockMovements) {
    const row = record(value, 'Movimiento de inventario');
    uniqueId(row, stockIds, 'Inventario');
    textField(row, 'productId', 'Inventario', true);
    textField(row, 'productName', 'Inventario', true);
    textField(row, 'reference', 'Inventario');
    numberField(row, 'delta', 'Inventario', -1e9, 1e9);
    numberField(row, 'stockAfter', 'Inventario', 0, 1e9);
    enumField(row, 'type', ['adjustment', 'sale', 'void', 'purchase'], 'Inventario');
    dateField(row, 'createdAt', 'Inventario');
  }
  if (root.exportedAt !== undefined) dateField(root, 'exportedAt', 'Respaldo');
  return {
    version, exportedAt: (root.exportedAt as string | undefined) ?? new Date().toISOString(),
    settings, products, sales, cashMovements, creditPayments, stockMovements,
  } as BackupPayload;
}
