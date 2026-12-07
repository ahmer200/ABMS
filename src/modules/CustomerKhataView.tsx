import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  Plus,
  Printer,
  Save,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from 'lucide-react';
import { AdminAllowBanner } from '../components/AdminAllowControl';
import { WhatsAppShareModal } from '../components/WhatsAppShareModal';
import { useAbms } from '../context/AbmsContext';
import {
  Customer,
  DEFAULT_AED_RATE_PKR,
  DEFAULT_CURRENT_RATE_PKR,
  KhataAccountType,
  KhataEntry,
} from '../types/abms';
import { formatMoneyPkr, todayIsoDate } from '../utils/crypto';
import {
  buildCustomerKhataWhatsAppText,
  exportReportTableExcel,
  exportReportTablePdf,
  PreparedWhatsAppShare,
  printCustomerKhataA4Html,
  shareCustomerKhataOnWhatsApp,
} from '../utils/exporters';

const KHATA_ACCOUNTS: KhataAccountType[] = ['LOCAL', 'CHINA', 'RMB', 'DIRHAM (AED)', 'CARRY'];
type DatePreset = 'all' | 'today' | 'week' | 'month' | 'last_month' | 'custom';
type AmountSortMode = 'default' | 'high_to_low' | 'low_to_high' | 'pending_only';

function maskPhoneDisplay(raw?: string): string {
  const clean = (raw || '').trim();
  if (!clean) return '-';
  const digits = clean.replace(/\D/g, '');
  if (digits.length < 4) return clean;
  const last4 = digits.slice(-4);
  if (clean.startsWith('+92') || digits.startsWith('92')) {
    return `+92 *** *** ${last4}`;
  }
  if (digits.startsWith('03') && digits.length >= 10) {
    return `+92 *** *** ${last4}`;
  }
  return `*** *** ${last4}`;
}

function getCityPriority(cityRaw?: string): number {
  const c = (cityRaw || '').trim().toUpperCase();
  if (c === 'BHP') return 0;
  if (c === 'MUL') return 1;
  return 2;
}

function getDateRangeForPreset(
  preset: DatePreset,
  customStart: string,
  customEnd: string
): { start: string | null; end: string | null; label: string } {
  const todayStr = todayIsoDate();
  const now = new Date();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (preset === 'today') {
    return { start: todayStr, end: todayStr, label: 'Today' };
  }
  if (preset === 'week') {
    const startDt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    return { start: fmt(startDt), end: todayStr, label: 'This Week' };
  }
  if (preset === 'month') {
    const startDt = new Date(now.getFullYear(), now.getMonth(), 1);
    return { start: fmt(startDt), end: todayStr, label: 'This Month' };
  }
  if (preset === 'last_month') {
    const startDt = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endDt = new Date(now.getFullYear(), now.getMonth(), 0);
    return { start: fmt(startDt), end: fmt(endDt), label: 'Last Month' };
  }
  if (preset === 'custom') {
    return {
      start: customStart || null,
      end: customEnd || null,
      label: `Custom (${customStart || '...'} to ${customEnd || '...'})`,
    };
  }
  return { start: null, end: null, label: 'All Dates' };
}

function entryMatchesDateRange(
  entryDate: string,
  start: string | null,
  end: string | null
): boolean {
  const d = (entryDate || '').slice(0, 10);
  if (start && d < start) return false;
  if (end && d > end) return false;
  return true;
}

export const CustomerKhataView: React.FC = () => {
  const {
    activeShopDataset,
    subscriptionAccess,
    hasScreenAccess,
    updateShopRates,
    saveKhataEntry,
    deleteKhataEntry,
    toggleCustomerAccess,
    saveCustomer,
  } = useAbms();

  // PRIVACY GATE: Owner OR explicitly Admin-Allowed User
  const isOwnerAllowed = subscriptionAccess.isSuperAdmin;
  const canViewKhataScreen = hasScreenAccess('customerKhata');

  const customers = activeShopDataset?.customers || [];
  const khataEntries = activeShopDataset?.khataEntries || [];
  const rmbRatePkr = activeShopDataset?.shop.rmbRatePkr ?? activeShopDataset?.shop.currentRatePkr ?? DEFAULT_CURRENT_RATE_PKR;
  const aedRatePkr = activeShopDataset?.shop.aedRatePkr ?? DEFAULT_AED_RATE_PKR;

  const [searchQuery, setSearchQuery] = useState('');
  const [cityFilter, setCityFilter] = useState<'ALL' | 'BHP' | 'MUL' | string>('ALL');
  const [amountFilter, setAmountFilter] = useState<AmountSortMode>('default');
  const [accountFilter, setAccountFilter] = useState<'ALL' | KhataAccountType>('ALL');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customStartDate, setCustomStartDate] = useState(todayIsoDate());
  const [customEndDate, setCustomEndDate] = useState(todayIsoDate());

  const [rmbDraft, setRmbDraft] = useState(String(rmbRatePkr));
  const [aedDraft, setAedDraft] = useState(String(aedRatePkr));

  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [showSaveMenu, setShowSaveMenu] = useState(false);
  const [waPrepared, setWaPrepared] = useState<PreparedWhatsAppShare | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Add Entry / Receive Payment Modal
  const [entryModalMode, setEntryModalMode] = useState<'debit' | 'payment' | null>(null);
  const [entryDate, setEntryDate] = useState(todayIsoDate());
  const [entryAccount, setEntryAccount] = useState<KhataAccountType>('LOCAL');
  const [entryDetail, setEntryDetail] = useState('');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryMethod, setEntryMethod] = useState('Cash');

  // Quick Add Customer Modal
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustMobile, setNewCustMobile] = useState('+92');
  const [newCustPtcl, setNewCustPtcl] = useState('');
  const [newCustCity, setNewCustCity] = useState('BHP');
  const [newCustAddress, setNewCustAddress] = useState('');

  const activeRange = useMemo(
    () => getDateRangeForPreset(datePreset, customStartDate, customEndDate),
    [datePreset, customStartDate, customEndDate]
  );

  const filteredGlobalEntries = useMemo(() => {
    return khataEntries.filter((e) => {
      if (accountFilter !== 'ALL' && e.account !== accountFilter) return false;
      if (!entryMatchesDateRange(e.date, activeRange.start, activeRange.end)) return false;
      return true;
    });
  }, [khataEntries, accountFilter, activeRange]);

  const customerSummaries = useMemo(() => {
    const rRate = Number(rmbDraft) > 0 ? Number(rmbDraft) : rmbRatePkr;
    const aRate = Number(aedDraft) > 0 ? Number(aedDraft) : aedRatePkr;

    return customers.map((c) => {
      const custEntries = khataEntries.filter(
        (e) => e.customerId === c.id && entryMatchesDateRange(e.date, activeRange.start, activeRange.end)
      );
      const balances: Record<KhataAccountType, number> = {
        LOCAL: 0,
        CHINA: 0,
        RMB: 0,
        'DIRHAM (AED)': 0,
        CARRY: 0,
      };
      custEntries.forEach((e) => {
        const net = (Number(e.debit) || 0) - (Number(e.credit) || 0);
        balances[e.account] = (balances[e.account] || 0) + net;
      });

      const localBal = accountFilter === 'ALL' || accountFilter === 'LOCAL' ? balances.LOCAL : 0;
      const chinaBal = accountFilter === 'ALL' || accountFilter === 'CHINA' ? balances.CHINA : 0;
      const rmbBal = accountFilter === 'ALL' || accountFilter === 'RMB' ? balances.RMB : 0;
      const aedBal =
        accountFilter === 'ALL' || accountFilter === 'DIRHAM (AED)' ? balances['DIRHAM (AED)'] : 0;
      const carryBal = accountFilter === 'ALL' || accountFilter === 'CARRY' ? balances.CARRY : 0;

      const totalPkr = Number(
        (localBal + chinaBal + rmbBal * rRate + aedBal * aRate + carryBal).toFixed(2)
      );

      return {
        customer: c,
        localBal,
        chinaBal,
        rmbBal,
        aedBal,
        carryBal,
        totalPkr,
      };
    });
  }, [customers, khataEntries, activeRange, accountFilter, rmbDraft, aedDraft, rmbRatePkr, aedRatePkr]);

  const displayedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = customerSummaries.filter((row) => {
      if (q && !row.customer.name.toLowerCase().includes(q)) return false;
      const cCity = (row.customer.city || '').trim().toUpperCase();
      if (cityFilter !== 'ALL' && cCity !== cityFilter.toUpperCase()) return false;
      if (amountFilter === 'pending_only' && row.totalPkr <= 0) return false;
      return true;
    });

    if (amountFilter === 'high_to_low') {
      list = [...list].sort((a, b) => b.totalPkr - a.totalPkr);
    } else if (amountFilter === 'low_to_high') {
      list = [...list].sort((a, b) => a.totalPkr - b.totalPkr);
    } else {
      // Default: City Wise — BHP first, then MUL, then others
      list = [...list].sort((a, b) => {
        const pa = getCityPriority(a.customer.city);
        const pb = getCityPriority(b.customer.city);
        if (pa !== pb) return pa - pb;
        return a.customer.name.localeCompare(b.customer.name);
      });
    }
    return list;
  }, [customerSummaries, searchQuery, cityFilter, amountFilter]);

  const overviewTotals = useMemo(() => {
    const totalReceivable = displayedRows.reduce((s, r) => s + r.totalPkr, 0);
    const bhpTotal = customerSummaries
      .filter((r) => (r.customer.city || '').trim().toUpperCase() === 'BHP')
      .reduce((s, r) => s + r.totalPkr, 0);
    const mulTotal = customerSummaries
      .filter((r) => (r.customer.city || '').trim().toUpperCase() === 'MUL')
      .reduce((s, r) => s + r.totalPkr, 0);

    const visibleCustIds = new Set(displayedRows.map((r) => r.customer.id));
    const dateFilteredEntries = filteredGlobalEntries.filter((e) => visibleCustIds.has(e.customerId));
    const totalDebit = dateFilteredEntries.reduce((s, e) => s + (Number(e.debit) || 0), 0);
    const totalCredit = dateFilteredEntries.reduce((s, e) => s + (Number(e.credit) || 0), 0);
    const closingBalance = Number((totalDebit - totalCredit).toFixed(2));

    return { totalReceivable, bhpTotal, mulTotal, totalDebit, totalCredit, closingBalance };
  }, [displayedRows, customerSummaries, filteredGlobalEntries]);

  const activeCustomer: Customer | null = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  // Filtered entries for the clicked customer's Complete Khata
  const activeCustomerLedger = useMemo(() => {
    if (!activeCustomer) {
      return { rows: [] as Array<KhataEntry & { runningBalance: number }>, totalDebit: 0, totalCredit: 0, closingBalance: 0 };
    }
    const matching = khataEntries
      .filter((e) => {
        if (e.customerId !== activeCustomer.id) return false;
        if (accountFilter !== 'ALL' && e.account !== accountFilter) return false;
        if (!entryMatchesDateRange(e.date, activeRange.start, activeRange.end)) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

    let running = 0;
    let totalDebit = 0;
    let totalCredit = 0;
    const rows = matching.map((e) => {
      const deb = Number(e.debit) || 0;
      const cred = Number(e.credit) || 0;
      totalDebit += deb;
      totalCredit += cred;
      running = Number((running + deb - cred).toFixed(2));
      return { ...e, runningBalance: running };
    });

    return {
      rows,
      totalDebit: Number(totalDebit.toFixed(2)),
      totalCredit: Number(totalCredit.toFixed(2)),
      closingBalance: Number((totalDebit - totalCredit).toFixed(2)),
    };
  }, [activeCustomer, khataEntries, accountFilter, activeRange]);

  if (!canViewKhataScreen) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-[#D4AF37] bg-[#12233F] p-8 text-center space-y-3 mt-8">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#D4AF37] bg-[#0A1428] text-[#F3CE68]">
          <Lock className="h-7 w-7" />
        </div>
        <h2 className="text-xl font-extrabold text-[#F3CE68]">This is Private - Admin ne Allow nahi kiya</h2>
        <p className="text-xs text-[#CBD5E1]">
          Customer Balance Overview &amp; Complete Khata dekhne ke liye Owner se Admin Allow ON karwayein.
        </p>
      </div>
    );
  }

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault();
    const rRate = Math.max(0, Number(rmbDraft) || DEFAULT_CURRENT_RATE_PKR);
    const aRate = Math.max(0, Number(aedDraft) || DEFAULT_AED_RATE_PKR);
    await updateShopRates({ rmbRatePkr: rRate, aedRatePkr: aRate });
    setStatusBanner(`Conversion rates updated (RMB: PKR ${rRate}, AED: PKR ${aRate}).`);
    setTimeout(() => setStatusBanner(null), 2500);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer || !entryModalMode) return;
    const amt = Math.max(0, Number(entryAmount) || 0);
    if (amt <= 0) return;

    await saveKhataEntry({
      customerId: activeCustomer.id,
      date: entryDate || todayIsoDate(),
      account: entryAccount,
      detail:
        entryDetail.trim() ||
        (entryModalMode === 'payment' ? `Payment Received (${entryMethod})` : 'Sale / Khata Debit'),
      debit: entryModalMode === 'debit' ? amt : 0,
      credit: entryModalMode === 'payment' ? amt : 0,
      entryKind: entryModalMode,
      paymentMethod: entryModalMode === 'payment' ? entryMethod : undefined,
    });
    setEntryModalMode(null);
    setEntryDetail('');
    setEntryAmount('');
  };

  const handleSaveNewCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
    await saveCustomer({
      name: newCustName.trim(),
      mobile: newCustMobile.trim(),
      ptcl: newCustPtcl.trim() || undefined,
      city: newCustCity.trim().toUpperCase() || 'BHP',
      address: newCustAddress.trim(),
      allowAccess: false,
    });
    setShowAddCustomer(false);
    setNewCustName('');
    setNewCustMobile('+92');
    setNewCustPtcl('');
    setNewCustAddress('');
  };

  // Filtered Export Helper (Exports EXACT filtered data shown on screen)
  const buildFilteredKhataExportPayload = () => {
    if (activeCustomer) {
      const headers = ['Date', 'Detail', 'Debit', 'Credit', 'Balance'];
      const rows: Array<Array<string | number>> = [
        ...activeCustomerLedger.rows.map((r) => [
          r.date,
          `[${r.account}] ${r.detail}`,
          r.debit > 0 ? formatMoneyPkr(r.debit) : '-',
          r.credit > 0 ? formatMoneyPkr(r.credit) : '-',
          formatMoneyPkr(r.runningBalance),
        ]),
        [
          'CURRENT BALANCE',
          `Account: ${accountFilter} | Range: ${activeRange.label}`,
          formatMoneyPkr(activeCustomerLedger.totalDebit),
          formatMoneyPkr(activeCustomerLedger.totalCredit),
          `PKR ${formatMoneyPkr(activeCustomerLedger.closingBalance)}`,
        ],
      ];
      return {
        customerName: activeCustomer.name,
        customerMobile: activeCustomer.mobile,
        balancePkr: activeCustomerLedger.closingBalance,
        asOfDate: todayIsoDate(),
        transactionCount: activeCustomerLedger.rows.length,
        title: `${activeCustomer.name} | Complete Khata (${accountFilter})`,
        subtitle: `Filter: ${accountFilter} · ${activeRange.label} · City: ${activeCustomer.city || '-'}`,
        summaryLine: `Total Debit: PKR ${formatMoneyPkr(activeCustomerLedger.totalDebit)} | Total Credit: PKR ${formatMoneyPkr(activeCustomerLedger.totalCredit)} | Current Balance: PKR ${formatMoneyPkr(activeCustomerLedger.closingBalance)}`,
        headers,
        rows,
        filename: `ABMS_Khata_${activeCustomer.name.replace(/\s+/g, '_')}_${accountFilter}`,
      };
    }

    // Filtered Customer Balance Overview Export
    const headers = [
      'Names Of Particular',
      'PTCL, Mobile',
      'TOTAL',
      'LOCAL',
      'CHINA',
      'RMB',
      'DIRHAM (AED)',
      'CARRY',
    ];
    const rows: Array<Array<string | number>> = [
      ...displayedRows.map((r) => [
        r.customer.name,
        `${r.customer.ptcl ? `${maskPhoneDisplay(r.customer.ptcl)}, ` : ''}${maskPhoneDisplay(r.customer.mobile)}`,
        r.totalPkr === 0 ? '-' : formatMoneyPkr(r.totalPkr),
        r.localBal === 0 ? '-' : formatMoneyPkr(r.localBal),
        r.chinaBal === 0 ? '-' : formatMoneyPkr(r.chinaBal),
        r.rmbBal === 0 ? '-' : formatMoneyPkr(r.rmbBal),
        r.aedBal === 0 ? '-' : formatMoneyPkr(r.aedBal),
        r.carryBal === 0 ? '-' : formatMoneyPkr(r.carryBal),
      ]),
      [
        'TOTAL RECEIVABLE',
        `${displayedRows.length} Customers`,
        formatMoneyPkr(overviewTotals.totalReceivable),
        formatMoneyPkr(displayedRows.reduce((s, r) => s + r.localBal, 0)),
        formatMoneyPkr(displayedRows.reduce((s, r) => s + r.chinaBal, 0)),
        formatMoneyPkr(displayedRows.reduce((s, r) => s + r.rmbBal, 0)),
        formatMoneyPkr(displayedRows.reduce((s, r) => s + r.aedBal, 0)),
        formatMoneyPkr(displayedRows.reduce((s, r) => s + r.carryBal, 0)),
      ],
    ];
    return {
      customerName: 'All Customers',
      customerMobile: undefined,
      balancePkr: overviewTotals.totalReceivable,
      asOfDate: todayIsoDate(),
      transactionCount: displayedRows.length,
      title: `Customer Balance Overview (${cityFilter} | ${accountFilter})`,
      subtitle: `Date Filter: ${activeRange.label} · BHP: PKR ${formatMoneyPkr(overviewTotals.bhpTotal)} · MUL: PKR ${formatMoneyPkr(overviewTotals.mulTotal)}`,
      summaryLine: `Total Receivable: PKR ${formatMoneyPkr(overviewTotals.totalReceivable)} | Total Debit: PKR ${formatMoneyPkr(overviewTotals.totalDebit)} | Total Credit: PKR ${formatMoneyPkr(overviewTotals.totalCredit)}`,
      headers,
      rows,
      filename: `ABMS_Customer_Khata_${cityFilter}_${accountFilter}`,
    };
  };

  const handleSaveChoice = async (choice: 'pdf' | 'excel' | 'whatsapp_8k' | 'text') => {
    const payload = buildFilteredKhataExportPayload();
    setShowSaveMenu(false);

    if (choice === 'pdf') {
      await exportReportTablePdf({
        title: payload.title,
        subtitle: payload.subtitle,
        headers: payload.headers,
        rows: payload.rows,
        filename: payload.filename,
        landscape: !activeCustomer,
      });
      return;
    }
    if (choice === 'excel') {
      exportReportTableExcel({
        title: payload.title,
        subtitle: payload.subtitle,
        headers: payload.headers,
        rows: payload.rows,
        filename: payload.filename,
      });
      return;
    }
    if (choice === 'whatsapp_8k') {
      const res = await shareCustomerKhataOnWhatsApp({
        customerName: payload.customerName,
        customerMobile: payload.customerMobile,
        balancePkr: payload.balancePkr,
        asOfDate: payload.asOfDate,
        transactionCount: payload.transactionCount,
        subtitle: payload.subtitle,
        headers: payload.headers,
        rows: payload.rows,
        filename: payload.filename,
      });
      if (res.mode === 'needs_chooser' && res.prepared) {
        setWaPrepared(res.prepared);
      } else if (res.mode === 'shared') {
        setStatusBanner('8K HD JPEG & Khata summary message shared on WhatsApp.');
      }
      return;
    }
    if (choice === 'text') {
      const text = buildCustomerKhataWhatsAppText({
        customerName: payload.customerName,
        balancePkr: payload.balancePkr,
        asOfDate: payload.asOfDate,
        transactionCount: payload.transactionCount,
      });
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text).catch(() => undefined);
      }
      const digits = (payload.customerMobile || '').replace(/\D/g, '');
      const intl = digits.startsWith('0') ? `92${digits.slice(1)}` : digits.startsWith('92') ? digits : digits ? `92${digits}` : '';
      const isMob = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      const url = isMob
        ? `whatsapp://send?${intl ? `phone=${intl}&` : ''}text=${encodeURIComponent(text)}`
        : `https://api.whatsapp.com/send?${intl ? `phone=${intl}&` : ''}text=${encodeURIComponent(text)}`;
      const a = document.createElement('a');
      a.href = url;
      if (!isMob) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setStatusBanner('Khata balance text copied and opened in WhatsApp.');
    }
  };

  const handlePrintPreview = () => {
    const payload = buildFilteredKhataExportPayload();
    printCustomerKhataA4Html({
      title: payload.title,
      subtitle: payload.subtitle,
      summaryLine: payload.summaryLine,
      headers: payload.headers,
      rows: payload.rows,
    });
  };

  const saveModalUi = showSaveMenu ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/90 p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2">
          <h3 className="text-base font-extrabold text-[#F3CE68]">Save / Share Filtered Khata</h3>
          <button type="button" onClick={() => setShowSaveMenu(false)} className="text-[#CBD5E1]">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="text-xs text-[#CBD5E1]">
          Only the currently filtered records on screen will be exported. Choose format:
        </p>
        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            onClick={() => void handleSaveChoice('pdf')}
            className="min-h-[44px] flex items-center gap-2.5 rounded-xl px-4 text-xs abms-btn-secondary"
          >
            <Download className="h-4 w-4 text-[#F3CE68]" />
            PDF (Filtered Khata Report)
          </button>
          <button
            type="button"
            onClick={() => void handleSaveChoice('excel')}
            className="min-h-[44px] flex items-center gap-2.5 rounded-xl px-4 text-xs abms-btn-secondary"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#F3CE68]" />
            Excel (.xlsx Spreadsheet)
          </button>
          <button
            type="button"
            onClick={() => void handleSaveChoice('whatsapp_8k')}
            className="min-h-[44px] flex items-center gap-2.5 rounded-xl px-4 text-xs abms-btn-whatsapp"
          >
            <ImageIcon className="h-4 w-4" />
            8K JPEG Image for WhatsApp (+ Exact Text Message)
          </button>
          <button
            type="button"
            onClick={() => void handleSaveChoice('text')}
            className="min-h-[44px] flex items-center gap-2.5 rounded-xl px-4 text-xs abms-btn-secondary"
          >
            <FileText className="h-4 w-4 text-[#F3CE68]" />
            Text Message (Copy &amp; Send on WhatsApp)
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // COMPLETE KHATA DETAIL PAGE (ON CUSTOMER CLICK)
  if (activeCustomer) {
    return (
      <div className="space-y-4">
        <WhatsAppShareModal
          prepared={waPrepared}
          onClose={() => setWaPrepared(null)}
          onSharedSuccess={(msg) => setStatusBanner(msg)}
        />
        {saveModalUi}

        {statusBanner && (
          <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] px-4 py-2.5 text-xs font-bold text-[#F3CE68]">
            {statusBanner}
          </div>
        )}

        {/* Header */}
        <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedCustomerId(null)}
              className="min-h-[40px] flex items-center gap-1.5 rounded-xl px-3.5 text-xs abms-btn-secondary"
            >
              <ArrowLeft className="h-4 w-4 text-[#F3CE68]" />
              Back to List
            </button>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#F3CE68]">
                {activeCustomer.name} — Complete Khata
              </h2>
              <p className="text-xs text-[#CBD5E1]">
                City: <strong className="text-[#F8FAFC]">{activeCustomer.city || '-'}</strong> · Phone:{' '}
                <strong className="font-mono-num text-[#F8FAFC]">{maskPhoneDisplay(activeCustomer.mobile)}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void toggleCustomerAccess(activeCustomer.id)}
              className={`min-h-[38px] flex items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
                activeCustomer.allowAccess ? 'abms-gold-btn' : 'abms-btn-secondary'
              }`}
            >
              {activeCustomer.allowAccess ? (
                <ToggleRight className="h-4 w-4" />
              ) : (
                <ToggleLeft className="h-4 w-4" />
              )}
              Allow Access: {activeCustomer.allowAccess ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => {
                setEntryDate(todayIsoDate());
                setEntryAccount(accountFilter === 'ALL' ? 'LOCAL' : accountFilter);
                setEntryDetail('');
                setEntryAmount('');
                setEntryModalMode('debit');
              }}
              className="min-h-[38px] flex items-center gap-1.5 rounded-xl border px-3.5 text-xs abms-gold-btn"
            >
              <Plus className="h-4 w-4" />+ Add Entry
            </button>
            <button
              type="button"
              onClick={() => {
                setEntryDate(todayIsoDate());
                setEntryAccount(accountFilter === 'ALL' ? 'LOCAL' : accountFilter);
                setEntryDetail('');
                setEntryAmount('');
                setEntryMethod('Cash');
                setEntryModalMode('payment');
              }}
              className="min-h-[38px] flex items-center gap-1.5 rounded-xl px-3.5 text-xs abms-btn-whatsapp"
            >
              <Plus className="h-4 w-4" />+ Receive Payment
            </button>
          </div>
        </div>

        {/* Account & Date Filters preserved inside Complete Khata */}
        <div className="rounded-xl border border-[#D4AF37]/60 bg-[#12233F] p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#F3CE68]">Account:</span>
            {(['ALL', ...KHATA_ACCOUNTS] as const).map((acc) => (
              <button
                key={acc}
                type="button"
                onClick={() => setAccountFilter(acc)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-bold ${
                  accountFilter === acc ? 'border abms-gold-btn' : 'abms-btn-secondary'
                }`}
              >
                {acc === 'ALL' ? 'All' : acc}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#F3CE68]">Date:</span>
            {(
              [
                ['all', 'All Dates'],
                ['today', 'Today'],
                ['week', 'This Week'],
                ['month', 'This Month'],
                ['last_month', 'Last Month'],
                ['custom', 'Custom Range'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setDatePreset(k)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-bold ${
                  datePreset === k ? 'border abms-gold-btn' : 'abms-btn-secondary'
                }`}
              >
                {lbl}
              </button>
            ))}

            {datePreset === 'custom' && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="min-h-[34px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2 text-xs text-[#F8FAFC]"
                />
                <span className="text-xs text-[#CBD5E1]">to</span>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="min-h-[34px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2 text-xs text-[#F8FAFC]"
                />
              </div>
            )}
          </div>

          {/* Below Date Filter: Total Debit | Total Credit | Closing Balance */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#0A1428] p-3 text-xs">
            <div>
              Total Debit:{' '}
              <strong className="font-mono-num text-[#F8FAFC]">
                PKR {formatMoneyPkr(activeCustomerLedger.totalDebit)}
              </strong>
            </div>
            <div>
              Total Credit:{' '}
              <strong className="font-mono-num text-emerald-300">
                PKR {formatMoneyPkr(activeCustomerLedger.totalCredit)}
              </strong>
            </div>
            <div>
              Closing Balance:{' '}
              <strong className="font-mono-num text-[#F3CE68]">
                PKR {formatMoneyPkr(activeCustomerLedger.closingBalance)}
              </strong>
            </div>
          </div>
        </div>

        {/* Complete Khata Table: Date | Detail | Debit | Credit | Balance */}
        <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4AF37] bg-[#12233F] text-[#F3CE68]">
                  <th className="p-2.5 whitespace-nowrap">Date</th>
                  <th className="p-2.5 whitespace-nowrap">Detail</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Debit</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Credit</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Balance</th>
                  <th className="p-2.5 whitespace-nowrap text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                {activeCustomerLedger.rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-[#94A3B8]">
                      No Khata entries found for {accountFilter} in {activeRange.label}.
                    </td>
                  </tr>
                ) : (
                  activeCustomerLedger.rows.map((r) => (
                    <tr key={r.id} className="hover:bg-[#12233F]/70">
                      <td className="p-2.5 font-mono-num whitespace-nowrap">{r.date}</td>
                      <td className="p-2.5">
                        <span className="mr-2 rounded border border-[#D4AF37]/50 bg-[#12233F] px-1.5 py-0.5 text-[10px] font-bold text-[#F3CE68]">
                          {r.account}
                        </span>
                        {r.detail}
                      </td>
                      <td className="p-2.5 text-right font-mono-num">
                        {r.debit > 0 ? formatMoneyPkr(r.debit) : '-'}
                      </td>
                      <td className="p-2.5 text-right font-mono-num text-emerald-300">
                        {r.credit > 0 ? formatMoneyPkr(r.credit) : '-'}
                      </td>
                      <td className="p-2.5 text-right font-mono-num font-bold text-[#F3CE68]">
                        {formatMoneyPkr(r.runningBalance)}
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => void deleteKhataEntry(r.id)}
                          title="Delete Entry"
                          className="rounded p-1 text-red-400 hover:bg-[#12233F]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[#D4AF37] bg-[#12233F] text-xs font-extrabold text-[#F3CE68]">
                  <td colSpan={2} className="p-3">
                    Current Balance ({accountFilter})
                  </td>
                  <td className="p-3 text-right font-mono-num">
                    {formatMoneyPkr(activeCustomerLedger.totalDebit)}
                  </td>
                  <td className="p-3 text-right font-mono-num text-emerald-300">
                    {formatMoneyPkr(activeCustomerLedger.totalCredit)}
                  </td>
                  <td className="p-3 text-right font-mono-num">
                    PKR {formatMoneyPkr(activeCustomerLedger.closingBalance)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Bottom [Save] [Print] Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-3 rounded-xl border border-[#D4AF37]/60 bg-[#12233F] p-4">
          <button
            type="button"
            onClick={() => void handleSaveChoice('whatsapp_8k')}
            className="min-h-[42px] flex items-center gap-2 rounded-xl px-4 text-xs abms-btn-whatsapp"
          >
            <MessageCircle className="h-4 w-4" />
            WhatsApp (8K JPEG + Text)
          </button>
          <button
            type="button"
            onClick={() => setShowSaveMenu(true)}
            className="min-h-[42px] flex items-center gap-2 rounded-xl border px-5 text-xs abms-gold-btn"
          >
            <Save className="h-4 w-4" />
            Save
          </button>
          <button
            type="button"
            onClick={handlePrintPreview}
            className="min-h-[42px] flex items-center gap-2 rounded-xl px-5 text-xs abms-btn-secondary"
          >
            <Printer className="h-4 w-4 text-[#F3CE68]" />
            Print
          </button>
        </div>

        {/* Add Entry / Receive Payment Modal */}
        {entryModalMode && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/90 p-4">
            <form
              onSubmit={handleSaveEntry}
              className="w-full max-w-md rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2">
                <h3 className="text-base font-extrabold text-[#F3CE68]">
                  {entryModalMode === 'payment' ? '+ Receive Payment' : '+ Add Khata Entry'}
                </h3>
                <button type="button" onClick={() => setEntryModalMode(null)} className="text-[#CBD5E1]">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Account *</label>
                  <select
                    value={entryAccount}
                    onChange={(e) => setEntryAccount(e.target.value as KhataAccountType)}
                    className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-bold text-[#F8FAFC]"
                  >
                    {KHATA_ACCOUNTS.map((acc) => (
                      <option key={acc} value={acc}>
                        {acc}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">
                  {entryModalMode === 'payment' ? 'Received Amount *' : 'Debit Amount *'}
                </label>
                <input
                  type="number"
                  step="any"
                  min={0.01}
                  required
                  value={entryAmount}
                  onChange={(e) => setEntryAmount(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
              {entryModalMode === 'payment' && (
                <div>
                  <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Method</label>
                  <select
                    value={entryMethod}
                    onChange={(e) => setEntryMethod(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-bold text-[#F8FAFC]"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank">Bank</option>
                    <option value="JazzCash">JazzCash</option>
                    <option value="EasyPaisa">EasyPaisa</option>
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Detail *</label>
                <input
                  required
                  value={entryDetail}
                  onChange={(e) => setEntryDetail(e.target.value)}
                  placeholder={entryModalMode === 'payment' ? 'Cash received / Meezan transfer' : 'Goods detail / Bill #'}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEntryModalMode(null)}
                  className="min-h-[38px] rounded-lg px-4 text-xs abms-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" className="min-h-[38px] rounded-lg border px-5 text-xs abms-gold-btn">
                  Save
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // CUSTOMER BALANCE OVERVIEW (CONTINUOUS LIST TABLE - NO CARDS)
  return (
    <div className="space-y-4">
      <AdminAllowBanner
        screenKey="customerKhata"
        screenLabel="Customer Balance Overview & Khata"
      />
      <WhatsAppShareModal
        prepared={waPrepared}
        onClose={() => setWaPrepared(null)}
        onSharedSuccess={(msg) => setStatusBanner(msg)}
      />
      {saveModalUi}

      {statusBanner && (
        <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] px-4 py-2.5 text-xs font-bold text-[#F3CE68]">
          {statusBanner}
        </div>
      )}

      {/* Top: Total Receivable Summary + City Wise Total + Rates */}
      <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-[#F3CE68] flex items-center gap-2">
              <BookOpen className="h-5 w-5" />
              Customer Balance Overview &amp; Khata
            </h2>
            <p className="text-xs text-[#CBD5E1]">
              Owner Private Ledger · Default sorted City Wise (BHP first, then MUL) · Click any customer for Complete Khata
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddCustomer(true)}
            className="min-h-[38px] flex items-center gap-1.5 rounded-xl border px-4 text-xs abms-gold-btn"
          >
            <Plus className="h-4 w-4" />+ Add Customer
          </button>
        </div>

        {/* Continuous Single Summary Strip (No Cards) */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#D4AF37]/50 bg-[#0A1428] px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span>
              Total Receivable:{' '}
              <strong className="font-mono-num text-sm text-[#F3CE68]">
                PKR {formatMoneyPkr(overviewTotals.totalReceivable)}
              </strong>
            </span>
            <span>
              BHP Total:{' '}
              <strong className="font-mono-num text-[#F8FAFC]">
                PKR {formatMoneyPkr(overviewTotals.bhpTotal)}
              </strong>
            </span>
            <span>
              MUL Total:{' '}
              <strong className="font-mono-num text-[#F8FAFC]">
                PKR {formatMoneyPkr(overviewTotals.mulTotal)}
              </strong>
            </span>
          </div>

          <form onSubmit={handleSaveRates} className="flex flex-wrap items-center gap-2">
            <label className="text-[11px] font-bold text-[#CBD5E1]">RMB Rate:</label>
            <input
              type="number"
              step="any"
              value={rmbDraft}
              onChange={(e) => setRmbDraft(e.target.value)}
              className="w-16 rounded border border-[#D4AF37]/60 bg-[#12233F] px-2 py-1 text-xs font-mono-num text-[#F8FAFC]"
            />
            <label className="text-[11px] font-bold text-[#CBD5E1]">AED Rate:</label>
            <input
              type="number"
              step="any"
              value={aedDraft}
              onChange={(e) => setAedDraft(e.target.value)}
              className="w-16 rounded border border-[#D4AF37]/60 bg-[#12233F] px-2 py-1 text-xs font-mono-num text-[#F8FAFC]"
            />
            <button type="submit" className="rounded-lg border px-2.5 py-1 text-[11px] abms-gold-btn">
              Apply Rates
            </button>
          </form>
        </div>
      </div>

      {/* ALL FILTERS TOGETHER */}
      <div className="rounded-xl border border-[#D4AF37]/70 bg-[#12233F] p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Search */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#CBD5E1]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Name"
              className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] pl-9 pr-3 text-xs text-[#F8FAFC]"
            />
          </div>

          {/* City */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'BHP', 'MUL'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCityFilter(c)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-bold ${
                  cityFilter === c ? 'border abms-gold-btn' : 'abms-btn-secondary'
                }`}
              >
                {c === 'ALL' ? 'All Cities' : c}
              </button>
            ))}
          </div>

          {/* Amount Sort */}
          <select
            value={amountFilter}
            onChange={(e) => setAmountFilter(e.target.value as AmountSortMode)}
            className="min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-bold text-[#F8FAFC]"
          >
            <option value="default">All Amounts (City Wise)</option>
            <option value="high_to_low">High to Low</option>
            <option value="low_to_high">Low to High</option>
            <option value="pending_only">Pending Only</option>
          </select>

          {/* Account */}
          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value as 'ALL' | KhataAccountType)}
            className="min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-bold text-[#F8FAFC]"
          >
            <option value="ALL">All Accounts</option>
            {KHATA_ACCOUNTS.map((acc) => (
              <option key={acc} value={acc}>
                {acc}
              </option>
            ))}
          </select>
        </div>

        {/* Account Quick Buttons + Date Filters */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs font-bold text-[#F3CE68]">Account:</span>
          {(['ALL', ...KHATA_ACCOUNTS] as const).map((acc) => (
            <button
              key={acc}
              type="button"
              onClick={() => setAccountFilter(acc)}
              className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-bold ${
                accountFilter === acc ? 'border abms-gold-btn' : 'abms-btn-secondary'
              }`}
            >
              {acc === 'ALL' ? 'All' : acc}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-[#F3CE68]">Date:</span>
          {(
            [
              ['all', 'All Dates'],
              ['today', 'Today'],
              ['week', 'This Week'],
              ['month', 'This Month'],
              ['last_month', 'Last Month'],
              ['custom', 'Custom Range'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setDatePreset(k)}
              className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-bold ${
                datePreset === k ? 'border abms-gold-btn' : 'abms-btn-secondary'
              }`}
            >
              {lbl}
            </button>
          ))}
          {datePreset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="min-h-[32px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2 text-xs text-[#F8FAFC]"
              />
              <span className="text-xs text-[#CBD5E1]">to</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="min-h-[32px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2 text-xs text-[#F8FAFC]"
              />
            </div>
          )}
        </div>

        {/* Directly Below Date Filter: Total Debit | Total Credit | Closing Balance */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#0A1428] p-3 text-xs">
          <div>
            Total Debit:{' '}
            <strong className="font-mono-num text-[#F8FAFC]">
              PKR {formatMoneyPkr(overviewTotals.totalDebit)}
            </strong>
          </div>
          <div>
            Total Credit:{' '}
            <strong className="font-mono-num text-emerald-300">
              PKR {formatMoneyPkr(overviewTotals.totalCredit)}
            </strong>
          </div>
          <div>
            Closing Balance:{' '}
            <strong className="font-mono-num text-[#F3CE68]">
              PKR {formatMoneyPkr(overviewTotals.closingBalance)}
            </strong>
          </div>
        </div>
      </div>

      {/* LOCKED CONTINUOUS LIST TABLE - NO CARDS */}
      {/* TABLE ORDER: Names Of Particular | PTCL, Mobile | TOTAL | LOCAL | CHINA | RMB | DIRHAM (AED) | CARRY */}
      <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#D4AF37] bg-[#12233F] text-[#F3CE68]">
                <th className="p-2.5 whitespace-nowrap">Names Of Particular</th>
                <th className="p-2.5 whitespace-nowrap">PTCL, Mobile</th>
                <th className="p-2.5 whitespace-nowrap text-right">TOTAL</th>
                <th className="p-2.5 whitespace-nowrap text-right">LOCAL</th>
                <th className="p-2.5 whitespace-nowrap text-right">CHINA</th>
                <th className="p-2.5 whitespace-nowrap text-right">RMB</th>
                <th className="p-2.5 whitespace-nowrap text-right">DIRHAM (AED)</th>
                <th className="p-2.5 whitespace-nowrap text-right">CARRY</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
              {displayedRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-sm text-[#94A3B8]">
                    No customers match your current filters.
                  </td>
                </tr>
              ) : (
                displayedRows.map((row) => {
                  const { customer } = row;
                  return (
                    <tr
                      key={customer.id}
                      onClick={() => setSelectedCustomerId(customer.id)}
                      className="cursor-pointer hover:bg-[#12233F]/80"
                    >
                      <td className="p-2.5 whitespace-nowrap">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-[#F8FAFC]">{customer.name}</div>
                            <div className="text-[10px] text-[#94A3B8]">{customer.city || '-'}</div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void toggleCustomerAccess(customer.id);
                            }}
                            title="Allow Access ON/OFF"
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold border ${
                              customer.allowAccess ? 'abms-gold-btn' : 'abms-btn-secondary'
                            }`}
                          >
                            {customer.allowAccess ? 'Access: ON' : 'Access: OFF'}
                          </button>
                        </div>
                      </td>
                      <td className="p-2.5 font-mono-num whitespace-nowrap text-[#CBD5E1]">
                        {customer.ptcl ? `${maskPhoneDisplay(customer.ptcl)}, ` : ''}
                        {maskPhoneDisplay(customer.mobile)}
                      </td>
                      <td className="p-2.5 text-right font-mono-num font-extrabold text-[#F3CE68] whitespace-nowrap">
                        {row.totalPkr === 0 ? '-' : formatMoneyPkr(row.totalPkr)}
                      </td>
                      <td className="p-2.5 text-right font-mono-num whitespace-nowrap">
                        {row.localBal === 0 ? '-' : formatMoneyPkr(row.localBal)}
                      </td>
                      <td className="p-2.5 text-right font-mono-num whitespace-nowrap">
                        {row.chinaBal === 0 ? '-' : formatMoneyPkr(row.chinaBal)}
                      </td>
                      <td className="p-2.5 text-right font-mono-num whitespace-nowrap">
                        {row.rmbBal === 0 ? '-' : formatMoneyPkr(row.rmbBal)}
                      </td>
                      <td className="p-2.5 text-right font-mono-num whitespace-nowrap">
                        {row.aedBal === 0 ? '-' : formatMoneyPkr(row.aedBal)}
                      </td>
                      <td className="p-2.5 text-right font-mono-num whitespace-nowrap">
                        {row.carryBal === 0 ? '-' : formatMoneyPkr(row.carryBal)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom [Save] [Print] for Overview */}
      <div className="flex flex-wrap items-center justify-end gap-3 rounded-xl border border-[#D4AF37]/60 bg-[#12233F] p-4">
        <button
          type="button"
          onClick={() => setShowSaveMenu(true)}
          className="min-h-[40px] flex items-center gap-2 rounded-xl border px-5 text-xs abms-gold-btn"
        >
          <Save className="h-4 w-4" />
          Save
        </button>
        <button
          type="button"
          onClick={handlePrintPreview}
          className="min-h-[40px] flex items-center gap-2 rounded-xl px-5 text-xs abms-btn-secondary"
        >
          <Printer className="h-4 w-4 text-[#F3CE68]" />
          Print
        </button>
      </div>

      {/* Quick Add Customer Modal */}
      {showAddCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/90 p-4">
          <form
            onSubmit={handleSaveNewCustomer}
            className="w-full max-w-md rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2">
              <h3 className="text-base font-extrabold text-[#F3CE68]">Add Customer to Khata</h3>
              <button type="button" onClick={() => setShowAddCustomer(false)} className="text-[#CBD5E1]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Customer Name *</label>
              <input
                required
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Mobile (+92)</label>
                <input
                  value={newCustMobile}
                  onChange={(e) => setNewCustMobile(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">PTCL (Optional)</label>
                <input
                  value={newCustPtcl}
                  onChange={(e) => setNewCustPtcl(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] mb-1">City (e.g. BHP / MUL)</label>
              <input
                required
                value={newCustCity}
                onChange={(e) => setNewCustCity(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Address</label>
              <input
                value={newCustAddress}
                onChange={(e) => setNewCustAddress(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddCustomer(false)}
                className="min-h-[38px] rounded-lg px-4 text-xs abms-btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="min-h-[38px] rounded-lg border px-5 text-xs abms-gold-btn">
                Save Customer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
