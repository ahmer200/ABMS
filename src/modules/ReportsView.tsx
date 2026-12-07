import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, MessageCircle, Printer } from 'lucide-react';
import { MonthlyPaymentsCard } from '../components/MonthlyPaymentsCard';
import { WhatsAppShareModal } from '../components/WhatsAppShareModal';
import { useAbms } from '../context/AbmsContext';
import { BUSINESS_INFO, ItemUnit } from '../types/abms';
import { formatDateTimeWithDay, formatMoneyPkr, formatQty, todayIsoDate } from '../utils/crypto';
import {
  exportReportTableExcel,
  exportReportTablePdf,
  PreparedWhatsAppShare,
  printReportHtml,
  shareReportOnWhatsApp,
} from '../utils/exporters';

type ReportTab = 'movement' | 'costing' | 'daily_sale' | 'customer_ledger' | 'purchase' | 'profit';

interface MovementRow {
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
  opening: number;
  purchase: number;
  lost: number;
  sold: number;
  closing: number;
  dispatchedInvNos: string;
  pendingInvNos: string;
  recPurDate: string;
  remarks: string;
}

export const ReportsView: React.FC = () => {
  const { activeShopDataset } = useAbms();
  const inventory = activeShopDataset?.inventory || [];
  const invoices = activeShopDataset?.invoices || [];
  const purchases = activeShopDataset?.purchases || [];
  const losses = activeShopDataset?.stockLosses || [];
  const customers = activeShopDataset?.customers || [];
  const creditNotes = activeShopDataset?.creditNotes || [];

  const [reportTab, setReportTab] = useState<ReportTab>('movement');
  const [fromDate, setFromDate] = useState('2025-01-01');
  const [toDate, setToDate] = useState(todayIsoDate());

  // Filters shared/specific
  const [fSku, setFSku] = useState('');
  const [fCategory, setFCategory] = useState('');
  const [fSubCategory, setFSubCategory] = useState('');
  const [fColor, setFColor] = useState('');
  const [fShape, setFShape] = useState('');
  const [fSize, setFSize] = useState('');
  const [fBatch, setFBatch] = useState('');
  const [fUnit, setFUnit] = useState<'' | ItemUnit>('');

  // Report B: Strict Unit Selector (G vs Pcs)
  const [costingUnit, setCostingUnit] = useState<ItemUnit>('G');

  // Customer Ledger selector
  const [ledgerCust, setLedgerCust] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [pendingWaShare, setPendingWaShare] = useState<PreparedWhatsAppShare | null>(null);

  const dateTimeStr = formatDateTimeWithDay();

  // --- REPORT A: INVOICE WISE DAILY STOCK MOVEMENT REPORT ---
  const movementData = useMemo(() => {
    const inRange = (d: string) => (!fromDate || d >= fromDate) && (!toDate || d <= toDate);

    const rows: MovementRow[] = inventory
      .filter((item) => {
        if (fSku && !`${item.skuId} ${item.skuName}`.toLowerCase().includes(fSku.toLowerCase())) return false;
        if (fCategory && !item.category.toLowerCase().includes(fCategory.toLowerCase())) return false;
        if (fSubCategory && !item.subCategory.toLowerCase().includes(fSubCategory.toLowerCase())) return false;
        if (fColor && !item.color.toLowerCase().includes(fColor.toLowerCase())) return false;
        if (fShape && !item.shape.toLowerCase().includes(fShape.toLowerCase())) return false;
        if (fUnit && item.itemUnit !== fUnit) return false;
        return true;
      })
      .map((item) => {
        const opening = item.itemUnit === 'G' ? item.openingWeight : item.openingPieces;
        const purchase = purchases
          .filter((p) => inRange(p.recPurDate))
          .flatMap((p) => p.items)
          .filter((li) => li.skuId === item.skuId)
          .reduce((s, li) => s + li.qtyOrWeight, 0);

        const lost = losses
          .filter((l) => inRange(l.date) && l.skuId === item.skuId)
          .reduce((s, l) => s + l.quantity, 0);

        // ONLY Dispatched invoices deduct from Closing Stock
        const dispatchedMatches = invoices.filter(
          (inv) => inRange(inv.date) && inv.status === 'DISPATCHED' && inv.items.some((li) => li.skuId === item.skuId)
        );
        const pendingMatches = invoices.filter(
          (inv) => inRange(inv.date) && inv.status === 'PENDING' && inv.items.some((li) => li.skuId === item.skuId)
        );

        const sold = dispatchedMatches
          .flatMap((inv) => inv.items)
          .filter((li) => li.skuId === item.skuId)
          .reduce((s, li) => s + li.quantity, 0);

        const closing = Number((opening + purchase - lost - sold).toFixed(3));

        return {
          skuId: item.skuId,
          skuName: item.skuName,
          size: item.size,
          category: item.category,
          subCategory: item.subCategory,
          color: item.color,
          shape: item.shape,
          oneTp: item.oneTp,
          itemUnit: item.itemUnit,
          batchNo: item.batchNo,
          opening,
          purchase,
          lost,
          sold,
          closing,
          dispatchedInvNos: dispatchedMatches.map((i) => `#${i.orderNo}`).join(', ') || '-',
          pendingInvNos: pendingMatches.map((i) => `#${i.orderNo}`).join(', ') || '-',
          recPurDate: item.recPurDate,
          remarks: item.remarks,
        };
      });

    const pcsRows = rows.filter((r) => r.itemUnit === 'Pcs');
    const gRows = rows.filter((r) => r.itemUnit === 'G');

    const sumCols = (list: MovementRow[]) => ({
      opening: list.reduce((s, r) => s + r.opening, 0),
      purchase: list.reduce((s, r) => s + r.purchase, 0),
      lost: list.reduce((s, r) => s + r.lost, 0),
      sold: list.reduce((s, r) => s + r.sold, 0),
      closing: list.reduce((s, r) => s + r.closing, 0),
    });

    return {
      pcsRows,
      gRows,
      pcsTotals: sumCols(pcsRows),
      gTotals: sumCols(gRows),
    };
  }, [inventory, purchases, losses, invoices, fromDate, toDate, fSku, fCategory, fSubCategory, fColor, fShape, fUnit]);

  const movementHeaders = [
    'SKU Item ID',
    'SKU Item Name',
    'Size',
    'Category',
    'Sub-category',
    'Color',
    'Shape',
    '1TP',
    'Item Unit',
    'Batch #',
    'Opening',
    'Purchase/Shipment Rec',
    'Lost/Damaged',
    'Sold',
    'Closing',
    'Inv #',
    'Un-Dispatched Inv #',
    'Rec/Pur Date',
    'REMARKS',
  ];

  const movementExportRows = useMemo(() => {
    const toArray = (r: MovementRow): Array<string | number> => [
      r.skuId,
      r.skuName,
      r.size || '-',
      r.category || '-',
      r.subCategory || '-',
      r.color || '-',
      r.shape || '-',
      formatQty(r.oneTp),
      r.itemUnit,
      r.batchNo || '-',
      formatQty(r.opening),
      formatQty(r.purchase),
      formatQty(r.lost),
      formatQty(r.sold),
      formatQty(r.closing),
      r.dispatchedInvNos,
      r.pendingInvNos,
      r.recPurDate || '-',
      r.remarks || '-',
    ];

    const out: Array<Array<string | number>> = [];
    if (movementData.pcsRows.length > 0) {
      movementData.pcsRows.forEach((r) => out.push(toArray(r)));
      out.push([
        'TOTAL Pcs',
        `(${movementData.pcsRows.length} items)`,
        '',
        '',
        '',
        '',
        '',
        '',
        'Pcs',
        '',
        formatQty(movementData.pcsTotals.opening),
        formatQty(movementData.pcsTotals.purchase),
        formatQty(movementData.pcsTotals.lost),
        formatQty(movementData.pcsTotals.sold),
        formatQty(movementData.pcsTotals.closing),
        '',
        '',
        '',
        '',
      ]);
      out.push(new Array(19).fill('')); // Blank row between Pcs and G groups
    }

    if (movementData.gRows.length > 0) {
      movementData.gRows.forEach((r) => out.push(toArray(r)));
      out.push([
        'TOTAL G',
        `(${movementData.gRows.length} items)`,
        '',
        '',
        '',
        '',
        '',
        '',
        'G',
        '',
        formatQty(movementData.gTotals.opening),
        formatQty(movementData.gTotals.purchase),
        formatQty(movementData.gTotals.lost),
        formatQty(movementData.gTotals.sold),
        formatQty(movementData.gTotals.closing),
        '',
        '',
        '',
        '',
      ]);
      out.push(new Array(19).fill(''));
    }

    // Separate Grand Total rows at end
    out.push([
      'GRAND TOTAL Pcs',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      'Pcs',
      '',
      formatQty(movementData.pcsTotals.opening),
      formatQty(movementData.pcsTotals.purchase),
      formatQty(movementData.pcsTotals.lost),
      formatQty(movementData.pcsTotals.sold),
      formatQty(movementData.pcsTotals.closing),
      '',
      '',
      '',
      '',
    ]);
    out.push([
      'GRAND TOTAL G',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      'G',
      '',
      formatQty(movementData.gTotals.opening),
      formatQty(movementData.gTotals.purchase),
      formatQty(movementData.gTotals.lost),
      formatQty(movementData.gTotals.sold),
      formatQty(movementData.gTotals.closing),
      '',
      '',
      '',
      '',
    ]);
    return out;
  }, [movementData]);

  // --- REPORT B: AMOUNT WISE BY GRAM OR PIECES - COSTING REPORT ---
  const costingData = useMemo(() => {
    const filtered = inventory.filter((item) => {
      if (item.itemUnit !== costingUnit) return false; // Never mix G and Pcs
      if (fCategory && !item.category.toLowerCase().includes(fCategory.toLowerCase())) return false;
      if (fSubCategory && !item.subCategory.toLowerCase().includes(fSubCategory.toLowerCase())) return false;
      if (fColor && !item.color.toLowerCase().includes(fColor.toLowerCase())) return false;
      if (fShape && !item.shape.toLowerCase().includes(fShape.toLowerCase())) return false;
      if (fSize && !item.size.toLowerCase().includes(fSize.toLowerCase())) return false;
      if (fBatch && !item.batchNo.toLowerCase().includes(fBatch.toLowerCase())) return false;
      if (fromDate && item.recPurDate && item.recPurDate < fromDate) return false;
      if (toDate && item.recPurDate && item.recPurDate > toDate) return false;
      return true;
    });

    const items = filtered.map((item) => {
      const totalMeasure = costingUnit === 'G' ? item.currentStockWeight : item.currentStockPieces;
      const totalAmount = Number((totalMeasure * item.costPrice).toFixed(2));
      const costingPerUnit = totalMeasure > 0 ? Number((totalAmount / totalMeasure).toFixed(2)) : item.costPrice;
      const profitPerUnit = Number((item.salePrice - costingPerUnit).toFixed(2));
      return {
        ...item,
        totalMeasure,
        totalAmount,
        costingPerUnit,
        profitPerUnit,
      };
    });

    // Category-wise summary
    const catMap = new Map<string, { category: string; measure: number; amount: number; profit: number }>();
    items.forEach((it) => {
      const key = it.category || 'Uncategorized';
      const cur = catMap.get(key) || { category: key, measure: 0, amount: 0, profit: 0 };
      cur.measure += it.totalMeasure;
      cur.amount += it.totalAmount;
      cur.profit += it.profitPerUnit * it.totalMeasure;
      catMap.set(key, cur);
    });

    const categories = Array.from(catMap.values()).map((c) => ({
      ...c,
      avgCosting: c.measure > 0 ? c.amount / c.measure : 0,
    }));

    const grandMeasure = items.reduce((s, x) => s + x.totalMeasure, 0);
    const grandAmount = items.reduce((s, x) => s + x.totalAmount, 0);
    const avgCosting = grandMeasure > 0 ? grandAmount / grandMeasure : 0;

    return { items, categories, grandMeasure, grandAmount, avgCosting };
  }, [inventory, costingUnit, fCategory, fSubCategory, fColor, fShape, fSize, fBatch, fromDate, toDate]);

  // --- REPORT C: OTHER REPORTS ---
  const filteredInvoices = useMemo(
    () =>
      invoices.filter(
        (inv) => (!fromDate || inv.date >= fromDate) && (!toDate || inv.date <= toDate) && (!ledgerCust || inv.customerName === ledgerCust)
      ),
    [invoices, fromDate, toDate, ledgerCust]
  );

  const profitRows = useMemo(() => {
    return filteredInvoices.flatMap((inv) =>
      inv.items.map((li) => {
        const baseCostTotal = li.costPrice * li.quantity;
        const profit = Number((li.amount - baseCostTotal).toFixed(2));
        return {
          date: inv.date,
          orderNo: inv.orderNo,
          status: inv.status,
          customerName: inv.customerName,
          skuName: li.skuName,
          qty: `${formatQty(li.quantity)} ${li.itemUnit}`,
          cdG: `${inv.cdPercent ?? 45}% + ${inv.gPercent ?? 10}%`,
          costTotal: baseCostTotal,
          saleTotal: li.amount,
          profit,
        };
      })
    );
  }, [filteredInvoices]);

  const filteredPurchases = useMemo(
    () => purchases.filter((p) => (!fromDate || p.recPurDate >= fromDate) && (!toDate || p.recPurDate <= toDate)),
    [purchases, fromDate, toDate]
  );

  const handleWhatsAppShareReport = async (params: {
    title: string;
    subtitle?: string;
    summary: string;
    headers: string[];
    rows: Array<Array<string | number>>;
    filename: string;
  }) => {
    const res = await shareReportOnWhatsApp(params);
    if (res.mode === 'shared') {
      setToastMsg(`${params.title} 8K HD JPEG (${res.width}×${res.height}) sent to WhatsApp!`);
    } else if (res.mode === 'needs_chooser' && res.prepared) {
      setPendingWaShare(res.prepared);
      setToastMsg(`${params.title} 8K HD JPEG (${res.width}×${res.height}) ready — choose WhatsApp, WhatsApp Business, or Dual WhatsApp.`);
    } else {
      setToastMsg('WhatsApp share cancelled.');
    }
  };

  return (
    <div className="space-y-4">
      {toastMsg && (
        <div className="flex items-center justify-between rounded-xl border border-[#FFD700] bg-[#12233F] px-4 py-2.5 text-xs font-bold text-[#F3CE68]">
          <span>{toastMsg}</span>
          <button type="button" onClick={() => setToastMsg(null)} className="underline ml-3 font-bold text-[#F3CE68]">
            Dismiss
          </button>
        </div>
      )}

      {/* Monthly Payments Total Card (Gated by Admin Allow) */}
      <MonthlyPaymentsCard />

      {/* Report Type Selector */}
      <div className="rounded-xl border border-[#D4AF37]/40 bg-[#12233F] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold text-[#F3CE68]">7. ABMS Reports Center</h2>
          <span className="text-xs font-mono-num text-[#CBD5E1]">{dateTimeStr}</span>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['movement', 'A) Invoice Wise Daily Stock Movement'],
              ['costing', 'B) Amount Wise (Gram / Pieces) Costing'],
              ['daily_sale', 'C1) Daily Sale Report'],
              ['customer_ledger', 'C2) Customer Ledger'],
              ['purchase', 'C3) Purchase Report'],
              ['profit', 'C4) Profit Report (CD / G%)'],
            ] as Array<[ReportTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setReportTab(id)}
              className={`min-h-[40px] rounded-xl px-3.5 text-xs border transition-colors ${
                reportTab === id ? 'abms-gold-btn' : 'abms-btn-secondary'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Common Date & Attribute Filters */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8 pt-1">
          <div>
            <label className="block text-[10px] font-bold text-[#CBD5E1] mb-0.5">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full min-h-[36px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#CBD5E1] mb-0.5">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full min-h-[36px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC]"
            />
          </div>
          <input
            value={fSku}
            onChange={(e) => setFSku(e.target.value)}
            placeholder="SKU..."
            className="min-h-[36px] self-end rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8]"
          />
          <input
            value={fCategory}
            onChange={(e) => setFCategory(e.target.value)}
            placeholder="Category..."
            className="min-h-[36px] self-end rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8]"
          />
          <input
            value={fSubCategory}
            onChange={(e) => setFSubCategory(e.target.value)}
            placeholder="Sub-category..."
            className="min-h-[36px] self-end rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8]"
          />
          <input
            value={fColor}
            onChange={(e) => setFColor(e.target.value)}
            placeholder="Color..."
            className="min-h-[36px] self-end rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8]"
          />
          <input
            value={fShape}
            onChange={(e) => setFShape(e.target.value)}
            placeholder="Shape..."
            className="min-h-[36px] self-end rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8]"
          />
          {reportTab === 'movement' ? (
            <select
              value={fUnit}
              onChange={(e) => setFUnit(e.target.value as '' | ItemUnit)}
              className="min-h-[36px] self-end rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC]"
            >
              <option value="">All Units (Pcs + G)</option>
              <option value="Pcs">Pcs Only</option>
              <option value="G">G Only</option>
            </select>
          ) : (
            <input
              value={fBatch}
              onChange={(e) => setFBatch(e.target.value)}
              placeholder="Batch #..."
              className="min-h-[36px] self-end rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8]"
            />
          )}
        </div>
      </div>

      {/* REPORT A: INVOICE WISE DAILY STOCK MOVEMENT */}
      {reportTab === 'movement' && (
        <div className="rounded-xl border border-[#D4AF37]/50 bg-[#12233F] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#F3CE68]">
                N.A Gem's / ABMS - Invoice Wise Daily Stock Movement Report
              </h3>
              <p className="text-xs text-[#CBD5E1]">
                {fromDate} To {toDate} | {dateTimeStr}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  void exportReportTablePdf({
                    title: 'Invoice Wise Daily Stock Movement Report',
                    subtitle: `${fromDate} To ${toDate} | ${dateTimeStr}`,
                    headers: movementHeaders,
                    rows: movementExportRows,
                    filename: `ABMS_Stock_Movement_${todayIsoDate()}`,
                    landscape: true,
                  })
                }
                className="min-h-[38px] flex items-center gap-1.5 rounded-lg px-3 text-xs abms-btn-secondary"
              >
                <FileText className="h-3.5 w-3.5 text-[#F3CE68]" /> PDF
              </button>
              <button
                type="button"
                onClick={() =>
                  exportReportTableExcel({
                    title: 'Invoice Wise Daily Stock Movement Report',
                    subtitle: `${fromDate} To ${toDate} | ${dateTimeStr}`,
                    headers: movementHeaders,
                    rows: movementExportRows,
                    filename: `ABMS_Stock_Movement_${todayIsoDate()}`,
                  })
                }
                className="min-h-[38px] flex items-center gap-1.5 rounded-lg px-3 text-xs abms-btn-secondary"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#F3CE68]" /> Excel
              </button>
              <button
                type="button"
                onClick={() =>
                  printReportHtml({
                    title: 'Invoice Wise Daily Stock Movement Report',
                    subtitle: `${fromDate} To ${toDate} | ${dateTimeStr}`,
                    headers: movementHeaders,
                    rows: movementExportRows,
                  })
                }
                className="min-h-[38px] flex items-center gap-1.5 rounded-lg px-3 text-xs abms-btn-secondary"
              >
                <Printer className="h-3.5 w-3.5 text-[#F3CE68]" /> Print A4
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleWhatsAppShareReport({
                    title: 'Invoice Wise Daily Stock Movement Report',
                    subtitle: `${fromDate} To ${toDate} | ${dateTimeStr}`,
                    summary: `Range: ${fromDate} to ${toDate}\nGrand Total Pcs Closing: ${formatQty(movementData.pcsTotals.closing)} Pcs\nGrand Total G Closing: ${formatQty(movementData.gTotals.closing)} G`,
                    headers: movementHeaders,
                    rows: movementExportRows,
                    filename: `ABMS_Stock_Movement_${todayIsoDate()}`,
                  })
                }
                className="min-h-[38px] flex items-center gap-1.5 rounded-lg px-3 text-xs abms-btn-whatsapp"
              >
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40 bg-[#0A1428]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D4AF37] bg-[#12233F] text-[#CBD5E1]">
                <tr>
                  {movementHeaders.map((h) => (
                    <th key={h} className="p-2 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                {movementExportRows.map((row, idx) => {
                  const first = String(row[0] ?? '');
                  const isBlank = row.every((c) => c === '');
                  const isTotal = first.includes('TOTAL');
                  if (isBlank) {
                    return (
                      <tr key={`blank-${idx}`}>
                        <td colSpan={19} className="h-4 bg-[#12233F]/40" />
                      </tr>
                    );
                  }
                  return (
                    <tr
                      key={`mov-${idx}`}
                      className={
                        isTotal
                          ? 'bg-[#12233F] font-extrabold text-[#F3CE68] [&>td]:text-[#F3CE68]'
                          : 'hover:bg-[#12233F]/50'
                      }
                    >
                      {row.map((cell, ci) => (
                        <td key={ci} className="p-2 whitespace-nowrap font-mono-num">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* REPORT B: AMOUNT WISE BY GRAM OR PIECES - COSTING REPORT */}
      {reportTab === 'costing' && (
        <div className="rounded-xl border border-[#D4AF37]/50 bg-[#12233F] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-[#F3CE68]">
                Amount Wise By Gram or Pieces — Costing Report
              </h3>
              <p className="text-xs font-bold text-[#CBD5E1] mt-0.5">
                {costingUnit === 'G' ? 'Costing is showing Per Gram' : 'Costing is showing Per Piece'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-[#CBD5E1] font-semibold">Specs Unit:</label>
              <select
                value={costingUnit}
                onChange={(e) => setCostingUnit(e.target.value as ItemUnit)}
                className="min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-extrabold text-[#F8FAFC]"
              >
                <option value="G">Gram (G Only)</option>
                <option value="Pcs">Pieces (Pcs Only)</option>
              </select>
              <input
                value={fSize}
                onChange={(e) => setFSize(e.target.value)}
                placeholder="Size..."
                className="w-24 min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8]"
              />
              <button
                type="button"
                onClick={() =>
                  void exportReportTablePdf({
                    title: `Amount Wise Costing Report (${costingUnit === 'G' ? 'Per Gram' : 'Per Piece'})`,
                    subtitle: `${costingUnit === 'G' ? 'Costing is showing Per Gram' : 'Costing is showing Per Piece'} | ${dateTimeStr}`,
                    headers: [
                      'SKU Name',
                      'Category',
                      costingUnit === 'G' ? 'Total Weight (Gram)' : 'Total Pieces',
                      'Total Amount',
                      costingUnit === 'G' ? 'Costing Per Gram' : 'Costing Per Piece',
                      'Sale Price',
                      'Profit / Unit',
                    ],
                    rows: [
                      ...costingData.items.map((it) => [
                        it.skuName,
                        it.category || '-',
                        formatQty(it.totalMeasure),
                        formatMoneyPkr(it.totalAmount),
                        formatMoneyPkr(it.costingPerUnit),
                        formatMoneyPkr(it.salePrice),
                        formatMoneyPkr(it.profitPerUnit),
                      ]),
                      [
                        'GRAND TOTAL',
                        '',
                        formatQty(costingData.grandMeasure),
                        formatMoneyPkr(costingData.grandAmount),
                        formatMoneyPkr(costingData.avgCosting),
                        '',
                        '',
                      ],
                    ],
                    filename: `ABMS_Costing_${costingUnit}_${todayIsoDate()}`,
                  })
                }
                className="min-h-[38px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-secondary"
              >
                <FileText className="h-3.5 w-3.5 text-[#F3CE68]" /> PDF
              </button>
              <button
                type="button"
                onClick={() =>
                  exportReportTableExcel({
                    title: `Amount Wise Costing Report (${costingUnit})`,
                    headers: [
                      'SKU Name',
                      'Category',
                      costingUnit === 'G' ? 'Total Weight (Gram)' : 'Total Pieces',
                      'Total Amount',
                      costingUnit === 'G' ? 'Costing Per Gram' : 'Costing Per Piece',
                      'Sale Price',
                      'Profit / Unit',
                    ],
                    rows: costingData.items.map((it) => [
                      it.skuName,
                      it.category || '-',
                      it.totalMeasure,
                      it.totalAmount,
                      it.costingPerUnit,
                      it.salePrice,
                      it.profitPerUnit,
                    ]),
                    filename: `ABMS_Costing_${costingUnit}_${todayIsoDate()}`,
                  })
                }
                className="min-h-[38px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-secondary"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#F3CE68]" /> Excel
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleWhatsAppShareReport({
                    title: `Amount Wise Costing Report (${costingUnit === 'G' ? 'Per Gram' : 'Per Piece'})`,
                    subtitle: `${costingUnit === 'G' ? 'Costing is showing Per Gram' : 'Costing is showing Per Piece'} | ${dateTimeStr}`,
                    summary: `Total ${costingUnit === 'G' ? 'Weight' : 'Pieces'}: ${formatQty(costingData.grandMeasure)} ${costingUnit}\nTotal Cost Amount: PKR ${formatMoneyPkr(costingData.grandAmount)}\nAverage Costing: PKR ${formatMoneyPkr(costingData.avgCosting)} / ${costingUnit}`,
                    headers: [
                      'SKU Name',
                      'Category',
                      costingUnit === 'G' ? 'Total Weight (Gram)' : 'Total Pieces',
                      'Total Amount',
                      costingUnit === 'G' ? 'Costing Per Gram' : 'Costing Per Piece',
                      'Sale Price',
                      'Profit / Unit',
                    ],
                    rows: [
                      ...costingData.items.map((it) => [
                        it.skuName,
                        it.category || '-',
                        formatQty(it.totalMeasure),
                        formatMoneyPkr(it.totalAmount),
                        formatMoneyPkr(it.costingPerUnit),
                        formatMoneyPkr(it.salePrice),
                        formatMoneyPkr(it.profitPerUnit),
                      ]),
                      [
                        'GRAND TOTAL',
                        `${costingData.items.length} Items`,
                        formatQty(costingData.grandMeasure),
                        formatMoneyPkr(costingData.grandAmount),
                        formatMoneyPkr(costingData.avgCosting),
                        '',
                        '',
                      ],
                    ],
                    filename: `ABMS_Costing_${costingUnit}_${todayIsoDate()}`,
                  })
                }
                className="min-h-[38px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-whatsapp"
              >
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40 bg-[#0A1428]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D4AF37] bg-[#12233F] text-[#CBD5E1]">
                <tr>
                  <th className="p-2.5">SKU Name</th>
                  <th className="p-2.5">Category</th>
                  <th className="p-2.5 text-right">{costingUnit === 'G' ? 'Total Weight (Gram)' : 'Total Pieces'}</th>
                  <th className="p-2.5 text-right">Total Amount</th>
                  <th className="p-2.5 text-right">{costingUnit === 'G' ? 'Costing Per Gram' : 'Costing Per Piece'}</th>
                  <th className="p-2.5 text-right">Sale Price</th>
                  <th className="p-2.5 text-right">Profit (Sale - Costing)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                {costingData.items.map((it) => (
                  <tr key={it.id} className="hover:bg-[#12233F]/50">
                    <td className="p-2.5 font-semibold text-[#F8FAFC]">{it.skuName}</td>
                    <td className="p-2.5">{it.category || '-'}</td>
                    <td className="p-2.5 text-right font-mono-num">
                      {formatQty(it.totalMeasure)} {costingUnit}
                    </td>
                    <td className="p-2.5 text-right font-mono-num">PKR {formatMoneyPkr(it.totalAmount)}</td>
                    <td className="p-2.5 text-right font-mono-num font-bold text-[#F8FAFC]">
                      PKR {formatMoneyPkr(it.costingPerUnit)}
                    </td>
                    <td className="p-2.5 text-right font-mono-num">PKR {formatMoneyPkr(it.salePrice)}</td>
                    <td className="p-2.5 text-right font-mono-num font-bold text-[#F8FAFC]">
                      PKR {formatMoneyPkr(it.profitPerUnit)}
                    </td>
                  </tr>
                ))}
                <tr className="bg-[#12233F] font-extrabold text-[#F3CE68] [&>td]:text-[#F3CE68]">
                  <td className="p-2.5">GRAND TOTAL ({costingUnit})</td>
                  <td className="p-2.5">{costingData.items.length} Items</td>
                  <td className="p-2.5 text-right font-mono-num">
                    {formatQty(costingData.grandMeasure)} {costingUnit}
                  </td>
                  <td className="p-2.5 text-right font-mono-num">PKR {formatMoneyPkr(costingData.grandAmount)}</td>
                  <td className="p-2.5 text-right font-mono-num">
                    Avg: PKR {formatMoneyPkr(costingData.avgCosting)}
                  </td>
                  <td className="p-2.5" colSpan={2} />
                </tr>
              </tbody>
            </table>
          </div>

          {/* Category-wise Summary */}
          {costingData.categories.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-[#CBD5E1] mb-2">Category-wise Costing Totals</h4>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {costingData.categories.map((c) => (
                  <div key={c.category} className="rounded-lg border border-[#D4AF37]/40 bg-[#0A1428] p-3 text-xs">
                    <div className="font-bold text-[#F3CE68]">{c.category}</div>
                    <div className="mt-1 flex justify-between text-[#CBD5E1]">
                      <span>Total {costingUnit}:</span>
                      <span className="font-mono-num text-[#F8FAFC]">{formatQty(c.measure)}</span>
                    </div>
                    <div className="flex justify-between text-[#CBD5E1]">
                      <span>Total Amount:</span>
                      <span className="font-mono-num text-[#F8FAFC]">PKR {formatMoneyPkr(c.amount)}</span>
                    </div>
                    <div className="flex justify-between text-[#CBD5E1]">
                      <span>Avg Costing:</span>
                      <span className="font-mono-num font-bold text-[#F3CE68]">PKR {formatMoneyPkr(c.avgCosting)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* REPORT C1 & C2: DAILY SALE / CUSTOMER LEDGER */}
      {(reportTab === 'daily_sale' || reportTab === 'customer_ledger') && (
        <div className="rounded-xl border border-[#D4AF37]/50 bg-[#12233F] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-[#F3CE68]">
              {reportTab === 'daily_sale' ? 'Daily Sale Report' : 'Customer Ledger Report'}
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {reportTab === 'customer_ledger' && (
                <select
                  value={ledgerCust}
                  onChange={(e) => setLedgerCust(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC]"
                >
                  <option value="">All Customers</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() =>
                  void exportReportTablePdf({
                    title: reportTab === 'daily_sale' ? 'Daily Sale Report' : 'Customer Ledger Report',
                    subtitle: `${fromDate} To ${toDate}`,
                    headers: ['Inv #', 'Date', 'Customer', 'Mobile', 'Status', 'Goods Total', 'Courier', 'Grand Total'],
                    rows: filteredInvoices.map((i) => [
                      i.orderNo,
                      i.date,
                      i.customerName,
                      i.customerMobile,
                      i.status,
                      formatMoneyPkr(i.goodsAmountTotal),
                      formatMoneyPkr(i.courierCharges),
                      formatMoneyPkr(i.grandTotal),
                    ]),
                    filename: `ABMS_${reportTab}_${todayIsoDate()}`,
                  })
                }
                className="min-h-[36px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-secondary"
              >
                <FileText className="h-3.5 w-3.5 text-[#F3CE68]" /> PDF
              </button>
              <button
                type="button"
                onClick={() =>
                  exportReportTableExcel({
                    title: reportTab === 'daily_sale' ? 'Daily Sale Report' : 'Customer Ledger Report',
                    headers: ['Inv #', 'Date', 'Customer', 'Mobile', 'Status', 'Goods Total', 'Courier', 'Grand Total'],
                    rows: filteredInvoices.map((i) => [
                      i.orderNo,
                      i.date,
                      i.customerName,
                      i.customerMobile,
                      i.status,
                      i.goodsAmountTotal,
                      i.courierCharges,
                      i.grandTotal,
                    ]),
                    filename: `ABMS_${reportTab}_${todayIsoDate()}`,
                  })
                }
                className="min-h-[36px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-secondary"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#F3CE68]" /> Excel
              </button>
              <button
                type="button"
                onClick={() => {
                  const totalGoods = filteredInvoices.reduce((s, x) => s + x.goodsAmountTotal, 0);
                  const totalCourier = filteredInvoices.reduce((s, x) => s + x.courierCharges, 0);
                  const totalGrand = filteredInvoices.reduce((s, x) => s + x.grandTotal, 0);
                  const title = reportTab === 'daily_sale' ? 'Daily Sale Report' : 'Customer Ledger Report';
                  void handleWhatsAppShareReport({
                    title,
                    subtitle: `${fromDate} To ${toDate}${ledgerCust ? ` | Customer: ${ledgerCust}` : ''}`,
                    summary: `Invoices: ${filteredInvoices.length}\nGoods Total: PKR ${formatMoneyPkr(totalGoods)}\nCourier: PKR ${formatMoneyPkr(totalCourier)}\nGrand Total: PKR ${formatMoneyPkr(totalGrand)}`,
                    headers: ['Inv #', 'Date', 'Customer', 'Status', 'Goods Total', 'Courier', 'Grand Total'],
                    rows: [
                      ...filteredInvoices.map((i) => [
                        `#${i.orderNo}`,
                        i.date,
                        i.customerName,
                        i.status,
                        formatMoneyPkr(i.goodsAmountTotal),
                        formatMoneyPkr(i.courierCharges),
                        formatMoneyPkr(i.grandTotal),
                      ]),
                      [
                        'TOTAL',
                        `${filteredInvoices.length} Inv`,
                        '',
                        '',
                        formatMoneyPkr(totalGoods),
                        formatMoneyPkr(totalCourier),
                        formatMoneyPkr(totalGrand),
                      ],
                    ],
                    filename: `ABMS_${reportTab}_${todayIsoDate()}`,
                  });
                }}
                className="min-h-[36px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-whatsapp"
              >
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40 bg-[#0A1428]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D4AF37] bg-[#12233F] text-[#CBD5E1]">
                <tr>
                  <th className="p-2.5">Inv #</th>
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5">Customer</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5 text-right">Goods Total</th>
                  <th className="p-2.5 text-right">Courier</th>
                  <th className="p-2.5 text-right">Grand Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                {filteredInvoices.map((i) => (
                  <tr key={i.id} className="hover:bg-[#12233F]/50">
                    <td className="p-2.5 font-mono-num font-bold text-[#F8FAFC]">#{i.orderNo}</td>
                    <td className="p-2.5 font-mono-num">{i.date}</td>
                    <td className="p-2.5">{i.customerName}</td>
                    <td
                      className={`p-2.5 font-bold ${
                        i.status === 'DISPATCHED' ? 'text-emerald-400' : 'text-yellow-300'
                      }`}
                    >
                      {i.status}
                    </td>
                    <td className="p-2.5 text-right font-mono-num">{formatMoneyPkr(i.goodsAmountTotal)}</td>
                    <td className="p-2.5 text-right font-mono-num">{formatMoneyPkr(i.courierCharges)}</td>
                    <td className="p-2.5 text-right font-mono-num font-bold text-[#F8FAFC]">
                      PKR {formatMoneyPkr(i.grandTotal)}
                    </td>
                  </tr>
                ))}
                <tr className="bg-[#12233F] font-extrabold text-[#F3CE68] [&>td]:text-[#F3CE68]">
                  <td className="p-2.5" colSpan={4}>
                    TOTAL ({filteredInvoices.length} Invoices · Credit Notes: {creditNotes.length})
                  </td>
                  <td className="p-2.5 text-right font-mono-num">
                    PKR {formatMoneyPkr(filteredInvoices.reduce((s, x) => s + x.goodsAmountTotal, 0))}
                  </td>
                  <td className="p-2.5 text-right font-mono-num">
                    PKR {formatMoneyPkr(filteredInvoices.reduce((s, x) => s + x.courierCharges, 0))}
                  </td>
                  <td className="p-2.5 text-right font-mono-num">
                    PKR {formatMoneyPkr(filteredInvoices.reduce((s, x) => s + x.grandTotal, 0))}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* REPORT C3: PURCHASE REPORT */}
      {reportTab === 'purchase' && (
        <div className="rounded-xl border border-[#D4AF37]/50 bg-[#12233F] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-[#F3CE68]">Purchase Report</h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void exportReportTablePdf({
                    title: 'Purchase Report',
                    subtitle: `${fromDate} To ${toDate}`,
                    headers: ['Date', 'Pur Inv #', 'Supplier', 'Batch', 'Total Cost Amount'],
                    rows: [
                      ...filteredPurchases.map((p) => [
                        p.recPurDate,
                        p.purchaseInvoiceNo,
                        p.supplierName,
                        p.batchNo || '-',
                        formatMoneyPkr(p.totalAmount),
                      ]),
                      [
                        'TOTAL',
                        `${filteredPurchases.length} Purchases`,
                        '',
                        '',
                        formatMoneyPkr(filteredPurchases.reduce((s, x) => s + x.totalAmount, 0)),
                      ],
                    ],
                    filename: `ABMS_Purchase_Report_${todayIsoDate()}`,
                  })
                }
                className="min-h-[36px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-secondary"
              >
                <FileText className="h-3.5 w-3.5 text-[#F3CE68]" /> PDF
              </button>
              <button
                type="button"
                onClick={() =>
                  exportReportTableExcel({
                    title: 'Purchase Report',
                    subtitle: `${fromDate} To ${toDate}`,
                    headers: ['Date', 'Pur Inv #', 'Supplier', 'Batch', 'Total Cost Amount'],
                    rows: filteredPurchases.map((p) => [
                      p.recPurDate,
                      p.purchaseInvoiceNo,
                      p.supplierName,
                      p.batchNo || '-',
                      p.totalAmount,
                    ]),
                    filename: `ABMS_Purchase_Report_${todayIsoDate()}`,
                  })
                }
                className="min-h-[36px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-secondary"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#F3CE68]" /> Excel
              </button>
              <button
                type="button"
                onClick={() => {
                  const totalPur = filteredPurchases.reduce((s, x) => s + x.totalAmount, 0);
                  void handleWhatsAppShareReport({
                    title: 'Purchase Report',
                    subtitle: `${fromDate} To ${toDate}`,
                    summary: `Total Purchases: ${filteredPurchases.length}\nTotal Cost Amount: PKR ${formatMoneyPkr(totalPur)}`,
                    headers: ['Date', 'Pur Inv #', 'Supplier', 'Batch', 'Total Cost Amount'],
                    rows: [
                      ...filteredPurchases.map((p) => [
                        p.recPurDate,
                        p.purchaseInvoiceNo,
                        p.supplierName,
                        p.batchNo || '-',
                        formatMoneyPkr(p.totalAmount),
                      ]),
                      ['TOTAL', `${filteredPurchases.length} Purchases`, '', '', formatMoneyPkr(totalPur)],
                    ],
                    filename: `ABMS_Purchase_Report_${todayIsoDate()}`,
                  });
                }}
                className="min-h-[36px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-whatsapp"
              >
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
              </button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40 bg-[#0A1428]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D4AF37] bg-[#12233F] text-[#CBD5E1]">
                <tr>
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5">Pur Inv #</th>
                  <th className="p-2.5">Supplier</th>
                  <th className="p-2.5">Batch</th>
                  <th className="p-2.5 text-right">Total Cost Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                {filteredPurchases.map((p) => (
                  <tr key={p.id} className="hover:bg-[#12233F]/50">
                    <td className="p-2.5 font-mono-num">{p.recPurDate}</td>
                    <td className="p-2.5 font-mono-num text-[#F8FAFC]">{p.purchaseInvoiceNo}</td>
                    <td className="p-2.5">{p.supplierName}</td>
                    <td className="p-2.5">{p.batchNo || '-'}</td>
                    <td className="p-2.5 text-right font-mono-num font-bold text-[#F8FAFC]">
                      PKR {formatMoneyPkr(p.totalAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* REPORT C4: PROFIT REPORT (SALE - COST WITH CD/G%) */}
      {reportTab === 'profit' && (
        <div className="rounded-xl border border-[#D4AF37]/50 bg-[#12233F] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-[#F3CE68]">Profit Report (Sale - Cost with CD / G%)</h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void exportReportTablePdf({
                    title: 'Profit Report (Sale - Cost with CD/G%)',
                    subtitle: `${fromDate} To ${toDate}`,
                    headers: ['Date', 'Inv #', 'Customer', 'SKU Item', 'Qty', 'CD + G%', 'Cost Total', 'Sale Total', 'Net Profit'],
                    rows: profitRows.map((r) => [
                      r.date,
                      `#${r.orderNo}`,
                      r.customerName,
                      r.skuName,
                      r.qty,
                      r.cdG,
                      formatMoneyPkr(r.costTotal),
                      formatMoneyPkr(r.saleTotal),
                      formatMoneyPkr(r.profit),
                    ]),
                    filename: `ABMS_Profit_Report_${todayIsoDate()}`,
                  })
                }
                className="min-h-[36px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-secondary"
              >
                <FileText className="h-3.5 w-3.5 text-[#F3CE68]" /> PDF
              </button>
              <button
                type="button"
                onClick={() =>
                  exportReportTableExcel({
                    title: 'Profit Report (Sale - Cost with CD/G%)',
                    subtitle: `${fromDate} To ${toDate}`,
                    headers: ['Date', 'Inv #', 'Customer', 'SKU Item', 'Qty', 'CD + G%', 'Cost Total', 'Sale Total', 'Net Profit'],
                    rows: profitRows.map((r) => [
                      r.date,
                      `#${r.orderNo}`,
                      r.customerName,
                      r.skuName,
                      r.qty,
                      r.cdG,
                      r.costTotal,
                      r.saleTotal,
                      r.profit,
                    ]),
                    filename: `ABMS_Profit_Report_${todayIsoDate()}`,
                  })
                }
                className="min-h-[36px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-secondary"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#F3CE68]" /> Excel
              </button>
              <button
                type="button"
                onClick={() => {
                  const totalCost = profitRows.reduce((s, r) => s + r.costTotal, 0);
                  const totalSale = profitRows.reduce((s, r) => s + r.saleTotal, 0);
                  const totalProfit = profitRows.reduce((s, r) => s + r.profit, 0);
                  void handleWhatsAppShareReport({
                    title: 'Profit Report (Sale - Cost with CD/G%)',
                    subtitle: `${fromDate} To ${toDate}`,
                    summary: `Items Sold: ${profitRows.length}\nBase Cost: PKR ${formatMoneyPkr(totalCost)}\nSale Total: PKR ${formatMoneyPkr(totalSale)}\nNet Profit: PKR ${formatMoneyPkr(totalProfit)}`,
                    headers: ['Date', 'Inv #', 'Customer', 'SKU Item', 'Qty', 'CD + G%', 'Cost Total', 'Sale Total', 'Net Profit'],
                    rows: [
                      ...profitRows.map((r) => [
                        r.date,
                        `#${r.orderNo}`,
                        r.customerName,
                        r.skuName,
                        r.qty,
                        r.cdG,
                        formatMoneyPkr(r.costTotal),
                        formatMoneyPkr(r.saleTotal),
                        formatMoneyPkr(r.profit),
                      ]),
                      [
                        'TOTAL PROFIT',
                        '',
                        '',
                        '',
                        '',
                        '',
                        formatMoneyPkr(totalCost),
                        formatMoneyPkr(totalSale),
                        formatMoneyPkr(totalProfit),
                      ],
                    ],
                    filename: `ABMS_Profit_Report_${todayIsoDate()}`,
                  });
                }}
                className="min-h-[36px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-whatsapp"
              >
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
              </button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40 bg-[#0A1428]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D4AF37] bg-[#12233F] text-[#CBD5E1]">
                <tr>
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5">Inv #</th>
                  <th className="p-2.5">Customer</th>
                  <th className="p-2.5">SKU Item</th>
                  <th className="p-2.5">Qty</th>
                  <th className="p-2.5">CD + G%</th>
                  <th className="p-2.5 text-right">Base Cost</th>
                  <th className="p-2.5 text-right">Sale Amount</th>
                  <th className="p-2.5 text-right">Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                {profitRows.map((r, i) => (
                  <tr key={i} className="hover:bg-[#12233F]/50">
                    <td className="p-2.5 font-mono-num">{r.date}</td>
                    <td className="p-2.5 font-mono-num text-[#F8FAFC]">#{r.orderNo}</td>
                    <td className="p-2.5">{r.customerName}</td>
                    <td className="p-2.5">{r.skuName}</td>
                    <td className="p-2.5 font-mono-num">{r.qty}</td>
                    <td className="p-2.5 font-mono-num text-[#F8FAFC]">{r.cdG}</td>
                    <td className="p-2.5 text-right font-mono-num">PKR {formatMoneyPkr(r.costTotal)}</td>
                    <td className="p-2.5 text-right font-mono-num">PKR {formatMoneyPkr(r.saleTotal)}</td>
                    <td className="p-2.5 text-right font-mono-num font-bold text-[#F8FAFC]">
                      PKR {formatMoneyPkr(r.profit)}
                    </td>
                  </tr>
                ))}
                <tr className="bg-[#12233F] font-extrabold text-[#F3CE68] [&>td]:text-[#F3CE68]">
                  <td className="p-2.5" colSpan={6}>
                    TOTAL PROFIT
                  </td>
                  <td className="p-2.5 text-right font-mono-num">
                    PKR {formatMoneyPkr(profitRows.reduce((s, r) => s + r.costTotal, 0))}
                  </td>
                  <td className="p-2.5 text-right font-mono-num">
                    PKR {formatMoneyPkr(profitRows.reduce((s, r) => s + r.saleTotal, 0))}
                  </td>
                  <td className="p-2.5 text-right font-mono-num">
                    PKR {formatMoneyPkr(profitRows.reduce((s, r) => s + r.profit, 0))}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      <WhatsAppShareModal
        prepared={pendingWaShare}
        onClose={() => setPendingWaShare(null)}
        onSharedSuccess={(msg) => setToastMsg(msg)}
      />
    </div>
  );
};
