import { describe, expect, it } from 'vitest';
import { CartItem, CashMovement, Product, Sale } from '../../types/pos';
import {
  buildPeriodReport,
  calculateCartTotals,
  calculateChange,
  generateTicketNumber,
  isLowStock,
} from '../posCalculations';

describe('posCalculations', () => {
  it('calculates cart totals with item discount, global discount, and excluded tax', () => {
    const items: CartItem[] = [
      {
        productId: 'p1',
        barcode: '111',
        name: 'Refresco',
        unit: 'pza',
        unitPrice: 20,
        costPrice: 12,
        quantity: 2, // 40 gross
        discountPercent: 10, // -4 => 36
        availableStock: 10,
      },
      {
        productId: 'p2',
        barcode: '222',
        name: 'Papas',
        unit: 'pza',
        unitPrice: 14,
        costPrice: 8,
        quantity: 1, // 14 gross
        discountPercent: 0,
        availableStock: 5,
      },
    ];

    // After item discount = 50; global discount 10% = 5 => net = 45; tax 16% excluded = 7.20 => total = 52.20
    const totals = calculateCartTotals(items, 10, 16, false);
    expect(totals.grossSubtotal).toBe(54);
    expect(totals.itemsDiscount).toBe(4);
    expect(totals.globalDiscount).toBe(5);
    expect(totals.discountTotal).toBe(9);
    expect(totals.netSubtotal).toBe(45);
    expect(totals.taxAmount).toBe(7.2);
    expect(totals.total).toBe(52.2);
    expect(totals.costTotal).toBe(32); // 2*12 + 1*8
    expect(totals.estimatedProfit).toBe(13); // 45 - 32
  });

  it('extracts included tax cleanly without changing total', () => {
    const items: CartItem[] = [
      {
        productId: 'p1',
        barcode: '111',
        name: 'Producto IVA incluido',
        unit: 'pza',
        unitPrice: 116,
        costPrice: 70,
        quantity: 1,
        discountPercent: 0,
        availableStock: 10,
      },
    ];

    const totals = calculateCartTotals(items, 0, 16, true);
    expect(totals.total).toBe(116);
    expect(totals.netSubtotal).toBe(100);
    expect(totals.taxAmount).toBe(16);
    expect(totals.estimatedProfit).toBe(30);
  });

  it('calculates cash change and missing amount', () => {
    expect(calculateChange(85.5, 100)).toEqual({
      change: 14.5,
      isSufficient: true,
      missing: 0,
    });
    expect(calculateChange(85.5, 50)).toEqual({
      change: 0,
      isSufficient: false,
      missing: 35.5,
    });
  });

  it('detects low stock only on active products at or below minStock', () => {
    const base: Product = {
      id: 'p1',
      barcode: '',
      name: 'Agua',
      category: 'Bebidas',
      unit: 'pza',
      costPrice: 5,
      salePrice: 10,
      stock: 5,
      minStock: 5,
      active: true,
      updatedAt: '2026-12-12T10:00:00Z',
    };
    expect(isLowStock(base)).toBe(true);
    expect(isLowStock({ ...base, stock: 6 })).toBe(false);
    expect(isLowStock({ ...base, active: false })).toBe(false);
  });

  it('formats sequential ticket numbers', () => {
    expect(generateTicketNumber(1)).toBe('T-000001');
    expect(generateTicketNumber(245)).toBe('T-000245');
  });

  it('builds period report and daily cash drawer balance ignoring voided sales', () => {
    const now = new Date('2026-12-12T15:00:00.000Z');
    const sales: Sale[] = [
      {
        id: 's1',
        ticketNumber: 'T-000001',
        createdAt: '2026-12-12T12:00:00.000Z',
        subtotal: 100,
        discountTotal: 0,
        taxRate: 0,
        taxAmount: 0,
        total: 100,
        costTotal: 60,
        paymentMethod: 'cash',
        amountPaid: 100,
        changeGiven: 0,
        customerName: '',
        notes: '',
        status: 'completed',
        items: [
          {
            id: 'i1',
            saleId: 's1',
            productId: 'p1',
            productName: 'Refresco',
            barcode: '111',
            quantity: 5,
            unitPrice: 20,
            costPrice: 12,
            discountPercent: 0,
            subtotal: 100,
          },
        ],
      },
      {
        id: 's2',
        ticketNumber: 'T-000002',
        createdAt: '2026-12-12T13:00:00.000Z',
        subtotal: 50,
        discountTotal: 0,
        taxRate: 0,
        taxAmount: 0,
        total: 50,
        costTotal: 30,
        paymentMethod: 'card',
        amountPaid: 50,
        changeGiven: 0,
        customerName: '',
        notes: '',
        status: 'voided',
        items: [],
      },
    ];

    const movements: CashMovement[] = [
      {
        id: 'm1',
        type: 'open',
        amount: 500,
        reason: 'Apertura',
        createdAt: '2026-12-12T08:00:00.000Z',
      },
      {
        id: 'm2',
        type: 'out',
        amount: 80,
        reason: 'Hielo',
        createdAt: '2026-12-12T11:00:00.000Z',
      },
    ];

    const report = buildPeriodReport(sales, movements, 'today', now);
    expect(report.salesCount).toBe(1);
    expect(report.voidedCount).toBe(1);
    expect(report.grossSales).toBe(100);
    expect(report.estimatedProfit).toBe(40);
    expect(report.cashBalance.expectedCash).toBe(520); // 500 + 100 - 80
    expect(report.topProducts[0]).toEqual({
      productId: 'p1',
      productName: 'Refresco',
      quantitySold: 5,
      revenue: 100,
    });
  });
});

it('keeps future-day records out of current reports and honors local date boundaries', async () => {
  const { isInPeriod } = await import('../posCalculations');
  const now = new Date(2026, 11, 28, 12);
  expect(isInPeriod(new Date(2026, 11, 28, 23, 59).toISOString(), 'today', now)).toBe(true);
  expect(isInPeriod(new Date(2026, 11, 29).toISOString(), 'today', now)).toBe(false);
  expect(isInPeriod(new Date(2026, 11, 29).toISOString(), 'week', now)).toBe(false);
  expect(isInPeriod(new Date(2026, 11, 29).toISOString(), 'month', now)).toBe(false);
  expect(isInPeriod(new Date(2026, 11, 22).toISOString(), 'week', now)).toBe(true);
  expect(isInPeriod(new Date(2026, 11, 21, 23, 59).toISOString(), 'week', now)).toBe(false);
  expect(isInPeriod('invalid', 'all', now)).toBe(false);
});
