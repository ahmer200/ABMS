import React, { useState } from 'react';
import { Download, EyeOff, Fingerprint, KeyRound, Lock, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAbms } from '../context/AbmsContext';
import { useAutoUpdate } from '../hooks/useAutoUpdate';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { APP_FULL_NAME, APP_SHORT_NAME, BUSINESS_INFO, LOCK_TIMER_OPTIONS } from '../types/abms';

export const SettingsView: React.FC = () => {
  const { currentUser, updateSecuritySettings, lockAppNow } = useAbms();
  const { isInstallable, isInstalled, isIOS, installApp } = usePWAInstall();
  const { currentVersion, currentBuild, checking, checkForUpdate, applyUpdate, updateAvailable } = useAutoUpdate();

  const [showPinModal, setShowPinModal] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!currentUser) return null;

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
