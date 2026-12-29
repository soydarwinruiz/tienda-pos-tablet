import { describe, expect, it } from 'vitest';
import { Sale } from '../../types/pos';
import {
  buildBackupPayload,
  buildReceiptHtml,
  parseBackupPayload,
  productsToCsv,
  salesToCsv,
} from '../exportFormats';
import { DEFAULT_SETTINGS } from '../posCalculations';

describe('exportFormats', () => {
  it('exports CSV with UTF-8 BOM and escapes commas and quotes', () => {
    const csv = productsToCsv([
      {
        id: 'p1',
        barcode: '7501055300075',
        name: 'Refresco "Especial", 600ml',
        category: 'Bebidas',
        unit: 'pza',
        costPrice: 10,
        salePrice: 18.5,
        stock: 12,
        minStock: 4,
        active: true,
        updatedAt: '2026-12-12T10:00:00.000Z',
      },
    ]);

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Refresco ""Especial"", 600ml"');
    expect(csv).toContain('18.50');
  });

  it('escapes HTML in receipt generation', () => {
    const sale: Sale = {
      id: 's1',
      ticketNumber: 'T-000001',
      createdAt: '2026-12-12T14:00:00.000Z',
      subtotal: 25,
      discountTotal: 0,
      taxRate: 0,
      taxAmount: 0,
      total: 25,
      costTotal: 15,
      paymentMethod: 'cash',
      amountPaid: 50,
      changeGiven: 25,
      customerName: 'Ana <VIP>',
      notes: '',
      status: 'completed',
      items: [
        {
          id: 'i1',
          saleId: 's1',
          productId: 'p1',
          productName: 'Jugo & Pan',
          barcode: '',
          quantity: 1,
          unitPrice: 25,
          costPrice: 15,
          discountPercent: 0,
          subtotal: 25,
        },
      ],
    };

    const html = buildReceiptHtml(sale, DEFAULT_SETTINGS);
    expect(html).toContain('T-000001');
    expect(html).toContain('Jugo &amp; Pan');
    expect(html).toContain('Ana &lt;VIP&gt;');

    const salesCsv = salesToCsv([sale]);
    expect(salesCsv).toContain('T-000001');
    expect(salesCsv).toContain('1x Jugo & Pan');
  });

  it('round-trips backup JSON and rejects malformed payloads', () => {
    const payload = buildBackupPayload([], [], [], DEFAULT_SETTINGS);
    const parsed = parseBackupPayload(JSON.stringify(payload));
    expect(parsed.version).toBe(2);
    expect(parsed.settings.storeName).toBe(DEFAULT_SETTINGS.storeName);

    expect(() => parseBackupPayload('not-json')).toThrow();
    expect(() => parseBackupPayload('{"products":[]}')).toThrow();
  });
});

it('mantiene las categorías personalizadas sin productos al importar el respaldo', () => {
  for (const categories of [[], ['Calzado', 'Ropa']]) {
    const payload = buildBackupPayload([], [], [], { ...DEFAULT_SETTINGS, categories });
    expect(parseBackupPayload(JSON.stringify(payload)).settings.categories).toEqual(categories);
  }
});

it('exports the debt and stock ledgers and keeps user text from becoming a spreadsheet formula', async () => {
  const { creditBalancesToCsv, stockMovementsToCsv } = await import('../exportFormats');
  const sale = { ticketNumber: 'T-000010', customerName: '=1+1', createdAt: '2026-12-28T13:00:00Z', total: 100 } as Sale;
  const credits = creditBalancesToCsv([{ sale, paid: 35, due: 65 }]);
  expect(credits).toContain("'=1+1");
  expect(credits).toContain('100.00,35.00,65.00,Pendiente');
  const inventory = stockMovementsToCsv([{ id: 's', productId: 'p', productName: 'Arroz', delta: -0.25,
    stockAfter: 2.75, type: 'sale', reference: 'T-000010', createdAt: '2026-12-28T13:00:00Z' }]);
  expect(inventory).toContain('Arroz,Venta,-0.25,2.75,T-000010');
});
