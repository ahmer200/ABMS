import React, { useMemo, useState } from 'react';
import {
  Building2,
  FileSpreadsheet,
  FileText,
  History,
  Landmark,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AdminAllowGate } from '../components/AdminAllowControl';
import { WhatsAppShareModal } from '../components/WhatsAppShareModal';
import { useAbms } from '../context/AbmsContext';
import { BUSINESS_INFO, CashAccount, CashAccountGroup } from '../types/abms';
import { formatMoneyPkr, todayIsoDate } from '../utils/crypto';
import {
  exportReportTableExcel,
  exportReportTablePdf,
  PreparedWhatsAppShare,
  printReportHtml,
  shareReportOnWhatsApp,
} from '../utils/exporters';

function sumGroup(accounts: CashAccount[], group: CashAccountGroup): number {
  return Number(
    accounts
      .filter((a) => a.group === group)
      .reduce((s, a) => s + (Number(a.balancePkr) || 0), 0)
      .toFixed(2)
  );
}

export const AmountInHandView: React.FC = () => {
  const {
    activeShopDataset,
    saveCashAccount,
    adjustCashAccountBalance,
    deleteCashAccount,
  } = useAbms();

  const accounts = activeShopDataset?.cashAccounts || [];

  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [txType, setTxType] = useState<'add' | 'remove'>('add');
  const [txAmount, setTxAmount] = useState('');
  const [txDate, setTxDate] = useState(todayIsoDate());
  const [txNote, setTxNote] = useState('');

  // Add New Account Modal (MZN Bank or Dasti Person)
  const [addModalGroup, setAddModalGroup] = useState<'mzn_bank' | 'dasti' | null>(null);
  const [newName, setNewName] = useState('');
  const [newInitialAmount, setNewInitialAmount] = useState('');

  // Rename Account Draft
  const [renameDraft, setRenameDraft] = useState('');

  // WhatsApp & Toast
  const [waPrepared, setWaPrepared] = useState<PreparedWhatsAppShare | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const mznBanks = useMemo(() => accounts.filter((a) => a.group === 'mzn_bank'), [accounts]);
  const bank1List = useMemo(() => accounts.filter((a) => a.group === 'bank_1'), [accounts]);
  const bank2List = useMemo(() => accounts.filter((a) => a.group === 'bank_2'), [accounts]);
  const bank3List = useMemo(() => accounts.filter((a) => a.group === 'bank_3'), [accounts]);
  const dastiPersons = useMemo(() => accounts.filter((a) => a.group === 'dasti'), [accounts]);
  const cash1List = useMemo(() => accounts.filter((a) => a.group === 'cash_1'), [accounts]);
  const cash2List = useMemo(() => accounts.filter((a) => a.group === 'cash_2'), [accounts]);

  const totals = useMemo(() => {
    const mznTotal = sumGroup(accounts, 'mzn_bank');
    const b1Total = sumGroup(accounts, 'bank_1');
    const b2Total = sumGroup(accounts, 'bank_2');
    const b3Total = sumGroup(accounts, 'bank_3');
    const banksCombined = Number((b1Total + b2Total + b3Total).toFixed(2));
    const dastiTotal = sumGroup(accounts, 'dasti');
    const cash1Total = sumGroup(accounts, 'cash_1');
    const cash2Total = sumGroup(accounts, 'cash_2');
    const grandTotal = Number(
      (mznTotal + banksCombined + dastiTotal + cash1Total + cash2Total).toFixed(2)
    );
    return {
      mznTotal,
      b1Total,
      b2Total,
      b3Total,
      banksCombined,
      dastiTotal,
      cash1Total,
      cash2Total,
      grandTotal,
    };
  }, [accounts]);

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) || null,
    [accounts, selectedAccountId]
  );

  const openAccountDetail = (acc: CashAccount) => {
    setSelectedAccountId(acc.id);
    setRenameDraft(acc.name);
    setTxType('add');
    setTxAmount('');
    setTxDate(todayIsoDate());
    setTxNote('');
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount) return;
    const amt = Math.max(0, Number(txAmount) || 0);
    if (amt <= 0) return;
    await adjustCashAccountBalance(activeAccount.id, {
      type: txType,
      amountPkr: amt,
      date: txDate || todayIsoDate(),
      note: txNote.trim() || (txType === 'add' ? 'Amount Added' : 'Amount Removed'),
    });
    setTxAmount('');
    setTxNote('');
    setToastMsg(
      `${txType === 'add' ? 'Added' : 'Removed'} PKR ${formatMoneyPkr(amt)} (${activeAccount.name})`
    );
    setTimeout(() => setToastMsg(null), 2500);
  };

  const handleAddAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addModalGroup || !newName.trim()) return;
    await saveCashAccount({
      group: addModalGroup,
      name: newName.trim(),
      initialBalancePkr: Math.max(0, Number(newInitialAmount) || 0),
    });
    setAddModalGroup(null);
    setNewName('');
    setNewInitialAmount('');
  };

  const handleRenameSave = async () => {
    if (!activeAccount || !renameDraft.trim() || renameDraft.trim() === activeAccount.name) return;
    await saveCashAccount({
      id: activeAccount.id,
      group: activeAccount.group,
      name: renameDraft.trim(),
    });
    setToastMsg('Account name updated.');
    setTimeout(() => setToastMsg(null), 2000);
  };

  const buildExportPayload = () => {
    const headers = ['Category', 'Account / Person Name', 'Transactions', 'Amount (PKR)'];
    const ordered: Array<{ label: string; acc: CashAccount }> = [
      ...mznBanks.map((acc) => ({ label: 'MZN Banks', acc })),
      ...bank1List.map((acc) => ({ label: 'Bank 1', acc })),
      ...bank2List.map((acc) => ({ label: 'Bank 2', acc })),
      ...bank3List.map((acc) => ({ label: 'Bank 3', acc })),
      ...dastiPersons.map((acc) => ({ label: 'Dasti', acc })),
      ...cash1List.map((acc) => ({ label: 'Cash 1', acc })),
      ...cash2List.map((acc) => ({ label: 'Cash 2', acc })),
    ];

    const rows: Array<Array<string | number>> = [
      ...ordered.map((x) => [
        x.label,
        x.acc.name,
        x.acc.transactions?.length || 0,
        formatMoneyPkr(x.acc.balancePkr),
      ]),
      [
        'TOTAL AMOUNT IN HAND',
        'MZN Banks + Banks + Dasti + Cash 1 + Cash 2',
        '',
        `PKR ${formatMoneyPkr(totals.grandTotal)}`,
      ],
    ];
    return { headers, rows };
  };

  const handleWhatsAppExport = async () => {
    const { headers, rows } = buildExportPayload();
    const summaryLines = [
      `${BUSINESS_INFO.companyName} — Amount In Hand`,
      `As of: ${todayIsoDate()}`,
      `MZN Banks: PKR ${formatMoneyPkr(totals.mznTotal)}`,
      `Banks (1+2+3): PKR ${formatMoneyPkr(totals.banksCombined)}`,
      `Dasti Persons: PKR ${formatMoneyPkr(totals.dastiTotal)}`,
      `Cash 1: PKR ${formatMoneyPkr(totals.cash1Total)}`,
      `Cash 2: PKR ${formatMoneyPkr(totals.cash2Total)}`,
      `TOTAL AMOUNT IN HAND: PKR ${formatMoneyPkr(totals.grandTotal)}`,
    ].join('\n');

    const res = await shareReportOnWhatsApp({
      title: 'Amount In Hand Report',
      subtitle: `MZN Banks + Banks + Dasti + Cash 1 + Cash 2 | ${todayIsoDate()}`,
      summary: summaryLines,
      headers,
      rows,
      filename: `ABMS_Amount_In_Hand_${todayIsoDate()}`,
    });
    if (res.mode === 'shared') {
      setToastMsg(`Amount In Hand 8K HD JPEG (${res.width}×${res.height}) sent to WhatsApp!`);
    } else if (res.mode === 'needs_chooser' && res.prepared) {
      setWaPrepared(res.prepared);
    } else {
      setToastMsg('WhatsApp share cancelled.');
    }
  };

  return (
    <AdminAllowGate screenKey="amountInHand" screenLabel="Amount In Hand">
      <div className="space-y-4">
        {toastMsg && (
          <div className="rounded-xl border border-[#FFD700] bg-[#12233F] px-4 py-2.5 text-xs font-bold text-[#F3CE68]">
            {toastMsg}
          </div>
        )}

        {/* TOP TOTAL AMOUNT IN HAND CARD + SAVE / PRINT / WHATSAPP 8K JPEG */}
        <div className="rounded-2xl border-2 border-[#D4AF37] bg-[#12233F] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Wallet className="h-5 w-5 text-[#F3CE68]" />
                <h2 className="text-lg sm:text-xl font-extrabold text-[#F3CE68]">
                  Total Amount In Hand
                </h2>
              </div>
              <p className="text-xs text-[#CBD5E1]">
                Formula: <strong className="text-[#F8FAFC]">MZN Banks + Banks + Dasti + Cash 1 + Cash 2</strong>
              </p>
              <div className="pt-1 text-2xl sm:text-3xl font-extrabold font-mono-num text-[#F3CE68]">
                PKR {formatMoneyPkr(totals.grandTotal)}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const { headers, rows } = buildExportPayload();
                  void exportReportTablePdf({
                    title: 'Amount In Hand Report',
                    subtitle: `MZN Banks + Banks + Dasti + Cash 1 + Cash 2 | ${todayIsoDate()}`,
                    headers,
                    rows,
                    filename: `ABMS_Amount_In_Hand_${todayIsoDate()}`,
                  });
                }}
                className="min-h-[38px] flex items-center gap-1.5 rounded-lg px-3 text-xs abms-btn-secondary"
              >
                <FileText className="h-3.5 w-3.5 text-[#F3CE68]" /> Save PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  const { headers, rows } = buildExportPayload();
                  exportReportTableExcel({
                    title: 'Amount In Hand Report',
                    subtitle: `${todayIsoDate()}`,
                    headers,
                    rows,
                    filename: `ABMS_Amount_In_Hand_${todayIsoDate()}`,
                  });
                }}
                className="min-h-[38px] flex items-center gap-1.5 rounded-lg px-3 text-xs abms-btn-secondary"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#F3CE68]" /> Excel
              </button>
              <button
                type="button"
                onClick={() => {
                  const { headers, rows } = buildExportPayload();
                  printReportHtml({
                    title: 'Amount In Hand Report',
                    subtitle: `MZN Banks + Banks + Dasti + Cash 1 + Cash 2 | ${todayIsoDate()}`,
                    headers,
                    rows,
                  });
                }}
                className="min-h-[38px] flex items-center gap-1.5 rounded-lg px-3 text-xs abms-btn-secondary"
              >
                <Printer className="h-3.5 w-3.5 text-[#F3CE68]" /> Print A4
              </button>
              <button
                type="button"
                onClick={() => void handleWhatsAppExport()}
                className="min-h-[38px] flex items-center gap-1.5 rounded-lg px-3.5 text-xs abms-btn-whatsapp"
              >
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp 8K JPEG
              </button>
            </div>
          </div>

          {/* Formula Subtotals Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 border-t border-[#D4AF37]/25">
            <div className="rounded-lg border border-[#D4AF37]/40 bg-[#0A1428] p-2.5">
              <div className="text-[11px] text-[#CBD5E1]">MZN Banks</div>
              <div className="text-sm font-extrabold font-mono-num text-[#F3CE68]">
                PKR {formatMoneyPkr(totals.mznTotal)}
              </div>
            </div>
            <div className="rounded-lg border border-[#D4AF37]/40 bg-[#0A1428] p-2.5">
              <div className="text-[11px] text-[#CBD5E1]">Banks (1+2+3)</div>
              <div className="text-sm font-extrabold font-mono-num text-[#F8FAFC]">
                PKR {formatMoneyPkr(totals.banksCombined)}
              </div>
            </div>
            <div className="rounded-lg border border-[#D4AF37]/40 bg-[#0A1428] p-2.5">
              <div className="text-[11px] text-[#CBD5E1]">Dasti Persons</div>
              <div className="text-sm font-extrabold font-mono-num text-[#F8FAFC]">
                PKR {formatMoneyPkr(totals.dastiTotal)}
              </div>
            </div>
            <div className="rounded-lg border border-[#D4AF37]/40 bg-[#0A1428] p-2.5">
              <div className="text-[11px] text-[#CBD5E1]">Cash 1</div>
              <div className="text-sm font-extrabold font-mono-num text-[#F8FAFC]">
                PKR {formatMoneyPkr(totals.cash1Total)}
              </div>
            </div>
            <div className="rounded-lg border border-[#D4AF37]/40 bg-[#0A1428] p-2.5">
              <div className="text-[11px] text-[#CBD5E1]">Cash 2</div>
              <div className="text-sm font-extrabold font-mono-num text-[#F8FAFC]">
                PKR {formatMoneyPkr(totals.cash2Total)}
              </div>
            </div>
          </div>
        </div>

        {/* BREAKDOWN SECTIONS */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* 1. MZN Banks */}
          <div className="rounded-xl border border-[#D4AF37]/60 bg-[#12233F] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2">
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-[#F3CE68]" />
                <div>
                  <h3 className="text-sm font-extrabold text-[#F3CE68]">MZN Banks (Meezan Bank Accounts)</h3>
                  <div className="text-[11px] text-[#CBD5E1]">Click any bank to view History &amp; Add/Remove Amount</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAddModalGroup('mzn_bank');
                  setNewName('');
                  setNewInitialAmount('');
                }}
                className="min-h-[32px] flex items-center gap-1 rounded-lg border px-2.5 text-xs abms-gold-btn"
              >
                <Plus className="h-3.5 w-3.5" /> Add MZN Bank
              </button>
            </div>

            <div className="space-y-2">
              {mznBanks.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => openAccountDetail(acc)}
                  className="w-full flex items-center justify-between rounded-xl border border-[#D4AF37]/40 bg-[#0A1428] px-3.5 py-3 text-left hover:border-[#F3CE68] transition-colors"
                >
                  <div>
                    <div className="text-xs font-extrabold text-[#F8FAFC]">{acc.name}</div>
                    <div className="text-[10px] text-[#94A3B8]">
                      {(acc.transactions || []).length} transactions · Tap for Detail
                    </div>
                  </div>
                  <div className="text-sm font-extrabold font-mono-num text-[#F3CE68]">
                    PKR {formatMoneyPkr(acc.balancePkr)}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 2. Banks (Bank 1, Bank 2, Bank 3) */}
          <div className="rounded-xl border border-[#D4AF37]/60 bg-[#12233F] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#F3CE68]" />
                <div>
                  <h3 className="text-sm font-extrabold text-[#F3CE68]">Banks (Bank 1 / Bank 2 / Bank 3)</h3>
                  <div className="text-[11px] text-[#CBD5E1]">Click any bank slot for History &amp; Add/Remove Amount</div>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              {[...bank1List, ...bank2List, ...bank3List].map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => openAccountDetail(acc)}
                  className="w-full flex items-center justify-between rounded-xl border border-[#D4AF37]/40 bg-[#0A1428] px-3.5 py-3 text-left hover:border-[#F3CE68] transition-colors"
                >
                  <div>
                    <div className="text-xs font-extrabold text-[#F8FAFC]">{acc.name}</div>
                    <div className="text-[10px] text-[#94A3B8]">
                      {(acc.transactions || []).length} transactions · Tap for Detail
                    </div>
                  </div>
                  <div className="text-sm font-extrabold font-mono-num text-[#F3CE68]">
                    PKR {formatMoneyPkr(acc.balancePkr)}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 3. Dasti Persons */}
          <div className="rounded-xl border border-[#D4AF37]/60 bg-[#12233F] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#F3CE68]" />
                <div>
                  <h3 className="text-sm font-extrabold text-[#F3CE68]">Dasti (Persons)</h3>
                  <div className="text-[11px] text-[#CBD5E1]">Har Person ka Naam + Amount · Click for History</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAddModalGroup('dasti');
                  setNewName('');
                  setNewInitialAmount('');
                }}
                className="min-h-[32px] flex items-center gap-1 rounded-lg border px-2.5 text-xs abms-gold-btn"
              >
                <Plus className="h-3.5 w-3.5" /> Add Person
              </button>
            </div>

            {dastiPersons.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#D4AF37]/40 bg-[#0A1428] p-5 text-center text-xs text-[#94A3B8]">
                Abhi koi Dasti Person add nahi hai. Upar <strong className="text-[#F3CE68]">[ + Add Person ]</strong> dabakar Ahmed, Fatima waghera add karein.
              </div>
            ) : (
              <div className="space-y-2">
                {dastiPersons.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => openAccountDetail(acc)}
                    className="w-full flex items-center justify-between rounded-xl border border-[#D4AF37]/40 bg-[#0A1428] px-3.5 py-3 text-left hover:border-[#F3CE68] transition-colors"
                  >
                    <div>
                      <div className="text-xs font-extrabold text-[#F8FAFC]">{acc.name}</div>
                      <div className="text-[10px] text-[#94A3B8]">
                        {(acc.transactions || []).length} transactions · Tap for History
                      </div>
                    </div>
                    <div className="text-sm font-extrabold font-mono-num text-[#F3CE68]">
                      PKR {formatMoneyPkr(acc.balancePkr)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 4. Cash 1 & Cash 2 */}
          <div className="rounded-xl border border-[#D4AF37]/60 bg-[#12233F] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-[#F3CE68]" />
                <div>
                  <h3 className="text-sm font-extrabold text-[#F3CE68]">Cash Hath Me (Cash 1 &amp; Cash 2)</h3>
                  <div className="text-[11px] text-[#CBD5E1]">Click Cash 1 or Cash 2 to Add / Remove Amount</div>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              {[...cash1List, ...cash2List].map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => openAccountDetail(acc)}
                  className="w-full flex items-center justify-between rounded-xl border border-[#D4AF37]/40 bg-[#0A1428] px-3.5 py-3 text-left hover:border-[#F3CE68] transition-colors"
                >
                  <div>
                    <div className="text-xs font-extrabold text-[#F8FAFC]">{acc.name}</div>
                    <div className="text-[10px] text-[#94A3B8]">
                      {(acc.transactions || []).length} transactions · Tap for Detail
                    </div>
                  </div>
                  <div className="text-sm font-extrabold font-mono-num text-[#F3CE68]">
                    PKR {formatMoneyPkr(acc.balancePkr)}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Account Detail & Transaction History Modal */}
        {activeAccount && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/90 p-4 overflow-y-auto">
            <div className="w-full max-w-2xl rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-4 my-auto">
              <div className="flex items-start justify-between gap-2 border-b border-[#D4AF37]/30 pb-3">
                <div>
                  <h3 className="text-base font-extrabold text-[#F3CE68]">{activeAccount.name}</h3>
                  <div className="text-xl font-extrabold font-mono-num text-[#F8FAFC]">
                    Current Balance: PKR {formatMoneyPkr(activeAccount.balancePkr)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAccountId(null)}
                  className="text-[#CBD5E1] hover:text-[#F3CE68]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Rename / Delete for Dasti or Custom MZN Bank */}
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#D4AF37]/30 bg-[#0A1428] p-3">
                <input
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  className="flex-1 min-w-[160px] min-h-[36px] rounded-lg border border-[#D4AF37]/60 bg-[#12233F] px-3 text-xs text-[#F8FAFC]"
                  placeholder="Account / Person Name"
                />
                <button
                  type="button"
                  onClick={() => void handleRenameSave()}
                  className="min-h-[36px] rounded-lg px-3 text-xs abms-btn-secondary"
                >
                  Update Name
                </button>
                {(activeAccount.group === 'dasti' || activeAccount.group === 'mzn_bank') && (
                  <button
                    type="button"
                    onClick={async () => {
                      const id = activeAccount.id;
                      setSelectedAccountId(null);
                      await deleteCashAccount(id);
                    }}
                    className="min-h-[36px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                )}
              </div>

              {/* [+ Add / - Remove] Amount Form */}
              <form
                onSubmit={handleAdjustSubmit}
                className="rounded-xl border border-[#D4AF37]/50 bg-[#0A1428] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTxType('add')}
                    className={`min-h-[36px] flex items-center gap-1.5 rounded-lg border px-4 text-xs font-extrabold ${
                      txType === 'add'
                        ? 'border-emerald-400 bg-emerald-700 text-white'
                        : 'abms-btn-secondary'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" /> + Add Amount
                  </button>
                  <button
                    type="button"
                    onClick={() => setTxType('remove')}
                    className={`min-h-[36px] flex items-center gap-1.5 rounded-lg border px-4 text-xs font-extrabold ${
                      txType === 'remove'
                        ? 'border-red-400 bg-red-700 text-white'
                        : 'abms-btn-secondary'
                    }`}
                  >
                    <Minus className="h-3.5 w-3.5" /> - Remove Amount
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Amount (PKR) *</label>
                    <input
                      type="number"
                      step="any"
                      min={0.01}
                      required
                      value={txAmount}
                      onChange={(e) => setTxAmount(e.target.value)}
                      placeholder="e.g. 50000"
                      className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Date *</label>
                    <input
                      type="date"
                      required
                      value={txDate}
                      onChange={(e) => setTxDate(e.target.value)}
                      className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Detail / Note</label>
                    <input
                      value={txNote}
                      onChange={(e) => setTxNote(e.target.value)}
                      placeholder="Kis kaam ke liye..."
                      className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC]"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="min-h-[38px] rounded-lg border px-5 text-xs font-extrabold abms-gold-btn"
                  >
                    {txType === 'add' ? 'Confirm + Add Amount' : 'Confirm - Remove Amount'}
                  </button>
                </div>
              </form>

              {/* Transaction History Table */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#F3CE68]">
                  <History className="h-4 w-4" /> Transaction History ({(activeAccount.transactions || []).length})
                </div>
                <div className="max-h-60 overflow-y-auto rounded-lg border border-[#D4AF37]/40 bg-[#0A1428]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#D4AF37] bg-[#12233F] text-[#CBD5E1]">
                      <tr>
                        <th className="p-2">Date</th>
                        <th className="p-2">Type</th>
                        <th className="p-2">Detail / Note</th>
                        <th className="p-2 text-right">Amount (PKR)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D4AF37]/20 text-[#F8FAFC]">
                      {(activeAccount.transactions || []).length === 0 ? (
                        <tr>
                          <td colSpan={4} className="p-4 text-center text-[#94A3B8]">
                            No transaction history recorded yet.
                          </td>
                        </tr>
                      ) : (
                        activeAccount.transactions.map((t) => (
                          <tr key={t.id}>
                            <td className="p-2 font-mono-num whitespace-nowrap">{t.date}</td>
                            <td className="p-2 whitespace-nowrap">
                              <span
                                className={`rounded px-2 py-0.5 text-[10px] font-extrabold ${
                                  t.type === 'add'
                                    ? 'bg-emerald-700 text-white'
                                    : 'bg-red-700 text-white'
                                }`}
                              >
                                {t.type === 'add' ? '+ ADD' : '- REMOVE'}
                              </span>
                            </td>
                            <td className="p-2">{t.note}</td>
                            <td
                              className={`p-2 text-right font-mono-num font-bold whitespace-nowrap ${
                                t.type === 'add' ? 'text-emerald-300' : 'text-red-300'
                              }`}
                            >
                              {t.type === 'add' ? '+' : '-'} PKR {formatMoneyPkr(t.amountPkr)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Add Person / Add MZN Bank Modal */}
        {addModalGroup && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/90 p-4">
            <form
              onSubmit={handleAddAccountSubmit}
              className="w-full max-w-md rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2">
                <h3 className="text-base font-extrabold text-[#F3CE68]">
                  {addModalGroup === 'dasti' ? '+ Add Dasti Person' : '+ Add MZN Bank Account'}
                </h3>
                <button type="button" onClick={() => setAddModalGroup(null)} className="text-[#CBD5E1]">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">
                  {addModalGroup === 'dasti' ? 'Person Name *' : 'Bank Account Name *'}
                </label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={addModalGroup === 'dasti' ? 'e.g. Ahmed / Fatima' : 'e.g. Meezan Bank Shop #2'}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Opening Amount (PKR)</label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={newInitialAmount}
                  onChange={(e) => setNewInitialAmount(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalGroup(null)}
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

        <WhatsAppShareModal
          prepared={waPrepared}
          onClose={() => setWaPrepared(null)}
          onSharedSuccess={(msg) => setToastMsg(msg)}
        />
      </div>
    </AdminAllowGate>
  );
};
