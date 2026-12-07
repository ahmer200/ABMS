import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  FilePlus2,
  MessageCircle,
  Phone,
  Plus,
  Receipt,
  RefreshCw,
  Share2,
  ShoppingBag,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AdminAllowGate } from '../components/AdminAllowControl';
import { MonthlyPaymentsCard } from '../components/MonthlyPaymentsCard';
import { useAbms } from '../context/AbmsContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  APP_FULL_NAME,
  APP_SHORT_NAME,
  BUSINESS_INFO,
  DEFAULT_CURRENT_RATE_PKR,
  DEFAULT_G_PERCENT,
  DEFAULT_PROFIT_PERCENT,
  DEFAULT_PURCHASE_RATE_PKR,
  Invoice,
  TabId,
} from '../types/abms';
import { computeRmbCosting, formatMoneyPkr, formatQty, todayIsoDate } from '../utils/crypto';

function getLocalMidMs(iso?: string): number {
  const clean = (iso || '').slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return new Date(parts[0], parts[1] - 1, parts[2]).getTime();
  }
  return 0;
}

function getReminderUrgency(promisedDateIso: string, partyName: string, balancePkr: number) {
  const todayMs = getLocalMidMs(todayIsoDate());
  const dueMs = getLocalMidMs(promisedDateIso);
  if (!dueMs) {
    return {
      diffDays: 99,
      rowClass: 'bg-[#0A1428] text-[#F8FAFC]',
      badgeClass: 'border border-[#D4AF37]/60 bg-[#12233F] text-[#F3CE68]',
      badgeLabel: 'SCHEDULED',
      noteLine: null as string | null,
      isAlert: false,
    };
  }
  const diffDays = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
  if (diffDays === 1) {
    return {
      diffDays,
      rowClass: 'bg-amber-950/55 border-l-4 border-amber-400 text-amber-100',
      badgeClass: 'bg-amber-400 text-[#0A1428] font-extrabold',
      badgeLabel: 'KAL',
      noteLine: `Kal ${partyName} se PKR ${formatMoneyPkr(balancePkr)} leni hai`,
      isAlert: true,
    };
  }
  if (diffDays === 0) {
    return {
      diffDays,
      rowClass: 'abms-row-red bg-red-800/85 text-white',
      badgeClass: 'bg-red-500 text-white border border-red-200 font-extrabold',
      badgeLabel: 'AAJ - RABTA KARO',
      noteLine: null,
      isAlert: true,
    };
  }
  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return {
      diffDays,
      rowClass: 'abms-row-dark-red bg-[#580808] text-white',
      badgeClass: 'bg-[#3B0404] text-red-100 border border-red-400 font-extrabold',
      badgeLabel: `OVERDUE - ${overdueDays} Din Guzar Gaye`,
      noteLine: null,
      isAlert: true,
    };
  }
  return {
    diffDays,
    rowClass: 'bg-[#0A1428] text-[#F8FAFC]',
    badgeClass: 'border border-[#D4AF37]/60 bg-[#12233F] text-[#F3CE68]',
    badgeLabel: `In ${diffDays} Days`,
    noteLine: null,
    isAlert: false,
  };
}

function openWhatsAppQuickReminder(phone: string, text: string): void {
  const digits = (phone || '').replace(/\D/g, '');
  const intl = digits.startsWith('0')
    ? `92${digits.slice(1)}`
    : digits.startsWith('92')
    ? digits
    : digits
    ? `92${digits}`
    : '';
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const url = isMobile
    ? `whatsapp://send?${intl ? `phone=${intl}&` : ''}text=${encodeURIComponent(text)}`
    : `https://api.whatsapp.com/send?${intl ? `phone=${intl}&` : ''}text=${encodeURIComponent(text)}`;
  const a = document.createElement('a');
  a.href = url;
  if (!isMobile) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const DashboardView: React.FC<{ onNavigate: (tab: TabId) => void }> = ({ onNavigate }) => {
  const {
    currentUser,
    activeShopDataset,
    subscriptionAccess,
    isOnline,
    isCloudConnected,
    isSyncing,
    pendingSyncCount,
    lastSyncedAt,
    connectCloudSync,
    syncNow,
    updateShopRates,
    savePaymentReminder,
    markPaymentReminderDone,
    markInvoiceReminderDone,
  } = useAbms();
  const { isInstallable, isInstalled, installApp } = usePWAInstall();
  const [copiedLink, setCopiedLink] = useState(false);
  const [cloudConnectError, setCloudConnectError] = useState<string | null>(null);

  // Payment Reminder & Pending Orders states
  const [showAddReminder, setShowAddReminder] = useState(false);
  const [remPartyDraft, setRemPartyDraft] = useState('');
  const [remPhoneDraft, setRemPhoneDraft] = useState('+92');
  const [remDateDraft, setRemDateDraft] = useState(todayIsoDate());
  const [remBalanceDraft, setRemBalanceDraft] = useState('');
  const [remNoteDraft, setRemNoteDraft] = useState('');
  const [fadingDoneIds, setFadingDoneIds] = useState<string[]>([]);
  const [selectedPendingOrder, setSelectedPendingOrder] = useState<Invoice | null>(null);

  const savedCurrentRate = activeShopDataset?.shop.currentRatePkr ?? DEFAULT_CURRENT_RATE_PKR;

  const [rateDraft, setRateDraft] = useState<string>(savedCurrentRate > 0 ? String(savedCurrentRate) : '');
  const [profitDraft, setProfitDraft] = useState<string>('');
  const [rateSavedFlash, setRateSavedFlash] = useState(false);

  useEffect(() => {
    setRateDraft(savedCurrentRate > 0 ? String(savedCurrentRate) : '');
  }, [savedCurrentRate]);

  const liveCurrentRate = Number(rateDraft) > 0 ? Number(rateDraft) : savedCurrentRate;
  const hasCustomProfit = profitDraft.trim() !== '' && Number.isFinite(Number(profitDraft));
  const customProfitPct = hasCustomProfit ? Number(profitDraft) : null;

  const inventory = activeShopDataset?.inventory || [];
  const invoices = activeShopDataset?.invoices || [];
  const purchases = activeShopDataset?.purchases || [];
  const purchaseOrders = activeShopDataset?.purchaseOrders || [];
  const customers = activeShopDataset?.customers || [];
  const paymentReminders = activeShopDataset?.paymentReminders || [];
  const cashAccounts = activeShopDataset?.cashAccounts || [];
  const notRefundedExpenses = activeShopDataset?.notRefundedExpenses || [];

  const totalAmountInHand = useMemo(
    () =>
      Number(
        cashAccounts.reduce((s, a) => s + (Number(a.balancePkr) || 0), 0).toFixed(2)
      ),
    [cashAccounts]
  );

  const totalNotRefundedExpense = useMemo(
    () =>
      Number(
        notRefundedExpenses
          .filter((e) => !e.refunded)
          .reduce((s, e) => s + (Number(e.amountPkr) || 0), 0)
          .toFixed(2)
      ),
    [notRefundedExpenses]
  );

  const activeReminders = useMemo(
    () =>
      paymentReminders
        .filter((r) => !r.done || fadingDoneIds.includes(r.id))
        .sort((a, b) => a.promisedDate.localeCompare(b.promisedDate)),
    [paymentReminders, fadingDoneIds]
  );

  const activePendingOrders = useMemo(
    () =>
      invoices
        .filter((inv) => inv.status === 'PENDING' && (!inv.reminderDone || fadingDoneIds.includes(inv.id)))
        .sort((a, b) => (a.dueDate || a.recDate || a.date).localeCompare(b.dueDate || b.recDate || b.date)),
    [invoices, fadingDoneIds]
  );

  const lowStockCount = useMemo(
    () =>
      inventory.filter((it) => {
        const cur = it.itemUnit === 'G' ? it.currentStockWeight : it.currentStockPieces;
        const limit = it.minStockLevel && it.minStockLevel > 0 ? it.minStockLevel : it.itemUnit === 'G' ? 100 : 10;
        return cur <= limit;
      }).length,
    [inventory]
  );

  const activePoFollowUps = useMemo(
    () =>
      purchaseOrders
        .filter((po) => po.status !== 'RECEIVED' && po.status !== 'CANCELLED')
        .sort((a, b) => a.followUpDate.localeCompare(b.followUpDate)),
    [purchaseOrders]
  );

  const bellNotificationCount = useMemo(() => {
    const remAlerts = paymentReminders.filter(
      (r) => !r.done && getReminderUrgency(r.promisedDate, r.partyName, r.balancePkr).isAlert
    ).length;
    const ordAlerts = invoices.filter((inv) => inv.status === 'PENDING' && !inv.reminderDone).length;
    const poAlerts = activePoFollowUps.filter(
      (po) => getReminderUrgency(po.followUpDate, po.supplierName, po.totalEstimatedAmount).isAlert
    ).length;
    return remAlerts + ordAlerts + poAlerts + (lowStockCount > 0 ? 1 : 0);
  }, [paymentReminders, invoices, activePoFollowUps, lowStockCount]);

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remPartyDraft.trim()) return;
    const matchedCust = customers.find(
      (c) => c.name.trim().toLowerCase() === remPartyDraft.trim().toLowerCase()
    );
    await savePaymentReminder({
      customerId: matchedCust?.id,
      partyName: remPartyDraft.trim(),
      phone: remPhoneDraft.trim() || matchedCust?.mobile || '',
      promisedDate: remDateDraft || todayIsoDate(),
      balancePkr: Math.max(0, Number(remBalanceDraft) || 0),
      note: remNoteDraft.trim() || undefined,
    });
    setShowAddReminder(false);
    setRemPartyDraft('');
    setRemPhoneDraft('+92');
    setRemBalanceDraft('');
    setRemNoteDraft('');
  };

  const handleMarkReminderDone = (id: string) => {
    setFadingDoneIds((prev) => [...prev, id]);
    setTimeout(() => {
      void markPaymentReminderDone(id);
      setFadingDoneIds((prev) => prev.filter((x) => x !== id));
    }, 650);
  };

  const handleMarkOrderDone = (id: string) => {
    setFadingDoneIds((prev) => [...prev, id]);
    setTimeout(() => {
      void markInvoiceReminderDone(id);
      setFadingDoneIds((prev) => prev.filter((x) => x !== id));
    }, 650);
  };

  const stats = useMemo(() => {
    const totalWeight = inventory
      .filter((x) => x.itemUnit === 'G')
      .reduce((s, x) => s + x.currentStockWeight, 0);
    const totalPieces = inventory
      .filter((x) => x.itemUnit === 'Pcs')
      .reduce((s, x) => s + x.currentStockPieces, 0);
    const dispatchedInvoices = invoices.filter((i) => i.status === 'DISPATCHED');
    const dispatchedCount = dispatchedInvoices.length;
    const dispatchedTotal = dispatchedInvoices.reduce((s, i) => s + i.grandTotal, 0);
    const pendingCount = invoices.filter((i) => i.status === 'PENDING').length;
    const totalPurchases = purchases.reduce((s, p) => s + p.totalAmount, 0);

    // Section 7D Valuation Totals (Locked Purchase vs Live Current Rate Audit & Sale)
    let totalPurchaseValue = 0;
    let totalAuditValue = 0;
    let totalSaleValue = 0;

    for (const item of inventory) {
      const hasRmb = (item.totalCostRmb ?? 0) > 0 || (item.itemAmountRmb ?? 0) > 0;
      if (hasRmb) {
        const calc = computeRmbCosting({
          itemAmountRmb: item.itemAmountRmb ?? 0,
          itemWeightKg: item.itemWeightKg ?? 0,
          batchFridgeRmb: item.batchFridgeRmb ?? 0,
          batchTotalWeightKg: item.batchTotalWeightKg ?? 0,
          purchaseRatePkr: item.purchaseRatePkr ?? DEFAULT_PURCHASE_RATE_PKR,
          profitPercent: item.profitPercent ?? DEFAULT_PROFIT_PERCENT,
          gPercent: item.gPercent ?? DEFAULT_G_PERCENT,
          currentRatePkr: liveCurrentRate,
        });
        totalPurchaseValue += item.purchaseCostPkr ?? calc.purchaseCostPkr;
        totalAuditValue += calc.auditValuePkr;
        totalSaleValue += calc.salePricePkr;
      } else {
        const qty = item.itemUnit === 'G' ? item.currentStockWeight : item.currentStockPieces;
        const lockedCost = qty * item.costPrice;
        const baseRate = item.purchaseRatePkr || DEFAULT_PURCHASE_RATE_PKR;
        const auditScaled = baseRate > 0 ? lockedCost * (liveCurrentRate / baseRate) : lockedCost;
        const profitPct = item.profitPercent ?? DEFAULT_PROFIT_PERCENT;
        const gPct = item.gPercent ?? DEFAULT_G_PERCENT;
        totalPurchaseValue += lockedCost;
        totalAuditValue += auditScaled;
        totalSaleValue += auditScaled * (1 + profitPct / 100) * (1 + gPct / 100);
      }
    }

    const displayedStockValue =
      customProfitPct !== null
        ? totalAuditValue * (1 + customProfitPct / 100)
        : totalSaleValue;
    const stockProfitPkr = displayedStockValue - totalPurchaseValue;

    return {
      totalWeight,
      totalPieces,
      dispatchedCount,
      dispatchedTotal,
      pendingCount,
      totalPurchases,
      totalPurchaseValue,
      totalAuditValue,
      totalSaleValue,
      displayedStockValue,
      stockProfitPkr,
    };
  }, [inventory, invoices, purchases, liveCurrentRate, customProfitPct]);

  const handleApplyRates = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextRate = Math.max(0, Number(rateDraft) || DEFAULT_CURRENT_RATE_PKR);
    await updateShopRates({ currentRatePkr: nextRate });
    setRateSavedFlash(true);
    setTimeout(() => setRateSavedFlash(false), 2000);
  };

  const handleCopySingleAppLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4">
      {/* TOP 2 SECTIONS: [Payment Reminder] + [Pending Orders] with Bell Notification */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Section 1: Payment Reminder */}
        <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D4AF37]/30 pb-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4AF37]/60 bg-[#0A1428] text-[#F3CE68]">
                <Bell className="h-4 w-4" />
                {bellNotificationCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-extrabold text-white">
                    {bellNotificationCount}
                  </span>
                )}
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-[#F3CE68]">
                  Payment Reminder
                </h2>
                <p className="text-[11px] text-[#CBD5E1]">
                  Payment Promised Date Alerts (KAL / AAJ / OVERDUE)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setRemDateDraft(todayIsoDate());
                setRemPartyDraft(customers[0]?.name || '');
                setRemPhoneDraft(customers[0]?.mobile || '+92');
                setRemBalanceDraft('');
                setRemNoteDraft('');
                setShowAddReminder(true);
              }}
              className="min-h-[34px] flex items-center gap-1 rounded-lg border px-3 text-xs abms-gold-btn"
            >
              <Plus className="h-3.5 w-3.5" /> Add Reminder
            </button>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4AF37] bg-[#0A1428] text-[#F3CE68]">
                  <th className="p-2 whitespace-nowrap">Name</th>
                  <th className="p-2 whitespace-nowrap">Promised Date</th>
                  <th className="p-2 whitespace-nowrap text-right">Balance</th>
                  <th className="p-2 whitespace-nowrap">Badge</th>
                  <th className="p-2 whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/20">
                {activeReminders.length === 0 ? (
                  <tr className="bg-[#0A1428]">
                    <td colSpan={5} className="p-5 text-center text-[#94A3B8]">
                      No pending payment reminders. Click &quot;Add Reminder&quot; to schedule one.
                    </td>
                  </tr>
                ) : (
                  activeReminders.map((r) => {
                    const isFadingDone = fadingDoneIds.includes(r.id);
                    const urg = getReminderUrgency(r.promisedDate, r.partyName, r.balancePkr);
                    return (
                      <tr
                        key={r.id}
                        className={
                          isFadingDone
                            ? 'bg-emerald-900/70 text-emerald-50'
                            : urg.rowClass
                        }
                      >
                        <td className="p-2">
                          <div className="font-bold">{r.partyName}</div>
                          {urg.noteLine && !isFadingDone && (
                            <div className="text-[10px] font-semibold text-amber-300">
                              {urg.noteLine}
                            </div>
                          )}
                        </td>
                        <td className="p-2 font-mono-num whitespace-nowrap">{r.promisedDate}</td>
                        <td className="p-2 text-right font-mono-num font-bold whitespace-nowrap">
                          PKR {formatMoneyPkr(r.balancePkr)}
                        </td>
                        <td className="p-2 whitespace-nowrap">
                          {isFadingDone ? (
                            <span className="rounded px-2 py-0.5 text-[10px] font-extrabold bg-emerald-500 text-white">
                              DONE
                            </span>
                          ) : (
                            <span className={`rounded px-2 py-0.5 text-[10px] ${urg.badgeClass}`}>
                              {urg.badgeLabel}
                            </span>
                          )}
                        </td>
                        <td className="p-2 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            {r.phone && (
                              <a
                                href={`tel:${r.phone}`}
                                title="Call"
                                className="rounded p-1.5 abms-btn-secondary"
                              >
                                <Phone className="h-3 w-3 text-[#F3CE68]" />
                              </a>
                            )}
                            <button
                              type="button"
                              title="WhatsApp"
                              onClick={() =>
                                openWhatsAppQuickReminder(
                                  r.phone,
                                  `Assalam-o-Alaikum ${r.partyName}, Aap ke zimme PKR ${formatMoneyPkr(
                                    r.balancePkr
                                  )} ki payment ki promised date ${r.promisedDate} hai. Shukriya — ${BUSINESS_INFO.companyName}`
                                )
                              }
                              className="rounded p-1.5 abms-btn-whatsapp"
                            >
                              <MessageCircle className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMarkReminderDone(r.id)}
                              title="Mark as Done"
                              className="rounded px-2 py-1 text-[10px] font-bold bg-emerald-700 text-white hover:bg-emerald-600 flex items-center gap-1"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Done
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 2: Pending Orders */}
        <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2.5">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[#F3CE68]">Pending Orders</h2>
              <p className="text-[11px] text-[#CBD5E1]">
                Click any order row to open Order Detail
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="min-h-[34px] rounded-lg px-3 text-xs abms-btn-secondary"
            >
              Open Invoices
            </button>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4AF37] bg-[#0A1428] text-[#F3CE68]">
                  <th className="p-2 whitespace-nowrap">Party Name</th>
                  <th className="p-2 whitespace-nowrap">Order No</th>
                  <th className="p-2 whitespace-nowrap">Due Date</th>
                  <th className="p-2 whitespace-nowrap text-right">Amount</th>
                  <th className="p-2 whitespace-nowrap">Status</th>
                  <th className="p-2 whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/20">
                {activePendingOrders.length === 0 ? (
                  <tr className="bg-[#0A1428]">
                    <td colSpan={6} className="p-5 text-center text-[#94A3B8]">
                      All orders are dispatched or marked done.
                    </td>
                  </tr>
                ) : (
                  activePendingOrders.map((inv) => {
                    const isFadingDone = fadingDoneIds.includes(inv.id);
                    const due = inv.dueDate || inv.recDate || inv.date;
                    const urg = getReminderUrgency(due, inv.customerName, inv.grandTotal);
                    return (
                      <tr
                        key={inv.id}
                        onClick={() => setSelectedPendingOrder(inv)}
                        className={`cursor-pointer ${
                          isFadingDone ? 'bg-emerald-900/70 text-emerald-50' : urg.rowClass
                        }`}
                      >
                        <td className="p-2 font-bold">{inv.customerName}</td>
                        <td className="p-2 font-mono-num whitespace-nowrap">#{inv.orderNo}</td>
                        <td className="p-2 font-mono-num whitespace-nowrap">{due}</td>
                        <td className="p-2 text-right font-mono-num font-bold whitespace-nowrap">
                          PKR {formatMoneyPkr(inv.grandTotal)}
                        </td>
                        <td className="p-2 whitespace-nowrap">
                          {isFadingDone ? (
                            <span className="rounded px-2 py-0.5 text-[10px] font-extrabold bg-emerald-500 text-white">
                              DONE
                            </span>
                          ) : (
                            <span className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-[#0A1428]">
                              PENDING
                            </span>
                          )}
                        </td>
                        <td className="p-2 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1">
                            {inv.customerMobile && (
                              <a
                                href={`tel:${inv.customerMobile}`}
                                title="Call"
                                className="rounded p-1.5 abms-btn-secondary"
                              >
                                <Phone className="h-3 w-3 text-[#F3CE68]" />
                              </a>
                            )}
                            <button
                              type="button"
                              title="WhatsApp"
                              onClick={() =>
                                openWhatsAppQuickReminder(
                                  inv.customerMobile,
                                  `Assalam-o-Alaikum ${inv.customerName}, Order #${inv.orderNo} (Due: ${due}) ka balance PKR ${formatMoneyPkr(
                                    inv.grandTotal
                                  )} pending hai. — ${BUSINESS_INFO.companyName}`
                                )
                              }
                              className="rounded p-1.5 abms-btn-whatsapp"
                            >
                              <MessageCircle className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMarkOrderDone(inv.id)}
                              title="Mark as Done"
                              className="rounded px-2 py-1 text-[10px] font-bold bg-emerald-700 text-white hover:bg-emerald-600 flex items-center gap-1"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Done
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Purchase Order Follow-Ups & Low Stock Strip */}
      {(lowStockCount > 0 || activePoFollowUps.length > 0) && (
        <div className="rounded-xl border border-[#D4AF37]/80 bg-[#12233F] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-[#F3CE68]" />
              <h3 className="text-sm font-extrabold text-[#F3CE68]">
                Purchase Order Follow-Up &amp; Low Stock ({lowStockCount} Low Items · {activePoFollowUps.length} Active POs)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('purchases')}
              className="min-h-[34px] rounded-lg border px-3 text-xs abms-gold-btn"
            >
              Open Purchase Orders
            </button>
          </div>
          {activePoFollowUps.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#D4AF37] bg-[#0A1428] text-[#F3CE68]">
                    <th className="p-2">PO #</th>
                    <th className="p-2">Supplier</th>
                    <th className="p-2">Follow-Up Date</th>
                    <th className="p-2 text-right">Est. Amount</th>
                    <th className="p-2">Badge</th>
                    <th className="p-2 text-right">Contact</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D4AF37]/20">
                  {activePoFollowUps.slice(0, 5).map((po) => {
                    const urg = getReminderUrgency(po.followUpDate, po.supplierName, po.totalEstimatedAmount);
                    return (
                      <tr key={po.id} className={urg.rowClass}>
                        <td className="p-2 font-mono-num font-bold">#{po.poNo}</td>
                        <td className="p-2 font-semibold">{po.supplierName}</td>
                        <td className="p-2 font-mono-num">{po.followUpDate}</td>
                        <td className="p-2 text-right font-mono-num font-bold">
                          PKR {formatMoneyPkr(po.totalEstimatedAmount)}
                        </td>
                        <td className="p-2">
                          <span className={`rounded px-2 py-0.5 text-[10px] ${urg.badgeClass}`}>
                            {urg.badgeLabel}
                          </span>
                        </td>
                        <td className="p-2 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {po.supplierMobile && (
                              <a href={`tel:${po.supplierMobile}`} className="rounded p-1.5 abms-btn-secondary">
                                <Phone className="h-3 w-3 text-[#F3CE68]" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                openWhatsAppQuickReminder(
                                  po.supplierMobile,
                                  `Assalam-o-Alaikum ${po.supplierName}, Purchase Order #${po.poNo} (Follow-Up ${po.followUpDate}) ka update chahiye. — ${BUSINESS_INFO.companyName}`
                                )
                              }
                              className="rounded p-1.5 abms-btn-whatsapp"
                            >
                              <MessageCircle className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add Payment Reminder Modal */}
      {showAddReminder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/90 p-4">
          <form
            onSubmit={handleCreateReminder}
            className="w-full max-w-md rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2">
              <h3 className="text-base font-extrabold text-[#F3CE68]">+ Add Payment Reminder</h3>
              <button type="button" onClick={() => setShowAddReminder(false)} className="text-[#CBD5E1]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Party Name *</label>
              <input
                list="abms-rem-parties"
                required
                value={remPartyDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setRemPartyDraft(val);
                  const found = customers.find((c) => c.name.toLowerCase() === val.toLowerCase());
                  if (found?.mobile) setRemPhoneDraft(found.mobile);
                }}
                placeholder="Select customer or type party name"
                className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
              />
              <datalist id="abms-rem-parties">
                {customers.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Phone (+92)</label>
                <input
                  value={remPhoneDraft}
                  onChange={(e) => setRemPhoneDraft(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">
                  Payment Promised Date *
                </label>
                <input
                  type="date"
                  required
                  value={remDateDraft}
                  onChange={(e) => setRemDateDraft(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Balance (PKR) *</label>
              <input
                type="number"
                step="any"
                min={0}
                required
                value={remBalanceDraft}
                onChange={(e) => setRemBalanceDraft(e.target.value)}
                placeholder="e.g. 45000"
                className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-mono-num text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Note (Optional)</label>
              <input
                value={remNoteDraft}
                onChange={(e) => setRemNoteDraft(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddReminder(false)}
                className="min-h-[38px] rounded-lg px-4 text-xs abms-btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="min-h-[38px] rounded-lg border px-5 text-xs abms-gold-btn">
                Save Reminder
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pending Order Detail Modal */}
      {selectedPendingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/90 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-3 my-auto">
            <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2">
              <div>
                <h3 className="text-base font-extrabold text-[#F3CE68]">
                  Order Detail — #{selectedPendingOrder.orderNo}
                </h3>
                <p className="text-xs text-[#CBD5E1]">
                  {selectedPendingOrder.customerName} · {selectedPendingOrder.customerMobile || '-'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPendingOrder(null)}
                className="text-[#CBD5E1]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="text-xs text-[#CBD5E1]">
              Date: <strong className="text-[#F8FAFC]">{selectedPendingOrder.date}</strong> · Due:{' '}
              <strong className="text-[#F3CE68]">
                {selectedPendingOrder.dueDate || selectedPendingOrder.recDate || selectedPendingOrder.date}
              </strong>{' '}
              · Status: <strong className="text-amber-300">{selectedPendingOrder.status}</strong>
            </div>
            <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#D4AF37] bg-[#0A1428] text-[#F3CE68]">
                    <th className="p-2">Sr</th>
                    <th className="p-2">Item</th>
                    <th className="p-2 text-right">Qty</th>
                    <th className="p-2 text-right">Price</th>
                    <th className="p-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                  {selectedPendingOrder.items.map((it) => (
                    <tr key={it.id}>
                      <td className="p-2">{it.srNo}</td>
                      <td className="p-2 font-semibold">{it.skuName}</td>
                      <td className="p-2 text-right font-mono-num">
                        {formatQty(it.quantity)} {it.itemUnit}
                      </td>
                      <td className="p-2 text-right font-mono-num">{formatMoneyPkr(it.price)}</td>
                      <td className="p-2 text-right font-mono-num font-bold text-[#F3CE68]">
                        PKR {formatMoneyPkr(it.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="text-sm font-mono-num font-extrabold text-[#F3CE68]">
                Grand Total: PKR {formatMoneyPkr(selectedPendingOrder.grandTotal)}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPendingOrder(null);
                    onNavigate('sales');
                  }}
                  className="min-h-[38px] rounded-lg border px-4 text-xs abms-gold-btn"
                >
                  Open in Sales / Invoice
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPendingOrder(null)}
                  className="min-h-[38px] rounded-lg px-4 text-xs abms-btn-secondary"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Section 1B: Top C.D & Profit % -> Stock Value Bar */}
      <form
        onSubmit={handleApplyRates}
        className="rounded-xl border border-[#D4AF37]/70 bg-[#12233F] p-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#F3CE68]" />
            <h2 className="text-sm sm:text-base font-extrabold text-[#F3CE68]">
              C.D &amp; % — Live Stock Valuation
            </h2>
          </div>
          <p className="text-xs text-[#CBD5E1]">
            Enter <strong className="text-[#F8FAFC]">C.D</strong> and{' '}
            <strong className="text-[#F8FAFC]">Profit %</strong> to see live{' '}
            <strong className="text-[#F3CE68]">Stock Value</strong>. Saved Purchase Rates stay{' '}
            <strong className="text-[#F8FAFC]">Locked</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-[#CBD5E1] mb-1">
              C.D (PKR/RMB)
            </label>
            <input
              type="number"
              step="any"
              min={0}
              value={rateDraft}
              onChange={(e) => setRateDraft(e.target.value)}
              className="w-32 sm:w-36 min-h-[40px] rounded-lg border border-[#D4AF37]/60 bg-[#0A1428] px-3 text-sm font-mono-num font-extrabold text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#CBD5E1] mb-1">
              % (Profit)
            </label>
            <input
              type="number"
              step="any"
              value={profitDraft}
              onChange={(e) => setProfitDraft(e.target.value)}
              placeholder="%"
              className="w-24 sm:w-28 min-h-[40px] rounded-lg border border-[#D4AF37]/60 bg-[#0A1428] px-3 text-sm font-mono-num font-extrabold text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#CBD5E1] mb-1">
              Stock Value ({hasCustomProfit ? `C.D + ${profitDraft}%` : 'Item %'})
            </label>
            <div className="min-w-[165px] min-h-[40px] flex items-center justify-between gap-2 rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-sm font-mono-num font-extrabold text-[#F3CE68]">
              <span>PKR {formatMoneyPkr(stats.displayedStockValue)}</span>
            </div>
          </div>
          <button
            type="submit"
            className="min-h-[40px] flex items-center gap-1.5 rounded-lg border px-4 text-xs abms-gold-btn"
          >
            {rateSavedFlash ? <Check className="h-4 w-4" /> : null}
            {rateSavedFlash ? 'C.D Updated' : 'Save C.D'}
          </button>
        </div>
      </form>

      {/* Welcome & Status Banner */}
      <div className="rounded-xl border border-[#D4AF37]/45 bg-[#12233F] p-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-extrabold text-[#F3CE68]">
              {activeShopDataset?.shop.shopName || BUSINESS_INFO.companyName}
            </h2>
            {subscriptionAccess.isSuperAdmin ? (
              <span className="rounded-lg bg-[#D4AF37] px-3 py-1 text-xs font-extrabold text-[#0A1428]">
                PRO - Super Admin
              </span>
            ) : (
              <span className="rounded-lg border border-[#D4AF37]/60 px-3 py-1 text-xs font-bold text-[#F3CE68]">
                {subscriptionAccess.statusLabel}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#CBD5E1]">
            {APP_SHORT_NAME} ({APP_FULL_NAME}) · Signed in as{' '}
            <strong className="text-[#F8FAFC]">{currentUser?.fullName}</strong>{' '}
            <span className="text-[#94A3B8]">({currentUser?.mobile})</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOnline && !isCloudConnected ? (
            <button
              type="button"
              onClick={async () => {
                setCloudConnectError(null);
                const res = await connectCloudSync();
                if (!res.ok) setCloudConnectError(res.error || 'Cloud sync link failed.');
              }}
              className="min-h-[42px] flex items-center gap-2 rounded-xl border px-4 text-xs abms-gold-btn"
            >
              <Cloud className="h-4 w-4" />
              Connect Cloud Sync ({pendingSyncCount} Pending)
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void syncNow()}
              disabled={isSyncing}
              className="min-h-[42px] flex items-center gap-2 rounded-xl px-4 text-xs abms-btn-secondary"
            >
              <RefreshCw className="h-4 w-4 text-[#F3CE68]" />
              {isSyncing
                ? 'Syncing...'
                : pendingSyncCount > 0
                ? `Manual Sync (${pendingSyncCount} Pending)`
                : `Firebase Synced${lastSyncedAt ? ` · ${lastSyncedAt}` : ''}`}
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleCopySingleAppLink()}
            className="min-h-[42px] flex items-center gap-1.5 rounded-xl px-3.5 text-xs abms-btn-secondary"
          >
            {copiedLink ? (
              <Check className="h-4 w-4 text-emerald-400" />
            ) : (
              <Share2 className="h-4 w-4 text-[#F3CE68]" />
            )}
            {copiedLink ? 'WhatsApp Link Copied' : 'Copy Single App Link'}
          </button>

          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void installApp()}
              className="min-h-[42px] flex items-center gap-1.5 rounded-xl px-4 text-xs abms-btn-secondary"
            >
              <Copy className="h-4 w-4 text-[#F3CE68]" /> Install PWA
            </button>
          )}
        </div>
      </div>

      {cloudConnectError && (
        <div className="rounded-xl border border-red-500/70 bg-[#12233F] px-4 py-2.5 text-xs font-semibold text-red-400">
          {cloudConnectError}
        </div>
      )}

      {/* Offline / Cloud Mode Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D4AF37]/30 bg-[#12233F] px-4 py-2.5 text-xs text-[#CBD5E1]">
        <div className="flex items-center gap-2">
          <Cloud className="h-4 w-4 text-[#F3CE68]" />
          <span>
            Mode:{' '}
            <strong className="text-[#F8FAFC]">
              {!isOnline
                ? 'Offline Mode (Local Storage Active — Will Auto-Sync)'
                : isCloudConnected
                ? 'Online + Firebase Real-Time Auto-Sync Active'
                : 'Online Local Session — Click "Connect Cloud Sync" to sync across all devices'}
            </strong>
          </span>
        </div>
        <span className="font-mono-num text-[#94A3B8]">
          Pending Sync Queue: <strong className="text-[#F8FAFC]">{pendingSyncCount}</strong>
        </span>
      </div>

      {/* Primary 4 Dashboard KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#D4AF37]/45 bg-[#12233F] p-4">
          <div className="text-xs font-semibold text-[#CBD5E1]">Total Items (Inventory)</div>
          <div className="mt-1.5 text-xl font-extrabold font-mono-num text-[#F8FAFC]">
            {inventory.length} Items
          </div>
          <div className="mt-1 text-[11px] font-mono-num text-[#94A3B8]">
            {formatQty(stats.totalPieces)} Pcs · {formatQty(stats.totalWeight)} G In-Hand
          </div>
        </div>

        <div className="rounded-xl border border-[#D4AF37]/45 bg-[#12233F] p-4">
          <div className="text-xs font-semibold text-[#CBD5E1]">
            Total Audit Value (C.D {formatQty(liveCurrentRate)} se)
          </div>
          <div className="mt-1.5 text-xl font-extrabold font-mono-num text-[#F8FAFC]">
            PKR {formatMoneyPkr(stats.totalAuditValue)}
          </div>
          <div className="mt-1 text-[11px] text-[#94A3B8]">Live Replacement Cost (C.D)</div>
        </div>

        <div className="rounded-xl border border-[#D4AF37]/45 bg-[#12233F] p-4">
          <div className="text-xs font-semibold text-[#CBD5E1]">Total Dispatched Invoices</div>
          <div className="mt-1.5 text-xl font-extrabold font-mono-num text-[#F8FAFC]">
            {stats.dispatchedCount} Invoices
          </div>
          <div className="mt-1 text-[11px] font-mono-num text-[#94A3B8]">
            PKR {formatMoneyPkr(stats.dispatchedTotal)} ·{' '}
            <span className="font-bold text-amber-300">{stats.pendingCount} Pending</span>
          </div>
        </div>

        <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4">
          <div className="text-xs font-semibold text-[#CBD5E1]">
            {hasCustomProfit
              ? `Total Stock Value (C.D ${formatQty(liveCurrentRate)} + ${profitDraft}%)`
              : 'Total Stock Value'}
          </div>
          <div className="mt-1.5 text-xl font-extrabold font-mono-num text-[#F3CE68]">
            PKR {formatMoneyPkr(stats.displayedStockValue)}
          </div>
          <div className="mt-1 text-[11px] text-[#94A3B8]">
            {hasCustomProfit
              ? `Profit vs Locked Cost: ${stats.stockProfitPkr >= 0 ? '+' : '-'}PKR ${formatMoneyPkr(
                  Math.abs(stats.stockProfitPkr)
                )}`
              : 'C.D + Profit% + G% Valuation'}
          </div>
        </div>
      </div>

      {/* Operations & Cost KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[#D4AF37]/30 bg-[#12233F] p-4">
          <div className="text-xs font-semibold text-[#CBD5E1]">Total Purchase Value (Locked Rate se)</div>
          <div className="mt-1 text-lg font-extrabold font-mono-num text-[#F8FAFC]">
            PKR {formatMoneyPkr(stats.totalPurchaseValue)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#94A3B8]">Original Locked Purchase Cost</div>
        </div>

        <div className="rounded-xl border border-[#D4AF37]/30 bg-[#12233F] p-4">
          <div className="text-xs font-semibold text-[#CBD5E1]">Total Purchases Recorded</div>
          <div className="mt-1 text-lg font-extrabold font-mono-num text-[#F8FAFC]">
            PKR {formatMoneyPkr(stats.totalPurchases)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#94A3B8]">{purchases.length} Purchase Entries</div>
        </div>

        <div className="rounded-xl border border-[#D4AF37]/30 bg-[#12233F] p-4">
          <div className="text-xs font-semibold text-[#CBD5E1]">Parties Directory</div>
          <div className="mt-1 text-lg font-extrabold font-mono-num text-[#F8FAFC]">
            {customers.length} Customers
          </div>
          <div className="mt-0.5 text-[11px] text-[#94A3B8]">
            {activeShopDataset?.suppliers.length || 0} Suppliers Registered
          </div>
        </div>
      </div>

      {/* MONTHLY PAYMENTS TOTAL + AMOUNT IN HAND + NOT REFUNDED EXPENSE (ADMIN ALLOW GATED) */}
      <MonthlyPaymentsCard />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <AdminAllowGate screenKey="amountInHand" screenLabel="Amount In Hand" compact>
          <button
            type="button"
            onClick={() => onNavigate('amountInHand')}
            className="w-full text-left rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 hover:border-[#F3CE68] transition-colors space-y-1"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#F3CE68]">
                <Wallet className="h-4 w-4" /> Amount In Hand (MZN Banks + Banks + Dasti + Cash 1 + Cash 2)
              </div>
              <span className="text-[11px] font-bold text-[#CBD5E1] underline">Open Detail</span>
            </div>
            <div className="text-2xl font-extrabold font-mono-num text-[#F3CE68]">
              PKR {formatMoneyPkr(totalAmountInHand)}
            </div>
            <div className="text-[11px] text-[#94A3B8]">
              {cashAccounts.length} Accounts &amp; Persons tracked · Click to manage +Add / -Remove
            </div>
          </button>
        </AdminAllowGate>

        <AdminAllowGate screenKey="notRefundedExpense" screenLabel="Not Refunded Expense" compact>
          <button
            type="button"
            onClick={() => onNavigate('expenses')}
            className="w-full text-left rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 hover:border-[#F3CE68] transition-colors space-y-1"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#F3CE68]">
                <Receipt className="h-4 w-4" /> Total Not Refunded Expense
              </div>
              <span className="text-[11px] font-bold text-[#CBD5E1] underline">Open Hisab</span>
            </div>
            <div className="text-2xl font-extrabold font-mono-num text-amber-300">
              PKR {formatMoneyPkr(totalNotRefundedExpense)}
            </div>
            <div className="text-[11px] text-[#94A3B8]">
              {notRefundedExpenses.filter((e) => !e.refunded).length} Pending Refunds · Click to Mark as Refunded
            </div>
          </button>
        </AdminAllowGate>
      </div>

      {/* Big Thumb-Friendly Quick Navigation Tiles */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {(
          [
            ['sales', 'New Sales Invoice', FilePlus2],
            ['inventory', 'Inventory & Cards', Boxes],
            ['purchases', 'Purchase Entry', ShoppingBag],
            ['parties', 'Customer & Supplier', Users],
            ['reports', 'Stock & Cost Reports', BarChart3],
          ] as Array<[TabId, string, React.ElementType]>
        ).map(([tabId, label, Icon]) => (
          <button
            key={tabId}
            type="button"
            onClick={() => onNavigate(tabId)}
            className="min-h-[64px] flex items-center justify-center gap-3 rounded-xl px-4 text-sm abms-tile-btn"
          >
            <Icon className="h-5 w-5 shrink-0 text-[#F3CE68]" />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
};
