import { CreditPayment, Sale } from '../types/pos';
import { roundMoney } from './posCalculations';

export interface CreditSaleBalance {
  sale: Sale;
  paid: number;
  due: number;
}

/** Los saldos por cobrar son venta fiada menos abonos; una venta anulada no genera deuda. */
export function calculateCreditBalances(sales: Sale[], payments: CreditPayment[]): CreditSaleBalance[] {
  const paymentsBySale = new Map<string, number>();
  for (const payment of payments) {
    if (!Number.isFinite(payment.amount) || payment.amount <= 0) continue;
    paymentsBySale.set(payment.saleId, roundMoney((paymentsBySale.get(payment.saleId) ?? 0) + payment.amount));
  }
  return sales.filter(s => s.paymentMethod === 'credit' && s.status === 'completed').map(sale => {
    const paid = paymentsBySale.get(sale.id) ?? 0;
    return { sale, paid, due: Math.max(0, roundMoney(sale.total - paid)) };
  });
}

export function creditBalancesByCustomer(balances: CreditSaleBalance[]): [string, number][] {
  const grouped = new Map<string, number>();
  for (const row of balances) {
    if (row.due <= 0) continue;
    const name = row.sale.customerName.trim();
    grouped.set(name, roundMoney((grouped.get(name) ?? 0) + row.due));
  }
  return [...grouped].sort((a, b) => b[1] - a[1]);
}
