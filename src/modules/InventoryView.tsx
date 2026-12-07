import React, { useMemo, useState } from 'react';
import { AlertTriangle, Edit3, LayoutGrid, Lock, Plus, Search, Table2, Trash2, X } from 'lucide-react';
import { ConfirmModal } from '../components/AbmsBranding';
import { useAbms } from '../context/AbmsContext';
import {
  DEFAULT_CURRENT_RATE_PKR,
  DEFAULT_G_PERCENT,
  DEFAULT_PROFIT_PERCENT,
  DEFAULT_PURCHASE_RATE_PKR,
  InventoryItem,
  ItemUnit,
} from '../types/abms';
import { computeRmbCosting, formatMoneyPkr, formatQty, todayIsoDate } from '../utils/crypto';

interface InventoryFormDraft {
  skuId: string;
  skuName: string;
  size: string;
  category: string;
  subCategory: string;
  color: string;
  shape: string;
  oneTp: string;
  itemUnit: ItemUnit;
  batchNo: string;
  cent: string;
  fridge: string;
  openingWeight: string;
  openingPieces: string;
  currentStockWeight: string;
  currentStockPieces: string;
  costPrice: string;
  salePrice: string;
  recPurDate: string;
  remarks: string;
  itemAmountRmb: string;
  itemWeightKg: string;
  batchFridgeRmb: string;
  batchTotalWeightKg: string;
  purchaseRatePkr: string;
  purchaseRateLocked: boolean;
  profitPercent: string;
  gPercent: string;
}

const toNum = (val: string): number => {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
};

const numToDraft = (val: number | undefined | null): string =>
  val != null && val !== 0 ? String(val) : '';

const EMPTY_FORM: InventoryFormDraft = {
  skuId: '',
  skuName: '',
  size: '',
  category: '',
  subCategory: '',
  color: '',
  shape: '',
  oneTp: '',
  itemUnit: 'Pcs',
  batchNo: '',
  cent: '',
  fridge: '',
  openingWeight: '',
  openingPieces: '',
  currentStockWeight: '',
  currentStockPieces: '',
  costPrice: '',
  salePrice: '',
  recPurDate: todayIsoDate(),
  remarks: '',
  itemAmountRmb: '',
  itemWeightKg: '',
  batchFridgeRmb: '',
  batchTotalWeightKg: '',
  purchaseRatePkr: String(DEFAULT_PURCHASE_RATE_PKR),
  purchaseRateLocked: false,
  profitPercent: String(DEFAULT_PROFIT_PERCENT),
  gPercent: String(DEFAULT_G_PERCENT),
};

export const InventoryView: React.FC = () => {
  const { currentUser, activeShopDataset, saveInventoryItem, deleteInventoryItems, recordStockLoss } = useAbms();
  const rawItems = activeShopDataset?.inventory || [];
  const isStaff = currentUser?.role === 'staff';
  const hideCostPrice = Boolean(isStaff && currentUser?.hideCostPrice);

  const items = useMemo(() => {
    if (isStaff && currentUser?.inventoryScope === 'selected_categories') {
      const allowed = new Set((currentUser.allowedCategories || []).map((c) => c.trim().toLowerCase()).filter(Boolean));
      return rawItems.filter((x) => allowed.has((x.category || '').trim().toLowerCase()));
    }
    return rawItems;
  }, [rawItems, isStaff, currentUser?.inventoryScope, currentUser?.allowedCategories]);

  const currentRatePkr = activeShopDataset?.shop.currentRatePkr ?? DEFAULT_CURRENT_RATE_PKR;

  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'both' | 'cards' | 'table'>('both');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<InventoryFormDraft>(EMPTY_FORM);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // Lost / Damaged Modal
  const [lossTarget, setLossTarget] = useState<InventoryItem | null>(null);
  const [lossQty, setLossQty] = useState('');
  const [lossReason, setLossReason] = useState('');
  const [lossDate, setLossDate] = useState(todayIsoDate());

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (x) =>
        x.skuId.toLowerCase().includes(q) ||
        x.skuName.toLowerCase().includes(q) ||
        x.size.toLowerCase().includes(q) ||
        x.category.toLowerCase().includes(q) ||
        x.color.toLowerCase().includes(q) ||
        x.shape.toLowerCase().includes(q)
    );
  }, [items, query]);

  const liveFormCalc = useMemo(
    () =>
      computeRmbCosting({
        itemAmountRmb: toNum(form.itemAmountRmb),
        itemWeightKg: toNum(form.itemWeightKg),
        batchFridgeRmb: toNum(form.batchFridgeRmb),
        batchTotalWeightKg: toNum(form.batchTotalWeightKg),
        purchaseRatePkr: toNum(form.purchaseRatePkr),
        profitPercent: toNum(form.profitPercent),
        gPercent: toNum(form.gPercent),
        currentRatePkr,
      }),
    [
      form.itemAmountRmb,
      form.itemWeightKg,
      form.batchFridgeRmb,
      form.batchTotalWeightKg,
      form.purchaseRatePkr,
      form.profitPercent,
      form.gPercent,
      currentRatePkr,
    ]
  );

  const applyFormCalcToPrices = (nextForm: InventoryFormDraft): InventoryFormDraft => {
    const c = computeRmbCosting({
      itemAmountRmb: toNum(nextForm.itemAmountRmb),
      itemWeightKg: toNum(nextForm.itemWeightKg),
      batchFridgeRmb: toNum(nextForm.batchFridgeRmb),
      batchTotalWeightKg: toNum(nextForm.batchTotalWeightKg),
      purchaseRatePkr: toNum(nextForm.purchaseRatePkr),
      profitPercent: toNum(nextForm.profitPercent),
      gPercent: toNum(nextForm.gPercent),
      currentRatePkr,
    });
    if (c.totalCostRmb <= 0) return nextForm;
    const stockMeasure =
      nextForm.itemUnit === 'G'
        ? toNum(nextForm.currentStockWeight) || toNum(nextForm.openingWeight)
        : toNum(nextForm.currentStockPieces) || toNum(nextForm.openingPieces);
    const divisor = stockMeasure > 0 ? stockMeasure : 1;
    const nextCost = Number((c.purchaseCostPkr / divisor).toFixed(2));
    const nextSale = Number((c.salePricePkr / divisor).toFixed(2));
    return {
      ...nextForm,
      costPrice: nextCost > 0 ? String(nextCost) : '',
      salePrice: nextSale > 0 ? String(nextSale) : '',
    };
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filtered.length && filtered.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map((x) => x.id));
    }
  };

  const openAddForm = () => {
    const nextNum = items.length + 101;
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      skuId: `NA-SKU-${nextNum}`,
      recPurDate: todayIsoDate(),
    });
    setShowForm(true);
  };

  const openEditForm = (item: InventoryItem) => {
    setEditingId(item.id);
    setForm({
      skuId: item.skuId,
      skuName: item.skuName,
      size: item.size,
      category: item.category,
      subCategory: item.subCategory,
      color: item.color,
      shape: item.shape,
      oneTp: numToDraft(item.oneTp),
      itemUnit: item.itemUnit,
      batchNo: item.batchNo,
      cent: numToDraft(item.cent),
      fridge: item.fridge,
      openingWeight: numToDraft(item.openingWeight),
      openingPieces: numToDraft(item.openingPieces),
      currentStockWeight: numToDraft(item.currentStockWeight),
      currentStockPieces: numToDraft(item.currentStockPieces),
      costPrice: numToDraft(item.costPrice),
      salePrice: numToDraft(item.salePrice),
      recPurDate: item.recPurDate,
      remarks: item.remarks,
      itemAmountRmb: numToDraft(item.itemAmountRmb),
      itemWeightKg: numToDraft(item.itemWeightKg),
      batchFridgeRmb: numToDraft(item.batchFridgeRmb),
      batchTotalWeightKg: numToDraft(item.batchTotalWeightKg),
      purchaseRatePkr:
        item.purchaseRatePkr != null ? numToDraft(item.purchaseRatePkr) : String(DEFAULT_PURCHASE_RATE_PKR),
      purchaseRateLocked: Boolean(item.purchaseRateLocked),
      profitPercent:
        item.profitPercent != null ? numToDraft(item.profitPercent) : String(DEFAULT_PROFIT_PERCENT),
      gPercent: item.gPercent != null ? numToDraft(item.gPercent) : String(DEFAULT_G_PERCENT),
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.skuId.trim() || !form.skuName.trim()) return;
    const purchaseRateNum = toNum(form.purchaseRatePkr);
    const profitPctNum = toNum(form.profitPercent);
    const gPctNum = toNum(form.gPercent);
    const calc = computeRmbCosting({
      itemAmountRmb: toNum(form.itemAmountRmb),
      itemWeightKg: toNum(form.itemWeightKg),
      batchFridgeRmb: toNum(form.batchFridgeRmb),
      batchTotalWeightKg: toNum(form.batchTotalWeightKg),
      purchaseRatePkr: purchaseRateNum,
      profitPercent: profitPctNum,
      gPercent: gPctNum,
      currentRatePkr,
    });
    await saveInventoryItem({
      ...(editingId ? { id: editingId } : {}),
      skuId: form.skuId.trim(),
      skuName: form.skuName.trim(),
      size: form.size,
      category: form.category,
      subCategory: form.subCategory,
      color: form.color,
      shape: form.shape,
      oneTp: toNum(form.oneTp),
      itemUnit: form.itemUnit,
      batchNo: form.batchNo,
      cent: toNum(form.cent),
      fridge: form.fridge,
      openingWeight: toNum(form.openingWeight),
      openingPieces: toNum(form.openingPieces),
      currentStockWeight: toNum(form.currentStockWeight),
      currentStockPieces: toNum(form.currentStockPieces),
      costPrice: toNum(form.costPrice),
      salePrice: toNum(form.salePrice),
      recPurDate: form.recPurDate,
      remarks: form.remarks,
      itemAmountRmb: toNum(form.itemAmountRmb),
      itemWeightKg: toNum(form.itemWeightKg),
      batchFridgeRmb: toNum(form.batchFridgeRmb),
      batchTotalWeightKg: toNum(form.batchTotalWeightKg),
      fridgePerKgRmb: calc.fridgePerKgRmb,
      fridgeForItemRmb: calc.fridgeForItemRmb,
      totalCostRmb: calc.totalCostRmb,
      purchaseRatePkr: purchaseRateNum,
      purchaseRateLocked: form.purchaseRateLocked,
      profitPercent: profitPctNum,
      gPercent: gPctNum,
      purchaseCostPkr: calc.purchaseCostPkr,
      purchaseTotalPkr: calc.purchaseTotalPkr,
    });
    setShowForm(false);
    setEditingId(null);
  };

  const handleLossSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lossTarget) return;
    const qty = Number(lossQty) || 0;
    if (qty <= 0) return;
    await recordStockLoss({
      skuId: lossTarget.skuId,
      quantity: qty,
      reason: lossReason || 'Damaged / Lost',
      date: lossDate,
    });
    setLossTarget(null);
    setLossQty('');
    setLossReason('');
  };

  const isRateLockedInForm = Boolean(editingId && form.purchaseRateLocked);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-[#F3CE68]">
            1. Inventory Master &amp; Costing Cards (C.D: {formatQty(currentRatePkr)})
          </h2>
          <p className="text-xs font-medium text-[#CBD5E1]">
            Total SKUs: <span className="font-mono-num text-[#F3CE68] font-bold">{items.length}</span> · Search by SKU, Name, Size, Category, Color, or Shape
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#CBD5E1]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search SKU, Name, Size, Category..."
              className="w-full min-h-[42px] rounded-xl border border-[#D4AF37] bg-[#12233F] pl-9 pr-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>

          <div className="flex items-center rounded-xl border border-[#D4AF37]/50 bg-[#0A1428] p-0.5">
            {(
              [
                ['both', 'Cards + Table', LayoutGrid],
                ['cards', 'Cards', LayoutGrid],
                ['table', 'Excel Table', Table2],
              ] as const
            ).map(([m, label, Icon]) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`min-h-[36px] flex items-center gap-1 rounded-lg px-2.5 text-xs border transition-colors ${
                  viewMode === m
                    ? 'abms-gold-btn'
                    : 'border-transparent text-[#CBD5E1] hover:bg-[#162B4D] hover:text-[#F3CE68] font-semibold'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openAddForm}
            className="min-h-[42px] flex items-center gap-1.5 rounded-xl border px-4 text-xs abms-gold-btn whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Add New SKU
          </button>

          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="min-h-[42px] flex items-center gap-1.5 rounded-xl px-4 text-xs abms-btn-danger whitespace-nowrap"
            >
              <Trash2 className="h-4 w-4" />
              Delete Selected ({selectedIds.length})
            </button>
          )}
        </div>
      </div>

      {/* Add / Edit SKU Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/90 p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-5xl rounded-xl border border-[#D4AF37] bg-[#12233F] p-5 sm:p-6 my-auto max-h-[92vh] overflow-y-auto space-y-5"
          >
            <div className="flex items-center justify-between border-b border-[#D4AF37]/40 pb-3">
              <h3 className="text-lg font-extrabold text-[#F3CE68]">
                {editingId ? 'Edit SKU Item' : 'Add New Inventory SKU'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg p-1.5 abms-btn-secondary"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Section 1A: RMB + Batch Fridge + Locked Purchase Rate Costing */}
            <div className="rounded-xl border border-[#FFD700] bg-[#0A1428] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-extrabold text-[#F3CE68]">
                  Section 1A Costing (RMB + Batch Fridge + Locked Purchase Rate — NO /kg Input)
                </h4>
                {isRateLockedInForm && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#FFD700] bg-[#12233F] px-2.5 py-1 text-[11px] font-extrabold text-[#F3CE68]">
                    <Lock className="h-3 w-3" /> Purchase Rate Locked ({form.purchaseRatePkr})
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                <div>
                  <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Item Amount (RMB)</label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={form.itemAmountRmb}
                    onChange={(e) =>
                      setForm((prev) =>
                        applyFormCalcToPrices({ ...prev, itemAmountRmb: e.target.value })
                      )
                    }
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Item Weight (kg)</label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={form.itemWeightKg}
                    onChange={(e) =>
                      setForm((prev) =>
                        applyFormCalcToPrices({ ...prev, itemWeightKg: e.target.value })
                      )
                    }
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Batch Fridge (RMB)</label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={form.batchFridgeRmb}
                    onChange={(e) =>
                      setForm((prev) =>
                        applyFormCalcToPrices({ ...prev, batchFridgeRmb: e.target.value })
                      )
                    }
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Batch Total Wt (kg)</label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={form.batchTotalWeightKg}
                    onChange={(e) =>
                      setForm((prev) =>
                        applyFormCalcToPrices({ ...prev, batchTotalWeightKg: e.target.value })
                      )
                    }
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
                    Purchase Rate {isRateLockedInForm ? '(Locked)' : '(PKR)'}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    disabled={isRateLockedInForm}
                    value={form.purchaseRatePkr}
                    onChange={(e) => {
                      if (isRateLockedInForm) return;
                      const val = e.target.value;
                      setForm((prev) =>
                        applyFormCalcToPrices({
                          ...prev,
                          purchaseRatePkr: val,
                        })
                      );
                    }}
                    className={`w-full min-h-[38px] rounded-lg border px-2.5 text-xs font-mono-num text-[#F8FAFC] ${
                      isRateLockedInForm
                        ? 'border-[#FFD700] bg-[#12233F]/60 cursor-not-allowed'
                        : 'border-[#D4AF37] bg-[#12233F]'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Profit %</label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={form.profitPercent}
                    onChange={(e) =>
                      setForm((prev) =>
                        applyFormCalcToPrices({ ...prev, profitPercent: e.target.value })
                      )
                    }
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">G %</label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={form.gPercent}
                    onChange={(e) =>
                      setForm((prev) =>
                        applyFormCalcToPrices({ ...prev, gPercent: e.target.value })
                      )
                    }
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                  />
                </div>
              </div>

              {/* Steps 1-5 Auto Calculation Preview */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 rounded-lg border border-[#D4AF37]/40 bg-[#12233F] p-3 text-xs">
                <div>
                  <div className="text-[10px] text-[#CBD5E1]">Fridge / kg (RMB)</div>
                  <div className="font-mono-num font-bold text-[#F8FAFC]">
                    {liveFormCalc.fridgePerKgRmb.toFixed(4)} RMB
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#CBD5E1]">Fridge Is Item Pe</div>
                  <div className="font-mono-num font-bold text-[#F8FAFC]">
                    {liveFormCalc.fridgeForItemRmb.toFixed(4)} RMB
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#CBD5E1]">Total Cost (RMB)</div>
                  <div className="font-mono-num font-extrabold text-[#F3CE68]">
                    {liveFormCalc.totalCostRmb.toFixed(4)} RMB
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#CBD5E1]">Purchase Cost (Locked)</div>
                  <div className="font-mono-num font-extrabold text-[#F3CE68]">
                    PKR {formatMoneyPkr(liveFormCalc.purchaseCostPkr)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#CBD5E1]">
                    Audit Value (C.D @ {formatQty(currentRatePkr)})
                  </div>
                  <div className="font-mono-num font-bold text-[#F8FAFC]">
                    PKR {formatMoneyPkr(liveFormCalc.auditValuePkr)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#CBD5E1]">Live Sale Value (+P% +G%)</div>
                  <div className="font-mono-num font-extrabold text-[#F3CE68]">
                    PKR {formatMoneyPkr(liveFormCalc.salePricePkr)}
                  </div>
                </div>
              </div>
            </div>

            {/* Standard 20-Column Fields */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">1. SKU Item ID *</label>
                <input
                  required
                  value={form.skuId}
                  onChange={(e) => setForm({ ...form, skuId: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">2. SKU Item Name *</label>
                <input
                  required
                  value={form.skuName}
                  onChange={(e) => setForm({ ...form, skuName: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">3. Size</label>
                <input
                  value={form.size}
                  onChange={(e) => setForm({ ...form, size: e.target.value })}
                  placeholder="e.g. 6x8mm"
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">4. Category</label>
                <input
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">5. Sub-category</label>
                <input
                  value={form.subCategory}
                  onChange={(e) => setForm({ ...form, subCategory: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">6. Color</label>
                <input
                  value={form.color}
                  onChange={(e) => setForm({ ...form, color: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">7. Shape</label>
                <input
                  value={form.shape}
                  onChange={(e) => setForm({ ...form, shape: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">8. 1TP</label>
                <input
                  type="number"
                  step="any"
                  value={form.oneTp}
                  onChange={(e) => setForm({ ...form, oneTp: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">9. Item Unit (Pcs/G)</label>
                <select
                  value={form.itemUnit}
                  onChange={(e) => setForm({ ...form, itemUnit: e.target.value as ItemUnit })}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] font-bold focus:border-[#F3CE68] focus:outline-none"
                >
                  <option value="Pcs">Pcs</option>
                  <option value="G">G</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">10. Batch #</label>
                <input
                  value={form.batchNo}
                  onChange={(e) => setForm({ ...form, batchNo: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">11. Cent</label>
                <input
                  type="number"
                  step="any"
                  value={form.cent}
                  onChange={(e) => setForm({ ...form, cent: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">12. Fridge</label>
                <input
                  value={form.fridge}
                  onChange={(e) => setForm({ ...form, fridge: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">13. Opening Weight (G)</label>
                <input
                  type="number"
                  step="any"
                  value={form.openingWeight}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm((prev) =>
                      applyFormCalcToPrices({
                        ...prev,
                        openingWeight: val,
                        currentStockWeight: editingId ? prev.currentStockWeight : val,
                      })
                    );
                  }}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">14. Opening Pieces</label>
                <input
                  type="number"
                  step="any"
                  value={form.openingPieces}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm((prev) =>
                      applyFormCalcToPrices({
                        ...prev,
                        openingPieces: val,
                        currentStockPieces: editingId ? prev.currentStockPieces : val,
                      })
                    );
                  }}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">15. Current Stock Weight (G)</label>
                <input
                  type="number"
                  step="any"
                  value={form.currentStockWeight}
                  onChange={(e) => setForm({ ...form, currentStockWeight: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">16. Current Stock Pieces</label>
                <input
                  type="number"
                  step="any"
                  value={form.currentStockPieces}
                  onChange={(e) => setForm({ ...form, currentStockPieces: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">17. Unit Cost Price (PKR)</label>
                <input
                  type="number"
                  step="any"
                  value={form.costPrice}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const c = toNum(raw);
                    setForm({
                      ...form,
                      costPrice: raw,
                      salePrice: editingId
                        ? form.salePrice
                        : raw === '' || c <= 0
                        ? ''
                        : String(Number((c * 1.45 * 1.1).toFixed(2))),
                    });
                  }}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">18. Unit Sale Price (PKR)</label>
                <input
                  type="number"
                  step="any"
                  value={form.salePrice}
                  onChange={(e) => setForm({ ...form, salePrice: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">19. Rec/Pur Date</label>
                <input
                  type="date"
                  value={form.recPurDate}
                  onChange={(e) => setForm({ ...form, recPurDate: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">20. REMARKS</label>
                <input
                  value={form.remarks}
                  onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                  placeholder="Optional lot/stone notes..."
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="min-h-[42px] rounded-xl px-5 text-xs abms-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[42px] rounded-xl border px-6 text-xs abms-gold-btn"
              >
                {editingId ? 'Update SKU (Keep Rate Locked)' : 'Save SKU & Lock Purchase Rate'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Record Loss/Damage Modal */}
      {lossTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/85 p-4">
          <form
            onSubmit={handleLossSubmit}
            className="w-full max-w-md rounded-xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-3"
          >
            <h3 className="text-base font-extrabold text-[#F3CE68]">Record Lost / Damaged Stock</h3>
            <p className="text-xs text-[#CBD5E1]">
              SKU: <strong className="text-[#F3CE68]">{lossTarget.skuId}</strong> — {lossTarget.skuName} ({lossTarget.itemUnit})
            </p>
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Quantity ({lossTarget.itemUnit})</label>
              <input
                type="number"
                step="any"
                required
                value={lossQty}
                onChange={(e) => setLossQty(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Date</label>
              <input
                type="date"
                value={lossDate}
                onChange={(e) => setLossDate(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Reason</label>
              <input
                value={lossReason}
                onChange={(e) => setLossReason(e.target.value)}
                placeholder="Damaged / Missing / Testing loss"
                className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLossTarget(null)}
                className="min-h-[38px] rounded-lg px-4 text-xs abms-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[38px] rounded-lg border px-4 text-xs abms-gold-btn"
              >
                Record Loss
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Section 1A / 1B Item Costing & Live Audit Cards */}
      {viewMode !== 'table' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.length === 0 ? (
            <div className="col-span-full rounded-xl border border-[#D4AF37]/40 bg-[#12233F] p-6 text-center text-sm font-bold text-[#CBD5E1]">
              No inventory items match your search.
            </div>
          ) : (
            filtered.map((item) => {
              const hasRmb = (item.totalCostRmb ?? 0) > 0 || (item.itemAmountRmb ?? 0) > 0;
              const calc = computeRmbCosting({
                itemAmountRmb: item.itemAmountRmb ?? 0,
                itemWeightKg: item.itemWeightKg ?? 0,
                batchFridgeRmb: item.batchFridgeRmb ?? 0,
                batchTotalWeightKg: item.batchTotalWeightKg ?? 0,
                purchaseRatePkr: item.purchaseRatePkr ?? DEFAULT_PURCHASE_RATE_PKR,
                profitPercent: item.profitPercent ?? DEFAULT_PROFIT_PERCENT,
                gPercent: item.gPercent ?? DEFAULT_G_PERCENT,
                currentRatePkr,
              });
              const qty = item.itemUnit === 'G' ? item.currentStockWeight : item.currentStockPieces;
              const purchaseTotal = hasRmb
                ? item.purchaseCostPkr ?? calc.purchaseCostPkr
                : qty * item.costPrice;
              const baseRate = item.purchaseRatePkr || DEFAULT_PURCHASE_RATE_PKR;
              const auditVal = hasRmb
                ? calc.auditValuePkr
                : baseRate > 0
                ? purchaseTotal * (currentRatePkr / baseRate)
                : purchaseTotal;
              const liveSaleVal = hasRmb
                ? calc.salePricePkr
                : auditVal *
                  (1 + (item.profitPercent ?? DEFAULT_PROFIT_PERCENT) / 100) *
                  (1 + (item.gPercent ?? DEFAULT_G_PERCENT) / 100);

              return (
                <div key={item.id} className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2 border-b border-[#D4AF37]/30 pb-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-xs font-extrabold text-[#F3CE68]">{item.skuId}</span>
                        <span className="text-[11px] text-[#CBD5E1]">
                          {item.category || '-'} · {item.itemUnit}
                        </span>
                      </div>
                      <h3 className="text-sm font-extrabold text-[#F3CE68] truncate">{item.skuName}</h3>
                      <p className="text-[11px] text-[#CBD5E1]">
                        Stock: <strong className="font-mono-num text-[#F8FAFC]">{formatQty(qty)} {item.itemUnit}</strong> · Batch {item.batchNo || '-'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditForm(item)}
                        title="Edit SKU"
                        className="rounded-lg p-1.5 abms-btn-secondary text-[#F3CE68]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setLossTarget(item)}
                        title="Record Lost / Damaged"
                        className="rounded-lg p-1.5 abms-btn-secondary text-amber-300"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Card Costing Lines */}
                  {!hideCostPrice && (
                    <>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                        <div className="flex justify-between">
                          <span className="text-[#CBD5E1]">Item Amount:</span>
                          <span className="font-mono-num font-bold text-[#F8FAFC]">
                            {(item.itemAmountRmb ?? 0).toFixed(2)} RMB
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#CBD5E1]">Fridge Is Item Pe:</span>
                          <span className="font-mono-num font-bold text-[#F8FAFC]">
                            {calc.fridgeForItemRmb.toFixed(3)} RMB
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#CBD5E1]">Total RMB:</span>
                          <span className="font-mono-num font-extrabold text-[#F3CE68]">
                            {calc.totalCostRmb.toFixed(3)} RMB
                          </span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-[#CBD5E1]">Purchase Rate:</span>
                          <span className="inline-flex items-center gap-1 font-mono-num font-bold text-[#F3CE68]">
                            {formatQty(item.purchaseRatePkr ?? DEFAULT_PURCHASE_RATE_PKR)}
                            <span className="rounded bg-[#0A1428] border border-[#FFD700] px-1.5 py-0.5 text-[10px]">
                              Locked
                            </span>
                          </span>
                        </div>
                      </div>

                      <div className="border-t border-[#D4AF37]/30 pt-2 space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="font-bold text-[#CBD5E1]">Purchase Total (Locked):</span>
                          <span className="font-mono-num font-extrabold text-[#F8FAFC]">
                            PKR {formatMoneyPkr(purchaseTotal)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-bold text-[#CBD5E1]">
                            Audit Value (C.D {formatQty(currentRatePkr)}):
                          </span>
                          <span className="font-mono-num font-bold text-[#F3CE68]">
                            PKR {formatMoneyPkr(auditVal)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-bold text-[#CBD5E1]">
                            Sale Price (+{item.profitPercent ?? DEFAULT_PROFIT_PERCENT}% +{item.gPercent ?? DEFAULT_G_PERCENT}%):
                          </span>
                          <span className="font-mono-num font-extrabold text-[#F3CE68]">
                            PKR {formatMoneyPkr(liveSaleVal)}
                          </span>
                        </div>
                      </div>
                    </>
                  )}
                  {hideCostPrice && (
                    <div className="border-t border-[#D4AF37]/30 pt-2 text-xs flex justify-between">
                      <span className="font-bold text-[#CBD5E1]">Unit Sale Price:</span>
                      <span className="font-mono-num font-extrabold text-[#F3CE68]">
                        PKR {formatMoneyPkr(item.salePrice)}
                      </span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Excel-like 20-Column Inventory Master Table */}
      {viewMode !== 'cards' && (
        <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-[#12233F] text-[#CBD5E1] border-b border-[#D4AF37]">
                <tr>
                  <th className="p-2.5 whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={filtered.length > 0 && selectedIds.length === filtered.length}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 accent-[#D4AF37]"
                      aria-label="Select all SKUs"
                    />
                  </th>
                  <th className="p-2.5 whitespace-nowrap">SKU Item ID</th>
                  <th className="p-2.5 whitespace-nowrap">SKU Item Name</th>
                  <th className="p-2.5 whitespace-nowrap">Size</th>
                  <th className="p-2.5 whitespace-nowrap">Category</th>
                  <th className="p-2.5 whitespace-nowrap">Sub-category</th>
                  <th className="p-2.5 whitespace-nowrap">Color</th>
                  <th className="p-2.5 whitespace-nowrap">Shape</th>
                  <th className="p-2.5 whitespace-nowrap text-right">1TP</th>
                  <th className="p-2.5 whitespace-nowrap text-center">Item Unit</th>
                  <th className="p-2.5 whitespace-nowrap">Batch #</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Cent</th>
                  <th className="p-2.5 whitespace-nowrap">Fridge</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Opening Weight</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Opening Pieces</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Current Stock Weight</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Current Stock Pieces</th>
                  {!hideCostPrice && <th className="p-2.5 whitespace-nowrap text-right">Total RMB</th>}
                  {!hideCostPrice && <th className="p-2.5 whitespace-nowrap text-right">Pur. Rate (Locked)</th>}
                  {!hideCostPrice && <th className="p-2.5 whitespace-nowrap text-right">Cost Price</th>}
                  <th className="p-2.5 whitespace-nowrap text-right">Sale Price</th>
                  <th className="p-2.5 whitespace-nowrap">Rec/Pur Date</th>
                  <th className="p-2.5 whitespace-nowrap">REMARKS</th>
                  <th className="p-2.5 whitespace-nowrap text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={24} className="p-8 text-center text-sm font-semibold text-[#CBD5E1]">
                      No inventory items found matching your search. Click "Add New SKU" to add stock.
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => (
                    <tr key={item.id} className="hover:bg-[#12233F]/70">
                      <td className="p-2.5">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(item.id)}
                          onChange={() => toggleSelect(item.id)}
                          className="h-4 w-4 accent-[#D4AF37]"
                        />
                      </td>
                      <td className="p-2.5 font-mono-num font-bold text-[#F8FAFC] whitespace-nowrap">{item.skuId}</td>
                      <td className="p-2.5 font-semibold text-[#F8FAFC] whitespace-nowrap">{item.skuName}</td>
                      <td className="p-2.5 text-[#F8FAFC] whitespace-nowrap">{item.size || '-'}</td>
                      <td className="p-2.5 text-[#F8FAFC] whitespace-nowrap">{item.category || '-'}</td>
                      <td className="p-2.5 text-[#F8FAFC] whitespace-nowrap">{item.subCategory || '-'}</td>
                      <td className="p-2.5 text-[#F8FAFC] whitespace-nowrap">{item.color || '-'}</td>
                      <td className="p-2.5 text-[#F8FAFC] whitespace-nowrap">{item.shape || '-'}</td>
                      <td className="p-2.5 text-right font-mono-num text-[#F8FAFC] whitespace-nowrap">{item.oneTp ? formatQty(item.oneTp) : ''}</td>
                      <td className="p-2.5 text-center font-bold text-[#F8FAFC] whitespace-nowrap">{item.itemUnit}</td>
                      <td className="p-2.5 font-mono-num text-[#F8FAFC] whitespace-nowrap">{item.batchNo || '-'}</td>
                      <td className="p-2.5 text-right font-mono-num text-[#F8FAFC] whitespace-nowrap">{item.cent ? formatQty(item.cent) : ''}</td>
                      <td className="p-2.5 text-[#F8FAFC] whitespace-nowrap">{item.fridge || '-'}</td>
                      <td className="p-2.5 text-right font-mono-num text-[#F8FAFC] whitespace-nowrap">{item.openingWeight ? formatQty(item.openingWeight) : ''}</td>
                      <td className="p-2.5 text-right font-mono-num text-[#F8FAFC] whitespace-nowrap">{item.openingPieces ? formatQty(item.openingPieces) : ''}</td>
                      <td className="p-2.5 text-right font-mono-num font-bold text-[#F8FAFC] whitespace-nowrap">
                        {item.currentStockWeight || item.itemUnit === 'G' ? formatQty(item.currentStockWeight) : ''}
                      </td>
                      <td className="p-2.5 text-right font-mono-num font-bold text-[#F8FAFC] whitespace-nowrap">
                        {item.currentStockPieces || item.itemUnit === 'Pcs' ? formatQty(item.currentStockPieces) : ''}
                      </td>
                      {!hideCostPrice && (
                        <td className="p-2.5 text-right font-mono-num text-[#F8FAFC] whitespace-nowrap">
                          {item.totalCostRmb ? item.totalCostRmb.toFixed(2) : ''}
                        </td>
                      )}
                      {!hideCostPrice && (
                        <td className="p-2.5 text-right font-mono-num text-[#F3CE68] whitespace-nowrap">
                          {item.purchaseRatePkr ? `${formatQty(item.purchaseRatePkr)} Locked` : ''}
                        </td>
                      )}
                      {!hideCostPrice && (
                        <td className="p-2.5 text-right font-mono-num text-[#F8FAFC] whitespace-nowrap">
                          {item.costPrice ? formatMoneyPkr(item.costPrice) : ''}
                        </td>
                      )}
                      <td className="p-2.5 text-right font-mono-num font-bold text-[#F8FAFC] whitespace-nowrap">
                        {item.salePrice ? formatMoneyPkr(item.salePrice) : ''}
                      </td>
                      <td className="p-2.5 font-mono-num text-[#F8FAFC] whitespace-nowrap">{item.recPurDate || '-'}</td>
                      <td className="p-2.5 max-w-[180px] truncate text-[#F8FAFC]">{item.remarks || '-'}</td>
                      <td className="p-2.5 whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditForm(item)}
                            title="Edit SKU"
                            className="rounded-lg p-1.5 abms-btn-secondary text-[#F3CE68]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setLossTarget(item)}
                            title="Record Lost / Damaged"
                            className="rounded-lg p-1.5 abms-btn-secondary text-amber-300"
                          >
                            <AlertTriangle className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmDeleteOpen}
        title="Delete Selected Inventory SKUs?"
        message={`Are you sure you want to permanently delete ${selectedIds.length} selected SKU item(s) from Inventory?`}
        confirmLabel="Yes, Delete"
        onConfirm={async () => {
          await deleteInventoryItems(selectedIds);
          setSelectedIds([]);
          setConfirmDeleteOpen(false);
        }}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
};
