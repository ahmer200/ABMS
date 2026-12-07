import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Lock,
  MessageCircle,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { AbmsLogo, ConfirmModal } from '../components/AbmsBranding';
import { WhatsAppShareModal } from '../components/WhatsAppShareModal';
import { useAbms } from '../context/AbmsContext';
import {
  APP_FULL_NAME,
  APP_SHORT_NAME,
  BUSINESS_INFO,
  DEFAULT_CD_PERCENT,
  DEFAULT_G_PERCENT,
  InventoryItem,
  Invoice,
  InvoiceLineItem,
  InvoicePrintSize,
} from '../types/abms';
import { formatMoneyPkr, formatQty, generateId, todayIsoDate } from '../utils/crypto';
import {
  downloadAndOpenWhatsAppInvoice,
  exportInvoiceExcel,
  exportInvoicePdf,
  PreparedWhatsAppShare,
  printInvoiceHtml,
} from '../utils/exporters';

const EMPTY_FILTERS = {
  size: '',
  category: '',
  subCategory: '',
  color: '',
  shape: '',
  oneTp: '',
  itemUnit: '',
  batchNo: '',
  openingWeight: '',
  openingPieces: '',
};

export const SalesInvoiceView: React.FC = () => {
  const {
    activeShopDataset,
    subscriptionAccess,
    saveInvoice,
    dispatchAndLockInvoice,
    deletePendingInvoice,
    createAdminCreditNote,
  } = useAbms();

  const inventory = activeShopDataset?.inventory || [];
  const customers = activeShopDataset?.customers || [];
  const invoices = activeShopDataset?.invoices || [];
  const creditNotes = activeShopDataset?.creditNotes || [];

  const toNum = (v: string) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  // Section 2: Top Filter Box (10 Filters)
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
  const defaultShopCd = activeShopDataset?.shop.defaultCdPercent ?? DEFAULT_CD_PERCENT;
  const [selectedSku, setSelectedSku] = useState<InventoryItem | null>(null);
  const [cdPercent, setCdPercent] = useState<string>(defaultShopCd > 0 ? String(defaultShopCd) : '');
  const [gPercent, setGPercent] = useState<string>(String(DEFAULT_G_PERCENT));
  const [qtyInput, setQtyInput] = useState<string>('');
  const [manualPrice, setManualPrice] = useState<string>('');
  const [boxNoInput, setBoxNoInput] = useState<string>('');

  // Section 3 & 4: Invoice Builder State
  const nextInvoiceNo = useMemo(() => {
    if (invoices.length === 0) return 1001;
    return Math.max(...invoices.map((i) => i.invoiceNo || 1000)) + 1;
  }, [invoices]);

  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [invoiceNo, setInvoiceNo] = useState<number>(nextInvoiceNo);
  const [date, setDate] = useState<string>(todayIsoDate());
  const [recDate, setRecDate] = useState<string>('');
  const [counter, setCounter] = useState<string>('Main Counter');

  const [customerSearch, setCustomerSearch] = useState<string>('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerMobile, setCustomerMobile] = useState<string>('');
  const [billingAddress, setBillingAddress] = useState<string>('');

  const [cartItems, setCartItems] = useState<InvoiceLineItem[]>([]);
  const [selectedCartIds, setSelectedCartIds] = useState<string[]>([]);
  const [confirmCartDeleteOpen, setConfirmCartDeleteOpen] = useState(false);

  const [courierCharges, setCourierCharges] = useState<string>('');
  const [printSize, setPrintSize] = useState<InvoicePrintSize>('A4');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [confirmDeleteInvId, setConfirmDeleteInvId] = useState<string | null>(null);
  const [pendingWaShare, setPendingWaShare] = useState<PreparedWhatsAppShare | null>(null);

  useEffect(() => {
    if (!editingInvoiceId && cartItems.length === 0) {
      setCdPercent(defaultShopCd > 0 ? String(defaultShopCd) : '');
    }
  }, [defaultShopCd, editingInvoiceId, cartItems.length]);

  // Admin Return / Credit Note Modal
  const [creditTargetInv, setCreditTargetInv] = useState<Invoice | null>(null);
  const [creditReason, setCreditReason] = useState<string>('');
  const [creditQtys, setCreditQtys] = useState<Record<string, string>>({});

  const liveFilteredInventory = useMemo(() => {
    const f = appliedFilters;
    // Instant filter matches live input OR applied filters
    const active = {
      size: (filters.size || f.size).trim().toLowerCase(),
      category: (filters.category || f.category).trim().toLowerCase(),
      subCategory: (filters.subCategory || f.subCategory).trim().toLowerCase(),
      color: (filters.color || f.color).trim().toLowerCase(),
      shape: (filters.shape || f.shape).trim().toLowerCase(),
      oneTp: (filters.oneTp || f.oneTp).trim().toLowerCase(),
      itemUnit: (filters.itemUnit || f.itemUnit).trim().toLowerCase(),
      batchNo: (filters.batchNo || f.batchNo).trim().toLowerCase(),
      openingWeight: (filters.openingWeight || f.openingWeight).trim().toLowerCase(),
      openingPieces: (filters.openingPieces || f.openingPieces).trim().toLowerCase(),
    };
    return inventory.filter((item) => {
      if (active.size && !item.size.toLowerCase().includes(active.size)) return false;
      if (active.category && !item.category.toLowerCase().includes(active.category)) return false;
      if (active.subCategory && !item.subCategory.toLowerCase().includes(active.subCategory)) return false;
      if (active.color && !item.color.toLowerCase().includes(active.color)) return false;
      if (active.shape && !item.shape.toLowerCase().includes(active.shape)) return false;
      if (active.oneTp && !String(item.oneTp).toLowerCase().includes(active.oneTp)) return false;
      if (active.itemUnit && item.itemUnit.toLowerCase() !== active.itemUnit) return false;
      if (active.batchNo && !item.batchNo.toLowerCase().includes(active.batchNo)) return false;
      if (active.openingWeight && !String(item.openingWeight).toLowerCase().includes(active.openingWeight)) return false;
      if (active.openingPieces && !String(item.openingPieces).toLowerCase().includes(active.openingPieces)) return false;
      return true;
    });
  }, [inventory, filters, appliedFilters]);

  const computeSuggestedPrice = (sku: InventoryItem, cd: number, gp: number) => {
    const baseCost = sku.costPrice > 0 ? sku.costPrice : sku.salePrice;
    return Number((baseCost * (1 + cd / 100) * (1 + gp / 100)).toFixed(2));
  };

  const handleSelectSku = (sku: InventoryItem) => {
    setSelectedSku(sku);
    setQtyInput('1');
    const suggested = computeSuggestedPrice(sku, toNum(cdPercent), toNum(gPercent));
    setManualPrice(suggested > 0 ? String(suggested) : '');
  };

  const handleCdChange = (raw: string) => {
    setCdPercent(raw);
    if (selectedSku) {
      const suggested = computeSuggestedPrice(selectedSku, toNum(raw), toNum(gPercent));
      setManualPrice(suggested > 0 ? String(suggested) : '');
    }
  };

  const handleGPercentChange = (raw: string) => {
    setGPercent(raw);
    if (selectedSku) {
      const suggested = computeSuggestedPrice(selectedSku, toNum(cdPercent), toNum(raw));
      setManualPrice(suggested > 0 ? String(suggested) : '');
    }
  };

  const qtyNum = toNum(qtyInput);
  const manualPriceNum = toNum(manualPrice);
  const lineAmountPreview = qtyNum * manualPriceNum;

  const handleAddToInvoice = () => {
    if (!selectedSku || qtyNum <= 0) return;
    const lineAmount = Number((qtyNum * manualPriceNum).toFixed(2));
    const nextSr = cartItems.length + 1;
    const newLine: InvoiceLineItem = {
      id: generateId('line'),
      srNo: nextSr,
      skuId: selectedSku.skuId,
      skuName: selectedSku.skuName,
      itemUnit: selectedSku.itemUnit,
      cent: selectedSku.cent,
      quantity: qtyNum,
      price: manualPriceNum,
      amount: lineAmount,
      boxNo: boxNoInput.trim() || '-',
      costPrice: selectedSku.costPrice,
    };
    setCartItems((prev) => [...prev, newLine]);
    setBoxNoInput('');
  };

  const goodsAmountTotal = useMemo(
    () => Number(cartItems.reduce((sum, x) => sum + x.amount, 0).toFixed(2)),
    [cartItems]
  );
  const grandTotal = useMemo(
    () => Number((goodsAmountTotal + toNum(courierCharges)).toFixed(2)),
    [goodsAmountTotal, courierCharges]
  );

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  const handleChooseCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    const found = customers.find((c) => c.id === custId);
    if (found) {
      setCustomerName(found.name);
      setCustomerMobile(found.mobile);
      setBillingAddress(`${found.address}${found.city ? `, ${found.city}` : ''} | Mob: ${found.mobile}`);
    }
  };

  const resetComposer = () => {
    setEditingInvoiceId(null);
    setInvoiceNo(nextInvoiceNo);
    setDate(todayIsoDate());
    setRecDate('');
    setCdPercent(defaultShopCd > 0 ? String(defaultShopCd) : '');
    setGPercent(String(DEFAULT_G_PERCENT));
    setQtyInput('');
    setManualPrice('');
    setCartItems([]);
    setSelectedCartIds([]);
    setCourierCharges('');
    setSelectedCustomerId('');
    setCustomerName('');
    setCustomerMobile('');
    setBillingAddress('');
  };

  const buildDraftPayload = (status: 'PENDING' | 'DISPATCHED'): Omit<Invoice, 'id' | 'shopId' | 'createdAt' | 'updatedAt'> & { id?: string } => {
    const invNo = editingInvoiceId ? invoiceNo : nextInvoiceNo;
    return {
      ...(editingInvoiceId ? { id: editingInvoiceId } : {}),
      invoiceNo: invNo,
      orderNo: String(invNo),
      date,
      recDate,
      counter,
      customerId: selectedCustomerId,
      customerName: customerName.trim() || 'Walk-in Customer',
      customerMobile: customerMobile.trim(),
      billingAddress: billingAddress.trim() || '-',
      cdPercent: toNum(cdPercent),
      gPercent: toNum(gPercent),
      items: cartItems.map((it, idx) => ({ ...it, srNo: idx + 1 })),
      goodsAmountTotal,
      courierCharges: toNum(courierCharges),
      grandTotal,
      status,
      locked: status === 'DISPATCHED',
    };
  };

  const handleSavePending = async () => {
    if (cartItems.length === 0) {
      setToastMsg('Add at least one item before saving the invoice.');
      return;
    }
    const saved = await saveInvoice(buildDraftPayload('PENDING'));
    setToastMsg(`Saved Pending Invoice #${saved.orderNo} (Editable).`);
    resetComposer();
  };

  const handleWhatsAppOutcomeMsg = (
    orderNo: string,
    res: Awaited<ReturnType<typeof downloadAndOpenWhatsAppInvoice>>
  ) => {
    if (res.mode === 'shared') {
      return `Invoice #${orderNo} 8K HD JPEG (${res.width}×${res.height}) sent via WhatsApp!`;
    }
    if (res.mode === 'needs_chooser' && res.prepared) {
      setPendingWaShare(res.prepared);
      return `Invoice #${orderNo} 8K HD JPEG (${res.width}×${res.height}) ready — choose WhatsApp, WhatsApp Business, or Dual WhatsApp.`;
    }
    return `Invoice #${orderNo} saved & locked (WhatsApp share cancelled).`;
  };

  const handleSavePdfExcelWhatsApp = async (autoDispatchLock: boolean) => {
    if (cartItems.length === 0) {
      setToastMsg('Add at least one item before saving/sending invoice.');
      return;
    }
    const saved = await saveInvoice(buildDraftPayload(autoDispatchLock ? 'DISPATCHED' : 'PENDING'));
    await exportInvoicePdf(saved, printSize);
    exportInvoiceExcel(saved);
    const waRes = await downloadAndOpenWhatsAppInvoice(saved);
    const waMsg = handleWhatsAppOutcomeMsg(saved.orderNo, waRes);
    setToastMsg(autoDispatchLock ? `PDF+Excel saved & ${waMsg}` : `Invoice #${saved.orderNo} saved.`);
    resetComposer();
  };

  const handleSendWhatsAppOnly = async () => {
    if (cartItems.length === 0) {
      setToastMsg('Add at least one item before sending on WhatsApp.');
      return;
    }
    const saved = await saveInvoice(buildDraftPayload('DISPATCHED'));
    const waRes = await downloadAndOpenWhatsAppInvoice(saved);
    setToastMsg(handleWhatsAppOutcomeMsg(saved.orderNo, waRes));
    resetComposer();
  };

  const handlePrintCurrentInvoice = async () => {
    if (cartItems.length === 0) {
      setToastMsg('Add items to print invoice.');
      return;
    }
    const saved = await saveInvoice(buildDraftPayload('DISPATCHED'));
    printInvoiceHtml(saved, printSize);
    setToastMsg(`Invoice #${saved.orderNo} Printed (${printSize}) & Auto-LOCKED (DISPATCHED).`);
    resetComposer();
  };

  const handleLoadInvoiceForEdit = (inv: Invoice) => {
    if (inv.locked || inv.status === 'DISPATCHED') {
      setToastMsg('This Invoice is Dispatched / Printed, cannot be edited. Contact Admin for Return/Credit Note.');
      return;
    }
    setEditingInvoiceId(inv.id);
    setInvoiceNo(inv.invoiceNo);
    setDate(inv.date);
    setRecDate(inv.recDate || '');
    setCounter(inv.counter || '');
    setSelectedCustomerId(inv.customerId || '');
    setCustomerName(inv.customerName);
    setCustomerMobile(inv.customerMobile || '');
    setBillingAddress(inv.billingAddress);
    setCdPercent(inv.cdPercent != null && inv.cdPercent !== 0 ? String(inv.cdPercent) : '');
    setGPercent(inv.gPercent != null && inv.gPercent !== 0 ? String(inv.gPercent) : '');
    setCartItems(inv.items);
    setCourierCharges(inv.courierCharges ? String(inv.courierCharges) : '');
    setToastMsg(`Loaded Pending Invoice #${inv.orderNo} for editing.`);
  };

  const openCreditNoteModal = (inv: Invoice) => {
    const initialQtys: Record<string, string> = {};
    inv.items.forEach((it) => {
      initialQtys[it.id] = '';
    });
    setCreditQtys(initialQtys);
    setCreditReason('');
    setCreditTargetInv(inv);
  };

  const handleSubmitCreditNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creditTargetInv) return;
    const cnItems = creditTargetInv.items
      .filter((it) => toNum(creditQtys[it.id] || '') > 0)
      .map((it) => {
        const q = toNum(creditQtys[it.id] || '');
        return {
          skuId: it.skuId,
          skuName: it.skuName,
          itemUnit: it.itemUnit,
          quantity: q,
          price: it.price,
          amount: Number((q * it.price).toFixed(2)),
        };
      });
    if (cnItems.length === 0) {
      setToastMsg('Enter return quantity for at least 1 item.');
      return;
    }
    const res = await createAdminCreditNote({
      invoiceId: creditTargetInv.id,
      reason: creditReason || 'Customer Return / Credit Adjustment',
      items: cnItems,
    });
    setCreditTargetInv(null);
    setToastMsg(res.ok ? `Admin Return / Credit Note issued for Invoice #${creditTargetInv.orderNo}.` : res.error || 'Failed');
  };

  return (
    <div className="space-y-5">
      {toastMsg && (
        <div className="flex items-center justify-between rounded-xl border border-[#FFD700] bg-[#12233F] px-4 py-3 text-xs font-bold text-[#F3CE68]">
          <span>{toastMsg}</span>
          <button type="button" onClick={() => setToastMsg(null)} className="underline ml-3 font-bold text-[#F3CE68]">
            Dismiss
          </button>
        </div>
      )}

      {/* SECTION 2: ITEM SELECTOR / FILTER PANEL */}
      <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D4AF37]/30 pb-3">
          <h2 className="text-base font-extrabold text-[#F3CE68]">2. Item Selector / Filter Panel</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAppliedFilters(filters)}
              className="min-h-[38px] flex items-center gap-1.5 rounded-lg border px-4 text-xs abms-gold-btn"
            >
              <Search className="h-3.5 w-3.5" />
              Search / Filter
            </button>
            <button
              type="button"
              onClick={() => {
                setFilters(EMPTY_FILTERS);
                setAppliedFilters(EMPTY_FILTERS);
              }}
              className="min-h-[38px] flex items-center gap-1.5 rounded-lg px-3 text-xs abms-btn-secondary"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#F3CE68]" />
              Clear Filter
            </button>
          </div>
        </div>

        {/* 10 Instant Keyword Filters */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            ['size', 'Size'],
            ['category', 'Category'],
            ['subCategory', 'Sub-category'],
            ['color', 'Color'],
            ['shape', 'Shape'],
            ['oneTp', '1TP'],
            ['itemUnit', 'Item Unit (Pcs/G)'],
            ['batchNo', 'Batch #'],
            ['openingWeight', 'Opening Weight'],
            ['openingPieces', 'Opening Pieces'],
          ].map(([key, label]) => (
            <input
              key={key}
              value={filters[key as keyof typeof EMPTY_FILTERS]}
              onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}
              placeholder={label}
              className="min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
          ))}
        </div>

        {/* Matching Stock Rows (Tap Row to Select) */}
        <div className="max-h-52 overflow-auto rounded-lg border border-[#D4AF37] bg-[#0A1428]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#12233F] text-[#CBD5E1] border-b border-[#D4AF37]">
              <tr>
                <th className="p-2">SKU ID</th>
                <th className="p-2">SKU Item Name</th>
                <th className="p-2">Size / Color / Shape</th>
                <th className="p-2 text-center">Unit</th>
                <th className="p-2 text-right">Stock</th>
                <th className="p-2 text-right">Cent</th>
                <th className="p-2 text-right">Cost</th>
                <th className="p-2 text-right">Sale</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
              {liveFilteredInventory.map((sku) => {
                const isSel = selectedSku?.id === sku.id;
                const stockAvail = sku.itemUnit === 'G' ? sku.currentStockWeight : sku.currentStockPieces;
                return (
                  <tr
                    key={sku.id}
                    onClick={() => handleSelectSku(sku)}
                    className={`cursor-pointer transition-colors ${
                      isSel ? 'bg-[#12233F] ring-1 ring-inset ring-[#FFD700]' : 'hover:bg-[#12233F]/70'
                    }`}
                  >
                    <td className="p-2 font-mono-num font-bold text-[#F8FAFC]">{sku.skuId}</td>
                    <td className="p-2 font-semibold text-[#F8FAFC]">{sku.skuName}</td>
                    <td className="p-2 text-[#F8FAFC]">
                      {[sku.size, sku.color, sku.shape].filter(Boolean).join(' · ') || '-'}
                    </td>
                    <td className="p-2 text-center font-bold text-[#F8FAFC]">{sku.itemUnit}</td>
                    <td className="p-2 text-right font-mono-num font-bold text-[#F8FAFC]">{formatQty(stockAvail)}</td>
                    <td className="p-2 text-right font-mono-num text-[#F8FAFC]">{formatQty(sku.cent)}</td>
                    <td className="p-2 text-right font-mono-num text-[#F8FAFC]">{formatMoneyPkr(sku.costPrice)}</td>
                    <td className="p-2 text-right font-mono-num font-bold text-[#F8FAFC]">{formatMoneyPkr(sku.salePrice)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Selected Item Area + CD 45 + G% 10 + Add To Invoice */}
        <div className="rounded-xl border border-[#D4AF37] bg-[#0A1428] p-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 items-end">
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Selected SKU Item Name</label>
              <input
                readOnly
                value={selectedSku ? `${selectedSku.skuName} (${selectedSku.skuId})` : 'Tap any row above to select'}
                className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-bold text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Unit / Cent</label>
              <input
                readOnly
                value={selectedSku ? `${selectedSku.itemUnit} · Cent ${selectedSku.cent}` : '-'}
                className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">CD % (Default 45)</label>
              <input
                type="number"
                step="any"
                value={cdPercent}
                onChange={(e) => handleCdChange(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
                G% (adds this percentage in item cost)
              </label>
              <input
                type="number"
                step="any"
                value={gPercent}
                onChange={(e) => handleGPercentChange(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Box #</label>
              <input
                value={boxNoInput}
                onChange={(e) => setBoxNoInput(e.target.value)}
                placeholder="Box-01"
                className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 items-end">
            <div>
              <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Quantity (Manual)</label>
              <input
                type="number"
                step="any"
                min={0.01}
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-sm font-mono-num font-bold text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
                Price (SKU + CD + G%, Editable)
              </label>
              <input
                type="number"
                step="any"
                value={manualPrice}
                onChange={(e) => setManualPrice(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-sm font-mono-num font-bold text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Amount (Qty × Price)</label>
              <input
                readOnly
                value={lineAmountPreview > 0 ? `PKR ${formatMoneyPkr(lineAmountPreview)}` : ''}
                className="w-full min-h-[44px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-sm font-mono-num font-extrabold text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleAddToInvoice}
              disabled={!selectedSku}
              className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl border text-sm abms-gold-btn disabled:opacity-40"
            >
              <Plus className="h-5 w-5" />
              Add To Invoice
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 3: INVOICE / SALE PANEL */}
      <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-4">
        {/* Invoice Visual Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-[#0A1428] border border-[#D4AF37] p-4">
          <div className="flex items-center gap-3">
            <AbmsLogo size={60} />
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-[#F3CE68]">
                {APP_SHORT_NAME} - {APP_FULL_NAME}
              </h3>
              <p className="text-xs font-bold text-[#CBD5E1]">{BUSINESS_INFO.companyName}</p>
              <p className="text-[11px] font-medium text-[#CBD5E1]">
                {BUSINESS_INFO.address} · Phones: {BUSINESS_INFO.phones}
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold text-[#CBD5E1]">Inv / Order No (Auto-Increment)</p>
            <p className="text-xl font-extrabold font-mono-num text-[#F3CE68]">
              #{editingInvoiceId ? invoiceNo : nextInvoiceNo}
            </p>
          </div>
        </div>

        {/* Customer & Invoice Metadata Inputs */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
              Customer (Searchable Dropdown — Auto-copies Address + Mobile)
            </label>
            <div className="flex gap-2">
              <input
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Filter customer..."
                className="w-1/3 min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
              />
              <select
                value={selectedCustomerId}
                onChange={(e) => handleChooseCustomer(e.target.value)}
                className="flex-1 min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              >
                <option value="">-- Select Customer --</option>
                {filteredCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.mobile})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Date (Current)</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Rec Date (Manual after day)</label>
            <input
              type="date"
              value={recDate}
              onChange={(e) => setRecDate(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Customer Name (Manual/Auto)</label>
            <input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Customer Name"
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Customer Mobile (WhatsApp)</label>
            <input
              value={customerMobile}
              onChange={(e) => setCustomerMobile(e.target.value)}
              placeholder="+923..."
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Billing Address (Editable)</label>
            <input
              value={billingAddress}
              onChange={(e) => setBillingAddress(e.target.value)}
              placeholder="Address + Mobile"
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Counter (Manual)</label>
            <input
              value={counter}
              onChange={(e) => setCounter(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>
        </div>

        {/* Invoice Items Table */}
        <div className="overflow-x-auto rounded-lg border border-[#D4AF37] bg-[#0A1428]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#12233F] text-[#CBD5E1] border-b border-[#D4AF37]">
              <tr>
                <th className="p-2.5">Select</th>
                <th className="p-2.5 text-center">Sr.No</th>
                <th className="p-2.5">SKU Item Name</th>
                <th className="p-2.5 text-center">Item Unit</th>
                <th className="p-2.5 text-right">Quantity</th>
                <th className="p-2.5 text-right">Price</th>
                <th className="p-2.5 text-right">Amount</th>
                <th className="p-2.5 text-center">Box #</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
              {cartItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center font-semibold text-[#CBD5E1]">
                    No invoice items added yet. Select an item above and click "Add To Invoice".
                  </td>
                </tr>
              ) : (
                cartItems.map((line, i) => (
                  <tr key={line.id}>
                    <td className="p-2.5">
                      <input
                        type="checkbox"
                        checked={selectedCartIds.includes(line.id)}
                        onChange={() =>
                          setSelectedCartIds((prev) =>
                            prev.includes(line.id) ? prev.filter((x) => x !== line.id) : [...prev, line.id]
                          )
                        }
                        className="h-4 w-4 accent-[#D4AF37]"
                      />
                    </td>
                    <td className="p-2.5 text-center font-mono-num text-[#F8FAFC]">{i + 1}</td>
                    <td className="p-2.5 font-semibold text-[#F8FAFC]">{line.skuName}</td>
                    <td className="p-2.5 text-center font-bold text-[#F8FAFC]">{line.itemUnit}</td>
                    <td className="p-2.5 text-right font-mono-num text-[#F8FAFC]">{formatQty(line.quantity)}</td>
                    <td className="p-2.5 text-right font-mono-num text-[#F8FAFC]">{formatMoneyPkr(line.price)}</td>
                    <td className="p-2.5 text-right font-mono-num font-bold text-[#F8FAFC]">
                      {formatMoneyPkr(line.amount)}
                    </td>
                    <td className="p-2.5 text-center text-[#F8FAFC]">{line.boxNo}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {selectedCartIds.length > 0 && (
          <button
            type="button"
            onClick={() => setConfirmCartDeleteOpen(true)}
            className="min-h-[38px] flex items-center gap-1.5 rounded-lg px-4 text-xs abms-btn-danger"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete Selected Row(s) ({selectedCartIds.length})
          </button>
        )}

        {/* Totals + Print Size + Actions */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-t border-[#D4AF37]/40 pt-4">
          <div className="space-y-2">
            <label className="block text-xs font-bold text-[#CBD5E1]">Select Print / PDF Size</label>
            <div className="flex gap-2">
              {(['4x6', '5x6', 'A4'] as InvoicePrintSize[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setPrintSize(sz)}
                  className={`min-h-[38px] rounded-lg px-4 text-xs border ${
                    printSize === sz ? 'abms-gold-btn' : 'abms-btn-secondary'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
            <p className="text-[11px] italic text-[#CBD5E1] pt-1">{BUSINESS_INFO.invoiceFooter}</p>
          </div>

          <div className="w-full max-w-sm space-y-2 rounded-xl border border-[#D4AF37] bg-[#0A1428] p-4">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-[#CBD5E1]">Goods Amount Total:</span>
              <span className="font-mono-num font-bold text-[#F3CE68]">PKR {formatMoneyPkr(goodsAmountTotal)}</span>
            </div>
            <div className="flex items-center justify-between text-xs gap-3">
              <span className="font-semibold text-[#CBD5E1]">Courier Charges (Manual):</span>
              <input
                type="number"
                step="any"
                value={courierCharges}
                onChange={(e) => setCourierCharges(e.target.value)}
                className="w-32 min-h-[34px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-right font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
            <div className="flex justify-between border-t border-[#D4AF37]/40 pt-2 text-base font-extrabold">
              <span className="text-[#CBD5E1]">Grand Total:</span>
              <span className="font-mono-num text-[#F3CE68]">PKR {formatMoneyPkr(grandTotal)}</span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => void handleSavePending()}
            className="min-h-[44px] flex items-center gap-2 rounded-xl border px-4 text-xs abms-gold-btn"
          >
            <Save className="h-4 w-4" />
            Save as Pending (Editable)
          </button>

          <button
            type="button"
            onClick={() => void handleSendWhatsAppOnly()}
            className="min-h-[44px] flex items-center gap-2 rounded-xl px-5 text-xs abms-btn-whatsapp"
          >
            <MessageCircle className="h-4 w-4" />
            Send WhatsApp
          </button>

          <button
            type="button"
            onClick={() => void handleSavePdfExcelWhatsApp(true)}
            className="min-h-[44px] flex items-center gap-2 rounded-xl px-5 text-xs abms-btn-secondary"
          >
            <Save className="h-4 w-4 text-[#F3CE68]" />
            Save PDF + Excel & Send WhatsApp
          </button>

          <button
            type="button"
            onClick={() => void handlePrintCurrentInvoice()}
            className="min-h-[44px] flex items-center gap-2 rounded-xl px-4 text-xs abms-btn-secondary"
          >
            <Printer className="h-4 w-4 text-[#F3CE68]" />
            Print ({printSize}) & Lock
          </button>

          {editingInvoiceId && (
            <button
              type="button"
              onClick={resetComposer}
              className="min-h-[44px] rounded-xl px-4 text-xs abms-btn-secondary"
            >
              Cancel Edit
            </button>
          )}
        </div>
      </div>

      {/* SECTION 4: SAVED INVOICES WITH EDIT LOCK & ADMIN CREDIT NOTES */}
      <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-[#F3CE68]">4. Invoices History & Edit Lock Control</h3>
          <span className="text-xs font-semibold text-[#CBD5E1]">
            Green = Dispatched/Printed (Locked) · Yellow = Pending (Editable)
          </span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-[#D4AF37] bg-[#0A1428]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#12233F] border-b border-[#D4AF37] text-[#CBD5E1]">
              <tr>
                <th className="p-2.5">Inv / Order #</th>
                <th className="p-2.5">Date</th>
                <th className="p-2.5">Customer</th>
                <th className="p-2.5 text-right">Goods Total</th>
                <th className="p-2.5 text-right">Courier</th>
                <th className="p-2.5 text-right">Grand Total</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center font-semibold text-[#CBD5E1]">
                    No invoices created yet.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => {
                  const isLocked = inv.locked || inv.status === 'DISPATCHED';
                  return (
                    <tr key={inv.id} className="hover:bg-[#12233F]/70">
                      <td className="p-2.5 font-mono-num font-bold text-[#F8FAFC]">#{inv.orderNo}</td>
                      <td className="p-2.5 font-mono-num text-[#F8FAFC]">{inv.date}</td>
                      <td className="p-2.5 font-semibold text-[#F8FAFC]">{inv.customerName}</td>
                      <td className="p-2.5 text-right font-mono-num text-[#F8FAFC]">{formatMoneyPkr(inv.goodsAmountTotal)}</td>
                      <td className="p-2.5 text-right font-mono-num text-[#F8FAFC]">{formatMoneyPkr(inv.courierCharges)}</td>
                      <td className="p-2.5 text-right font-mono-num font-bold text-[#F8FAFC]">
                        {formatMoneyPkr(inv.grandTotal)}
                      </td>
                      <td className="p-2.5 text-center">
                        {isLocked ? (
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" /> DISPATCHED (Locked)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-bold text-yellow-300">
                            PENDING (Editable)
                          </span>
                        )}
                      </td>
                      <td className="p-2.5">
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleLoadInvoiceForEdit(inv)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] border ${
                              isLocked
                                ? 'border-[#D4AF37]/30 bg-[#12233F] text-[#94A3B8] font-semibold cursor-not-allowed'
                                : 'abms-btn-secondary text-[#F3CE68]'
                            }`}
                            title={
                              isLocked
                                ? 'This Invoice is Dispatched / Printed, cannot be edited. Contact Admin for Return/Credit Note.'
                                : 'Edit Pending Invoice'
                            }
                          >
                            {isLocked ? (
                              <span className="inline-flex items-center gap-1">
                                <Lock className="h-3 w-3" /> Edit Locked
                              </span>
                            ) : (
                              'Edit'
                            )}
                          </button>

                          {!isLocked && (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  await dispatchAndLockInvoice(inv.id);
                                  setToastMsg(`Invoice #${inv.orderNo} Dispatched & Permanently Locked!`);
                                }}
                                className="rounded-lg border px-2.5 py-1 text-[11px] abms-gold-btn"
                              >
                                Dispatch & Lock
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteInvId(inv.id)}
                                className="rounded-lg px-2.5 py-1 text-[11px] abms-btn-danger"
                              >
                                Delete
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={async () => {
                              const locked = await dispatchAndLockInvoice(inv.id);
                              await exportInvoicePdf(locked || inv, printSize);
                            }}
                            title="Save PDF (Locks Invoice)"
                            className="rounded-lg p-1.5 abms-btn-secondary text-[#F3CE68]"
                          >
                            <FileText className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => exportInvoiceExcel(inv)}
                            title="Save Excel"
                            className="rounded-lg p-1.5 abms-btn-secondary text-[#F3CE68]"
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const locked = await dispatchAndLockInvoice(inv.id);
                              const targetInv = locked || inv;
                              const waRes = await downloadAndOpenWhatsAppInvoice(targetInv);
                              setToastMsg(handleWhatsAppOutcomeMsg(targetInv.orderNo, waRes));
                            }}
                            title="Send WhatsApp (Locks Invoice)"
                            className="rounded-lg p-1.5 abms-btn-whatsapp"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const locked = await dispatchAndLockInvoice(inv.id);
                              printInvoiceHtml(locked || inv, printSize);
                            }}
                            title={`Print ${printSize} (Locks Invoice)`}
                            className="rounded-lg p-1.5 abms-btn-secondary text-[#F3CE68]"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>

                          {isLocked && subscriptionAccess.isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => openCreditNoteModal(inv)}
                              className="rounded-lg px-2.5 py-1 text-[11px] abms-btn-secondary"
                            >
                              Return / Credit Note
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {creditNotes.length > 0 && (
          <div className="pt-2">
            <h4 className="text-xs font-bold text-[#F3CE68] mb-1">Issued Return / Credit Notes ({creditNotes.length})</h4>
            <div className="space-y-1">
              {creditNotes.map((cn) => (
                <div
                  key={cn.id}
                  className="flex flex-wrap items-center justify-between rounded-lg border border-[#D4AF37]/40 bg-[#0A1428] px-3 py-2 text-xs text-[#CBD5E1]"
                >
                  <span>
                    Against Inv <strong className="text-[#F3CE68]">#{cn.orderNo}</strong> · Reason: {cn.reason}
                  </span>
                  <span className="font-mono-num font-bold text-[#F3CE68]">
                    Credit: PKR {formatMoneyPkr(cn.creditAmount)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        open={confirmCartDeleteOpen}
        title="Delete Selected Invoice Rows?"
        message={`Remove ${selectedCartIds.length} selected row(s) from this invoice draft?`}
        confirmLabel="Remove Rows"
        onConfirm={() => {
          const removeSet = new Set(selectedCartIds);
          setCartItems((prev) => prev.filter((x) => !removeSet.has(x.id)));
          setSelectedCartIds([]);
          setConfirmCartDeleteOpen(false);
        }}
        onCancel={() => setConfirmCartDeleteOpen(false)}
      />

      <ConfirmModal
        open={Boolean(confirmDeleteInvId)}
        title="Delete Pending Invoice?"
        message="This Pending invoice will be permanently deleted."
        confirmLabel="Delete Invoice"
        onConfirm={async () => {
          if (confirmDeleteInvId) {
            const res = await deletePendingInvoice(confirmDeleteInvId);
            if (!res.ok) setToastMsg(res.error || 'Cannot delete invoice.');
          }
          setConfirmDeleteInvId(null);
        }}
        onCancel={() => setConfirmDeleteInvId(null)}
      />

      {/* Admin Credit Note Modal */}
      {creditTargetInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/85 p-4">
          <form
            onSubmit={handleSubmitCreditNote}
            className="w-full max-w-lg rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-3"
          >
            <h3 className="text-base font-extrabold text-[#F3CE68]">
              Admin Return / Credit Note — Inv #{creditTargetInv.orderNo}
            </h3>
            <p className="text-xs text-[#CBD5E1]">
              Original invoice remains strictly locked. Specify returned quantities to credit & restore stock.
            </p>
            <input
              required
              value={creditReason}
              onChange={(e) => setCreditReason(e.target.value)}
              placeholder="Return / Credit Reason"
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {creditTargetInv.items.map((it) => (
                <div
                  key={it.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#0A1428] px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-[#F3CE68]">{it.skuName}</div>
                    <div className="text-[11px] text-[#CBD5E1]">
                      Sold: {formatQty(it.quantity)} {it.itemUnit} @ PKR {formatMoneyPkr(it.price)}
                    </div>
                  </div>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    max={it.quantity}
                    value={creditQtys[it.id] ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '') {
                        setCreditQtys({ ...creditQtys, [it.id]: '' });
                        return;
                      }
                      const clamped = Math.min(it.quantity, Math.max(0, Number(raw) || 0));
                      setCreditQtys({ ...creditQtys, [it.id]: Number(raw) > it.quantity ? String(clamped) : raw });
                    }}
                    className="w-24 min-h-[36px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-right font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreditTargetInv(null)}
                className="min-h-[38px] rounded-lg px-4 text-xs abms-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[38px] rounded-lg border px-4 text-xs abms-gold-btn"
              >
                Create Credit Note
              </button>
            </div>
          </form>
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
