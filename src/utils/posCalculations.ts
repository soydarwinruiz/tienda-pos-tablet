import {
  CartItem,
  CartTotals,
  CashMovement,
  PaymentMethod,
  Product,
  ReportPeriod,
  Sale,
  StoreSettings,
} from '../types/pos';

export const DEFAULT_SETTINGS: StoreSettings = {
  storeName: 'Mi Tienda',
  storeAddress: 'Av. Principal #123',
  storePhone: '555-0100',
  taxId: '',
  currencySymbol: '$',
  taxRatePercent: 0,
  taxIncluded: true,
  receiptFooter: '¡Gracias por su compra! Vuelva pronto.',
  nextTicketSeq: 1,
};

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

export function formatCurrency(amount: number, symbol = '$'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = safe.toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${symbol}${formatted}`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('es-MX', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function generateTicketNumber(seq: number): string {
  const safeSeq = Math.max(1, Math.floor(seq));
  return `T-${String(safeSeq).padStart(6, '0')}`;
}

export function isLowStock(product: Pick<Product, 'active' | 'stock' | 'minStock'>): boolean {
  return product.active && product.stock <= product.minStock;
}

export function calculateLineSubtotal(item: Pick<CartItem, 'unitPrice' | 'quantity' | 'discountPercent'>): {
  gross: number;
  discount: number;
  net: number;
} {
  const qty = Math.max(0, item.quantity);
  const price = Math.max(0, item.unitPrice);
  const pct = clampPercent(item.discountPercent);
  const gross = roundMoney(qty * price);
  const discount = roundMoney(gross * (pct / 100));
  const net = roundMoney(gross - discount);
  return { gross, discount, net };
}

export function calculateCartTotals(
  items: CartItem[],
  globalDiscountPercent: number,
  taxRatePercent: number,
  taxIncluded: boolean
): CartTotals {
  let grossSubtotal = 0;
  let itemsDiscount = 0;
  let afterItemDiscount = 0;
  let costTotal = 0;

  for (const item of items) {
    const line = calculateLineSubtotal(item);
    grossSubtotal += line.gross;
    itemsDiscount += line.discount;
    afterItemDiscount += line.net;
    costTotal += item.costPrice * Math.max(0, item.quantity);
  }

  grossSubtotal = roundMoney(grossSubtotal);
  itemsDiscount = roundMoney(itemsDiscount);
  afterItemDiscount = roundMoney(afterItemDiscount);
  costTotal = roundMoney(costTotal);

  const safeGlobalPct = clampPercent(globalDiscountPercent);
  const globalDiscount = roundMoney(afterItemDiscount * (safeGlobalPct / 100));
  const discountedAmount = roundMoney(afterItemDiscount - globalDiscount);
  const discountTotal = roundMoney(itemsDiscount + globalDiscount);

  const safeTaxRate = Math.max(0, Number.isFinite(taxRatePercent) ? taxRatePercent : 0);

  let netSubtotal = discountedAmount;
  let taxAmount = 0;
  let total = discountedAmount;

  if (safeTaxRate > 0) {
    if (taxIncluded) {
      netSubtotal = roundMoney(discountedAmount / (1 + safeTaxRate / 100));
      taxAmount = roundMoney(discountedAmount - netSubtotal);
      total = discountedAmount;
    } else {
      netSubtotal = discountedAmount;
      taxAmount = roundMoney(discountedAmount * (safeTaxRate / 100));
      total = roundMoney(discountedAmount + taxAmount);
    }
  }

  const estimatedProfit = roundMoney(netSubtotal - costTotal);

  return {
    grossSubtotal,
    itemsDiscount,
    globalDiscount,
    discountTotal,
    netSubtotal,
    taxAmount,
    total,
    costTotal,
    estimatedProfit,
  };
}

export function calculateChange(total: number, amountPaid: number): {
  change: number;
  isSufficient: boolean;
  missing: number;
} {
  const safeTotal = roundMoney(Math.max(0, total));
  const safePaid = roundMoney(Math.max(0, Number.isFinite(amountPaid) ? amountPaid : 0));
  if (safePaid >= safeTotal) {
    return {
      change: roundMoney(safePaid - safeTotal),
      isSufficient: true,
      missing: 0,
    };
  }
  return {
    change: 0,
    isSufficient: false,
    missing: roundMoney(safeTotal - safePaid),
  };
}

export function isInPeriod(isoDate: string, period: ReportPeriod, now = new Date()): boolean {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return false;
  if (period === 'all') return true;
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (date >= endOfToday) return false;

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  if (period === 'today') {
    return date >= startOfToday;
  }
  if (period === 'week') {
    const sevenDaysAgo = new Date(startOfToday);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    return date >= sevenDaysAgo;
  }
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  return date >= startOfMonth;
}

export interface TopProductSummary {
  productId: string;
  productName: string;
  quantitySold: number;
  revenue: number;
}

export interface DailyReport {
  salesCount: number;
  voidedCount: number;
  grossSales: number;
  discountsGiven: number;
  taxCollected: number;
  totalCost: number;
  estimatedProfit: number;
  averageTicket: number;
  byPaymentMethod: Record<PaymentMethod, { count: number; total: number }>;
  topProducts: TopProductSummary[];
  cashBalance: {
    openedAmount: number;
    cashSales: number;
    cashIn: number;
    cashOut: number;
    expectedCash: number;
  };
}

export function buildPeriodReport(
  sales: Sale[],
  cashMovements: CashMovement[],
  period: ReportPeriod,
  now = new Date()
): DailyReport {
  const periodSales = sales.filter((s) => isInPeriod(s.createdAt, period, now));
  const completedSales = periodSales.filter((s) => s.status === 'completed');
  const voidedCount = periodSales.length - completedSales.length;

  let grossSales = 0;
  let discountsGiven = 0;
  let taxCollected = 0;
  let totalCost = 0;

  const byPaymentMethod: Record<PaymentMethod, { count: number; total: number }> = {
    cash: { count: 0, total: 0 },
    card: { count: 0, total: 0 },
    transfer: { count: 0, total: 0 },
    credit: { count: 0, total: 0 },
  };

  const productMap = new Map<string, TopProductSummary>();

  for (const sale of completedSales) {
    grossSales += sale.total;
    discountsGiven += sale.discountTotal;
    taxCollected += sale.taxAmount;
    totalCost += sale.costTotal;

    byPaymentMethod[sale.paymentMethod].count += 1;
    byPaymentMethod[sale.paymentMethod].total = roundMoney(
      byPaymentMethod[sale.paymentMethod].total + sale.total
    );

    for (const item of sale.items) {
      const existing = productMap.get(item.productId);
      if (existing) {
        existing.quantitySold += item.quantity;
        existing.revenue = roundMoney(existing.revenue + item.subtotal);
      } else {
        productMap.set(item.productId, {
          productId: item.productId,
          productName: item.productName,
          quantitySold: item.quantity,
          revenue: roundMoney(item.subtotal),
        });
      }
    }
  }

  grossSales = roundMoney(grossSales);
  discountsGiven = roundMoney(discountsGiven);
  taxCollected = roundMoney(taxCollected);
  totalCost = roundMoney(totalCost);

  const netBeforeTax = roundMoney(grossSales - taxCollected);
  const estimatedProfit = roundMoney(netBeforeTax - totalCost);
  const averageTicket = completedSales.length > 0 ? roundMoney(grossSales / completedSales.length) : 0;

  const topProducts = Array.from(productMap.values())
    .sort((a, b) => b.quantitySold - a.quantitySold || b.revenue - a.revenue)
    .slice(0, 8);

  // Cash balance is always computed for today's active cash drawer
  const todaySales = sales.filter((s) => s.status === 'completed' && isInPeriod(s.createdAt, 'today', now));
  const todayCashSales = roundMoney(
    todaySales
      .filter((s) => s.paymentMethod === 'cash')
      .reduce((acc, s) => acc + s.total, 0)
  );

  const todayMovements = cashMovements.filter((m) => isInPeriod(m.createdAt, 'today', now));
  let openedAmount = 0;
  let cashIn = 0;
  let cashOut = 0;
  for (const m of todayMovements) {
    if (m.type === 'open') openedAmount += m.amount;
    else if (m.type === 'in') cashIn += m.amount;
    else if (m.type === 'out') cashOut += m.amount;
  }

  openedAmount = roundMoney(openedAmount);
  cashIn = roundMoney(cashIn);
  cashOut = roundMoney(cashOut);
  const expectedCash = roundMoney(openedAmount + todayCashSales + cashIn - cashOut);

  return {
    salesCount: completedSales.length,
    voidedCount,
    grossSales,
    discountsGiven,
    taxCollected,
    totalCost,
    estimatedProfit,
    averageTicket,
    byPaymentMethod,
    topProducts,
    cashBalance: {
      openedAmount,
      cashSales: todayCashSales,
      cashIn,
      cashOut,
      expectedCash,
    },
  };
}

export function paymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'cash':
      return 'Efectivo';
    case 'card':
      return 'Tarjeta';
    case 'transfer':
      return 'Transferencia';
    case 'credit':
      return 'Fiado';
  }
}
