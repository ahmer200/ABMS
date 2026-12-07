export const APP_SHORT_NAME = 'ABMS' as const;
export const APP_FULL_NAME = 'Aqsa Business Management System' as const;
export const DEVELOPER_CREDIT = 'Developed by Ahmer Iqbal' as const;
export const LOGO_ASSET_PATH = '/assets/aistudio/1792354305419_957ebff5.png' as const;

export const SUPER_ADMIN_EMAIL = 'ahmer.iqbal.khan@gmail.com' as const;
export const SUPER_ADMIN_MOBILE = '+923320001602' as const;

export const BUSINESS_INFO = {
  companyName: 'Nazim Ahmer Nagina (N.A GEMS)',
  shortCompanyName: 'N.A GEMS',
  address: 'Shop #6, Hyderabad, Sindh, Pakistan',
  phones: '+923320001602, +92 327 3470069',
  owner: 'Ahmer Iqbal',
  invoiceFooter: 'This is computer generated bill, no signature needed. Thank you for your trust.',
} as const;

export const MEEZAN_BANK_DETAILS = {
  bankName: 'Meezan Bank',
  accountTitle: 'AHMER IQBAL',
  accountNumber: '16020109874519',
  iban: 'PK54MEZN0016020109874519',
  branch: 'LATIFABAD BRANCH-HYD',
} as const;

export const SUBSCRIPTION_PLANS = {
  monthly: {
    id: 'monthly' as const,
    title: 'Monthly Plan',
    pricePkr: 4500,
    days: 30,
    badge: '30 Days Full Pro Access',
  },
  yearly: {
    id: 'yearly' as const,
    title: 'Yearly Plan',
    pricePkr: 40000,
    days: 365,
    savingNote: 'You save Rs. 14,000 vs Monthly',
    badge: '365 Days Full Pro Access',
  },
} as const;

export const LOCK_TIMER_OPTIONS = [
  { label: 'Immediately', seconds: 0 },
  { label: 'After 30 Seconds', seconds: 30 },
  { label: 'After 1 Minute', seconds: 60 },
  { label: 'After 5 Minutes', seconds: 300 },
  { label: 'After 15 Minutes', seconds: 900 },
  { label: 'After 30 Minutes', seconds: 1800 },
  { label: 'Never Auto-Lock (Close Only)', seconds: -1 },
] as const;

export type ItemUnit = 'Pcs' | 'G';
export type UserRole = 'super_admin' | 'shop_owner' | 'staff';
export type SubscriptionPlan = 'trial' | 'monthly' | 'yearly' | 'lifetime_pro';
export type SubscriptionStatus = 'trial' | 'active' | 'expired';
export type InvoiceStatus = 'PENDING' | 'DISPATCHED';
export type InvoicePrintSize = '4x6' | '5x6' | 'A4';
export type PaymentMethod = 'JazzCash' | 'EasyPaisa' | 'Bank Transfer' | 'Cash to Admin';
export type PaymentProofStatus = 'pending' | 'approved' | 'rejected';

export type TabId =
  | 'dashboard'
  | 'inventory'
  | 'sales'
  | 'purchases'
  | 'shipments'
  | 'customerKhata'
  | 'amountInHand'
  | 'expenses'
  | 'parties'
  | 'reports'
  | 'subscription'
  | 'admin'
  | 'settings';

export type SensitiveScreenKey =
  | 'amountInHand'
  | 'customerKhata'
  | 'monthlyPayments'
  | 'notRefundedExpense';

export type ScreenPermissionMap = Partial<Record<SensitiveScreenKey, boolean>>;

export type ThemeMode = 'night' | 'day';
export type ShipmentMode = 'By Sea' | 'By Air';
export type ShipmentStatus = 'In Transit' | 'Arrived' | 'Cleared' | 'Delivered';
export type ShipmentPaymentMethod = 'Cash' | 'Bank' | 'JazzCash' | 'EasyPaisa';
export type KhataAccountType = 'LOCAL' | 'CHINA' | 'RMB' | 'DIRHAM (AED)' | 'CARRY';
export type PurchaseOrderStatus = 'DRAFT' | 'ORDERED' | 'FOLLOW_UP' | 'PARTIAL_RECEIVED' | 'RECEIVED' | 'CANCELLED';

export interface UserAccount {
  uid: string;
  fullName: string;
  mobile: string;
  email: string;
  shopId: string;
  role: UserRole;
  passwordHash: string;
  biometricEnabled: boolean;
  biometricCredentialId?: string;
  lockTimerSeconds: number;
  pinHash: string;
  screenCaptureBlocked: boolean;
  rememberMe?: boolean;
  resetOtpCode?: string;
  employeeCode?: string;
  allowedModules?: TabId[];
  inventoryScope?: 'all' | 'selected_categories';
  allowedCategories?: string[];
  hideCostPrice?: boolean;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_CURRENT_RATE_PKR = 48;
export const DEFAULT_PURCHASE_RATE_PKR = 45;
export const DEFAULT_CD_PERCENT = 45;
export const DEFAULT_G_PERCENT = 10;
export const DEFAULT_PROFIT_PERCENT = 35;
export const DEFAULT_AED_RATE_PKR = 76;

export interface Shop {
  shopId: string;
  shopName: string;
  ownerUid: string;
  ownerName: string;
  ownerEmail: string;
  ownerMobile: string;
  plan: SubscriptionPlan;
  subscriptionStatus: SubscriptionStatus;
  trialStartDate: string;
  subscriptionStartDate: string;
  subscriptionEndDate: string;
  currentRatePkr?: number;
  defaultCdPercent?: number;
  rmbRatePkr?: number;
  aedRatePkr?: number;
  screenPermissions?: Record<string, ScreenPermissionMap>;
  createdAt: string;
  updatedAt: string;
}

/** 20-Column Inventory Master Table Record + Section 1A RMB Costing */
export interface InventoryItem {
  id: string;
  shopId: string;
  skuId: string;
  skuName: string;
  size: string;
  category: string;
  subCategory: string;
  color: string;
  shape: string;
  oneTp: number;
  itemUnit: ItemUnit;
  batchNo: string;
  cent: number;
  fridge: string;
  openingWeight: number;
  openingPieces: number;
  currentStockWeight: number;
  currentStockPieces: number;
  costPrice: number;
  salePrice: number;
  recPurDate: string;
  remarks: string;
  // Section 1A RMB + Batch Fridge + Locked Purchase Rate Costing
  itemAmountRmb?: number;
  itemWeightKg?: number;
  batchFridgeRmb?: number;
  batchTotalWeightKg?: number;
  fridgePerKgRmb?: number;
  fridgeForItemRmb?: number;
  totalCostRmb?: number;
  purchaseRatePkr?: number;
  purchaseRateLocked?: boolean;
  profitPercent?: number;
  gPercent?: number;
  purchaseCostPkr?: number;
  purchaseTotalPkr?: number;
  minStockLevel?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  shopId: string;
  name: string;
  mobile: string;
  ptcl?: string;
  address: string;
  city: string;
  allowAccess?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  shopId: string;
  name: string;
  mobile: string;
  address: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceLineItem {
  id: string;
  srNo: number;
  skuId: string;
  skuName: string;
  itemUnit: ItemUnit;
  cent: number;
  quantity: number;
  price: number;
  amount: number;
  boxNo: string;
  costPrice: number;
}

export interface Invoice {
  id: string;
  shopId: string;
  invoiceNo: number;
  orderNo: string;
  date: string;
  recDate: string;
  dueDate?: string;
  reminderDone?: boolean;
  counter: string;
  customerId: string;
  customerName: string;
  customerMobile: string;
  billingAddress: string;
  cdPercent: number;
  gPercent: number;
  items: InvoiceLineItem[];
  goodsAmountTotal: number;
  courierCharges: number;
  grandTotal: number;
  status: InvoiceStatus;
  locked: boolean;
  dispatchedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreditNoteItem {
  skuId: string;
  skuName: string;
  itemUnit: ItemUnit;
  quantity: number;
  price: number;
  amount: number;
}

export interface CreditNote {
  id: string;
  shopId: string;
  invoiceId: string;
  orderNo: string;
  reason: string;
  creditAmount: number;
  items: CreditNoteItem[];
  createdByEmail: string;
  createdAt: string;
}

export interface PurchaseLineItem {
  id: string;
  skuId: string;
  skuName: string;
  size: string;
  category: string;
  subCategory: string;
  color: string;
  shape: string;
  oneTp: number;
  itemUnit: ItemUnit;
  qtyOrWeight: number;
  cent: number;
  costPrice: number;
  amount: number;
  // Section 1A RMB Costing per line
  itemAmountRmb?: number;
  itemWeightKg?: number;
  fridgeForItemRmb?: number;
  totalCostRmb?: number;
  purchaseRatePkr?: number;
  profitPercent?: number;
  gPercent?: number;
  purchaseCostPkr?: number;
  purchaseTotalPkr?: number;
}

export interface Purchase {
  id: string;
  shopId: string;
  supplierId: string;
  supplierName: string;
  supplierMobile: string;
  supplierAddress: string;
  purchaseInvoiceNo: string;
  recPurDate: string;
  batchNo: string;
  fridge: string;
  remarks: string;
  batchFridgeRmb?: number;
  batchTotalWeightKg?: number;
  fridgePerKgRmb?: number;
  purchaseRatePkr?: number;
  items: PurchaseLineItem[];
  totalAmount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StockLoss {
  id: string;
  shopId: string;
  skuId: string;
  skuName: string;
  itemUnit: ItemUnit;
  quantity: number;
  reason: string;
  date: string;
  createdAt: string;
}

export interface PaymentProof {
  id: string;
  shopId: string;
  ownerName: string;
  ownerEmail: string;
  ownerMobile: string;
  plan: 'monthly' | 'yearly';
  amountPkr: number;
  method: PaymentMethod;
  transactionId: string;
  screenshotDataUrl?: string;
  status: PaymentProofStatus;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShipmentPartyItem {
  id: string;
  partyName: string;
  itemName: string;
  quantity: number;
  weightKg: number;
  rate: number;
  amount: number;
}

export interface ShipmentPayment {
  id: string;
  date: string;
  paidAmount: number;
  method: ShipmentPaymentMethod;
  note?: string;
}

export interface Shipment {
  id: string;
  shopId: string;
  date: string;
  mode: ShipmentMode;
  boxCount: number;
  weightKg: number;
  supplierId?: string;
  supplierName: string;
  ratePerKg: number;
  amountPkr: number;
  status: ShipmentStatus;
  partyItems: ShipmentPartyItem[];
  payments: ShipmentPayment[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface KhataEntry {
  id: string;
  shopId: string;
  customerId: string;
  date: string;
  account: KhataAccountType;
  detail: string;
  debit: number;
  credit: number;
  entryKind?: 'debit' | 'payment';
  paymentMethod?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentReminder {
  id: string;
  shopId: string;
  customerId?: string;
  partyName: string;
  phone: string;
  promisedDate: string;
  balancePkr: number;
  note?: string;
  done: boolean;
  doneAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeAccessCode {
  id: string;
  shopId: string;
  code: string;
  employeeName: string;
  allowedModules: TabId[];
  inventoryScope: 'all' | 'selected_categories';
  allowedCategories: string[];
  hideCostPrice: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseOrderLineItem {
  id: string;
  skuId: string;
  skuName: string;
  isNewItem: boolean;
  category: string;
  size: string;
  color: string;
  itemUnit: ItemUnit;
  currentStock: number;
  minThreshold: number;
  orderQty: number;
  receivedQty: number;
  estimatedRatePkr: number;
  amountPkr: number;
  note?: string;
}

export interface PurchaseOrder {
  id: string;
  shopId: string;
  poNo: string;
  date: string;
  followUpDate: string;
  supplierId?: string;
  supplierName: string;
  supplierMobile: string;
  supplierAddress?: string;
  status: PurchaseOrderStatus;
  followUpNote?: string;
  items: PurchaseOrderLineItem[];
  totalEstimatedAmount: number;
  createdAt: string;
  updatedAt: string;
}

export type CashAccountGroup =
  | 'mzn_bank'
  | 'bank_1'
  | 'bank_2'
  | 'bank_3'
  | 'dasti'
  | 'cash_1'
  | 'cash_2';

export interface CashAccountTransaction {
  id: string;
  date: string;
  type: 'add' | 'remove';
  amountPkr: number;
  note: string;
  createdBy: string;
}

export interface CashAccount {
  id: string;
  shopId: string;
  group: CashAccountGroup;
  name: string;
  balancePkr: number;
  transactions: CashAccountTransaction[];
  createdAt: string;
  updatedAt: string;
}

export interface NotRefundedExpense {
  id: string;
  shopId: string;
  date: string;
  paidTo: string;
  purpose: string;
  amountPkr: number;
  refunded: boolean;
  refundedDate?: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PendingSyncOperation {
  id: string;
  shopId: string;
  collection:
    | 'shop'
    | 'user'
    | 'inventory'
    | 'customers'
    | 'suppliers'
    | 'invoices'
    | 'creditNotes'
    | 'purchases'
    | 'purchaseOrders'
    | 'stockLosses'
    | 'paymentProofs'
    | 'shipments'
    | 'khataEntries'
    | 'paymentReminders'
    | 'employeeCodes'
    | 'cashAccounts'
    | 'notRefundedExpenses';
  docId: string;
  action: 'set' | 'delete';
  payload?: Record<string, unknown>;
  createdAt: string;
  retries: number;
  lastError?: string;
}

export interface ShopDataset {
  shop: Shop;
  inventory: InventoryItem[];
  customers: Customer[];
  suppliers: Supplier[];
  invoices: Invoice[];
  creditNotes: CreditNote[];
  purchases: Purchase[];
  purchaseOrders: PurchaseOrder[];
  stockLosses: StockLoss[];
  paymentProofs: PaymentProof[];
  shipments: Shipment[];
  khataEntries: KhataEntry[];
  paymentReminders: PaymentReminder[];
  employeeCodes: EmployeeAccessCode[];
  cashAccounts: CashAccount[];
  notRefundedExpenses: NotRefundedExpense[];
}
