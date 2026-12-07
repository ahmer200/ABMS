import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Boxes,
  Check,
  Cloud,
  Copy,
  FilePlus2,
  RefreshCw,
  Share2,
  ShoppingBag,
  TrendingUp,
  Users,
} from 'lucide-react';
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
  TabId,
} from '../types/abms';
import { computeRmbCosting, formatMoneyPkr, formatQty } from '../utils/crypto';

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
  } = useAbms();
  const { isInstallable, isInstalled, installApp } = usePWAInstall();
  const [copiedLink, setCopiedLink] = useState(false);
  const [cloudConnectError, setCloudConnectError] = useState<string | null>(null);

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
  const customers = activeShopDataset?.customers || [];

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
