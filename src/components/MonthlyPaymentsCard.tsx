import React, { useMemo, useState } from 'react';
import { CalendarDays, CreditCard, X } from 'lucide-react';
import { AdminAllowGate } from './AdminAllowControl';
import { useAbms } from '../context/AbmsContext';
import { formatMoneyPkr } from '../utils/crypto';
import {
  computeMonthlyPaymentsSummary,
  getMonthKeyFromDate,
  MonthFilterPreset,
} from '../utils/monthlyPayments';

export const MonthlyPaymentsCard: React.FC = () => {
  const { activeShopDataset } = useAbms();
  const [preset, setPreset] = useState<MonthFilterPreset>('this_month');
  const [customMonth, setCustomMonth] = useState<string>(() => getMonthKeyFromDate(new Date()));
  const [showListModal, setShowListModal] = useState(false);

  const summary = useMemo(
    () => computeMonthlyPaymentsSummary(activeShopDataset, preset, customMonth),
    [activeShopDataset, preset, customMonth]
  );

  return (
    <AdminAllowGate screenKey="monthlyPayments" screenLabel="Monthly Payments Total" compact>
      <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D4AF37]/30 pb-2.5">
          <div className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-[#F3CE68]" />
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#F3CE68]">
                Monthly Payments Total
              </h3>
              <p className="text-[11px] text-[#CBD5E1]">
                {summary.monthLabel} · {summary.rows.length} Payments (Click card to view list)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['this_month', 'This Month'],
                ['last_month', 'Last Month'],
                ['custom_month', 'Custom Month'],
              ] as Array<[MonthFilterPreset, string]>
            ).map(([p, label]) => (
              <button
                key={p}
                type="button"
                onClick={() => setPreset(p)}
                className={`min-h-[30px] rounded-lg border px-2.5 text-[11px] font-bold ${
                  preset === p ? 'abms-gold-btn' : 'abms-btn-secondary'
                }`}
              >
                {label}
              </button>
            ))}

            {preset === 'custom_month' && (
              <input
                type="month"
                value={customMonth}
                onChange={(e) => setCustomMonth(e.target.value)}
                className="min-h-[30px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2 text-xs font-mono-num text-[#F8FAFC]"
              />
            )}
          </div>
        </div>

        {/* Clickable Summary Strip */}
        <button
          type="button"
          onClick={() => setShowListModal(true)}
          className="w-full text-left grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-[#D4AF37]/40 bg-[#0A1428] p-3.5 hover:border-[#F3CE68] transition-colors cursor-pointer"
        >
          <div>
            <div className="text-[11px] font-bold text-[#CBD5E1]">Total Received</div>
            <div className="mt-0.5 text-lg font-extrabold font-mono-num text-emerald-300">
              + PKR {formatMoneyPkr(summary.totalReceived)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold text-[#CBD5E1]">Total Paid</div>
            <div className="mt-0.5 text-lg font-extrabold font-mono-num text-red-300">
              - PKR {formatMoneyPkr(summary.totalPaid)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold text-[#CBD5E1]">Net Total</div>
            <div
              className={`mt-0.5 text-lg font-extrabold font-mono-num ${
                summary.netTotal >= 0 ? 'text-[#F3CE68]' : 'text-red-300'
              }`}
            >
              {summary.netTotal >= 0 ? '' : '-'}PKR {formatMoneyPkr(Math.abs(summary.netTotal))}
            </div>
          </div>
        </button>

        {/* Modal: Monthly Payments Complete List */}
        {showListModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/90 p-4 overflow-y-auto">
            <div className="w-full max-w-4xl rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-4 my-auto">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D4AF37]/30 pb-3">
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-5 w-5 text-[#F3CE68]" />
                  <div>
                    <h3 className="text-base font-extrabold text-[#F3CE68]">
                      Monthly Payments List — {summary.monthLabel}
                    </h3>
                    <p className="text-xs text-[#CBD5E1]">
                      Received: PKR {formatMoneyPkr(summary.totalReceived)} · Paid: PKR{' '}
                      {formatMoneyPkr(summary.totalPaid)} · Net: PKR {formatMoneyPkr(summary.netTotal)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowListModal(false)}
                  className="text-[#CBD5E1] hover:text-[#F3CE68]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="max-h-[65vh] overflow-auto rounded-lg border border-[#D4AF37]/40 bg-[#0A1428]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#D4AF37] bg-[#12233F] text-[#F3CE68]">
                    <tr>
                      <th className="p-2.5 whitespace-nowrap">Date</th>
                      <th className="p-2.5 whitespace-nowrap">Party</th>
                      <th className="p-2.5 whitespace-nowrap text-right">Amount</th>
                      <th className="p-2.5 whitespace-nowrap">Method</th>
                      <th className="p-2.5 whitespace-nowrap text-center">Type (Received / Paid)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D4AF37]/20 text-[#F8FAFC]">
                    {summary.rows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-[#94A3B8]">
                          Is mahine me koi payment record nahi mili.
                        </td>
                      </tr>
                    ) : (
                      summary.rows.map((r) => (
                        <tr key={r.id} className="hover:bg-[#12233F]/50">
                          <td className="p-2.5 font-mono-num whitespace-nowrap">{r.date}</td>
                          <td className="p-2.5 font-bold">{r.party}</td>
                          <td
                            className={`p-2.5 text-right font-mono-num font-bold whitespace-nowrap ${
                              r.type === 'Received' ? 'text-emerald-300' : 'text-red-300'
                            }`}
                          >
                            {r.type === 'Received' ? '+' : '-'} PKR {formatMoneyPkr(r.amountPkr)}
                          </td>
                          <td className="p-2.5">{r.method}</td>
                          <td className="p-2.5 text-center whitespace-nowrap">
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-extrabold ${
                                r.type === 'Received'
                                  ? 'bg-emerald-700 text-white'
                                  : 'bg-red-700 text-white'
                              }`}
                            >
                              {r.type}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowListModal(false)}
                  className="min-h-[38px] rounded-lg px-5 text-xs abms-btn-secondary"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminAllowGate>
  );
};
