import React, { useMemo, useState } from 'react';
import { CheckCircle2, Plus, Receipt, Trash2, X } from 'lucide-react';
import { AdminAllowGate } from '../components/AdminAllowControl';
import { useAbms } from '../context/AbmsContext';
import { formatMoneyPkr, todayIsoDate } from '../utils/crypto';

type RefundStatusFilter = 'all' | 'not_refunded' | 'refunded';
type DatePreset = 'all' | 'today' | 'week' | 'month' | 'last_month' | 'custom';

function getDateRange(preset: DatePreset, customStart: string, customEnd: string) {
  const todayStr = todayIsoDate();
  const now = new Date();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (preset === 'today') return { start: todayStr, end: todayStr };
  if (preset === 'week') {
    const s = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    return { start: fmt(s), end: todayStr };
  }
  if (preset === 'month') {
    const s = new Date(now.getFullYear(), now.getMonth(), 1);
    return { start: fmt(s), end: todayStr };
  }
  if (preset === 'last_month') {
    const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const e = new Date(now.getFullYear(), now.getMonth(), 0);
    return { start: fmt(s), end: fmt(e) };
  }
  if (preset === 'custom') {
    return { start: customStart || null, end: customEnd || null };
  }
  return { start: null, end: null };
}

export const NotRefundedExpenseView: React.FC = () => {
  const {
    activeShopDataset,
    saveExpenseEntry,
    markExpenseRefunded,
    deleteExpenseEntry,
  } = useAbms();

  const expenses = activeShopDataset?.notRefundedExpenses || [];

  const [statusFilter, setStatusFilter] = useState<RefundStatusFilter>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customStart, setCustomStart] = useState(todayIsoDate());
  const [customEnd, setCustomEnd] = useState(todayIsoDate());

  const [showAddModal, setShowAddModal] = useState(false);
  const [expDate, setExpDate] = useState(todayIsoDate());
  const [expPaidTo, setExpPaidTo] = useState('');
  const [expPurpose, setExpPurpose] = useState('');
  const [expAmount, setExpAmount] = useState('');

  const activeRange = useMemo(
    () => getDateRange(datePreset, customStart, customEnd),
    [datePreset, customStart, customEnd]
  );

  const dateFiltered = useMemo(() => {
    return expenses.filter((e) => {
      const d = (e.date || '').slice(0, 10);
      if (activeRange.start && d < activeRange.start) return false;
      if (activeRange.end && d > activeRange.end) return false;
      return true;
    });
  }, [expenses, activeRange]);

  const displayedExpenses = useMemo(() => {
    return dateFiltered
      .filter((e) => {
        if (statusFilter === 'not_refunded') return !e.refunded;
        if (statusFilter === 'refunded') return Boolean(e.refunded);
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [dateFiltered, statusFilter]);

  const totalNotRefunded = useMemo(
    () =>
      Number(
        dateFiltered
          .filter((e) => !e.refunded)
          .reduce((s, e) => s + (Number(e.amountPkr) || 0), 0)
          .toFixed(2)
      ),
    [dateFiltered]
  );

  const totalRefunded = useMemo(
    () =>
      Number(
        dateFiltered
          .filter((e) => Boolean(e.refunded))
          .reduce((s, e) => s + (Number(e.amountPkr) || 0), 0)
          .toFixed(2)
      ),
    [dateFiltered]
  );

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.max(0, Number(expAmount) || 0);
    if (!expPaidTo.trim() || !expPurpose.trim() || amt <= 0) return;
    await saveExpenseEntry({
      date: expDate || todayIsoDate(),
      paidTo: expPaidTo.trim(),
      purpose: expPurpose.trim(),
      amountPkr: amt,
      refunded: false,
    });
    setShowAddModal(false);
    setExpPaidTo('');
    setExpPurpose('');
    setExpAmount('');
  };

  return (
    <AdminAllowGate screenKey="notRefundedExpense" screenLabel="Not Refunded Expense">
      <div className="space-y-4">
        {/* TOP SUMMARY CARD: TOTAL NOT REFUNDED EXPENSE */}
        <div className="rounded-2xl border-2 border-[#D4AF37] bg-[#12233F] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-[#F3CE68]" />
              <h2 className="text-lg sm:text-xl font-extrabold text-[#F3CE68]">
                Total Not Refunded Expense
              </h2>
            </div>
            <p className="text-xs text-[#CBD5E1]">
              Jo paisa abhi tak wapis nahi mila (Mark as Refunded karne par Total kam ho jayega)
            </p>
            <div className="pt-1 flex flex-wrap items-baseline gap-4">
              <span className="text-2xl sm:text-3xl font-extrabold font-mono-num text-amber-300">
                PKR {formatMoneyPkr(totalNotRefunded)}
              </span>
              <span className="text-xs font-mono-num text-emerald-300">
                Refunded Received: PKR {formatMoneyPkr(totalRefunded)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setExpDate(todayIsoDate());
              setExpPaidTo('');
              setExpPurpose('');
              setExpAmount('');
              setShowAddModal(true);
            }}
            className="min-h-[42px] flex items-center gap-1.5 rounded-xl border px-4 text-xs font-extrabold abms-gold-btn"
          >
            <Plus className="h-4 w-4" /> + Add Expense
          </button>
        </div>

        {/* FILTERS: [All Expense] [Refunded] [Not Refunded] + DATE FILTERS */}
        <div className="rounded-xl border border-[#D4AF37]/50 bg-[#12233F] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['all', 'All Expense'],
                  ['not_refunded', 'Not Refunded'],
                  ['refunded', 'Refunded'],
                ] as Array<[RefundStatusFilter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`min-h-[36px] rounded-lg border px-3.5 text-xs font-bold ${
                    statusFilter === key ? 'abms-gold-btn' : 'abms-btn-secondary'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', 'All Dates'],
                  ['today', 'Today'],
                  ['week', 'This Week'],
                  ['month', 'This Month'],
                  ['last_month', 'Last Month'],
                  ['custom', 'Custom Range'],
                ] as Array<[DatePreset, string]>
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDatePreset(preset)}
                  className={`min-h-[32px] rounded-lg border px-2.5 text-[11px] font-bold ${
                    datePreset === preset ? 'abms-gold-btn' : 'abms-btn-secondary'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {datePreset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <div>
                <label className="block text-[10px] font-bold text-[#CBD5E1]">Start Date</label>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="min-h-[34px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#CBD5E1]">End Date</label>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="min-h-[34px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs text-[#F8FAFC]"
                />
              </div>
            </div>
          )}

          {/* EXPENSE TABLE */}
          <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40 bg-[#0A1428]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D4AF37] bg-[#12233F] text-[#F3CE68]">
                <tr>
                  <th className="p-2.5 whitespace-nowrap">Date</th>
                  <th className="p-2.5 whitespace-nowrap">Kis Ko Diya</th>
                  <th className="p-2.5 whitespace-nowrap">Kis Cheez Ka</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Amount</th>
                  <th className="p-2.5 whitespace-nowrap text-center">Refunded?</th>
                  <th className="p-2.5 whitespace-nowrap">Refunded Date</th>
                  <th className="p-2.5 whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                {displayedExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-[#94A3B8]">
                      Is filter me koi expense entry maujood nahi hai.
                    </td>
                  </tr>
                ) : (
                  displayedExpenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-[#12233F]/50">
                      <td className="p-2.5 font-mono-num whitespace-nowrap">{exp.date}</td>
                      <td className="p-2.5 font-bold">{exp.paidTo}</td>
                      <td className="p-2.5">{exp.purpose}</td>
                      <td className="p-2.5 text-right font-mono-num font-bold text-[#F3CE68] whitespace-nowrap">
                        PKR {formatMoneyPkr(exp.amountPkr)}
                      </td>
                      <td className="p-2.5 text-center whitespace-nowrap">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-extrabold ${
                            exp.refunded
                              ? 'bg-emerald-700 text-white'
                              : 'bg-amber-400 text-[#0A1428]'
                          }`}
                        >
                          {exp.refunded ? 'Yes' : 'No'}
                        </span>
                      </td>
                      <td className="p-2.5 font-mono-num whitespace-nowrap">
                        {exp.refunded ? exp.refundedDate || '-' : '-'}
                      </td>
                      <td className="p-2.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {!exp.refunded && (
                            <button
                              type="button"
                              onClick={() => void markExpenseRefunded(exp.id, todayIsoDate())}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-600"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Mark as Refunded
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void deleteExpenseEntry(exp.id)}
                            title="Delete Expense"
                            className="rounded p-1.5 text-red-400 hover:bg-[#12233F]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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

        {/* Add Expense Modal */}
        {showAddModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/90 p-4">
            <form
              onSubmit={handleAddSubmit}
              className="w-full max-w-md rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2">
                <h3 className="text-base font-extrabold text-[#F3CE68]">+ Add Not Refunded Expense</h3>
                <button type="button" onClick={() => setShowAddModal(false)} className="text-[#CBD5E1]">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Kis Ko Diya *</label>
                <input
                  required
                  value={expPaidTo}
                  onChange={(e) => setExpPaidTo(e.target.value)}
                  placeholder="e.g. Sajid Bhai / Cargo Agent"
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Kis Cheez Ka *</label>
                <input
                  required
                  value={expPurpose}
                  onChange={(e) => setExpPurpose(e.target.value)}
                  placeholder="e.g. Customs Advance / Kiraya / Repair"
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Amount (PKR) *</label>
                <input
                  type="number"
                  step="any"
                  min={1}
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="e.g. 25000"
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="min-h-[38px] rounded-lg px-4 text-xs abms-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" className="min-h-[38px] rounded-lg border px-5 text-xs abms-gold-btn">
                  Save Expense
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AdminAllowGate>
  );
};
