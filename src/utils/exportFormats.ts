import { validateBackupPayload } from './backupValidation';
import { CreditSaleBalance } from './creditCalculations';
import { BackupPayload, StockMovement, CashMovement, Product, Sale, StoreSettings } from '../types/pos';
import { formatCurrency, formatDateTime, paymentMethodLabel } from './posCalculations';

function escapeCsvCell(value: string | number | boolean): string {
  const raw = String(value ?? '');
  const str = typeof value === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function productsToCsv(products: Product[]): string {
  const headers = [
    'ID',
    'Codigo_Barras',
    'Nombre',
    'Categoria',
    'Unidad',
    'Precio_Costo',
    'Precio_Venta',
    'Stock',
    'Stock_Minimo',
    'Activo',
    'Actualizado',
  ];
  const rows = products.map((p) => [
    p.id,
    p.barcode,
    p.name,
    p.category,
    p.unit,
    p.costPrice.toFixed(2),
    p.salePrice.toFixed(2),
    p.stock,
    p.minStock,
    p.active ? 'SI' : 'NO',
    p.updatedAt,
  ]);

  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  return '\uFEFF' + lines.join('\r\n');
}

export function salesToCsv(sales: Sale[]): string {
  const headers = [
    'Ticket',
    'Fecha',
    'Estado',
    'Metodo_Pago',
    'Subtotal',
    'Descuento',
    'Impuesto',
    'Total',
    'Costo_Total',
    'Pagado',
    'Cambio',
    'Cliente',
    'Articulos',
  ];

  const rows = sales.map((s) => {
    const itemsSummary = s.items.map((i) => `${i.quantity}x ${i.productName}`).join(' | ');
    return [
      s.ticketNumber,
      formatDateTime(s.createdAt),
      s.status === 'completed' ? 'Completada' : 'Anulada',
      paymentMethodLabel(s.paymentMethod),
      s.subtotal.toFixed(2),
      s.discountTotal.toFixed(2),
      s.taxAmount.toFixed(2),
      s.total.toFixed(2),
      s.costTotal.toFixed(2),
      s.amountPaid.toFixed(2),
      s.changeGiven.toFixed(2),
      s.customerName || 'Publico general',
      itemsSummary,
    ];
  });

  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  return '\uFEFF' + lines.join('\r\n');
}

export function buildReceiptHtml(sale: Sale, settings: StoreSettings): string {
  const c = settings.currencySymbol;
  const itemRows = sale.items
    .map(
      (item) => `
      <tr>
        <td style="padding:4px 0;">
          <div style="font-weight:600;">${escapeHtml(item.productName)}</div>
          <div style="font-size:11px;color:#555;">
            ${item.quantity} x ${escapeHtml(formatCurrency(item.unitPrice, c))}
            ${item.discountPercent > 0 ? ` (-${item.discountPercent}%)` : ''}
          </div>
        </td>
        <td style="text-align:right;vertical-align:top;padding:4px 0;font-weight:600;">
          ${escapeHtml(formatCurrency(item.subtotal, c))}
        </td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <style>
    body {
      font-family: 'Courier New', Courier, monospace;
      width: 280px;
      margin: 0 auto;
      padding: 12px;
      color: #111;
      font-size: 12px;
    }
    .center { text-align: center; }
    .line { border-top: 1px dashed #333; margin: 8px 0; }
    table { width: 100%; border-collapse: collapse; }
    .total-row { font-size: 15px; font-weight: bold; }
    .void-badge {
      border: 2px solid #dc2626;
      color: #dc2626;
      font-weight: bold;
      padding: 4px;
      margin: 6px 0;
      text-align: center;
    }
  </style>
</head>
<body>
  <div class="center">
    <div style="font-size:16px;font-weight:bold;">${escapeHtml(settings.storeName)}</div>
    ${settings.storeAddress ? `<div>${escapeHtml(settings.storeAddress)}</div>` : ''}
    ${settings.storePhone ? `<div>Tel: ${escapeHtml(settings.storePhone)}</div>` : ''}
    ${settings.taxId ? `<div>ID Fiscal: ${escapeHtml(settings.taxId)}</div>` : ''}
  </div>
  <div class="line"></div>
  <div><strong>Ticket:</strong> ${escapeHtml(sale.ticketNumber)}</div>
  <div><strong>Fecha:</strong> ${escapeHtml(formatDateTime(sale.createdAt))}</div>
  <div><strong>Cliente:</strong> ${escapeHtml(sale.customerName || 'Público general')}</div>
  <div><strong>Pago:</strong> ${escapeHtml(paymentMethodLabel(sale.paymentMethod))}</div>
  ${sale.status === 'voided' ? '<div class="void-badge">VENTA ANULADA</div>' : ''}
  <div class="line"></div>
  <table>
    <tbody>
      ${itemRows}
    </tbody>
  </table>
  <div class="line"></div>
  <table>
    <tr>
      <td>Subtotal:</td>
      <td style="text-align:right;">${escapeHtml(formatCurrency(sale.subtotal, c))}</td>
    </tr>
    ${
      sale.discountTotal > 0
        ? `<tr><td>Descuento:</td><td style="text-align:right;">-${escapeHtml(
            formatCurrency(sale.discountTotal, c)
          )}</td></tr>`
        : ''
    }
    ${
      sale.taxAmount > 0
        ? `<tr><td>Impuesto (${sale.taxRate}%):</td><td style="text-align:right;">${escapeHtml(
            formatCurrency(sale.taxAmount, c)
          )}</td></tr>`
        : ''
    }
    <tr class="total-row">
      <td style="padding-top:4px;">TOTAL:</td>
      <td style="text-align:right;padding-top:4px;">${escapeHtml(formatCurrency(sale.total, c))}</td>
    </tr>
    <tr>
      <td>Pagado:</td>
      <td style="text-align:right;">${escapeHtml(formatCurrency(sale.amountPaid, c))}</td>
    </tr>
    <tr>
      <td>Cambio:</td>
      <td style="text-align:right;">${escapeHtml(formatCurrency(sale.changeGiven, c))}</td>
    </tr>
  </table>
  ${sale.notes ? `<div style="margin-top:8px;"><strong>Nota:</strong> ${escapeHtml(sale.notes)}</div>` : ''}
  <div class="line"></div>
  <div class="center" style="margin-top:6px;">
    ${escapeHtml(settings.receiptFooter)}
  </div>
</body>
</html>`;
}

export function buildBackupPayload(
  products: Product[],
  sales: Sale[],
  cashMovements: CashMovement[],
  settings: StoreSettings,
  creditPayments: BackupPayload['creditPayments'] = [],
  stockMovements: StockMovement[] = []
): BackupPayload {
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    settings,
    products,
    sales,
    cashMovements,
    creditPayments,
    stockMovements,
  };
}

export function parseBackupPayload(jsonText: string): BackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('El archivo no contiene un JSON válido.');
  }

  return validateBackupPayload(parsed);
}

export function creditBalancesToCsv(balances: CreditSaleBalance[]): string {
  const rows: (string | number)[][] = [
    ['Ticket', 'Cliente', 'Fecha', 'Total_Fiado', 'Abonado', 'Saldo_Pendiente', 'Estado'],
    ...balances.map(({ sale, paid, due }) => [sale.ticketNumber, sale.customerName,
      formatDateTime(sale.createdAt), sale.total.toFixed(2), paid.toFixed(2), due.toFixed(2),
      due > 0 ? 'Pendiente' : 'Pagado']),
  ];
  return '\uFEFF' + rows.map(row => row.map(escapeCsvCell).join(',')).join('\r\n');
}

export function stockMovementsToCsv(movements: StockMovement[]): string {
  const labels = { adjustment: 'Ajuste', sale: 'Venta', void: 'Anulación', purchase: 'Entrada de proveedor' };
  const rows: (string | number)[][] = [
    ['Fecha', 'Producto', 'Tipo', 'Cantidad', 'Existencia_Resultante', 'Referencia'],
    ...movements.map(m => [formatDateTime(m.createdAt), m.productName, labels[m.type],
      m.delta, m.stockAfter, m.reference]),
  ];
  return '\uFEFF' + rows.map(row => row.map(escapeCsvCell).join(',')).join('\r\n');
}
