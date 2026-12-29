import { describe, expect, it } from 'vitest';
import { calculateCreditBalances, creditBalancesByCustomer } from '../creditCalculations';
import type { Sale, CreditPayment } from '../../types/pos';

function sampleSale(overrides: Partial<Sale> = {}): Sale {
  return {
    id: 'sale1', ticketNumber: '0001', createdAt: '2026-12-15T12:00:00Z',
    subtotal: 100, discountTotal: 0, taxRate: 0, taxAmount: 0, total: 100,
    costTotal: 50, paymentMethod: 'credit', amountPaid: 0, changeGiven: 0,
    customerName: 'Cliente', notes: '', status: 'completed', items: [],
    ...overrides,
  };
}

describe('cartera de fiados', () => {
  it('descuenta abonos y agrupa saldos por cliente', () => {
    const sales = [sampleSale(), sampleSale({id: 'sale2', total: 50}), sampleSale({id:'cash1', paymentMethod:'cash', total: 80})];
    const payments: CreditPayment[] = [{id:'p1',saleId:'sale1',amount:30,note:'',createdAt:'2026-12-15T13:00:00Z'}];
    const balances = calculateCreditBalances(sales,payments);
    expect(balances.map(s=>s.due)).toEqual([70,50]);
    expect(creditBalancesByCustomer(balances)).toEqual([['Cliente',120]]);
  });
  it('no considera deudas de ventas anuladas', () => {
    expect(calculateCreditBalances([sampleSale({status:'voided'})],[])).toHaveLength(0);
  });
  it('nunca muestra saldo negativo por redondeo', () => {
    expect(calculateCreditBalances([sampleSale({total:10})],[{id:'a',saleId:'sale1',amount:10.01,note:'',createdAt:'2026-12-15T13:00:00Z'}])[0].due).toBe(0);
  });
});

it('busca sin depender de mayúsculas o tildes y distingue tickets pendientes y pagados', async () => {
  const { filterCreditBalances } = await import('../creditCalculations');
  const balances = calculateCreditBalances([
    sampleSale({ id: 'a', customerName: 'José Pérez', ticketNumber: 'T-000015' }),
    sampleSale({ id: 'b', customerName: 'Ana', ticketNumber: 'T-000016' }),
  ], [{ id: 'ab', saleId: 'b', amount: 100, note: '', createdAt: '2026-12-28T13:00:00Z' }]);
  expect(filterCreditBalances(balances, 'JOSE 000015', 'pending').map(x => x.sale.id)).toEqual(['a']);
  expect(filterCreditBalances(balances, '', 'paid').map(x => x.sale.id)).toEqual(['b']);
  expect(filterCreditBalances(balances, 'Ana', 'pending')).toEqual([]);
  expect(filterCreditBalances(balances, '', 'all')).toHaveLength(2);
});

it('no fusiona silenciosamente nombres diferentes al agrupar saldos', () => {
  const balances = calculateCreditBalances([
    sampleSale({ id: 'a', customerName: 'José' }), sampleSale({ id: 'b', customerName: 'Jose' }),
  ], []);
  expect(creditBalancesByCustomer(balances)).toHaveLength(2);
});
