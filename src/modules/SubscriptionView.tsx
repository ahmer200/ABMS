import React, { useState } from 'react';
import { Check, Copy, CreditCard, Lock, LogOut, ShieldCheck, Upload } from 'lucide-react';
import { useAbms } from '../context/AbmsContext';
import { MEEZAN_BANK_DETAILS, PaymentMethod, SUBSCRIPTION_PLANS, SUPER_ADMIN_EMAIL, SUPER_ADMIN_MOBILE } from '../types/abms';
import { formatMoneyPkr } from '../utils/crypto';

export const SubscriptionView: React.FC<{ lockedNotice?: boolean }> = ({ lockedNotice = false }) => {
  const { activeShopDataset, subscriptionAccess, submitSubscriptionPaymentProof, logout } = useAbms();
  const shop = activeShopDataset?.shop;
  const myProofs = activeShopDataset?.paymentProofs || [];

  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'yearly'>('yearly');
  const [method, setMethod] = useState<PaymentMethod>('Bank Transfer');
  const [transactionId, setTransactionId] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | undefined>(undefined);
  const [copiedField, setCopiedField] = useState<'acc' | 'iban' | null>(null);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleCopy = async (val: string, field: 'acc' | 'iban') => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      setScreenshotDataUrl(String(reader.result));
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transactionId.trim()) return;
    setSubmitting(true);
    await submitSubscriptionPaymentProof({
      plan: selectedPlan,
      method,
      transactionId,
      screenshotDataUrl,
    });
    setSubmitting(false);
    setTransactionId('');
    setScreenshotDataUrl(undefined);
    setSubmittedMsg('Payment Proof Admin ko bhej diya gaya hai. Approval ke baad aapka subscription on ho jayega.');
  };

  if (subscriptionAccess.isSuperAdmin && subscriptionAccess.isPro) {
    return (
      <div className="rounded-2xl border border-[#FFD700] bg-[#12233F] p-6 text-center space-y-2">
        <ShieldCheck className="h-10 w-10 text-[#F3CE68] mx-auto" />
        <h2 className="text-xl font-extrabold text-[#F3CE68]">PRO — Unlocked Exclusively for Authorized Owner</h2>
        <p className="text-xs font-mono-num text-[#F8FAFC]">
          {SUPER_ADMIN_EMAIL} · {SUPER_ADMIN_MOBILE}
        </p>
        <p className="text-sm text-[#CBD5E1]">
          Your owner account has verified full PRO access. All inventory, invoice, report, and admin modules are unlocked.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border-2 border-red-500 bg-[#12233F] p-5 text-center space-y-3">
        <Lock className="h-9 w-9 text-red-400 mx-auto" />
        <h2 className="text-xl font-extrabold text-[#F3CE68]">
          {lockedNotice ? 'PRO VERSION LOCKED — Authorized Owner Only' : 'ABMS Pro Version Locked'}
        </h2>
        <p className="text-xs text-[#CBD5E1] max-w-xl mx-auto">
          Pro features are exclusively unlocked for{' '}
          <strong className="font-mono-num text-[#F8FAFC]">{SUPER_ADMIN_EMAIL}</strong> /{' '}
          <strong className="font-mono-num text-[#F8FAFC]">{SUPER_ADMIN_MOBILE}</strong> with authorized password verification.
        </p>
        <div className="pt-1 flex justify-center">
          <button
            type="button"
            onClick={() => void logout()}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border px-5 text-xs abms-gold-btn"
          >
            <LogOut className="h-4 w-4" />
            Switch Account / Login as Authorized Owner
          </button>
        </div>
      </div>

      {/* Current Plan Status */}
      <div className="rounded-xl border border-[#D4AF37]/50 bg-[#12233F] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-[#CBD5E1]">Current Shop Subscription</p>
          <p className="text-base font-extrabold text-[#F3CE68]">{subscriptionAccess.statusLabel}</p>
        </div>
        {shop && (
          <div className="text-xs text-right font-mono-num text-[#CBD5E1]">
            <div>Start: {shop.subscriptionStartDate}</div>
            <div>Expiry: {shop.subscriptionEndDate}</div>
          </div>
        )}
      </div>

      {/* Plans */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <button
          type="button"
          onClick={() => setSelectedPlan('monthly')}
          className={`text-left rounded-2xl border p-5 transition-colors ${
            selectedPlan === 'monthly'
              ? 'border-[#FFD700] bg-[#0A1428]'
              : 'border-[#D4AF37] bg-[#12233F]'
          }`}
        >
          <div className="text-xs font-bold text-[#CBD5E1]">MONTHLY PLAN</div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-[#F3CE68]">
            Rs. {formatMoneyPkr(SUBSCRIPTION_PLANS.monthly.pricePkr)}
          </div>
          <div className="mt-1 text-xs text-[#CBD5E1]">30 Days Full PRO Access (All Modules + Cloud Backup)</div>
        </button>

        <button
          type="button"
          onClick={() => setSelectedPlan('yearly')}
          className={`text-left rounded-2xl border p-5 transition-colors ${
            selectedPlan === 'yearly'
              ? 'border-[#FFD700] bg-[#0A1428]'
              : 'border-[#D4AF37] bg-[#12233F]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#CBD5E1]">YEARLY PLAN</span>
            <span className="text-xs font-extrabold text-[#F3CE68]">
              {SUBSCRIPTION_PLANS.yearly.savingNote}
            </span>
          </div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-[#F3CE68]">
            Rs. {formatMoneyPkr(SUBSCRIPTION_PLANS.yearly.pricePkr)}
          </div>
          <div className="mt-1 text-xs text-[#CBD5E1]">365 Days Full PRO Access (Best Value Per Shop)</div>
        </button>
      </div>

      {/* ONLY MEEZAN BANK DETAILS */}
      <div className="rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-3">
        <h3 className="flex items-center gap-2 text-base font-extrabold text-[#F3CE68]">
          <CreditCard className="h-5 w-5" />
          Bank Details for Subscription
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-xl bg-[#0A1428] border border-[#D4AF37]/50 p-4 text-xs">
          <div>
            <span className="font-bold text-[#CBD5E1]">Bank Name:</span>{' '}
            <strong className="text-[#F3CE68]">{MEEZAN_BANK_DETAILS.bankName}</strong>
          </div>
          <div>
            <span className="font-bold text-[#CBD5E1]">Account Title:</span>{' '}
            <strong className="text-[#F3CE68]">{MEEZAN_BANK_DETAILS.accountTitle}</strong>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-bold text-[#CBD5E1]">Account Number:</span>{' '}
              <strong className="font-mono-num text-[#F3CE68]">{MEEZAN_BANK_DETAILS.accountNumber}</strong>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(MEEZAN_BANK_DETAILS.accountNumber, 'acc')}
              className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] abms-btn-secondary"
            >
              {copiedField === 'acc' ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3 text-[#F3CE68]" />
              )}
              {copiedField === 'acc' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-bold text-[#CBD5E1]">IBAN:</span>{' '}
              <strong className="font-mono-num text-[#F3CE68]">{MEEZAN_BANK_DETAILS.iban}</strong>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(MEEZAN_BANK_DETAILS.iban, 'iban')}
              className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] abms-btn-secondary"
            >
              {copiedField === 'iban' ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3 text-[#F3CE68]" />
              )}
              {copiedField === 'iban' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="sm:col-span-2">
            <span className="font-bold text-[#CBD5E1]">Branch:</span>{' '}
            <strong className="text-[#F3CE68]">{MEEZAN_BANK_DETAILS.branch}</strong>
          </div>
        </div>
      </div>

      {/* Payment Proof Form */}
      <form onSubmit={handleSubmit} className="rounded-2xl border border-[#D4AF37]/50 bg-[#12233F] p-5 space-y-4">
        <h3 className="text-base font-extrabold text-[#F3CE68]">Submit Payment Proof</h3>

        {submittedMsg && (
          <div className="rounded-xl border border-[#FFD700] bg-[#0A1428] p-3 text-xs font-bold text-[#F3CE68]">
            {submittedMsg}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-[#CBD5E1] mb-1">Payment Method</label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              className="w-full min-h-[42px] rounded-xl border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-bold text-[#F8FAFC]"
            >
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="JazzCash">JazzCash</option>
              <option value="EasyPaisa">EasyPaisa</option>
              <option value="Cash to Admin">Cash to Admin</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#CBD5E1] mb-1">Transaction ID *</label>
            <input
              required
              value={transactionId}
              onChange={(e) => setTransactionId(e.target.value)}
              placeholder="Enter TID / Reference No"
              className="w-full min-h-[42px] rounded-xl border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] placeholder:text-[#94A3B8]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#CBD5E1] mb-1">Upload Payment Screenshot</label>
            <label className="flex items-center justify-center gap-2 min-h-[46px] cursor-pointer rounded-xl border border-dashed border-[#D4AF37] bg-[#12233F] px-4 text-xs font-bold text-[#F3CE68] hover:bg-[#0A1428]">
              <Upload className="h-4 w-4" />
              {screenshotDataUrl ? 'Screenshot Attached (Click to Replace)' : 'Choose Screenshot Image'}
              <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[46px] rounded-xl border text-sm abms-gold-btn"
        >
          {submitting
            ? 'Submitting...'
            : `Pay Now & Submit Proof (${selectedPlan === 'yearly' ? 'Rs. 40,000' : 'Rs. 4,500'})`}
        </button>
      </form>

      {myProofs.length > 0 && (
        <div className="rounded-xl border border-[#D4AF37]/50 bg-[#12233F] p-4 space-y-2">
          <h4 className="text-xs font-bold text-[#CBD5E1]">Your Submitted Payment Proofs</h4>
          {myProofs.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#0A1428] px-3 py-2 text-xs border border-[#D4AF37]/30"
            >
              <span className="text-[#CBD5E1]">
                <strong className="text-[#F3CE68]">{p.plan.toUpperCase()}</strong> · {p.method} · TID:{' '}
                <span className="font-mono-num text-[#F8FAFC]">{p.transactionId}</span>
              </span>
              <span
                className={`font-bold ${
                  p.status === 'approved'
                    ? 'text-emerald-400'
                    : p.status === 'rejected'
                    ? 'text-red-400'
                    : 'text-yellow-300'
                }`}
              >
                {p.status.toUpperCase()}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
