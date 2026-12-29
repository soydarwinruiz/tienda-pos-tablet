export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'credit';

export type SaleStatus = 'completed' | 'voided';

export type CashMovementType = 'open' | 'in' | 'out' | 'close';

export type ReportPeriod = 'today' | 'week' | 'month' | 'all';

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

export interface Product {
  id: string;
  barcode: string;
  name: string;
  category: string;
  unit: string;
  costPrice: number;
  salePrice: number;
  stock: number;
  minStock: number;
  active: boolean;
  updatedAt: string;
}

export type ProductInput = Omit<Product, 'id' | 'updatedAt'> & {
  id?: string;
};

export interface CartItem {
  productId: string;
  barcode: string;
  name: string;
  unit: string;
  unitPrice: number;
  costPrice: number;
  quantity: number;
  discountPercent: number;
  availableStock: number;
}

export interface SaleItem {
  id: string;
  saleId: string;
  productId: string;
  productName: string;
  barcode: string;
  quantity: number;
  unitPrice: number;
  costPrice: number;
  discountPercent: number;
  subtotal: number;
}

export interface Sale {
  id: string;
  ticketNumber: string;
  createdAt: string;
  subtotal: number;
  discountTotal: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  costTotal: number;
  paymentMethod: PaymentMethod;
  amountPaid: number;
  changeGiven: number;
  customerName: string;
  notes: string;
  status: SaleStatus;
  items: SaleItem[];
}

export interface CreditPayment {
  id: string;
  saleId: string;
  amount: number;
  note: string;
  createdAt: string;
}

export interface CashMovement {
  id: string;
  type: CashMovementType;
  amount: number;
  reason: string;
  createdAt: string;
}

export interface StoreSettings {
  categories?: string[];
  storeName: string;
  storeAddress: string;
  storePhone: string;
  taxId: string;
  currencySymbol: string;
  taxRatePercent: number;
  taxIncluded: boolean;
  receiptFooter: string;
  nextTicketSeq: number;
}

export interface CartTotals {
  grossSubtotal: number;
  itemsDiscount: number;
  globalDiscount: number;
  discountTotal: number;
  netSubtotal: number;
  taxAmount: number;
  total: number;
  costTotal: number;
  estimatedProfit: number;
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  settings: StoreSettings;
  products: Product[];
  sales: Sale[];
  cashMovements: CashMovement[];
  creditPayments?: CreditPayment[];
  stockMovements?: StockMovement[];
}
