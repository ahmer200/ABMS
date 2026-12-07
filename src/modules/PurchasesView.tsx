import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Plus, Printer, Save, Trash2 } from 'lucide-react';
import { ConfirmModal } from '../components/AbmsBranding';
import { useAbms } from '../context/AbmsContext';
import {
  DEFAULT_CURRENT_RATE_PKR,
  DEFAULT_G_PERCENT,
  DEFAULT_PROFIT_PERCENT,
  DEFAULT_PURCHASE_RATE_PKR,
  ItemUnit,
  Purchase,
  PurchaseLineItem,
} from '../types/abms';
import { computeRmbCosting, formatMoneyPkr, formatQty, generateId, todayIsoDate } from '../utils/crypto';
import { exportReportTableExcel, exportReportTablePdf, printReportHtml } from '../utils/exporters';

export const PurchasesView: React.FC = () => {
  const { activeShopDataset, savePurchase, deletePurchase } = useAbms();
  const suppliers = activeShopDataset?.suppliers || [];
  const inventory = activeShopDataset?.inventory || [];
  const purchases = activeShopDataset?.purchases || [];
  const currentRatePkr = activeShopDataset?.shop.currentRatePkr ?? DEFAULT_CURRENT_RATE_PKR;

  const [supSearch, setSupSearch] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [supplierMobile, setSupplierMobile] = useState('');
  const [supplierAddress, setSupplierAddress] = useState('');
  const [purchaseInvoiceNo, setPurchaseInvoiceNo] = useState('');
  const [recPurDate, setRecPurDate] = useState(todayIsoDate());
  const [batchNo, setBatchNo] = useState('');
  const [fridge, setFridge] = useState('');
  const [remarks, setRemarks] = useState('');

  const toNum = (v: string) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  // Batch RMB Fridge + Rate fields
  const [batchFridgeRmb, setBatchFridgeRmb] = useState('');
  const [batchTotalWeightKg, setBatchTotalWeightKg] = useState('');
  const [purchaseRatePkr, setPurchaseRatePkr] = useState(String(DEFAULT_PURCHASE_RATE_PKR));

  // Item line state
  const [skuMode, setSkuMode] = useState<'existing' | 'new'>('existing');
  const [selectedExistingSkuId, setSelectedExistingSkuId] = useState('');
  const [newSkuId, setNewSkuId] = useState(`NA-SKU-${inventory.length + 201}`);
  const [skuName, setSkuName] = useState('');
  const [size, setSize] = useState('');
  const [category, setCategory] = useState('');
  const [subCategory, setSubCategory] = useState('');
  const [color, setColor] = useState('');
  const [shape, setShape] = useState('');
  const [oneTp, setOneTp] = useState('');
  const [itemUnit, setItemUnit] = useState<ItemUnit>('Pcs');
  const [qtyOrWeight, setQtyOrWeight] = useState('');
  const [cent, setCent] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [itemAmountRmb, setItemAmountRmb] = useState('');
  const [itemWeightKg, setItemWeightKg] = useState('');
  const [profitPercent, setProfitPercent] = useState(String(DEFAULT_PROFIT_PERCENT));
  const [gPercent, setGPercent] = useState(String(DEFAULT_G_PERCENT));

  const [cart, setCart] = useState<PurchaseLineItem[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // History filters
  const [histDate, setHistDate] = useState('');
  const [histSupplier, setHistSupplier] = useState('');
  const [histSku, setHistSku] = useState('');

  const filteredSuppliers = useMemo(() => {
    const q = supSearch.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter((s) => s.name.toLowerCase().includes(q) || s.mobile.includes(q));
  }, [suppliers, supSearch]);

  const handleChooseSupplier = (id: string) => {
    setSupplierId(id);
    const sup = suppliers.find((s) => s.id === id);
    if (sup) {
      setSupplierName(sup.name);
      setSupplierMobile(sup.mobile);
      setSupplierAddress(sup.address);
    }
  };

  const handleChooseExistingSku = (skuId: string) => {
    setSelectedExistingSkuId(skuId);
    const sku = inventory.find((x) => x.skuId === skuId);
    if (sku) {
      setSkuName(sku.skuName);
      setSize(sku.size);
      setCategory(sku.category);
      setSubCategory(sku.subCategory);
      setColor(sku.color);
      setShape(sku.shape);
      setOneTp(sku.oneTp ? String(sku.oneTp) : '');
      setItemUnit(sku.itemUnit);
      setCent(sku.cent ? String(sku.cent) : '');
      setCostPrice(sku.costPrice ? String(sku.costPrice) : '');
    }
  };

  const itemAmountRmbNum = toNum(itemAmountRmb);
  const itemWeightKgNum = toNum(itemWeightKg);
  const batchFridgeRmbNum = toNum(batchFridgeRmb);
  const batchTotalWeightKgNum = toNum(batchTotalWeightKg);
  const purchaseRatePkrNum = toNum(purchaseRatePkr);
  const profitPercentNum = toNum(profitPercent);
  const gPercentNum = toNum(gPercent);
  const qtyOrWeightNum = toNum(qtyOrWeight);
  const costPriceNum = toNum(costPrice);

  const rmbCalc = useMemo(
    () =>
      computeRmbCosting({
        itemAmountRmb: itemAmountRmbNum,
        itemWeightKg: itemWeightKgNum,
        batchFridgeRmb: batchFridgeRmbNum,
        batchTotalWeightKg: batchTotalWeightKgNum,
        purchaseRatePkr: purchaseRatePkrNum,
        profitPercent: profitPercentNum,
        gPercent: gPercentNum,
        currentRatePkr,
      }),
    [
      itemAmountRmbNum,
      itemWeightKgNum,
      batchFridgeRmbNum,
      batchTotalWeightKgNum,
      purchaseRatePkrNum,
      profitPercentNum,
      gPercentNum,
      currentRatePkr,
    ]
  );

  const handleAddToPurchase = () => {
    const finalSkuId = skuMode === 'existing' ? selectedExistingSkuId : newSkuId.trim();
    if (!finalSkuId || !skuName.trim() || qtyOrWeightNum <= 0) {
      setToast('Select existing SKU or enter New SKU details and quantity.');
      return;
    }
    const useRmb = itemAmountRmbNum > 0 || itemWeightKgNum > 0;
    const effectiveLineCostPkr = useRmb
      ? rmbCalc.purchaseCostPkr
      : Number((qtyOrWeightNum * costPriceNum).toFixed(2));
    const effectiveUnitCost =
      useRmb && qtyOrWeightNum > 0
        ? Number((rmbCalc.purchaseCostPkr / qtyOrWeightNum).toFixed(2))
        : costPriceNum;

    const line: PurchaseLineItem = {
      id: generateId('purl'),
      skuId: finalSkuId,
      skuName: skuName.trim(),
      size,
      category,
      subCategory,
      color,
      shape,
      oneTp: toNum(oneTp),
      itemUnit,
      qtyOrWeight: qtyOrWeightNum,
      cent: toNum(cent),
      costPrice: effectiveUnitCost,
      amount: effectiveLineCostPkr,
      ...(useRmb
        ? {
            itemAmountRmb: itemAmountRmbNum,
            itemWeightKg: itemWeightKgNum,
            fridgeForItemRmb: rmbCalc.fridgeForItemRmb,
            totalCostRmb: rmbCalc.totalCostRmb,
            purchaseRatePkr: purchaseRatePkrNum,
            profitPercent: profitPercentNum,
            gPercent: gPercentNum,
            purchaseCostPkr: rmbCalc.purchaseCostPkr,
            purchaseTotalPkr: rmbCalc.purchaseTotalPkr,
          }
        : {}),
    };
    setCart((prev) => [...prev, line]);
    setQtyOrWeight('');
    setCostPrice('');
    setItemAmountRmb('');
    setItemWeightKg('');
    if (skuMode === 'new') {
      setNewSkuId(`NA-SKU-${inventory.length + cart.length + 202}`);
      setSkuName('');
      setSize('');
      setCategory('');
      setSubCategory('');
      setColor('');
      setShape('');
      setOneTp('');
      setCent('');
    }
  };

  const totalAmount = useMemo(
    () => Number(cart.reduce((s, x) => s + x.amount, 0).toFixed(2)),
    [cart]
  );

  const handleSavePurchase = async () => {
    if (!supplierName.trim() || !purchaseInvoiceNo.trim() || cart.length === 0) {
      setToast('Enter Supplier, Purchase Invoice No, and at least 1 item.');
      return;
    }
    const saved = await savePurchase({
      supplierId,
      supplierName: supplierName.trim(),
      supplierMobile: supplierMobile.trim(),
      supplierAddress: supplierAddress.trim(),
      purchaseInvoiceNo: purchaseInvoiceNo.trim(),
      recPurDate,
      batchNo: batchNo.trim(),
      fridge: fridge.trim(),
      remarks: remarks.trim(),
      batchFridgeRmb: batchFridgeRmbNum,
      batchTotalWeightKg: batchTotalWeightKgNum,
      fridgePerKgRmb: rmbCalc.fridgePerKgRmb,
      purchaseRatePkr: purchaseRatePkrNum,
      items: cart,
      totalAmount,
    });
    setToast(`Purchase #${saved.purchaseInvoiceNo} saved! Inventory stock & Locked Purchase Rate updated.`);
    setCart([]);
    setPurchaseInvoiceNo('');
    setBatchNo('');
    setFridge('');
    setRemarks('');
  };

  const filteredHistory = useMemo(() => {
    return purchases.filter((p) => {
      if (histDate && p.recPurDate !== histDate) return false;
      if (histSupplier && !p.supplierName.toLowerCase().includes(histSupplier.toLowerCase())) return false;
      if (histSku && !p.items.some((i) => i.skuName.toLowerCase().includes(histSku.toLowerCase()) || i.skuId.toLowerCase().includes(histSku.toLowerCase()))) {
        return false;
      }
      return true;
    });
  }, [purchases, histDate, histSupplier, histSku]);

  const exportHistoryRows = (list: Purchase[]) =>
    list.flatMap((p) =>
      p.items.map((it) => [
        p.recPurDate,
        p.purchaseInvoiceNo,
        p.supplierName,
        it.skuId,
        it.skuName,
        it.itemUnit,
        formatQty(it.qtyOrWeight),
        formatMoneyPkr(it.costPrice),
        formatMoneyPkr(it.amount),
        p.batchNo || '-',
        p.fridge || '-',
      ])
    );

  return (
    <div className="space-y-5">
      {toast && (
        <div className="flex items-center justify-between rounded-xl border border-[#FFD700] bg-[#12233F] px-4 py-2.5 text-xs font-bold text-[#F3CE68]">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="underline font-bold text-[#F3CE68]">
            Close
          </button>
        </div>
      )}

      {/* Purchase Entry Form */}
      <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-4">
        <h2 className="text-lg font-extrabold text-[#F3CE68]">5. Purchase Entry Panel</h2>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Supplier Name (Searchable)</label>
            <div className="flex gap-2">
              <input
                value={supSearch}
                onChange={(e) => setSupSearch(e.target.value)}
                placeholder="Search..."
                className="w-1/3 min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
              />
              <select
                value={supplierId}
                onChange={(e) => handleChooseSupplier(e.target.value)}
                className="flex-1 min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              >
                <option value="">-- Select Supplier --</option>
                {filteredSuppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Supplier Mobile (Auto/Manual)</label>
            <input
              value={supplierMobile}
              onChange={(e) => setSupplierMobile(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Supplier Address (Auto/Manual)</label>
            <input
              value={supplierAddress}
              onChange={(e) => setSupplierAddress(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Purchase Invoice No *</label>
            <input
              value={purchaseInvoiceNo}
              onChange={(e) => setPurchaseInvoiceNo(e.target.value)}
              placeholder="PINV-101"
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Rec/Pur Date (Saves in Inventory)</label>
            <input
              type="date"
              value={recPurDate}
              onChange={(e) => setRecPurDate(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Batch # / Fridge</label>
            <div className="flex gap-2">
              <input
                value={batchNo}
                onChange={(e) => setBatchNo(e.target.value)}
                placeholder="Batch #"
                className="w-1/2 min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
              />
              <input
                value={fridge}
                onChange={(e) => setFridge(e.target.value)}
                placeholder="Fridge"
                className="w-1/2 min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Batch Fridge (RMB)</label>
            <input
              type="number"
              step="any"
              min={0}
              value={batchFridgeRmb}
              onChange={(e) => setBatchFridgeRmb(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Batch Total Weight (kg)</label>
            <input
              type="number"
              step="any"
              min={0}
              value={batchTotalWeightKg}
              onChange={(e) => setBatchTotalWeightKg(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
              Purchase Rate (PKR — Locks on Save)
            </label>
            <input
              type="number"
              step="any"
              min={0}
              value={purchaseRatePkr}
              onChange={(e) => setPurchaseRatePkr(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-[#FFD700] bg-[#12233F] px-3 text-xs font-mono-num font-bold text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">REMARKS</label>
            <input
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Shipment / Purchase Remarks..."
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>
        </div>

        {/* Item Entry Box */}
        <div className="rounded-xl border border-[#D4AF37] bg-[#0A1428] p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSkuMode('existing')}
              className={`min-h-[36px] rounded-lg px-3 text-xs border ${
                skuMode === 'existing' ? 'abms-gold-btn' : 'abms-btn-secondary'
              }`}
            >
              Select Existing SKU
            </button>
            <button
              type="button"
              onClick={() => setSkuMode('new')}
              className={`min-h-[36px] rounded-lg px-3 text-xs border ${
                skuMode === 'new' ? 'abms-gold-btn' : 'abms-btn-secondary'
              }`}
            >
              Create NEW SKU (Auto ID)
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {skuMode === 'existing' ? (
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Existing SKU</label>
                <select
                  value={selectedExistingSkuId}
                  onChange={(e) => handleChooseExistingSku(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                >
                  <option value="">-- Choose SKU --</option>
                  {inventory.map((sku) => (
                    <option key={sku.id} value={sku.skuId}>
                      {sku.skuId} — {sku.skuName} ({sku.itemUnit})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Auto SKU ID</label>
                  <input
                    value={newSkuId}
                    onChange={(e) => setNewSkuId(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">New SKU Name *</label>
                  <input
                    value={skuName}
                    onChange={(e) => setSkuName(e.target.value)}
                    placeholder="Item Name"
                    className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                  />
                </div>
              </>
            )}

            <input
              value={size}
              onChange={(e) => setSize(e.target.value)}
              placeholder="Size"
              className="min-h-[40px] self-end rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Category"
              className="min-h-[40px] self-end rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
            <input
              value={subCategory}
              onChange={(e) => setSubCategory(e.target.value)}
              placeholder="Sub-category"
              className="min-h-[40px] self-end rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
            <input
              value={color}
              onChange={(e) => setColor(e.target.value)}
              placeholder="Color"
              className="min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
            <input
              value={shape}
              onChange={(e) => setShape(e.target.value)}
              placeholder="Shape"
              className="min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
            <div>
              <label className="block text-[10px] font-bold text-[#CBD5E1]">1TP</label>
              <input
                type="number"
                step="any"
                value={oneTp}
                onChange={(e) => setOneTp(e.target.value)}
                className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#CBD5E1]">Item Unit (Pcs/G)</label>
              <select
                value={itemUnit}
                onChange={(e) => setItemUnit(e.target.value as ItemUnit)}
                className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-bold text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              >
                <option value="Pcs">Pcs</option>
                <option value="G">G</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#CBD5E1]">Cent</label>
              <input
                type="number"
                step="any"
                value={cent}
                onChange={(e) => setCent(e.target.value)}
                className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
          </div>

          {/* Section 1A RMB Costing per Purchase Line */}
          <div className="rounded-lg border border-[#D4AF37]/50 bg-[#12233F] p-3 space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 items-end">
              <div>
                <label className="block text-[10px] font-bold text-[#CBD5E1]">Item Amount (RMB)</label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={itemAmountRmb}
                  onChange={(e) => setItemAmountRmb(e.target.value)}
                  className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#CBD5E1]">Item Weight (kg)</label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={itemWeightKg}
                  onChange={(e) => setItemWeightKg(e.target.value)}
                  className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#CBD5E1]">Profit %</label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={profitPercent}
                  onChange={(e) => setProfitPercent(e.target.value)}
                  className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#CBD5E1]">G %</label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={gPercent}
                  onChange={(e) => setGPercent(e.target.value)}
                  className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
              <div className="text-[11px] font-mono-num text-[#F3CE68]">
                <div>Fridge: {rmbCalc.fridgeForItemRmb.toFixed(3)} RMB</div>
                <div>Total: {rmbCalc.totalCostRmb.toFixed(3)} RMB</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 items-end">
            <div>
              <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
                Purchase {itemUnit === 'G' ? 'Weight (G)' : 'Pieces (Pcs)'}
              </label>
              <input
                type="number"
                step="any"
                value={qtyOrWeight}
                onChange={(e) => setQtyOrWeight(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-sm font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
                {itemAmountRmbNum > 0 ? 'Auto Unit Cost (PKR)' : 'Manual Cost Price (PKR)'}
              </label>
              <input
                type="number"
                step="any"
                value={
                  itemAmountRmbNum > 0
                    ? qtyOrWeightNum > 0
                      ? String(Number((rmbCalc.purchaseCostPkr / qtyOrWeightNum).toFixed(2)))
                      : ''
                    : costPrice
                }
                onChange={(e) => setCostPrice(e.target.value)}
                readOnly={itemAmountRmbNum > 0}
                className="w-full min-h-[42px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-sm font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
                Purchase Total (Locked Rate {formatQty(purchaseRatePkrNum)})
              </label>
              <input
                readOnly
                value={
                  (itemAmountRmbNum > 0 ? rmbCalc.purchaseCostPkr : qtyOrWeightNum * costPriceNum) > 0
                    ? `PKR ${formatMoneyPkr(
                        itemAmountRmbNum > 0 ? rmbCalc.purchaseCostPkr : qtyOrWeightNum * costPriceNum
                      )}`
                    : ''
                }
                className="w-full min-h-[42px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-sm font-mono-num font-bold text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleAddToPurchase}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border text-xs abms-gold-btn"
            >
              <Plus className="h-4 w-4" />
              Add To Purchase
            </button>
          </div>
        </div>

        {/* Purchase Cart */}
        {cart.length > 0 && (
          <div className="space-y-3">
            <div className="overflow-x-auto rounded-lg border border-[#D4AF37] bg-[#0A1428]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#12233F] border-b border-[#D4AF37] text-[#CBD5E1]">
                  <tr>
                    <th className="p-2.5">SKU</th>
                    <th className="p-2.5">Item Name</th>
                    <th className="p-2.5 text-center">Unit</th>
                    <th className="p-2.5 text-right">Qty / Weight</th>
                    <th className="p-2.5 text-right">Cost Price</th>
                    <th className="p-2.5 text-right">Amount</th>
                    <th className="p-2.5 text-center">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                  {cart.map((c) => (
                    <tr key={c.id}>
                      <td className="p-2.5 font-mono-num text-[#F8FAFC]">{c.skuId}</td>
                      <td className="p-2.5 text-[#F8FAFC]">{c.skuName}</td>
                      <td className="p-2.5 text-center text-[#F8FAFC]">{c.itemUnit}</td>
                      <td className="p-2.5 text-right font-mono-num text-[#F8FAFC]">{formatQty(c.qtyOrWeight)}</td>
                      <td className="p-2.5 text-right font-mono-num text-[#F8FAFC]">{formatMoneyPkr(c.costPrice)}</td>
                      <td className="p-2.5 text-right font-mono-num font-bold text-[#F8FAFC]">
                        {formatMoneyPkr(c.amount)}
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => setCart((prev) => prev.filter((x) => x.id !== c.id))}
                          className="rounded-lg p-1.5 abms-btn-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-extrabold text-[#F3CE68]">
                Total Purchase Amount: <span className="font-mono-num">PKR {formatMoneyPkr(totalAmount)}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleSavePurchase()}
                className="min-h-[44px] flex items-center gap-2 rounded-xl border px-6 text-xs abms-gold-btn"
              >
                <Save className="h-4 w-4" />
                Save Purchase & Update Inventory
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Purchase History */}
      <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-[#F3CE68]">Purchase History (By Date / Supplier / SKU)</h3>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                void exportReportTablePdf({
                  title: 'Purchase History Report',
                  headers: ['Date', 'Inv #', 'Supplier', 'SKU ID', 'SKU Name', 'Unit', 'Qty/Wt', 'Cost', 'Amount', 'Batch', 'Fridge'],
                  rows: exportHistoryRows(filteredHistory),
                  filename: `ABMS_Purchases_${todayIsoDate()}`,
                  landscape: true,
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
                  title: 'Purchase History Report',
                  headers: ['Date', 'Inv #', 'Supplier', 'SKU ID', 'SKU Name', 'Unit', 'Qty/Wt', 'Cost', 'Amount', 'Batch', 'Fridge'],
                  rows: exportHistoryRows(filteredHistory),
                  filename: `ABMS_Purchases_${todayIsoDate()}`,
                })
              }
              className="min-h-[36px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-secondary"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#F3CE68]" /> Excel
            </button>
            <button
              type="button"
              onClick={() =>
                printReportHtml({
                  title: 'Purchase History Report',
                  headers: ['Date', 'Inv #', 'Supplier', 'SKU ID', 'SKU Name', 'Unit', 'Qty/Wt', 'Cost', 'Amount', 'Batch', 'Fridge'],
                  rows: exportHistoryRows(filteredHistory),
                })
              }
              className="min-h-[36px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-secondary"
            >
              <Printer className="h-3.5 w-3.5 text-[#F3CE68]" /> Print
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input
            type="date"
            value={histDate}
            onChange={(e) => setHistDate(e.target.value)}
            className="min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
          />
          <input
            value={histSupplier}
            onChange={(e) => setHistSupplier(e.target.value)}
            placeholder="Filter by Supplier..."
            className="min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
          />
          <input
            value={histSku}
            onChange={(e) => setHistSku(e.target.value)}
            placeholder="Filter by SKU..."
            className="min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
          />
        </div>

        <div className="overflow-x-auto rounded-lg border border-[#D4AF37] bg-[#0A1428]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#12233F] border-b border-[#D4AF37] text-[#CBD5E1]">
              <tr>
                <th className="p-2.5">Date</th>
                <th className="p-2.5">Pur Inv #</th>
                <th className="p-2.5">Supplier</th>
                <th className="p-2.5">Items</th>
                <th className="p-2.5">Batch / Fridge</th>
                <th className="p-2.5 text-right">Total Amount</th>
                <th className="p-2.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
              {filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center font-semibold text-[#CBD5E1]">
                    No purchase entries recorded yet.
                  </td>
                </tr>
              ) : (
                filteredHistory.map((p) => (
                  <tr key={p.id}>
                    <td className="p-2.5 font-mono-num text-[#F8FAFC]">{p.recPurDate}</td>
                    <td className="p-2.5 font-mono-num font-bold text-[#F8FAFC]">{p.purchaseInvoiceNo}</td>
                    <td className="p-2.5 font-semibold text-[#F8FAFC]">{p.supplierName}</td>
                    <td className="p-2.5 text-[#F8FAFC]">
                      {p.items.map((it) => `${it.skuName} (${formatQty(it.qtyOrWeight)} ${it.itemUnit})`).join(', ')}
                    </td>
                    <td className="p-2.5 text-[#F8FAFC]">
                      {p.batchNo || '-'} / {p.fridge || '-'}
                    </td>
                    <td className="p-2.5 text-right font-mono-num font-bold text-[#F8FAFC]">
                      PKR {formatMoneyPkr(p.totalAmount)}
                    </td>
                    <td className="p-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(p.id)}
                        className="rounded-lg px-2.5 py-1 text-[11px] abms-btn-danger"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(confirmDeleteId)}
        title="Delete Purchase Record?"
        message="Confirm deletion of this purchase entry from Purchase History?"
        confirmLabel="Delete Purchase"
        onConfirm={async () => {
          if (confirmDeleteId) await deletePurchase(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
        onCancel={() => setConfirmDeleteId(null)}
      />
    </div>
  );
};
