import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  DollarSign,
  Eye,
  Package,
  Plane,
  Plus,
  Ship,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmModal } from '../components/AbmsBranding';
import { useAbms } from '../context/AbmsContext';
import {
  Shipment,
  ShipmentMode,
  ShipmentPaymentMethod,
  ShipmentStatus,
} from '../types/abms';
import { formatMoneyPkr, formatQty, todayIsoDate } from '../utils/crypto';

const SHIPMENT_MODES: ShipmentMode[] = ['By Sea', 'By Air'];
const SHIPMENT_STATUSES: ShipmentStatus[] = ['In Transit', 'Arrived', 'Cleared', 'Delivered'];
const PAYMENT_METHODS: ShipmentPaymentMethod[] = ['Cash', 'Bank', 'JazzCash', 'EasyPaisa'];

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatShipmentDateDisplay(iso: string): string {
  const clean = (iso || '').slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return iso || '-';
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  const day = String(Number(parts[2])).padStart(2, '0');
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11) return iso;
  return `${day}-${MONTHS_SHORT[monthIdx]}-${year}`;
}

function parseLocalMidnightMs(iso: string): number {
  const clean = (iso || '').slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return new Date(parts[0], parts[1] - 1, parts[2]).getTime();
  }
  const dt = new Date(iso);
  return Number.isNaN(dt.getTime()) ? 0 : new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
}

function calculateShipmentDays(shipmentDateIso: string): number {
  const todayMs = parseLocalMidnightMs(todayIsoDate());
  const shipMs = parseLocalMidnightMs(shipmentDateIso);
  if (!shipMs) return 0;
  return Math.max(0, Math.floor((todayMs - shipMs) / (1000 * 60 * 60 * 24)));
}

function getStatusBadgeClass(status: ShipmentStatus): string {
  if (status === 'Delivered') {
    return 'bg-emerald-950/70 border border-emerald-400/70 text-emerald-300';
  }
  if (status === 'Cleared') {
    return 'bg-sky-950/70 border border-sky-400/70 text-sky-300';
  }
  if (status === 'Arrived') {
    return 'bg-amber-950/70 border border-amber-400/70 text-amber-300';
  }
  return 'bg-[#0A1428] border border-[#D4AF37]/60 text-[#F3CE68]';
}

export const ShipmentsView: React.FC = () => {
  const {
    activeShopDataset,
    saveShipment,
    deleteShipment,
    updateShipmentStatus,
    addShipmentPartyItem,
    addShipmentPayment,
  } = useAbms();

  const shipments = activeShopDataset?.shipments || [];
  const suppliers = activeShopDataset?.suppliers || [];
  const customers = activeShopDataset?.customers || [];

  const [modeFilter, setModeFilter] = useState<'All' | ShipmentMode>('All');
  const [selectedShipmentId, setSelectedShipmentId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  // Add Shipment Draft
  const [dateDraft, setDateDraft] = useState(todayIsoDate());
  const [modeDraft, setModeDraft] = useState<ShipmentMode>('By Sea');
  const [boxDraft, setBoxDraft] = useState('');
  const [weightDraft, setWeightDraft] = useState('');
  const [supplierDraft, setSupplierDraft] = useState('');
  const [rateDraft, setRateDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState<ShipmentStatus>('In Transit');
  const [notesDraft, setNotesDraft] = useState('');

  // Detail Page: Add Party Item Modal
  const [showAddItemModal, setShowAddItemModal] = useState(false);
  const [itemPartyDraft, setItemPartyDraft] = useState('');
  const [itemNameDraft, setItemNameDraft] = useState('');
  const [itemQtyDraft, setItemQtyDraft] = useState('');
  const [itemWeightDraft, setItemWeightDraft] = useState('');
  const [itemRateDraft, setItemRateDraft] = useState('');

  // Detail Page: Add Payment Modal
  const [showAddPaymentModal, setShowAddPaymentModal] = useState(false);
  const [payDateDraft, setPayDateDraft] = useState(todayIsoDate());
  const [payAmountDraft, setPayAmountDraft] = useState('');
  const [payMethodDraft, setPayMethodDraft] = useState<ShipmentPaymentMethod>('Cash');
  const [payNoteDraft, setPayNoteDraft] = useState('');

  const partyOptions = useMemo(() => {
    const names = new Set<string>();
    suppliers.forEach((s) => {
      if (s.name.trim()) names.add(s.name.trim());
    });
    customers.forEach((c) => {
      if (c.name.trim()) names.add(c.name.trim());
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [suppliers, customers]);

  const filteredShipments = useMemo(() => {
    const base =
      modeFilter === 'All' ? shipments : shipments.filter((s) => s.mode === modeFilter);
    return [...base].sort((a, b) => b.date.localeCompare(a.date));
  }, [shipments, modeFilter]);

  const activeShipment: Shipment | null = useMemo(
    () => shipments.find((s) => s.id === selectedShipmentId) || null,
    [shipments, selectedShipmentId]
  );

  const computedAddAmount = useMemo(() => {
    const w = Math.max(0, Number(weightDraft) || 0);
    const r = Math.max(0, Number(rateDraft) || 0);
    return Number((w * r).toFixed(2));
  }, [weightDraft, rateDraft]);

  const computedItemAmount = useMemo(() => {
    const w = Math.max(0, Number(itemWeightDraft) || 0);
    const q = Math.max(0, Number(itemQtyDraft) || 0);
    const r = Math.max(0, Number(itemRateDraft) || 0);
    const basis = w > 0 ? w : q;
    return Number((basis * r).toFixed(2));
  }, [itemWeightDraft, itemQtyDraft, itemRateDraft]);

  const handleOpenAddModal = () => {
    setDateDraft(todayIsoDate());
    setModeDraft('By Sea');
    setBoxDraft('');
    setWeightDraft('');
    setSupplierDraft(partyOptions[0] || '');
    setRateDraft('');
    setStatusDraft('In Transit');
    setNotesDraft('');
    setShowAddModal(true);
  };

  const handleSaveNewShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    const weightKg = Math.max(0, Number(weightDraft) || 0);
    const ratePerKg = Math.max(0, Number(rateDraft) || 0);
    const boxCount = Math.max(0, Number(boxDraft) || 0);
    const amountPkr = Number((weightKg * ratePerKg).toFixed(2));
    const matchedSupplier = suppliers.find(
      (s) => s.name.trim().toLowerCase() === supplierDraft.trim().toLowerCase()
    );

    await saveShipment({
      date: dateDraft || todayIsoDate(),
      mode: modeDraft,
      boxCount,
      weightKg,
      supplierId: matchedSupplier?.id,
      supplierName: supplierDraft.trim() || 'Unspecified Party',
      ratePerKg,
      amountPkr,
      status: statusDraft,
      partyItems: [],
      payments: [],
      notes: notesDraft.trim() || undefined,
    });
    setShowAddModal(false);
  };

  const handleSupplierRateUpdate = async (s: Shipment, nextSupplier: string, nextRate: number) => {
    const cleanRate = Math.max(0, nextRate);
    const nextAmount = Number((s.weightKg * cleanRate).toFixed(2));
    const matched = suppliers.find(
      (sp) => sp.name.trim().toLowerCase() === nextSupplier.trim().toLowerCase()
    );
    await saveShipment({
      ...s,
      supplierId: matched?.id,
      supplierName: nextSupplier,
      ratePerKg: cleanRate,
      amountPkr: nextAmount,
    });
  };

  const handleSavePartyItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShipment || !itemNameDraft.trim()) return;
    const quantity = Math.max(0, Number(itemQtyDraft) || 0);
    const weightKg = Math.max(0, Number(itemWeightDraft) || 0);
    const rate = Math.max(0, Number(itemRateDraft) || 0);
    const amount = Number(((weightKg > 0 ? weightKg : quantity) * rate).toFixed(2));

    await addShipmentPartyItem(activeShipment.id, {
      partyName: itemPartyDraft.trim() || activeShipment.supplierName || 'Party',
      itemName: itemNameDraft.trim(),
      quantity,
      weightKg,
      rate,
      amount,
    });
    setShowAddItemModal(false);
    setItemPartyDraft('');
    setItemNameDraft('');
    setItemQtyDraft('');
    setItemWeightDraft('');
    setItemRateDraft('');
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShipment) return;
    const paidAmount = Math.max(0, Number(payAmountDraft) || 0);
    if (paidAmount <= 0) return;
    await addShipmentPayment(activeShipment.id, {
      date: payDateDraft || todayIsoDate(),
      paidAmount,
      method: payMethodDraft,
      note: payNoteDraft.trim() || undefined,
    });
    setShowAddPaymentModal(false);
    setPayAmountDraft('');
    setPayNoteDraft('');
  };

  const renderPaidPartialText = (s: Shipment) => {
    const total = Number(s.amountPkr) || 0;
    const paid = (s.payments || []).reduce((sum, p) => sum + (Number(p.paidAmount) || 0), 0);
    const balance = Math.max(0, Number((total - paid).toFixed(2)));
    if (total > 0 && balance === 0) {
      return { label: 'Paid', isPaid: true, balance: 0, paid };
    }
    if (paid > 0) {
      return {
        label: `Partial - Balance PKR ${formatMoneyPkr(balance)}`,
        isPaid: false,
        balance,
        paid,
      };
    }
    return {
      label: `Partial - Balance PKR ${formatMoneyPkr(total)}`,
      isPaid: false,
      balance: total,
      paid: 0,
    };
  };

  // DETAIL PAGE
  if (activeShipment) {
    const daysCount = calculateShipmentDays(activeShipment.date);
    const paidInfo = renderPaidPartialText(activeShipment);
    const totalPartyItemsAmount = (activeShipment.partyItems || []).reduce(
      (sum, it) => sum + (Number(it.amount) || 0),
      0
    );

    const sortedPayments = [...(activeShipment.payments || [])].sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    let runningPaid = 0;
    const paymentRows = sortedPayments.map((p) => {
      runningPaid += Number(p.paidAmount) || 0;
      const remaining = Math.max(0, Number(((Number(activeShipment.amountPkr) || 0) - runningPaid).toFixed(2)));
      return { ...p, balanceAfter: remaining };
    });

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D4AF37] bg-[#12233F] p-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedShipmentId(null)}
              className="min-h-[40px] flex items-center gap-1.5 rounded-xl px-3.5 text-xs abms-btn-secondary"
            >
              <ArrowLeft className="h-4 w-4 text-[#F3CE68]" />
              Back to Shipments
            </button>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#F3CE68]">
                Shipment Detail — {formatShipmentDateDisplay(activeShipment.date)} ({activeShipment.mode})
              </h2>
              <p className="text-xs text-[#CBD5E1]">
                Supplier: <strong className="text-[#F8FAFC]">{activeShipment.supplierName}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setDeleteTargetId(activeShipment.id)}
            className="min-h-[38px] flex items-center gap-1.5 rounded-xl px-3.5 text-xs abms-btn-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete Shipment
          </button>
        </div>

        {/* TOP: Date | Mode | Box | Weight | Days | Supplier | Rate | Amount | Paid / Partial + Single Row Status | Days */}
        <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 text-xs">
            <div className="rounded-lg border border-[#D4AF37]/30 bg-[#0A1428] p-3">
              <div className="text-[11px] text-[#94A3B8]">Date</div>
              <div className="mt-1 font-mono-num font-bold text-[#F8FAFC]">
                {formatShipmentDateDisplay(activeShipment.date)}
              </div>
            </div>
            <div className="rounded-lg border border-[#D4AF37]/30 bg-[#0A1428] p-3">
              <div className="text-[11px] text-[#94A3B8]">Mode</div>
              <div className="mt-1 inline-flex items-center gap-1 font-bold text-[#F3CE68]">
                {activeShipment.mode === 'By Sea' ? (
                  <Ship className="h-3.5 w-3.5" />
                ) : (
                  <Plane className="h-3.5 w-3.5" />
                )}
                {activeShipment.mode}
              </div>
            </div>
            <div className="rounded-lg border border-[#D4AF37]/30 bg-[#0A1428] p-3">
              <div className="text-[11px] text-[#94A3B8]">Box</div>
              <div className="mt-1 font-mono-num font-bold text-[#F8FAFC]">
                {formatQty(activeShipment.boxCount)} Box
              </div>
            </div>
            <div className="rounded-lg border border-[#D4AF37]/30 bg-[#0A1428] p-3">
              <div className="text-[11px] text-[#94A3B8]">Weight</div>
              <div className="mt-1 font-mono-num font-bold text-[#F8FAFC]">
                {formatQty(activeShipment.weightKg)} KG
              </div>
            </div>
            <div className="rounded-lg border border-[#D4AF37]/30 bg-[#0A1428] p-3">
              <div className="text-[11px] text-[#94A3B8]">Days</div>
              <div className="mt-1 font-mono-num font-extrabold text-[#F3CE68]">{daysCount} Days</div>
            </div>
            <div className="rounded-lg border border-[#D4AF37]/30 bg-[#0A1428] p-3">
              <div className="text-[11px] text-[#94A3B8]">Supplier</div>
              <select
                value={activeShipment.supplierName}
                onChange={(e) =>
                  void handleSupplierRateUpdate(activeShipment, e.target.value, activeShipment.ratePerKg)
                }
                className="mt-1 w-full rounded border border-[#D4AF37]/50 bg-[#12233F] px-2 py-1 text-xs font-bold text-[#F8FAFC]"
              >
                {!partyOptions.includes(activeShipment.supplierName) && (
                  <option value={activeShipment.supplierName}>{activeShipment.supplierName}</option>
                )}
                {partyOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="rounded-lg border border-[#D4AF37]/30 bg-[#0A1428] p-3">
              <div className="text-[11px] text-[#94A3B8]">Rate (Per KG PKR)</div>
              <input
                type="number"
                step="any"
                min={0}
                value={activeShipment.ratePerKg}
                onChange={(e) =>
                  void handleSupplierRateUpdate(
                    activeShipment,
                    activeShipment.supplierName,
                    Number(e.target.value) || 0
                  )
                }
                className="mt-1 w-full rounded border border-[#D4AF37]/50 bg-[#12233F] px-2 py-1 text-xs font-mono-num font-bold text-[#F8FAFC]"
              />
            </div>
            <div className="rounded-lg border border-[#D4AF37]/40 bg-[#0A1428] p-3">
              <div className="text-[11px] text-[#94A3B8]">Amount</div>
              <div className="mt-1 font-mono-num font-extrabold text-[#F3CE68]">
                Amount: PKR {formatMoneyPkr(activeShipment.amountPkr)}
              </div>
            </div>
            <div className="rounded-lg border border-[#D4AF37]/30 bg-[#0A1428] p-3 sm:col-span-2">
              <div className="text-[11px] text-[#94A3B8]">Paid / Partial</div>
              <div
                className={`mt-1 font-mono-num font-extrabold ${
                  paidInfo.isPaid ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {paidInfo.label}
              </div>
            </div>
          </div>

          {/* Single Row: Status | Days */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#D4AF37]/50 bg-[#0A1428] px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2.5">
              <span className="font-bold text-[#CBD5E1]">Status:</span>
              <select
                value={activeShipment.status}
                onChange={(e) =>
                  void updateShipmentStatus(activeShipment.id, e.target.value as ShipmentStatus)
                }
                className="min-h-[34px] rounded-lg border border-[#D4AF37]/60 bg-[#12233F] px-3 text-xs font-bold text-[#F3CE68]"
              >
                {SHIPMENT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <span className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${getStatusBadgeClass(activeShipment.status)}`}>
                {activeShipment.status}
              </span>
            </div>
            <div className="font-mono-num font-extrabold text-[#F3CE68]">
              Days: {daysCount} Days
            </div>
          </div>
        </div>

        {/* MIDDLE: PARTY ITEMS DETAIL */}
        <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#F3CE68]">
                PARTY ITEMS DETAIL
              </h3>
              <p className="text-xs text-[#CBD5E1]">
                Party wise items breakdown for this shipment
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setItemPartyDraft(partyOptions[0] || activeShipment.supplierName || '');
                setItemNameDraft('');
                setItemQtyDraft('');
                setItemWeightDraft('');
                setItemRateDraft(String(activeShipment.ratePerKg || ''));
                setShowAddItemModal(true);
              }}
              className="min-h-[38px] flex items-center gap-1.5 rounded-xl border px-4 text-xs abms-gold-btn"
            >
              <Plus className="h-4 w-4" />
              Add Party Item
            </button>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4AF37] bg-[#0A1428] text-[#F3CE68]">
                  <th className="p-2.5 whitespace-nowrap">Item Name (Party)</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Quantity</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Weight</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Rate</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                {(activeShipment.partyItems || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-[#94A3B8]">
                      No party items added yet. Click &quot;Add Party Item&quot; to record which party owns which items.
                    </td>
                  </tr>
                ) : (
                  (activeShipment.partyItems || []).map((it) => (
                    <tr key={it.id} className="hover:bg-[#12233F]/60">
                      <td className="p-2.5">
                        <div className="font-bold text-[#F8FAFC]">{it.itemName}</div>
                        <div className="text-[11px] text-[#F3CE68]">Party: {it.partyName}</div>
                      </td>
                      <td className="p-2.5 text-right font-mono-num">{formatQty(it.quantity)}</td>
                      <td className="p-2.5 text-right font-mono-num">{formatQty(it.weightKg)} KG</td>
                      <td className="p-2.5 text-right font-mono-num">PKR {formatMoneyPkr(it.rate)}</td>
                      <td className="p-2.5 text-right font-mono-num font-bold text-[#F3CE68]">
                        PKR {formatMoneyPkr(it.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="border-t border-[#D4AF37] bg-[#12233F]">
                  <td colSpan={4} className="p-2.5 text-right font-extrabold text-[#F3CE68]">
                    Total Amount
                  </td>
                  <td className="p-2.5 text-right font-mono-num font-extrabold text-[#F3CE68]">
                    PKR {formatMoneyPkr(totalPartyItemsAmount)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* BOTTOM: PAYMENT HISTORY - ONLY HERE */}
        <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#F3CE68]">PAYMENT HISTORY</h3>
              <p className="text-xs text-[#CBD5E1]">
                Shipment payments &amp; remaining balance ({paidInfo.label})
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPayDateDraft(todayIsoDate());
                setPayAmountDraft(paidInfo.balance > 0 ? String(paidInfo.balance) : '');
                setPayMethodDraft('Cash');
                setPayNoteDraft('');
                setShowAddPaymentModal(true);
              }}
              className="min-h-[38px] flex items-center gap-1.5 rounded-xl border px-4 text-xs abms-gold-btn"
            >
              <Plus className="h-4 w-4" />
              + Add Payment
            </button>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4AF37] bg-[#0A1428] text-[#F3CE68]">
                  <th className="p-2.5 whitespace-nowrap">Date</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Paid Amount</th>
                  <th className="p-2.5 whitespace-nowrap">Method</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                {paymentRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-[#94A3B8]">
                      No payments recorded yet. Use &quot;+ Add Payment&quot; below.
                    </td>
                  </tr>
                ) : (
                  paymentRows.map((p) => (
                    <tr key={p.id} className="hover:bg-[#12233F]/60">
                      <td className="p-2.5 font-mono-num whitespace-nowrap">
                        {formatShipmentDateDisplay(p.date)}
                      </td>
                      <td className="p-2.5 text-right font-mono-num font-bold text-emerald-300">
                        PKR {formatMoneyPkr(p.paidAmount)}
                      </td>
                      <td className="p-2.5 font-semibold text-[#F8FAFC]">{p.method}</td>
                      <td className="p-2.5 text-right font-mono-num font-bold text-[#F3CE68]">
                        PKR {formatMoneyPkr(p.balanceAfter)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Add Party Item Modal */}
        {showAddItemModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/90 p-4">
            <form
              onSubmit={handleSavePartyItem}
              className="w-full max-w-md rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2">
                <h4 className="text-base font-extrabold text-[#F3CE68]">Add Party Item</h4>
                <button type="button" onClick={() => setShowAddItemModal(false)} className="text-[#CBD5E1]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Party Name *</label>
                <input
                  list="abms-shipment-party-list"
                  required
                  value={itemPartyDraft}
                  onChange={(e) => setItemPartyDraft(e.target.value)}
                  placeholder="Select or type party name"
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                />
                <datalist id="abms-shipment-party-list">
                  {partyOptions.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Item Name *</label>
                <input
                  required
                  value={itemNameDraft}
                  onChange={(e) => setItemNameDraft(e.target.value)}
                  placeholder="e.g. Emerald Rough Parcel"
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Quantity</label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={itemQtyDraft}
                    onChange={(e) => setItemQtyDraft(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Weight (KG)</label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={itemWeightDraft}
                    onChange={(e) => setItemWeightDraft(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Rate (PKR)</label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={itemRateDraft}
                    onChange={(e) => setItemRateDraft(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                  />
                </div>
              </div>
              <div className="rounded-lg border border-[#D4AF37]/50 bg-[#0A1428] px-3 py-2 text-xs font-mono-num font-bold text-[#F3CE68]">
                Amount: PKR {formatMoneyPkr(computedItemAmount)}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddItemModal(false)}
                  className="min-h-[38px] rounded-lg px-4 text-xs abms-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" className="min-h-[38px] rounded-lg border px-5 text-xs abms-gold-btn">
                  Save Item
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Add Payment Modal */}
        {showAddPaymentModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/90 p-4">
            <form
              onSubmit={handleSavePayment}
              className="w-full max-w-md rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2">
                <h4 className="text-base font-extrabold text-[#F3CE68] flex items-center gap-1.5">
                  <DollarSign className="h-4 w-4" /> + Add Shipment Payment
                </h4>
                <button type="button" onClick={() => setShowAddPaymentModal(false)} className="text-[#CBD5E1]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={payDateDraft}
                  onChange={(e) => setPayDateDraft(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Paid Amount (PKR) *</label>
                <input
                  type="number"
                  step="any"
                  min={1}
                  required
                  value={payAmountDraft}
                  onChange={(e) => setPayAmountDraft(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Method</label>
                <select
                  value={payMethodDraft}
                  onChange={(e) => setPayMethodDraft(e.target.value as ShipmentPaymentMethod)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-bold text-[#F8FAFC]"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Note (Optional)</label>
                <input
                  value={payNoteDraft}
                  onChange={(e) => setPayNoteDraft(e.target.value)}
                  placeholder="Optional receipt reference"
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddPaymentModal(false)}
                  className="min-h-[38px] rounded-lg px-4 text-xs abms-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" className="min-h-[38px] rounded-lg border px-5 text-xs abms-gold-btn">
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        )}

        <ConfirmModal
          open={Boolean(deleteTargetId)}
          title="Delete Shipment?"
          message="Are you sure you want to permanently remove this shipment and its detail records?"
          confirmLabel="Yes, Delete"
          onConfirm={async () => {
            if (deleteTargetId) {
              await deleteShipment(deleteTargetId);
              setSelectedShipmentId(null);
            }
            setDeleteTargetId(null);
          }}
          onCancel={() => setDeleteTargetId(null)}
        />
      </div>
    );
  }

  // MAIN SHIPMENTS LIST VIEW
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-[#F3CE68] flex items-center gap-2">
            <Package className="h-5 w-5" />
            Shipments Tracking (By Sea / By Air)
          </h2>
          <p className="text-xs text-[#CBD5E1]">
            Filter by transit mode and click [View Detail] for Party Items &amp; Payment History
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* FILTER: [All] [By Sea] [By Air] */}
          <div className="flex items-center rounded-xl border border-[#D4AF37]/50 bg-[#0A1428] p-0.5">
            {(['All', 'By Sea', 'By Air'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setModeFilter(m)}
                className={`min-h-[36px] flex items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition-colors ${
                  modeFilter === m
                    ? 'border abms-gold-btn'
                    : 'text-[#CBD5E1] hover:bg-[#162B4D] hover:text-[#F3CE68]'
                }`}
              >
                {m === 'By Sea' && <Ship className="h-3.5 w-3.5" />}
                {m === 'By Air' && <Plane className="h-3.5 w-3.5" />}
                {m}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleOpenAddModal}
            className="min-h-[40px] flex items-center gap-1.5 rounded-xl border px-4 text-xs abms-gold-btn"
          >
            <Plus className="h-4 w-4" />
            + Add Shipment
          </button>
        </div>
      </div>

      {/* LOCKED TABLE ORDER: Date | Mode | Box | Weight | Days | Detail | Supplier | Rate | Amount | Paid / Partial | Status */}
      <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#D4AF37] bg-[#12233F] text-[#F3CE68]">
                <th className="p-2.5 whitespace-nowrap">Date</th>
                <th className="p-2.5 whitespace-nowrap">Mode</th>
                <th className="p-2.5 whitespace-nowrap text-right">Box</th>
                <th className="p-2.5 whitespace-nowrap text-right">Weight</th>
                <th className="p-2.5 whitespace-nowrap text-right">Days</th>
                <th className="p-2.5 whitespace-nowrap text-center">Detail</th>
                <th className="p-2.5 whitespace-nowrap">Supplier</th>
                <th className="p-2.5 whitespace-nowrap text-right">Rate</th>
                <th className="p-2.5 whitespace-nowrap text-right">Amount</th>
                <th className="p-2.5 whitespace-nowrap">Paid / Partial</th>
                <th className="p-2.5 whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
              {filteredShipments.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-sm font-semibold text-[#CBD5E1]">
                    No shipments found. Click &quot;+ Add Shipment&quot; to record a shipment.
                  </td>
                </tr>
              ) : (
                filteredShipments.map((s) => {
                  const daysCount = calculateShipmentDays(s.date);
                  const paidInfo = renderPaidPartialText(s);
                  return (
                    <tr key={s.id} className="hover:bg-[#12233F]/75">
                      <td className="p-2.5 font-mono-num whitespace-nowrap">
                        {formatShipmentDateDisplay(s.date)}
                      </td>
                      <td className="p-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            s.mode === 'By Sea'
                              ? 'bg-sky-950/70 border border-sky-400/60 text-sky-300'
                              : 'bg-amber-950/70 border border-amber-400/60 text-amber-300'
                          }`}
                        >
                          {s.mode === 'By Sea' ? (
                            <Ship className="h-3 w-3" />
                          ) : (
                            <Plane className="h-3 w-3" />
                          )}
                          {s.mode}
                        </span>
                      </td>
                      <td className="p-2.5 text-right font-mono-num whitespace-nowrap">
                        {formatQty(s.boxCount)} Box
                      </td>
                      <td className="p-2.5 text-right font-mono-num whitespace-nowrap">
                        {formatQty(s.weightKg)} KG
                      </td>
                      <td className="p-2.5 text-right font-mono-num font-bold text-[#F3CE68] whitespace-nowrap">
                        {daysCount} Days
                      </td>
                      <td className="p-2.5 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedShipmentId(s.id)}
                          className="min-h-[32px] inline-flex items-center gap-1 rounded-lg px-3 text-[11px] abms-btn-secondary"
                        >
                          <Eye className="h-3.5 w-3.5 text-[#F3CE68]" />
                          View Detail
                        </button>
                      </td>
                      <td className="p-2.5 whitespace-nowrap">
                        <select
                          value={s.supplierName}
                          onChange={(e) =>
                            void handleSupplierRateUpdate(s, e.target.value, s.ratePerKg)
                          }
                          className="rounded border border-[#D4AF37]/50 bg-[#12233F] px-2 py-1 text-xs font-semibold text-[#F8FAFC]"
                        >
                          {!partyOptions.includes(s.supplierName) && (
                            <option value={s.supplierName}>{s.supplierName}</option>
                          )}
                          {partyOptions.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2.5 text-right font-mono-num whitespace-nowrap">
                        PKR {formatMoneyPkr(s.ratePerKg)}
                      </td>
                      <td className="p-2.5 text-right font-mono-num font-bold text-[#F3CE68] whitespace-nowrap">
                        Amount: PKR {formatMoneyPkr(s.amountPkr)}
                      </td>
                      <td
                        className={`p-2.5 font-mono-num font-bold whitespace-nowrap ${
                          paidInfo.isPaid ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        {paidInfo.label}
                      </td>
                      <td className="p-2.5 whitespace-nowrap">
                        <select
                          value={s.status}
                          onChange={(e) =>
                            void updateShipmentStatus(s.id, e.target.value as ShipmentStatus)
                          }
                          className={`rounded-md px-2 py-1 text-[11px] font-bold ${getStatusBadgeClass(
                            s.status
                          )}`}
                        >
                          {SHIPMENT_STATUSES.map((st) => (
                            <option key={st} value={st} className="bg-[#0A1428] text-[#F8FAFC]">
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Shipment Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/90 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveNewShipment}
            className="w-full max-w-lg rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-3 my-auto"
          >
            <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2">
              <h3 className="text-base font-extrabold text-[#F3CE68]">Add New Shipment</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-[#CBD5E1]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={dateDraft}
                  onChange={(e) => setDateDraft(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Mode *</label>
                <select
                  value={modeDraft}
                  onChange={(e) => setModeDraft(e.target.value as ShipmentMode)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-bold text-[#F8FAFC]"
                >
                  {SHIPMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Box Count *</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={boxDraft}
                  onChange={(e) => setBoxDraft(e.target.value)}
                  placeholder="e.g. 12"
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Weight (KG) *</label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  required
                  value={weightDraft}
                  onChange={(e) => setWeightDraft(e.target.value)}
                  placeholder="e.g. 450"
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Supplier (From Parties) *</label>
                <input
                  list="abms-add-shipment-suppliers"
                  required
                  value={supplierDraft}
                  onChange={(e) => setSupplierDraft(e.target.value)}
                  placeholder="Select or type Supplier"
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                />
                <datalist id="abms-add-shipment-suppliers">
                  {partyOptions.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Rate (Per KG PKR) *</label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  required
                  value={rateDraft}
                  onChange={(e) => setRateDraft(e.target.value)}
                  placeholder="e.g. 65"
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Status</label>
                <select
                  value={statusDraft}
                  onChange={(e) => setStatusDraft(e.target.value as ShipmentStatus)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-bold text-[#F8FAFC]"
                >
                  {SHIPMENT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Amount (Read Only)</label>
                <div className="min-h-[40px] flex items-center rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-mono-num font-extrabold text-[#F3CE68]">
                  Amount: PKR {formatMoneyPkr(computedAddAmount)}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Notes (Optional)</label>
              <input
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Cargo details / Bilty / Airway bill"
                className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="min-h-[40px] rounded-xl px-4 text-xs abms-btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="min-h-[40px] rounded-xl border px-5 text-xs abms-gold-btn">
                Save Shipment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
