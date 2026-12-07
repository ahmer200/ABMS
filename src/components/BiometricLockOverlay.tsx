import React, { useState } from 'react';
import { Fingerprint, KeyRound, Lock } from 'lucide-react';
import { useAbms } from '../context/AbmsContext';
import { APP_FULL_NAME, APP_SHORT_NAME } from '../types/abms';
import { AbmsLogo, DeveloperFooter } from './AbmsBranding';

export const BiometricLockOverlay: React.FC = () => {
  const {
    currentUser,
    isAppLocked,
    unlockAppSuccess,
    verifyUserPin,
    requestMobileOtp,
    loginWithMobileOtp,
    updateSecuritySettings,
    logout,
  } = useAbms();

  const [failedBiometrics, setFailedBiometrics] = useState(0);
  const [usePinMode, setUsePinMode] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [forgotPinMode, setForgotPinMode] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [otpPreview, setOtpPreview] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!currentUser || !isAppLocked) return null;

  const handleBiometricScan = async () => {
    setErrorMsg(null);
    if (typeof window === 'undefined' || !('PublicKeyCredential' in window) || !navigator.credentials) {
      setFailedBiometrics(3);
      setUsePinMode(true);
      setErrorMsg('Biometric sensor unavailable in this browser. Enter your Backup PIN.');
      return;
    }

    setBusy(true);
    try {
      const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      if (!available) {
        setBusy(false);
        setFailedBiometrics(3);
        setUsePinMode(true);
        setErrorMsg('Device Fingerprint / Face ID not configured on this device. Use Backup PIN.');
        return;
      }

      if (currentUser.biometricCredentialId) {
        const rawId = Uint8Array.from(atob(currentUser.biometricCredentialId), (c) => c.charCodeAt(0));
        const challenge = new Uint8Array(32);
        crypto.getRandomValues(challenge);
        const assertion = await navigator.credentials.get({
          publicKey: {
            challenge,
            allowCredentials: [{ id: rawId, type: 'public-key' }],
            userVerification: 'required',
            timeout: 60000,
          },
        });
        if (assertion) {
          setBusy(false);
          setFailedBiometrics(0);
          unlockAppSuccess();
          return;
        }
      } else {
        // First biometric verification registration
        const challenge = new Uint8Array(32);
        crypto.getRandomValues(challenge);
        const userIdBytes = new TextEncoder().encode(currentUser.uid);
        const created = (await navigator.credentials.create({
          publicKey: {
            challenge,
            rp: { name: 'ABMS - Aqsa Business Management System' },
            user: {
              id: userIdBytes,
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
          const credIdBase64 = btoa(String.fromCharCode(...new Uint8Array(created.rawId)));
          await updateSecuritySettings({ biometricCredentialId: credIdBase64 });
          setBusy(false);
          setFailedBiometrics(0);
          unlockAppSuccess();
          return;
        }
      }
      throw new Error('Verification cancelled');
    } catch {
      const nextFails = failedBiometrics + 1;
      setFailedBiometrics(nextFails);
      setBusy(false);
      if (nextFails >= 3) {
        setUsePinMode(true);
        setErrorMsg('3 Biometric attempts failed. Please enter your Backup PIN.');
      } else {
        setErrorMsg(`Biometric scan failed (${nextFails}/3). Try again or use Backup PIN.`);
      }
    }
  };

  const handlePinUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!currentUser.pinHash) {
      if (pinInput.length < 4) {
        setErrorMsg('Set a 4-6 digit Backup PIN.');
        return;
      }
      await updateSecuritySettings({ newPin: pinInput });
      unlockAppSuccess();
      setPinInput('');
      return;
    }
    const ok = await verifyUserPin(pinInput);
    if (!ok) {
      setErrorMsg('Incorrect Backup PIN.');
      return;
    }
    setPinInput('');
    setFailedBiometrics(0);
    unlockAppSuccess();
  };

  const handleSendPinResetOtp = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await requestMobileOtp(currentUser.mobile);
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not send OTP.');
        return;
      }
      setOtpPreview(res.otp || null);
    } catch {
      setErrorMsg('Could not send OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPinViaOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (newPinInput.length < 4) {
      setErrorMsg('New PIN must be 4-6 digits.');
      return;
    }
    setBusy(true);
    try {
      const res = await loginWithMobileOtp(currentUser.mobile, otpInput, true);
      if (!res.ok) {
        setErrorMsg(res.error || 'Invalid OTP code.');
        return;
      }
      await updateSecuritySettings({ newPin: newPinInput });
      setForgotPinMode(false);
      setOtpInput('');
      setNewPinInput('');
      unlockAppSuccess();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between bg-[#0A1428] text-[#CBD5E1]">
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-[#D4AF37] bg-[#12233F] p-6 sm:p-8 text-center">
          <div className="flex flex-col items-center">
            <AbmsLogo size={76} />
            <h2 className="mt-3 text-xl font-extrabold text-[#F3CE68]">{APP_SHORT_NAME} Security Lock</h2>
            <p className="text-xs font-bold abms-gold-heading">{APP_FULL_NAME}</p>
            <p className="mt-2 text-xs text-[#CBD5E1]">
              Locked for <span className="text-[#F3CE68] font-bold">{currentUser.fullName}</span> ({currentUser.email})
            </p>
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-lg border border-red-500 bg-[#0A1428] px-3 py-2 text-xs font-semibold text-red-400">
              {errorMsg}
            </div>
          )}

          {!usePinMode && !forgotPinMode ? (
            <div className="mt-6 space-y-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleBiometricScan()}
                className="w-full min-h-[54px] flex items-center justify-center gap-3 rounded-xl border text-sm abms-gold-btn"
              >
                <Fingerprint className="h-6 w-6" />
                {busy ? 'Scanning...' : 'Unlock with Fingerprint / Face ID'}
              </button>
              <button
                type="button"
                onClick={() => setUsePinMode(true)}
                className="w-full min-h-[42px] rounded-xl text-xs abms-btn-secondary"
              >
                Use Backup PIN Instead
              </button>
            </div>
          ) : forgotPinMode ? (
            <form onSubmit={handleResetPinViaOtp} className="mt-5 space-y-3 text-left">
              <p className="text-xs text-[#CBD5E1]">
                Verify 4-digit OTP sent to <strong className="text-[#F3CE68]">{currentUser.mobile}</strong> or email{' '}
                <strong className="text-[#F3CE68]">{currentUser.email}</strong>
              </p>
              {otpPreview && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 py-2 text-xs text-[#F3CE68]">
                  <span>
                    OTP Code: <span className="font-mono-num font-bold">{otpPreview}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setOtpInput(otpPreview)}
                    className="rounded px-2 py-0.5 text-[11px] abms-btn-secondary"
                  >
                    Fill OTP
                  </button>
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  onPaste={(e) => {
                    const pasted = e.clipboardData?.getData('text') || '';
                    const digits = pasted.replace(/\D/g, '').slice(0, 4);
                    if (digits) {
                      e.preventDefault();
                      setOtpInput(digits);
                    }
                  }}
                  placeholder="4-digit OTP"
                  required
                  className="min-w-0 flex-1 min-h-[42px] rounded-xl border border-[#D4AF37] bg-[#12233F] px-3 text-sm font-mono-num text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSendPinResetOtp()}
                  className="shrink-0 min-h-[42px] rounded-xl px-3 text-xs abms-btn-secondary whitespace-nowrap disabled:opacity-60"
                >
                  {busy ? 'Sending...' : 'Send OTP'}
                </button>
              </div>
              <input
                type="password"
                inputMode="numeric"
                value={newPinInput}
                onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData('text') || '';
                  const digits = pasted.replace(/\D/g, '').slice(0, 6);
                  if (digits) {
                    e.preventDefault();
                    setNewPinInput(digits);
                  }
                }}
                placeholder="New 4-6 Digit PIN"
                required
                className="w-full min-h-[42px] rounded-xl border border-[#D4AF37] bg-[#12233F] px-3 text-sm font-mono-num text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
              />
              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl border text-sm abms-gold-btn"
              >
                Reset PIN & Unlock
              </button>
              <button
                type="button"
                onClick={() => setForgotPinMode(false)}
                className="w-full text-xs font-bold text-[#CBD5E1] underline pt-1"
              >
                Back to PIN Unlock
              </button>
            </form>
          ) : (
            <form onSubmit={handlePinUnlock} className="mt-5 space-y-3">
              <div className="text-left">
                <label className="block text-xs font-bold text-[#CBD5E1] mb-1">
                  {currentUser.pinHash ? 'Enter Backup PIN' : 'Set Initial 4-6 Digit Backup PIN'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  onPaste={(e) => {
                    const pasted = e.clipboardData?.getData('text') || '';
                    const digits = pasted.replace(/\D/g, '').slice(0, 6);
                    if (digits) {
                      e.preventDefault();
                      setPinInput(digits);
                    }
                  }}
                  placeholder="••••"
                  required
                  className="w-full min-h-[46px] rounded-xl border border-[#D4AF37] bg-[#12233F] px-4 text-center text-lg tracking-[0.5em] font-mono-num text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl border text-sm abms-gold-btn"
              >
                <Lock className="h-4 w-4" />
                Unlock with PIN
              </button>
              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => setUsePinMode(false)}
                  className="font-bold text-[#CBD5E1] hover:underline"
                >
                  Try Fingerprint / Face ID
                </button>
                <button
                  type="button"
                  onClick={() => setForgotPinMode(true)}
                  className="font-bold text-[#F3CE68] hover:underline flex items-center gap-1"
                >
                  <KeyRound className="h-3.5 w-3.5" /> Forgot PIN?
                </button>
              </div>
            </form>
          )}

          <button
            type="button"
            onClick={() => void logout()}
            className="mt-6 text-xs font-bold text-[#CBD5E1] hover:text-[#F3CE68] underline"
          >
            Switch Account / Sign Out
          </button>
        </div>
      </div>
      <DeveloperFooter />
    </div>
  );
};
