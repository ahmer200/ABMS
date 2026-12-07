import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  Moon,
  Plus,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Sun,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useAbms } from '../context/AbmsContext';
import { useAutoUpdate } from '../hooks/useAutoUpdate';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { APP_FULL_NAME, APP_SHORT_NAME, BUSINESS_INFO, LOCK_TIMER_OPTIONS, TabId } from '../types/abms';

const STAFF_MODULE_OPTIONS: Array<{ id: TabId; label: string }> = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'sales', label: 'Sales / Invoice' },
  { id: 'purchases', label: 'Purchases' },
  { id: 'shipments', label: 'Shipments' },
  { id: 'customerKhata', label: 'Customer Khata' },
  { id: 'amountInHand', label: 'Amount In Hand' },
  { id: 'expenses', label: 'Not Refunded Expense' },
  { id: 'parties', label: 'Parties Master' },
  { id: 'reports', label: 'Reports' },
  { id: 'settings', label: 'Settings' },
];

export const SettingsView: React.FC = () => {
  const {
    currentUser,
    activeShopDataset,
    subscriptionAccess,
    themeMode,
    toggleThemeMode,
    updateSecuritySettings,
    lockAppNow,
    saveEmployeeCode,
    toggleEmployeeCode,
    deleteEmployeeCode,
  } = useAbms();
  const { isInstallable, isInstalled, isIOS, installApp } = usePWAInstall();
  const { currentVersion, currentBuild, checking, checkForUpdate, applyUpdate, updateAvailable } = useAutoUpdate();

  const [showPinModal, setShowPinModal] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Employee Access Code Generator state
  const [empName, setEmpName] = useState('');
  const [empCodeDraft, setEmpCodeDraft] = useState(() => `EMP-${Math.floor(1000 + Math.random() * 9000)}`);
  const [empInvScope, setEmpInvScope] = useState<'all' | 'selected_categories'>('all');
  const [empSelectedCats, setEmpSelectedCats] = useState<string[]>([]);
  const [empCustomCat, setEmpCustomCat] = useState('');
  const [empModules, setEmpModules] = useState<TabId[]>(['dashboard', 'inventory', 'sales']);
  const [empHideCost, setEmpHideCost] = useState(true);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(true);

  const inventoryCategories = useMemo(() => {
    const set = new Set<string>();
    (activeShopDataset?.inventory || []).forEach((it) => {
      if (it.category.trim()) set.add(it.category.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeShopDataset?.inventory]);

  const employeeCodes = activeShopDataset?.employeeCodes || [];

  if (!currentUser) return null;

  const isStaff = currentUser.role === 'staff';
  const canManageEmployeeCodes = !isStaff && subscriptionAccess.isPro;

  const handleToggleBiometric = async () => {
    const nextState = !currentUser.biometricEnabled;
    if (nextState) {
      // Request first-time biometric setup / WebAuthn scan OR require Backup PIN
      let credId = currentUser.biometricCredentialId;
      if (typeof window !== 'undefined' && 'PublicKeyCredential' in window && navigator.credentials) {
        try {
          const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
          if (available) {
            const challenge = new Uint8Array(32);
            crypto.getRandomValues(challenge);
            const created = (await navigator.credentials.create({
              publicKey: {
                challenge,
                rp: { name: 'ABMS - Aqsa Business Management System' },
                user: {
                  id: new TextEncoder().encode(currentUser.uid),
                  name: currentUser.email,
                  displayName: currentUser.fullName,
                },
                pubKeyCredParams: [{ alg: -7, type: 'public-key' }],
                authenticatorSelection: {
                  authenticatorAttachment: 'platform',
                  userVerification: 'required',
                },
                timeout: 60000,
              },
            })) as PublicKeyCredential | null;
            if (created) {
              credId = btoa(String.fromCharCode(...new Uint8Array(created.rawId)));
            }
          }
        } catch {
          // Will use Backup PIN if hardware biometric prompt declined/unsupported
        }
      }

      if (!currentUser.pinHash) {
        setShowPinModal(true);
      }
      await updateSecuritySettings({ biometricEnabled: true, biometricCredentialId: credId });
      setStatusMsg('Biometric Lock ENABLED. App will require Fingerprint / Face ID / Backup PIN according to your timer.');
    } else {
      await updateSecuritySettings({ biometricEnabled: false });
      setStatusMsg('Biometric Lock disabled.');
    }
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {statusMsg && (
        <div className="rounded-xl border border-[#FFD700] bg-[#12233F] px-4 py-3 text-xs font-bold text-[#F3CE68]">
          {statusMsg}
        </div>
      )}

      {/* DAY & NIGHT MODE OPTION */}
      <div className="rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {themeMode === 'night' ? (
            <Moon className="h-5 w-5 text-[#F3CE68] shrink-0" />
          ) : (
            <Sun className="h-5 w-5 text-[#F3CE68] shrink-0" />
          )}
          <div>
            <h2 className="text-base font-extrabold text-[#F3CE68]">Display Theme — Day / Night Mode</h2>
            <p className="text-xs text-[#CBD5E1]">
              Switch between Navy &amp; Gold Night Mode and Bright Day Mode anytime.
            </p>
          </div>
        </div>
        <div className="flex items-center rounded-xl border border-[#D4AF37]/50 bg-[#0A1428] p-1">
          <button
            type="button"
            onClick={() => toggleThemeMode('night')}
            className={`min-h-[38px] flex items-center gap-1.5 rounded-lg px-4 text-xs font-bold ${
              themeMode === 'night' ? 'border abms-gold-btn' : 'text-[#CBD5E1]'
            }`}
          >
            <Moon className="h-3.5 w-3.5" /> Night Mode
          </button>
          <button
            type="button"
            onClick={() => toggleThemeMode('day')}
            className={`min-h-[38px] flex items-center gap-1.5 rounded-lg px-4 text-xs font-bold ${
              themeMode === 'day' ? 'border abms-gold-btn' : 'text-[#CBD5E1]'
            }`}
          >
            <Sun className="h-3.5 w-3.5" /> Day Mode
          </button>
        </div>
      </div>

      {/* EMPLOYEE ACCESS CODE GENERATOR (SUBSCRIPTION-GATED FOR OWNER) */}
      {!isStaff && (
        <div className="rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#D4AF37]/25 pb-3">
            <div className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-[#F3CE68]" />
              <div>
                <h2 className="text-base font-extrabold text-[#F3CE68]">
                  Employee Access Code Generator (Subscription Feature)
                </h2>
                <p className="text-xs text-[#CBD5E1]">
                  Create unique Staff Codes so employees view only the complete inventory or selected categories &amp; tabs you allow.
                </p>
              </div>
            </div>
          </div>

          {!canManageEmployeeCodes ? (
            <div className="rounded-xl border border-amber-400/60 bg-[#0A1428] p-4 text-xs text-amber-200 flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0" />
              Active Pro Subscription required to generate Employee Access Codes.
            </div>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!empName.trim() || !empCodeDraft.trim()) return;
                const cats = [
                  ...empSelectedCats,
                  ...empCustomCat
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                ];
                await saveEmployeeCode({
                  code: empCodeDraft.trim().toUpperCase(),
                  employeeName: empName.trim(),
                  allowedModules: empModules.length > 0 ? empModules : ['dashboard', 'inventory'],
                  inventoryScope: empInvScope,
                  allowedCategories: Array.from(new Set(cats)),
                  hideCostPrice: empHideCost,
                  active: true,
                });
                setEmpName('');
                setEmpCodeDraft(`EMP-${Math.floor(1000 + Math.random() * 9000)}`);
                setEmpSelectedCats([]);
                setEmpCustomCat('');
                setStatusMsg('New Employee Access Code created! Share the Staff Code with your employee to sign in.');
              }}
              className="rounded-xl border border-[#D4AF37]/40 bg-[#0A1428] p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Employee Name *</label>
                  <input
                    required
                    value={empName}
                    onChange={(e) => setEmpName(e.target.value)}
                    placeholder="e.g. Usman Counter"
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Unique Staff Code *</label>
                  <div className="flex gap-2">
                    <input
                      required
                      value={empCodeDraft}
                      onChange={(e) => setEmpCodeDraft(e.target.value.toUpperCase())}
                      className="flex-1 min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num font-bold text-[#F3CE68]"
                    />
                    <button
                      type="button"
                      onClick={() => setEmpCodeDraft(`EMP-${Math.floor(1000 + Math.random() * 9000)}`)}
                      className="min-h-[38px] rounded-lg px-3 text-xs abms-btn-secondary"
                    >
                      New Code
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#CBD5E1] mb-1">Inventory Access</label>
                  <select
                    value={empInvScope}
                    onChange={(e) => setEmpInvScope(e.target.value as 'all' | 'selected_categories')}
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-bold text-[#F8FAFC]"
                  >
                    <option value="all">Complete Inventory (All Items)</option>
                    <option value="selected_categories">Selected Categories Only</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <label className="flex items-center gap-2 text-xs font-bold text-[#F3CE68] cursor-pointer min-h-[38px]">
                    <input
                      type="checkbox"
                      checked={empHideCost}
                      onChange={(e) => setEmpHideCost(e.target.checked)}
                      className="h-4 w-4 accent-[#D4AF37]"
                    />
                    Hide Purchase Cost &amp; RMB Rates from Employee
                  </label>
                </div>
              </div>

              {empInvScope === 'selected_categories' && (
                <div className="space-y-2 rounded-lg border border-[#D4AF37]/30 bg-[#12233F] p-3">
                  <div className="text-[11px] font-bold text-[#F3CE68]">Allowed Inventory Categories:</div>
                  <div className="flex flex-wrap gap-2">
                    {inventoryCategories.map((cat) => {
                      const checked = empSelectedCats.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() =>
                            setEmpSelectedCats((prev) =>
                              checked ? prev.filter((c) => c !== cat) : [...prev, cat]
                            )
                          }
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border ${
                            checked ? 'abms-gold-btn' : 'abms-btn-secondary'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    value={empCustomCat}
                    onChange={(e) => setEmpCustomCat(e.target.value)}
                    placeholder="Or type category names separated by comma (e.g. Emerald, Ruby)"
                    className="w-full min-h-[34px] rounded-lg border border-[#D4AF37]/50 bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                  />
                </div>
              )}

              <div>
                <div className="text-[11px] font-bold text-[#CBD5E1] mb-1.5">Allowed Screens for this Employee:</div>
                <div className="flex flex-wrap gap-2">
                  {STAFF_MODULE_OPTIONS.map((m) => {
                    const active = empModules.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setEmpModules((prev) =>
                            active ? prev.filter((x) => x !== m.id) : [...prev, m.id]
                          )
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border ${
                          active ? 'abms-gold-btn' : 'abms-btn-secondary'
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end">
                <button type="submit" className="min-h-[38px] flex items-center gap-1.5 rounded-xl border px-4 text-xs abms-gold-btn">
                  <Plus className="h-4 w-4" /> Generate Employee Code
                </button>
              </div>
            </form>
          )}

          {employeeCodes.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#D4AF37] bg-[#0A1428] text-[#F3CE68]">
                    <th className="p-2">Code</th>
                    <th className="p-2">Employee</th>
                    <th className="p-2">Inventory Access</th>
                    <th className="p-2">Status</th>
                    <th className="p-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                  {employeeCodes.map((ec) => (
                    <tr key={ec.id}>
                      <td className="p-2 font-mono-num font-extrabold text-[#F3CE68]">{ec.code}</td>
                      <td className="p-2 font-bold">{ec.employeeName}</td>
                      <td className="p-2 text-[11px] text-[#CBD5E1]">
                        {ec.inventoryScope === 'all'
                          ? 'Full Inventory'
                          : `Categories: ${ec.allowedCategories.join(', ') || 'None'}`}
                        {ec.hideCostPrice ? ' · Cost Hidden' : ''}
                      </td>
                      <td className="p-2">
                        <button
                          type="button"
                          onClick={() => void toggleEmployeeCode(ec.id)}
                          className={`rounded px-2 py-0.5 text-[10px] font-bold border ${
                            ec.active ? 'abms-gold-btn' : 'abms-btn-secondary'
                          }`}
                        >
                          {ec.active ? 'ACTIVE' : 'DISABLED'}
                        </button>
                      </td>
                      <td className="p-2 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(ec.code);
                              setCopiedCodeId(ec.id);
                              setTimeout(() => setCopiedCodeId(null), 1500);
                            }}
                            className="rounded p-1.5 abms-btn-secondary"
                            title="Copy Code"
                          >
                            {copiedCodeId === ec.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 text-[#F3CE68]" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteEmployeeCode(ec.id)}
                            className="rounded p-1.5 text-red-400 hover:bg-[#12233F]"
                            title="Delete Code"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECURITY & BIOMETRIC LOCK */}
      <div className="rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[#D4AF37]/25 pb-3">
          <div className="flex items-center gap-2">
            <Fingerprint className="h-5 w-5 text-[#F3CE68]" />
            <div>
              <h2 className="text-base font-extrabold text-[#F3CE68]">9. Security & Biometric Lock Settings</h2>
              <p className="text-xs text-[#CBD5E1]">
                Fingerprint / Face ID + Backup PIN + User-Controlled Auto-Lock Timer (Applies to ALL users)
              </p>
            </div>
          </div>
          {currentUser.biometricEnabled && (
            <button
              type="button"
              onClick={lockAppNow}
              className="min-h-[38px] flex items-center gap-1.5 rounded-xl px-3.5 text-xs abms-btn-secondary"
            >
              <Lock className="h-3.5 w-3.5 text-[#F3CE68]" /> Lock Now
            </button>
          )}
        </div>

        {/* Toggle ON/OFF */}
        <div className="flex items-center justify-between rounded-xl border border-[#D4AF37]/40 bg-[#0A1428] p-4">
          <div>
            <div className="text-sm font-bold text-[#F3CE68]">Biometric Lock (Fingerprint / Face ID)</div>
            <div className="text-xs text-[#CBD5E1]">
              Prompts Fingerprint / Face on app open & timer expiry. Switches to Backup PIN after 3 failed scans.
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleToggleBiometric()}
            className={`min-h-[40px] min-w-[84px] rounded-xl border px-4 text-xs transition-colors ${
              currentUser.biometricEnabled ? 'abms-gold-btn' : 'abms-btn-secondary'
            }`}
          >
            {currentUser.biometricEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Lock Timer Dropdown */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#D4AF37]/40 bg-[#0A1428] p-4">
          <div>
            <div className="text-sm font-bold text-[#F3CE68]">Auto-Lock Timer</div>
            <div className="text-xs text-[#CBD5E1]">
              Re-locks automatically after selected idle time or background return.
            </div>
          </div>
          <select
            value={currentUser.lockTimerSeconds}
            onChange={(e) => {
              const sec = Number(e.target.value);
              void updateSecuritySettings({ lockTimerSeconds: sec });
              setStatusMsg('Auto-lock timer preference updated.');
            }}
            className="min-h-[42px] rounded-xl border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-bold text-[#F8FAFC]"
          >
            {LOCK_TIMER_OPTIONS.map((opt) => (
              <option key={opt.seconds} value={opt.seconds}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Change PIN & Screen Capture Block */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-xl border border-[#D4AF37]/40 bg-[#0A1428] p-4">
            <div>
              <div className="text-xs font-bold text-[#F3CE68]">Backup PIN Lock</div>
              <div className="text-[11px] text-[#CBD5E1]">
                {currentUser.pinHash ? 'Backup PIN Configured' : 'Not set yet — Set 4-6 digit PIN'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setNewPin('');
                setShowPinModal(true);
              }}
              className="min-h-[38px] flex items-center gap-1.5 rounded-xl px-3.5 text-xs abms-btn-secondary"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#F3CE68]" /> Change PIN
            </button>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#D4AF37]/40 bg-[#0A1428] p-4">
            <div className="flex items-start gap-2">
              <EyeOff className="h-4 w-4 text-[#CBD5E1] mt-0.5 shrink-0" />
              <div>
                <div className="text-xs font-bold text-[#F3CE68]">Block Screenshot / Recording</div>
                <div className="text-[11px] text-[#CBD5E1]">Privacy shield blurs screen when switched away</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !currentUser.screenCaptureBlocked;
                void updateSecuritySettings({ screenCaptureBlocked: next });
                setStatusMsg(next ? 'Privacy Shield ENABLED.' : 'Privacy Shield disabled.');
              }}
              className={`min-h-[38px] min-w-[68px] rounded-xl border px-3 text-xs ${
                currentUser.screenCaptureBlocked ? 'abms-gold-btn' : 'abms-btn-secondary'
              }`}
            >
              {currentUser.screenCaptureBlocked ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      </div>

      {/* LOCKED BRAND & AUTO-UPDATE */}
      <div className="rounded-2xl border border-[#D4AF37]/50 bg-[#12233F] p-5 space-y-4">
        <h3 className="text-base font-extrabold text-[#F3CE68]">App Branding, PWA Install & Auto-Update</h3>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-xl border border-[#D4AF37]/40 bg-[#0A1428] p-4 text-xs">
          <div>
            <span className="font-bold text-[#CBD5E1]">Locked App Name:</span>{' '}
            <strong className="text-[#F3CE68]">{APP_SHORT_NAME} — {APP_FULL_NAME}</strong>
          </div>
          <div>
            <span className="font-bold text-[#CBD5E1]">App Version (Auto-Incremented):</span>{' '}
            <strong className="font-mono-num text-[#F3CE68]">v{currentVersion} (Build #{currentBuild})</strong>
          </div>
          <div>
            <span className="font-bold text-[#CBD5E1]">Business Name:</span>{' '}
            <strong className="text-[#F3CE68]">{BUSINESS_INFO.companyName}</strong>
          </div>
          <div>
            <span className="font-bold text-[#CBD5E1]">Shop Address:</span>{' '}
            <strong className="text-[#F3CE68]">{BUSINESS_INFO.address}</strong>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void installApp()}
              className="min-h-[42px] flex items-center gap-2 rounded-xl px-4 text-xs abms-btn-secondary"
            >
              <Download className="h-4 w-4 text-[#F3CE68]" /> Install App to Home Screen
            </button>
          )}
          {!isInstalled && isIOS && (
            <div className="flex items-center gap-2 rounded-xl border border-[#D4AF37]/40 bg-[#0A1428] px-3 py-2 text-xs text-[#CBD5E1]">
              <ShieldAlert className="h-4 w-4 text-[#F3CE68]" />
              On iPhone/iPad: Tap Safari Share button then <strong className="text-[#F3CE68]">Add to Home Screen</strong>.
            </div>
          )}
          <button
            type="button"
            onClick={async () => {
              const found = await checkForUpdate();
              if (!found) setStatusMsg(`You are on the latest ABMS v${currentVersion}.`);
            }}
            disabled={checking}
            className="min-h-[42px] flex items-center gap-2 rounded-xl px-4 text-xs abms-btn-secondary"
          >
            <RefreshCw className="h-4 w-4 text-[#F3CE68]" />
            {checking ? 'Checking...' : 'Check for App Updates'}
          </button>
          {updateAvailable && (
            <button
              type="button"
              onClick={() => void applyUpdate()}
              className="min-h-[42px] rounded-xl border px-4 text-xs abms-gold-btn"
            >
              New Update Available — Tap to Apply Now
            </button>
          )}
        </div>

        <div className="rounded-xl border border-[#D4AF37]/30 bg-[#0A1428] p-3 text-xs text-[#CBD5E1] flex items-start gap-2">
          <Smartphone className="h-4 w-4 text-[#F3CE68] shrink-0 mt-0.5" />
          <div>
            <strong className="text-[#F3CE68]">Mobile App Install:</strong> Android / iPhone par browser se direct{' '}
            <strong>Install App (PWA)</strong> use karein. Agar Play Store / offline APK file chahiye to source code ko Android Studio / Capacitor project me export karke APK build kiya ja sakta hai.
          </div>
        </div>
      </div>

      {/* SETTINGS > USER MANUAL (ROMAN URDU) */}
      <div className="rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-[#F3CE68]" />
            <div>
              <h3 className="text-base font-extrabold text-[#F3CE68]">
                User Manual — ABMS Istemaal Karne Ka Aasan Tareeka (Roman Urdu)
              </h3>
              <p className="text-xs text-[#CBD5E1]">
                Har section ko samajhne ke liye mukammal guide
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setManualOpen((v) => !v)}
            className="min-h-[34px] rounded-lg px-3 text-xs abms-btn-secondary"
          >
            {manualOpen ? 'Hide Manual' : 'Open Manual'}
          </button>
        </div>

        {manualOpen && (
          <div className="grid grid-cols-1 gap-3 text-xs text-[#CBD5E1]">
            <div className="rounded-xl border border-[#D4AF37]/30 bg-[#0A1428] p-3.5 space-y-1">
              <div className="font-extrabold text-[#F3CE68]">1. App Kholna (Login Karna)</div>
              <p>
                App kholne ke baad apna Email ya +92 Mobile Number aur Password daal kar Login karein. Agar Owner ne Employee ko Staff Code diya hai, to &quot;Staff Code&quot; option dabakar apna Code daalein. Security ke liye Pin ya Fingerprint Lock bhi laga sakte hain.
              </p>
            </div>

            <div className="rounded-xl border border-[#D4AF37]/30 bg-[#0A1428] p-3.5 space-y-1">
              <div className="font-extrabold text-[#F3CE68]">2. Dashboard — YELLOW / RED / DARK RED Ka Matlab</div>
              <p>
                Dashboard ke sab se upar <strong className="text-[#F8FAFC]">Payment Reminder</strong> aur <strong className="text-[#F8FAFC]">Pending Orders</strong> nazar aate hain aur Bell icon par ginti aati hai:
              </p>
              <ul className="list-disc pl-5 space-y-0.5">
                <li>
                  <strong className="text-amber-300">YELLOW [KAL]:</strong> Promised date se 1 din pehle peela nishan aata hai (&quot;Kal [Naam] se PKR ... leni hai&quot;).
                </li>
                <li>
                  <strong className="text-red-400">RED [AAJ - RABTA KARO]:</strong> Jis din payment ki tareekh ho, us din poori line lal (RED) ho jati hai taake foran call ya WhatsApp karein.
                </li>
                <li>
                  <strong className="text-red-300">DARK RED [OVERDUE - X Din Guzar Gaye]:</strong> Agar tareekh guzar jaye to poori line gehre lal (Dark Red) rang ki ho jati hai aur guzre din likhe aate hain.
                </li>
                <li>
                  <strong className="text-emerald-300">Mark as Done:</strong> Payment milne par &quot;Done&quot; dabayein, line green ho kar list se hat jayegi.
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-[#D4AF37]/30 bg-[#0A1428] p-3.5 space-y-1">
              <div className="font-extrabold text-[#F3CE68]">3. Shipments — Filter + Detail Ka Tareeka</div>
              <p>
                Shipments tab me upar <strong className="text-[#F8FAFC]">[All] [By Sea] [By Air]</strong> filter lagayein. Table me Date, Mode, Box, Weight, har din badhne wale Days, Supplier, Rate, Amount aur Paid / Partial balance dikhta hai. Kisi bhi shipment ka poora saman (Party Items Detail) aur Payment History dekhne ke liye <strong className="text-[#F3CE68]">[View Detail]</strong> par click karein.
              </p>
            </div>

            <div className="rounded-xl border border-[#D4AF37]/30 bg-[#0A1428] p-3.5 space-y-1">
              <div className="font-extrabold text-[#F3CE68]">4. Customer Khata — Search + City + Amount + Account + Date Filter</div>
              <p>
                Customer Khata list me sab se pehle BHP aur phir MUL ke customers city-wise dikhte hain. Upar diye gaye filters se aap Name search kar sakte hain, City ([BHP] / [MUL]), Amount (High to Low / Pending Only), Account ([LOCAL], [CHINA], [RMB], [DIRHAM (AED)], [CARRY]) aur Date ([Today], [This Week], [This Month], [Last Month], [Custom Range]) lagakar Total Debit, Total Credit aur Closing Balance dekh sakte hain. Kisi customer par click karne se uska Complete Khata khulta hai.
              </p>
            </div>

            <div className="rounded-xl border border-[#D4AF37]/30 bg-[#0A1428] p-3.5 space-y-1">
              <div className="font-extrabold text-[#F3CE68]">5. Khata Save / Print / WhatsApp Karne Ka Tareeka</div>
              <p>
                Khata ke neeche <strong className="text-[#F3CE68]">[Save]</strong> dabane par 4 options aate hain: PDF, Excel, 8K JPEG Image for WhatsApp (jisme high quality picture + balance text dono sath bheje jate hain), aur Text Message. <strong className="text-[#F8FAFC]">[Print]</strong> dabane se A4 Print Preview khulta hai. Jo filter screen par laga hoga, sirf wahi filter wala data Save aur Print hoga.
              </p>
            </div>

            <div className="rounded-xl border border-[#D4AF37]/30 bg-[#0A1428] p-3.5 space-y-1">
              <div className="font-extrabold text-[#F3CE68]">6. Payment Jama Karna &amp; Reminder Lagana</div>
              <p>
                Customer Khata me <strong className="text-[#F3CE68]">[+ Add Entry]</strong> se udhaar/maal aur <strong className="text-emerald-300">[+ Receive Payment]</strong> se wasooli darj karein. Shipments Detail ke neeche Payment History me <strong className="text-[#F3CE68]">[+ Add Payment]</strong> se Cash, Bank, JazzCash ya EasyPaisa jama karein. Dashboard par <strong className="text-[#F3CE68]">[+ Add Reminder]</strong> dabakar &quot;Payment Promised Date&quot; aur balance likh kar reminder lagayein.
              </p>
            </div>

            <div className="rounded-xl border border-[#D4AF37]/30 bg-[#0A1428] p-3.5 space-y-1">
              <div className="font-extrabold text-[#F3CE68]">7. Private Customers Ka Tareeka</div>
              <p>
                Customer Balance Overview aur Khata sirf Owner ID (<span className="font-mono-num">ahmer.iqbal.khan@gmail.com</span>) ko dikhta hai; baqi sab ko &quot;This list is private&quot; nazar aata hai. Customer ke phone number screen par chhupa kar dikhaye jate hain aur har customer par <strong className="text-[#F3CE68]">Allow Access ON/OFF</strong> button sirf Owner chala sakta hai.
              </p>
            </div>

            <div className="rounded-xl border border-[#D4AF37]/30 bg-[#0A1428] p-3.5 space-y-1">
              <div className="font-extrabold text-[#F3CE68]">8. Zaroori Baatein</div>
              <ul className="list-disc pl-5 space-y-0.5">
                <li>Shipments me Amount hamesha <strong className="text-[#F8FAFC]">Weight × Rate</strong> se banta hai aur sirf parhne ke liye hota hai.</li>
                <li>Customer Khata me TOTAL balance tamam accounts aur RMB/AED rate ke hisaab se jama ho kar nazar aata hai.</li>
                <li>Aapka tamam business data phone me mehfooz rehta hai aur internet milte hi <strong className="text-[#F8FAFC]">Cloud (Firebase)</strong> par save hota rehta hai.</li>
              </ul>
            </div>

            <div className="rounded-xl border border-[#D4AF37]/30 bg-[#0A1428] p-3.5 space-y-1">
              <div className="font-extrabold text-[#F3CE68]">9. Monthly Payments, Not Refunded Expense, Amount In Hand &amp; Admin Allow</div>
              <ul className="list-disc pl-5 space-y-0.5">
                <li><strong className="text-[#F8FAFC]">Monthly Payments Total:</strong> Dashboard aur Reports me is mahine ki Received aur Paid payments ka alag alag hisab aur Net Total dikhta hai. Card par click karke poori list dekhein.</li>
                <li><strong className="text-[#F8FAFC]">Not Refunded Expense:</strong> Jo paisa kisi ko diya gaya aur wapis nahi mila uska mukammal hisab yahan rehta hai. Wapis milne par <strong className="text-emerald-300">[Mark as Refunded]</strong> dabayein.</li>
                <li><strong className="text-[#F8FAFC]">Amount In Hand:</strong> MZN Banks + Bank 1/2/3 + Dasti Persons + Cash 1 + Cash 2 ka total. Har account par click karke + Add / - Remove aur transaction history dekhein.</li>
                <li><strong className="text-[#F3CE68]">Admin Allow ON / OFF:</strong> Sirf Owner (<span className="font-mono-num">ahmer.iqbal.khan@gmail.com</span>) har user ko alag alag Allow ON ya OFF kar sakta hai. OFF hone par user ko &quot;This is Private - Admin ne Allow nahi kiya&quot; nazar aata hai.</li>
              </ul>
            </div>
          </div>
        )}
      </div>

      {/* Change PIN Modal */}
      {showPinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/85 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (newPin.length < 4) return;
              await updateSecuritySettings({ newPin });
              setShowPinModal(false);
              setStatusMsg('Backup PIN updated securely.');
            }}
            className="w-full max-w-sm rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-3"
          >
            <h4 className="text-base font-extrabold text-[#F3CE68]">Set / Change Backup PIN</h4>
            <input
              type="password"
              maxLength={6}
              required
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Enter 4-6 Digit PIN"
              className="w-full min-h-[44px] rounded-xl border border-[#D4AF37] bg-[#12233F] px-3 text-center text-lg tracking-[0.4em] font-mono-num text-[#F8FAFC] placeholder:text-[#94A3B8]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPinModal(false)}
                className="min-h-[38px] rounded-lg px-4 text-xs abms-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[38px] rounded-lg border px-4 text-xs abms-gold-btn"
              >
                Save PIN
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
