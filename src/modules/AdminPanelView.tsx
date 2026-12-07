import React, { useState } from 'react';
import { CheckCircle2, Eye, KeyRound, Lock, ShieldCheck, Store, ToggleLeft, ToggleRight, XCircle } from 'lucide-react';
import { useAbms } from '../context/AbmsContext';
import { SensitiveScreenKey, SubscriptionPlan } from '../types/abms';
import { formatMoneyPkr } from '../utils/crypto';

export const AdminPanelView: React.FC = () => {
  const {
    subscriptionAccess,
    allUsers,
    allShops,
    allPaymentProofs,
    viewingShopId,
    switchViewingShop,
    adminReviewPaymentProof,
    adminUpdateShopSubscription,
    adminResetUserPassword,
    getScreenAccessUsersList,
    setUserScreenPermission,
  } = useAbms();

  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const [resetTargetUid, setResetTargetUid] = useState<string | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  if (!subscriptionAccess.isSuperAdmin || !subscriptionAccess.isPro) {
    return (
      <div className="rounded-xl border border-red-500 bg-[#12233F] p-6 text-center text-sm font-bold text-[#F3CE68]">
        Restricted: Pro Admin access is strictly reserved for verified Owner Ahmer Iqbal.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {toast && (
        <div className="flex items-center justify-between rounded-xl border border-[#FFD700] bg-[#12233F] px-4 py-2.5 text-xs font-bold text-[#F3CE68]">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="underline text-[#CBD5E1]">
            Close
          </button>
        </div>
      )}

      {/* Payment Proofs Queue */}
      <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#F3CE68]" />
          <h2 className="text-base font-extrabold text-[#F3CE68]">
            Super Admin — Pending & Reviewed Subscription Payments ({allPaymentProofs.length})
          </h2>
        </div>

        <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40 bg-[#0A1428]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#D4AF37] bg-[#12233F] text-[#CBD5E1]">
              <tr>
                <th className="p-2.5">Owner / Shop</th>
                <th className="p-2.5">Plan</th>
                <th className="p-2.5">Amount</th>
                <th className="p-2.5">Method & TID</th>
                <th className="p-2.5 text-center">Proof</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
              {allPaymentProofs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-5 text-center text-[#CBD5E1]">
                    No subscription payment proofs submitted yet.
                  </td>
                </tr>
              ) : (
                allPaymentProofs.map((proof) => (
                  <tr key={proof.id} className="hover:bg-[#12233F]/50">
                    <td className="p-2.5">
                      <div className="font-bold text-[#F8FAFC]">{proof.ownerName}</div>
                      <div className="text-[11px] text-[#CBD5E1]">{proof.ownerMobile || proof.ownerEmail}</div>
                    </td>
                    <td className="p-2.5 font-bold uppercase text-[#F8FAFC]">{proof.plan}</td>
                    <td className="p-2.5 font-mono-num text-[#F8FAFC]">PKR {formatMoneyPkr(proof.amountPkr)}</td>
                    <td className="p-2.5 font-mono-num text-[#F8FAFC]">
                      {proof.method} · {proof.transactionId}
                    </td>
                    <td className="p-2.5 text-center">
                      {proof.screenshotDataUrl ? (
                        <button
                          type="button"
                          onClick={() => setPreviewImg(proof.screenshotDataUrl || null)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] abms-btn-secondary"
                        >
                          <Eye className="h-3 w-3 text-[#F3CE68]" /> View
                        </button>
                      ) : (
                        <span className="text-[#CBD5E1]">-</span>
                      )}
                    </td>
                    <td className="p-2.5 text-center font-bold uppercase">
                      <span
                        className={
                          proof.status === 'approved'
                            ? 'text-emerald-400'
                            : proof.status === 'rejected'
                            ? 'text-red-400'
                            : 'text-yellow-300'
                        }
                      >
                        {proof.status}
                      </span>
                    </td>
                    <td className="p-2.5">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await adminReviewPaymentProof(proof, 'approved');
                            setToast(`Approved ${proof.plan} plan for ${proof.ownerName}. Subscription active!`);
                          }}
                          className="flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] abms-gold-btn"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminReviewPaymentProof(proof, 'rejected');
                            setToast(`Rejected payment proof ${proof.transactionId}.`);
                          }}
                          className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] abms-btn-danger"
                        >
                          <XCircle className="h-3 w-3" /> Reject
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

      {/* All Shops Subscription & Data Control */}
      <div className="rounded-xl border border-[#D4AF37]/50 bg-[#12233F] p-4 space-y-3">
        <h3 className="text-base font-extrabold text-[#F3CE68]">All Shops & Subscription Manager ({allShops.length})</h3>
        <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40 bg-[#0A1428]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#D4AF37] bg-[#12233F] text-[#CBD5E1]">
              <tr>
                <th className="p-2.5">Shop Name</th>
                <th className="p-2.5">Owner Contact</th>
                <th className="p-2.5">Plan</th>
                <th className="p-2.5">Start Date</th>
                <th className="p-2.5">End Date</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5 text-center">Owner Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
              {allShops.map((s) => (
                <tr key={s.shopId} className="hover:bg-[#12233F]/50">
                  <td className="p-2.5 font-bold text-[#F8FAFC]">
                    {s.shopName}
                    {viewingShopId === s.shopId && (
                      <span className="ml-2 text-[10px] font-extrabold text-[#F3CE68]">(ACTIVE VIEW)</span>
                    )}
                  </td>
                  <td className="p-2.5 text-[#F8FAFC]">
                    <div>{s.ownerName}</div>
                    <div className="text-[11px] text-[#CBD5E1] font-mono-num">
                      {s.ownerMobile} · {s.ownerEmail}
                    </div>
                  </td>
                  <td className="p-2.5">
                    <select
                      value={s.plan}
                      onChange={async (e) => {
                        await adminUpdateShopSubscription({
                          shopId: s.shopId,
                          plan: e.target.value as SubscriptionPlan,
                        });
                        setToast(`Changed ${s.shopName} plan to ${e.target.value}.`);
                      }}
                      className="rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 py-1 text-xs font-bold text-[#F8FAFC]"
                    >
                      <option value="trial">Trial</option>
                      <option value="monthly">Monthly</option>
                      <option value="yearly">Yearly</option>
                      <option value="lifetime_pro">Lifetime Pro (Free)</option>
                    </select>
                  </td>
                  <td className="p-2.5 font-mono-num text-[#F8FAFC]">{s.subscriptionStartDate}</td>
                  <td className="p-2.5 font-mono-num text-[#F8FAFC]">{s.subscriptionEndDate}</td>
                  <td
                    className={`p-2.5 font-bold uppercase ${
                      s.subscriptionStatus === 'expired'
                        ? 'text-red-400'
                        : s.subscriptionStatus === 'trial'
                        ? 'text-yellow-300'
                        : 'text-emerald-400'
                    }`}
                  >
                    {s.subscriptionStatus}
                  </td>
                  <td className="p-2.5">
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await adminUpdateShopSubscription({ shopId: s.shopId, plan: s.plan, extendDays: 30 });
                          setToast(`Extended ${s.shopName} by +30 days.`);
                        }}
                        className="rounded-lg px-2 py-1 text-[11px] abms-btn-secondary"
                      >
                        +30 Days
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminUpdateShopSubscription({
                            shopId: s.shopId,
                            plan: 'lifetime_pro',
                            setFreeLifetime: true,
                          });
                          setToast(`Granted FREE Lifetime PRO access to ${s.shopName}.`);
                        }}
                        className="rounded-lg px-2 py-1 text-[11px] abms-btn-secondary"
                      >
                        Free Access
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await switchViewingShop(s.shopId);
                          setToast(`Switched workspace view to ${s.shopName}.`);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] abms-btn-secondary"
                      >
                        <Store className="h-3 w-3 text-[#F3CE68]" /> Open Shop Data
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* All Registered Logins + Admin Password Reset */}
      <div className="rounded-xl border border-[#D4AF37]/50 bg-[#12233F] p-4 space-y-3">
        <h3 className="text-base font-extrabold text-[#F3CE68]">All Shop User Logins ({allUsers.length})</h3>
        <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40 bg-[#0A1428]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#D4AF37] bg-[#12233F] text-[#CBD5E1]">
              <tr>
                <th className="p-2.5">Full Name</th>
                <th className="p-2.5">Mobile (+92)</th>
                <th className="p-2.5">Email</th>
                <th className="p-2.5">Role</th>
                <th className="p-2.5">Biometric / Timer</th>
                <th className="p-2.5 text-center">Reset Password</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
              {allUsers.map((u) => (
                <tr key={u.uid} className="hover:bg-[#12233F]/50">
                  <td className="p-2.5 font-bold text-[#F8FAFC]">{u.fullName}</td>
                  <td className="p-2.5 font-mono-num text-[#F8FAFC]">{u.mobile}</td>
                  <td className="p-2.5 text-[#F8FAFC]">{u.email}</td>
                  <td className="p-2.5 font-bold uppercase text-[#F8FAFC]">{u.role}</td>
                  <td className="p-2.5 text-[#F8FAFC]">
                    {u.biometricEnabled ? `ON (${u.lockTimerSeconds}s)` : 'OFF'}
                  </td>
                  <td className="p-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setResetTargetUid(u.uid);
                        setNewPasswordInput('');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] abms-btn-secondary"
                    >
                      <KeyRound className="h-3 w-3 text-[#F3CE68]" /> Reset Password
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Per-User Admin Allow Matrix for Sensitive Screens */}
      <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Lock className="h-5 w-5 text-[#F3CE68]" />
          <div>
            <h3 className="text-base font-extrabold text-[#F3CE68]">
              Admin Allow — Sensitive Screens Access (Per-User ON / OFF)
            </h3>
            <p className="text-xs text-[#CBD5E1]">
              Har user ke liye alag alag Allow ON/OFF karein. OFF hone par user ko &quot;This is Private - Admin ne Allow nahi kiya&quot; dikhega.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40 bg-[#0A1428]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#D4AF37] bg-[#12233F] text-[#CBD5E1]">
              <tr>
                <th className="p-2.5">User / Staff Code</th>
                <th className="p-2.5 text-center">Amount In Hand</th>
                <th className="p-2.5 text-center">Customer Balance / Khata</th>
                <th className="p-2.5 text-center">Monthly Payments</th>
                <th className="p-2.5 text-center">Not Refunded Expense</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
              {getScreenAccessUsersList().length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-5 text-center text-[#CBD5E1]">
                    No non-admin users or employee codes registered yet.
                  </td>
                </tr>
              ) : (
                getScreenAccessUsersList().map((target) => (
                  <tr key={target.key} className="hover:bg-[#12233F]/50">
                    <td className="p-2.5">
                      <div className="font-bold text-[#F8FAFC]">{target.label}</div>
                      <div className="text-[11px] text-[#CBD5E1]">{target.subtitle}</div>
                    </td>
                    {(
                      [
                        'amountInHand',
                        'customerKhata',
                        'monthlyPayments',
                        'notRefundedExpense',
                      ] as SensitiveScreenKey[]
                    ).map((sk) => {
                      const on = Boolean(target.permissions?.[sk]);
                      return (
                        <td key={sk} className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={async () => {
                              await setUserScreenPermission(target.key, sk, !on);
                              setToast(
                                `${target.label}: ${sk} access turned ${!on ? 'ON' : 'OFF'}.`
                              );
                            }}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold ${
                              on
                                ? 'border-emerald-400 bg-emerald-700 text-white'
                                : 'border-red-400/60 bg-[#12233F] text-red-200'
                            }`}
                          >
                            {on ? (
                              <>
                                <ToggleRight className="h-3.5 w-3.5" /> ON
                              </>
                            ) : (
                              <>
                                <ToggleLeft className="h-3.5 w-3.5" /> OFF
                              </>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Screenshot Preview Modal */}
      {previewImg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/85 p-4">
          <div className="max-w-lg w-full rounded-2xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3">
            <div className="flex justify-between items-center">
              <h4 className="text-sm font-bold text-[#F3CE68]">Payment Proof Screenshot</h4>
              <button type="button" onClick={() => setPreviewImg(null)} className="text-xs font-bold text-[#CBD5E1] underline">
                Close
              </button>
            </div>
            <img src={previewImg} alt="Payment proof" className="max-h-[70vh] w-full object-contain rounded-lg" />
          </div>
        </div>
      )}

      {/* Admin Password Reset Modal */}
      {resetTargetUid && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/85 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (newPasswordInput.length < 4) return;
              await adminResetUserPassword(resetTargetUid, newPasswordInput);
              setResetTargetUid(null);
              setToast('User password reset successfully!');
            }}
            className="w-full max-w-sm rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-3"
          >
            <h4 className="text-base font-extrabold text-[#F3CE68]">Reset User Password</h4>
            <input
              type="password"
              required
              minLength={4}
              value={newPasswordInput}
              onChange={(e) => setNewPasswordInput(e.target.value)}
              placeholder="Enter new password (min 4 chars)"
              className="w-full min-h-[40px] rounded-xl border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTargetUid(null)}
                className="min-h-[38px] rounded-lg px-4 text-xs abms-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[38px] rounded-lg border px-4 text-xs abms-gold-btn"
              >
                Save New Password
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
