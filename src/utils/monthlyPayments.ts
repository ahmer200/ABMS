import {
  DEFAULT_AED_RATE_PKR,
  DEFAULT_CURRENT_RATE_PKR,
  ShopDataset,
} from '../types/abms';

export type MonthFilterPreset = 'this_month' | 'last_month' | 'custom_month';

export interface MonthlyPaymentRow {
  id: string;
  date: string;
  party: string;
  amountPkr: number;
  method: string;
  type: 'Received' | 'Paid';
  sourceLabel: string;
}

export function getMonthKeyFromDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getTargetMonthInfo(
  preset: MonthFilterPreset,
  customMonth: string
): { monthKey: string; label: string } {
  const now = new Date();
  if (preset === 'this_month') {
    const key = getMonthKeyFromDate(now);
    const label = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    return { monthKey: key, label: `This Month (${label})` };
  }
  if (preset === 'last_month') {
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const key = getMonthKeyFromDate(prev);
    const label = prev.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    return { monthKey: key, label: `Last Month (${label})` };
  }
  const cleanCustom = /^\d{4}-\d{2}$/.test(customMonth) ? customMonth : getMonthKeyFromDate(now);
  const [y, m] = cleanCustom.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, 1);
  const label = dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  return { monthKey: cleanCustom, label: `Custom (${label})` };
}

export function computeMonthlyPaymentsSummary(
  dataset: ShopDataset | null,
  preset: MonthFilterPreset,
  customMonth: string
): {
  monthKey: string;
  monthLabel: string;
  rows: MonthlyPaymentRow[];
  totalReceived: number;
  totalPaid: number;
  netTotal: number;
} {
  const { monthKey, label } = getTargetMonthInfo(preset, customMonth);
  if (!dataset) {
    return {
      monthKey,
      monthLabel: label,
      rows: [],
      totalReceived: 0,
      totalPaid: 0,
      netTotal: 0,
    };
  }

  const rmbRate =
    dataset.shop.rmbRatePkr ?? dataset.shop.currentRatePkr ?? DEFAULT_CURRENT_RATE_PKR;
  const aedRate = dataset.shop.aedRatePkr ?? DEFAULT_AED_RATE_PKR;
  const customerMap = new Map(dataset.customers.map((c) => [c.id, c.name]));

  const rows: MonthlyPaymentRow[] = [];

  // 1. Customer Khata Payments Received (credit > 0)
  for (const ke of dataset.khataEntries || []) {
    if ((Number(ke.credit) || 0) <= 0) continue;
    if ((ke.date || '').slice(0, 7) !== monthKey) continue;
    const rawCredit = Number(ke.credit) || 0;
    const amountPkr =
      ke.account === 'RMB'
        ? Number((rawCredit * rmbRate).toFixed(2))
        : ke.account === 'DIRHAM (AED)'
        ? Number((rawCredit * aedRate).toFixed(2))
        : rawCredit;
    rows.push({
      id: `kh_${ke.id}`,
      date: (ke.date || '').slice(0, 10),
      party: customerMap.get(ke.customerId) || 'Customer',
      amountPkr,
      method: ke.paymentMethod || ke.account || 'Cash',
      type: 'Received',
      sourceLabel: `Khata (${ke.account})`,
    });
  }

  // 2. Shipment Payments Paid
  for (const shp of dataset.shipments || []) {
    for (const sp of shp.payments || []) {
      if ((Number(sp.paidAmount) || 0) <= 0) continue;
      if ((sp.date || '').slice(0, 7) !== monthKey) continue;
      rows.push({
        id: `shp_${shp.id}_${sp.id}`,
        date: (sp.date || '').slice(0, 10),
        party: shp.supplierName || 'Shipment Supplier',
        amountPkr: Number(sp.paidAmount) || 0,
        method: sp.method || 'Cash',
        type: 'Paid',
        sourceLabel: `Shipment (${shp.mode})`,
      });
    }
  }

  // 3. Supplier Purchases Paid
  for (const pur of dataset.purchases || []) {
    if ((Number(pur.totalAmount) || 0) <= 0) continue;
    if ((pur.recPurDate || '').slice(0, 7) !== monthKey) continue;
    rows.push({
      id: `pur_${pur.id}`,
      date: (pur.recPurDate || '').slice(0, 10),
      party: pur.supplierName || 'Supplier',
      amountPkr: Number(pur.totalAmount) || 0,
      method: 'Purchase Payment',
      type: 'Paid',
      sourceLabel: `Purchase #${pur.purchaseInvoiceNo}`,
    });
  }

  // 4. Not Refunded Expense Paid & Refunded Expense Received
  for (const exp of dataset.notRefundedExpenses || []) {
    if ((Number(exp.amountPkr) || 0) <= 0) continue;
    if ((exp.date || '').slice(0, 7) === monthKey) {
      rows.push({
        id: `exp_out_${exp.id}`,
        date: (exp.date || '').slice(0, 10),
        party: exp.paidTo,
        amountPkr: Number(exp.amountPkr) || 0,
        method: `Expense (${exp.purpose})`,
        type: 'Paid',
        sourceLabel: 'Expense',
      });
    }
    if (exp.refunded && exp.refundedDate && exp.refundedDate.slice(0, 7) === monthKey) {
      rows.push({
        id: `exp_in_${exp.id}`,
        date: exp.refundedDate.slice(0, 10),
        party: exp.paidTo,
        amountPkr: Number(exp.amountPkr) || 0,
        method: `Expense Refund (${exp.purpose})`,
        type: 'Received',
        sourceLabel: 'Expense Refund',
      });
    }
  }

  rows.sort((a, b) => b.date.localeCompare(a.date));

  const totalReceived = Number(
    rows
      .filter((r) => r.type === 'Received')
      .reduce((s, r) => s + r.amountPkr, 0)
      .toFixed(2)
  );
  const totalPaid = Number(
    rows
      .filter((r) => r.type === 'Paid')
      .reduce((s, r) => s + r.amountPkr, 0)
      .toFixed(2)
  );
  const netTotal = Number((totalReceived - totalPaid).toFixed(2));

  return {
    monthKey,
    monthLabel: label,
    rows,
    totalReceived,
    totalPaid,
    netTotal,
  };
}
