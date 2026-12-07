import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, Mail, Phone, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { useAbms } from '../context/AbmsContext';
import { APP_FULL_NAME, BUSINESS_INFO } from '../types/abms';
import { normalizePakistanMobile } from '../utils/crypto';
import { AbmsLogo, DeveloperFooter } from './AbmsBranding';

type AuthMode = 'login' | 'signup' | 'forgot';
type LoginChannel = 'mobile' | 'email' | 'employee';
type MobileMethod = 'password' | 'otp';
type PasteKind = 'mobile' | 'email' | 'password' | 'otp' | 'text';
type PasteFieldKey =
  | 'proPassword'
  | 'mobile'
  | 'password'
  | 'otp'
  | 'email'
  | 'employeeCode'
  | 'fullName'
  | 'shopName'
  | 'signupMobile'
  | 'signupEmail'
  | 'signupPassword'
  | 'forgotMobile'
  | 'forgotOtp'
  | 'forgotPassword'
  | 'forgotEmail';

export const AuthScreen: React.FC = () => {
  const {
    pendingGoogleOwner,
    loginWithEmail,
    loginWithMobilePassword,
    loginWithEmployeeCode,
    requestMobileOtp,
    loginWithMobileOtp,
    loginWithGoogle,
    completeGoogleProUnlock,
    cancelPendingGoogleOwner,
    signupAccount,
    sendEmailForgotPassword,
    resetPasswordWithMobileOtp,
  } = useAbms();

  const [mode, setMode] = useState<AuthMode>('login');
  const [channel, setChannel] = useState<LoginChannel>('mobile');
  const [mobileMethod, setMobileMethod] = useState<MobileMethod>('password');

  // Login fields
  const [mobileInput, setMobileInput] = useState('+92');
  const [emailInput, setEmailInput] = useState('');
  const [employeeCodeInput, setEmployeeCodeInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [sentOtpPreview, setSentOtpPreview] = useState<string | null>(null);
  const [rememberMe, setRememberMe] = useState(true);
  const [proGooglePassword, setProGooglePassword] = useState('');
  const [showProPassword, setShowProPassword] = useState(false);

  // Signup fields
  const [fullName, setFullName] = useState('');
  const [shopName, setShopName] = useState('');
  const [signupMobile, setSignupMobile] = useState('+92');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);

  // Forgot password fields
  const [forgotChannel, setForgotChannel] = useState<'mobile' | 'email'>('mobile');
  const [forgotMobile, setForgotMobile] = useState('+92');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [pasteMenuField, setPasteMenuField] = useState<PasteFieldKey | null>(null);

  const longPressTimerRef = useRef<number | null>(null);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);

  const mobileRef = useRef<HTMLInputElement | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);
  const employeeCodeRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const otpRef = useRef<HTMLInputElement | null>(null);
  const proPasswordRef = useRef<HTMLInputElement | null>(null);
  const fullNameRef = useRef<HTMLInputElement | null>(null);
  const shopNameRef = useRef<HTMLInputElement | null>(null);
  const signupMobileRef = useRef<HTMLInputElement | null>(null);
  const signupEmailRef = useRef<HTMLInputElement | null>(null);
  const signupPasswordRef = useRef<HTMLInputElement | null>(null);
  const forgotMobileRef = useRef<HTMLInputElement | null>(null);
  const forgotOtpRef = useRef<HTMLInputElement | null>(null);
  const forgotPasswordRef = useRef<HTMLInputElement | null>(null);
  const forgotEmailRef = useRef<HTMLInputElement | null>(null);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartPosRef.current = null;
  };

  useEffect(() => {
    if (!pasteMenuField) return;
    const closeOnPointerDown = () => setPasteMenuField(null);
    const closeOnKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPasteMenuField(null);
    };
    document.addEventListener('pointerdown', closeOnPointerDown);
    document.addEventListener('keydown', closeOnKeyDown);
    return () => {
      document.removeEventListener('pointerdown', closeOnPointerDown);
      document.removeEventListener('keydown', closeOnKeyDown);
    };
  }, [pasteMenuField]);

  useEffect(() => {
    return () => clearLongPressTimer();
  }, []);

  const cleanPastedText = (text: string, kind: PasteKind): string => {
    if (kind === 'mobile') {
      const normalized = normalizePakistanMobile(text);
      return normalized || text.trim();
    }
    if (kind === 'email') {
      return text.replace(/\s+/g, '').toLowerCase();
    }
    if (kind === 'otp') {
      return text.replace(/\D/g, '').slice(0, 4);
    }
    if (kind === 'password') {
      return text.replace(/[\r\n]+/g, '');
    }
    return text.trim();
  };

  const handleMobileInputChange = (raw: string, setter: (val: string) => void) => {
    setPasteMenuField(null);
    const digits = raw.replace(/\D/g, '');
    if (raw.includes('+92+92') || digits.length >= 12) {
      const normalized = normalizePakistanMobile(raw);
      if (normalized) {
        setter(normalized);
        return;
      }
    }
    setter(raw);
  };

  const handleNativePaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    setter: (val: string) => void,
    kind: PasteKind
  ) => {
    const raw = e.clipboardData?.getData('text');
    if (typeof raw !== 'string' || raw.length === 0) return;
    e.preventDefault();
    setter(cleanPastedText(raw, kind));
    setPasteMenuField(null);
    setErrorMsg(null);
  };

  const handleClipboardPaste = async (
    setter: (val: string) => void,
    kind: PasteKind,
    inputRef?: React.RefObject<HTMLInputElement | null>
  ) => {
    setPasteMenuField(null);
    setErrorMsg(null);
    if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
      try {
        const text = await navigator.clipboard.readText();
        if (text) {
          setter(cleanPastedText(text, kind));
          inputRef?.current?.focus();
          return;
        }
        setInfoMsg('Clipboard is empty. Copy text first, then long-press to paste.');
        inputRef?.current?.focus();
        return;
      } catch {
        // Fallback when browser/iframe blocks programmatic clipboard read
      }
    }
    inputRef?.current?.focus();
    setInfoMsg('Browser blocked clipboard access — focus the field and press Ctrl+V.');
  };

  const getLongPressHandlers = (fieldKey: PasteFieldKey) => ({
    onTouchStart: (e: React.TouchEvent<HTMLInputElement>) => {
      clearLongPressTimer();
      const touch = e.touches[0];
      touchStartPosRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
      longPressTimerRef.current = window.setTimeout(() => {
        setPasteMenuField(fieldKey);
        longPressTimerRef.current = null;
      }, 450);
    },
    onTouchMove: (e: React.TouchEvent<HTMLInputElement>) => {
      const start = touchStartPosRef.current;
      const touch = e.touches[0];
      if (!start || !touch) return;
      if (Math.abs(touch.clientX - start.x) > 10 || Math.abs(touch.clientY - start.y) > 10) {
        clearLongPressTimer();
      }
    },
    onTouchEnd: () => {
      clearLongPressTimer();
    },
    onTouchCancel: () => {
      clearLongPressTimer();
    },
    onContextMenu: (e: React.MouseEvent<HTMLInputElement>) => {
      e.preventDefault();
      clearLongPressTimer();
      setPasteMenuField(fieldKey);
    },
  });

  const renderPasteMenu = (
    fieldKey: PasteFieldKey,
    setter: (val: string) => void,
    kind: PasteKind,
    inputRef: React.RefObject<HTMLInputElement | null>
  ) => {
    if (pasteMenuField !== fieldKey) return null;
    return (
      <div
        role="menu"
        aria-label="Clipboard action"
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className="absolute -top-11 left-3 z-30 rounded-lg border border-[#C5A059] bg-[#13223C] p-1"
      >
        <button
          type="button"
          role="menuitem"
          onClick={() => void handleClipboardPaste(setter, kind, inputRef)}
          className="min-h-[34px] rounded-md bg-[#1B2E4E] px-4 text-xs font-semibold text-[#F8FAFC] hover:bg-[#C5A059] hover:text-[#070E1C] whitespace-nowrap"
        >
          Paste
        </button>
      </div>
    );
  };

  const handleSendOtp = async (targetMobile: string) => {
    setPasteMenuField(null);
    setErrorMsg(null);
    setInfoMsg(null);
    setSentOtpPreview(null);
    setBusy(true);
    try {
      const res = await requestMobileOtp(targetMobile);
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not generate OTP.');
        return;
      }
      setSentOtpPreview(res.otp || null);
      setInfoMsg(`4-Digit OTP sent to ${targetMobile}.`);
    } catch {
      setErrorMsg('Could not generate OTP. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasteMenuField(null);
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      if (channel === 'employee') {
        const res = await loginWithEmployeeCode(employeeCodeInput, rememberMe);
        if (!res.ok) setErrorMsg(res.error || 'Invalid employee access code.');
        return;
      }
      if (channel === 'email') {
        const res = await loginWithEmail(emailInput, passwordInput, rememberMe);
        if (!res.ok) setErrorMsg(res.error || 'Email login failed.');
        return;
      }

      if (mobileMethod === 'otp') {
        const res = await loginWithMobileOtp(mobileInput, otpInput, rememberMe);
        if (!res.ok) setErrorMsg(res.error || 'OTP login failed.');
      } else {
        const res = await loginWithMobilePassword(mobileInput, passwordInput, rememberMe);
        if (!res.ok) setErrorMsg(res.error || 'Mobile login failed.');
      }
    } catch {
      setErrorMsg('Login failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasteMenuField(null);
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await signupAccount({
        fullName,
        mobile: signupMobile,
        email: signupEmail,
        password: signupPassword,
        shopName,
        rememberMe,
      });
      if (!res.ok) setErrorMsg(res.error || 'Signup failed.');
    } catch {
      setErrorMsg('Signup failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasteMenuField(null);
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      if (forgotChannel === 'email') {
        const res = await sendEmailForgotPassword(forgotEmail);
        if (!res.ok) setErrorMsg(res.message);
        else setInfoMsg(res.message);
        return;
      }
      const res = await resetPasswordWithMobileOtp(forgotMobile, forgotOtp, forgotNewPassword);
      if (!res.ok) setErrorMsg(res.message);
      else {
        setInfoMsg(res.message);
        setTimeout(() => setMode('login'), 1200);
      }
    } catch {
      setErrorMsg('Password reset failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#08101F] text-[#CBD5E1]">
      <div className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-[464px] rounded-2xl border border-[#223557] bg-[#0F1B33] p-6 sm:p-8">
          {/* Header with Crisp Typographic Hierarchy */}
          <div className="flex flex-col items-center text-center border-b border-[#223557] pb-5">
            <AbmsLogo size={84} />
            <p className="mt-3 text-sm font-semibold text-[#D6B46C]">{APP_FULL_NAME}</p>
            <p className="mt-1 text-xs font-medium text-[#94A3B8]">{BUSINESS_INFO.companyName}</p>
          </div>

          {/* Top Mode Tabs */}
          <div className="mt-5 grid grid-cols-3 gap-1.5 rounded-xl bg-[#081122] p-1 border border-[#1E3050]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setPasteMenuField(null);
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`min-h-[42px] rounded-lg text-sm whitespace-nowrap shrink-0 ${
                mode === 'login'
                  ? 'abms-auth-seg-active'
                  : 'border border-transparent bg-transparent text-[#94A3B8] hover:bg-[#13223C] hover:text-[#E2E8F0] font-medium'
              }`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setPasteMenuField(null);
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`min-h-[42px] rounded-lg text-sm whitespace-nowrap shrink-0 ${
                mode === 'signup'
                  ? 'abms-auth-seg-active'
                  : 'border border-transparent bg-transparent text-[#94A3B8] hover:bg-[#13223C] hover:text-[#E2E8F0] font-medium'
              }`}
            >
              Sign Up
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('forgot');
                setPasteMenuField(null);
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`min-h-[42px] rounded-lg text-sm whitespace-nowrap shrink-0 ${
                mode === 'forgot'
                  ? 'abms-auth-seg-active'
                  : 'border border-transparent bg-transparent text-[#94A3B8] hover:bg-[#13223C] hover:text-[#E2E8F0] font-medium'
              }`}
            >
              Forgot
            </button>
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-lg border border-red-500/55 bg-[#1B1220] px-4 py-2.5 text-xs font-medium text-red-300">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="mt-4 rounded-lg border border-[#C5A059]/55 bg-[#11203B] px-4 py-2.5 text-xs font-medium text-[#E2E8F0]">
              {infoMsg}
              {sentOtpPreview && (
                <span className="ml-2 font-mono-num font-bold text-[#D6B46C] underline">
                  OTP: {sentOtpPreview}
                </span>
              )}
            </div>
          )}

          {pendingGoogleOwner ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setPasteMenuField(null);
                setErrorMsg(null);
                setBusy(true);
                const res = await completeGoogleProUnlock(proGooglePassword, rememberMe);
                setBusy(false);
                if (!res.ok) setErrorMsg(res.error || 'Pro password verification failed.');
              }}
              className="mt-5 space-y-4"
            >
              <div className="border-b border-[#223557] pb-3 space-y-1">
                <div className="text-xs font-semibold text-[#D6B46C]">
                  Authorized Owner Verified via Google
                </div>
                <div className="text-xs text-[#E2E8F0] font-mono-num">
                  {pendingGoogleOwner.email} · {pendingGoogleOwner.mobile}
                </div>
                <p className="text-xs text-[#94A3B8]">
                  Enter your Pro Owner password to unlock full ABMS Pro features.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#CBD5E1] mb-1.5">Pro Owner Password</label>
                <div className="relative">
                  {renderPasteMenu('proPassword', setProGooglePassword, 'password', proPasswordRef)}
                  <input
                    ref={proPasswordRef}
                    type={showProPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    spellCheck={false}
                    value={proGooglePassword}
                    onChange={(e) => {
                      setPasteMenuField(null);
                      setProGooglePassword(e.target.value);
                    }}
                    onPaste={(e) => handleNativePaste(e, setProGooglePassword, 'password')}
                    {...getLongPressHandlers('proPassword')}
                    placeholder="Enter Pro owner password"
                    required
                    className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] pl-3.5 pr-10 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#C5A059] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowProPassword((v) => !v)}
                    aria-label={showProPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#94A3B8] hover:text-[#E2E8F0]"
                  >
                    {showProPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setProGooglePassword('');
                    setPasteMenuField(null);
                    setErrorMsg(null);
                    void cancelPendingGoogleOwner();
                  }}
                  className="min-h-[46px] rounded-xl px-4 text-xs whitespace-nowrap shrink-0 abms-auth-utility"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 min-h-[46px] flex items-center justify-center gap-2 rounded-xl text-sm whitespace-nowrap abms-auth-cta disabled:opacity-60"
                >
                  <Lock className="h-4 w-4" />
                  {busy ? 'Unlocking...' : 'Unlock Pro Version'}
                </button>
              </div>
            </form>
          ) : mode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
              {/* Mobile vs Email vs Employee Code selector */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setChannel('mobile');
                    setPasteMenuField(null);
                    setErrorMsg(null);
                  }}
                  className={`min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl text-xs sm:text-sm whitespace-nowrap shrink-0 ${
                    channel === 'mobile' ? 'abms-auth-seg-active' : 'abms-auth-seg-idle'
                  }`}
                >
                  <Phone className="h-3.5 w-3.5 text-[#D6B46C]" />
                  Mobile (+92)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChannel('email');
                    setPasteMenuField(null);
                    setErrorMsg(null);
                  }}
                  className={`min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl text-xs sm:text-sm whitespace-nowrap shrink-0 ${
                    channel === 'email' ? 'abms-auth-seg-active' : 'abms-auth-seg-idle'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5 text-[#D6B46C]" />
                  Email
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChannel('employee');
                    setPasteMenuField(null);
                    setErrorMsg(null);
                  }}
                  className={`min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl text-xs sm:text-sm whitespace-nowrap shrink-0 ${
                    channel === 'employee' ? 'abms-auth-seg-active' : 'abms-auth-seg-idle'
                  }`}
                >
                  <Users className="h-3.5 w-3.5 text-[#D6B46C]" />
                  Staff Code
                </button>
              </div>

              {channel === 'employee' ? (
                <div>
                  <label className="block text-xs font-semibold text-[#CBD5E1] mb-1.5">
                    Owner-Issued Employee Access Code
                  </label>
                  <div className="relative">
                    {renderPasteMenu('employeeCode', setEmployeeCodeInput, 'text', employeeCodeRef)}
                    <input
                      ref={employeeCodeRef}
                      type="text"
                      spellCheck={false}
                      value={employeeCodeInput}
                      onChange={(e) => {
                        setPasteMenuField(null);
                        setEmployeeCodeInput(e.target.value.toUpperCase());
                      }}
                      onPaste={(e) => handleNativePaste(e, setEmployeeCodeInput, 'text')}
                      {...getLongPressHandlers('employeeCode')}
                      placeholder="e.g. NA-EMP-4829"
                      required
                      className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] px-3.5 text-sm font-mono-num uppercase text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#C5A059] focus:outline-none"
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#94A3B8]">
                    Accesses only the inventory and modules enabled by your shop owner.
                  </p>
                </div>
              ) : channel === 'mobile' ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#CBD5E1] mb-1.5">
                      Mobile Number (+92)
                    </label>
                    <div className="relative">
                      {renderPasteMenu('mobile', setMobileInput, 'mobile', mobileRef)}
                      <input
                        ref={mobileRef}
                        type="tel"
                        autoComplete="tel"
                        spellCheck={false}
                        value={mobileInput}
                        onChange={(e) => handleMobileInputChange(e.target.value, setMobileInput)}
                        onPaste={(e) => handleNativePaste(e, setMobileInput, 'mobile')}
                        {...getLongPressHandlers('mobile')}
                        placeholder="+923320001602"
                        required
                        className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] px-3.5 text-sm text-[#F8FAFC] placeholder:text-[#64748B] font-mono-num focus:border-[#C5A059] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMethod('password');
                        setPasteMenuField(null);
                        setErrorMsg(null);
                        setInfoMsg(null);
                        setSentOtpPreview(null);
                      }}
                      className={`min-h-[40px] rounded-lg text-xs whitespace-nowrap shrink-0 ${
                        mobileMethod === 'password' ? 'abms-auth-seg-active' : 'abms-auth-seg-idle'
                      }`}
                    >
                      Password Login
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMethod('otp');
                        setPasteMenuField(null);
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className={`min-h-[40px] rounded-lg text-xs whitespace-nowrap shrink-0 ${
                        mobileMethod === 'otp' ? 'abms-auth-seg-active' : 'abms-auth-seg-idle'
                      }`}
                    >
                      4-Digit OTP Login
                    </button>
                  </div>

                  {mobileMethod === 'password' ? (
                    <div>
                      <label className="block text-xs font-semibold text-[#CBD5E1] mb-1.5">Password</label>
                      <div className="relative">
                        {renderPasteMenu('password', setPasswordInput, 'password', passwordRef)}
                        <input
                          ref={passwordRef}
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          spellCheck={false}
                          value={passwordInput}
                          onChange={(e) => {
                            setPasteMenuField(null);
                            setPasswordInput(e.target.value);
                          }}
                          onPaste={(e) => handleNativePaste(e, setPasswordInput, 'password')}
                          {...getLongPressHandlers('password')}
                          placeholder="Enter password"
                          required
                          className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] pl-3.5 pr-10 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#C5A059] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#94A3B8] hover:text-[#E2E8F0]"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <div className="relative flex-1 min-w-0">
                          {renderPasteMenu('otp', setOtpInput, 'otp', otpRef)}
                          <input
                            ref={otpRef}
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            value={otpInput}
                            onChange={(e) => {
                              setPasteMenuField(null);
                              setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                            }}
                            onPaste={(e) => handleNativePaste(e, setOtpInput, 'otp')}
                            {...getLongPressHandlers('otp')}
                            placeholder="4-digit OTP"
                            required
                            className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] px-3.5 text-center text-base tracking-[0.35em] font-mono-num text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#C5A059] focus:outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleSendOtp(mobileInput)}
                          disabled={busy}
                          className="shrink-0 min-h-[44px] rounded-xl px-4 text-xs abms-auth-utility whitespace-nowrap disabled:opacity-60"
                        >
                          {busy ? 'Sending...' : 'Send OTP'}
                        </button>
                      </div>
                      {sentOtpPreview && (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-[#263B5E] bg-[#091224] px-3 py-2 text-xs text-[#E2E8F0]">
                          <span>
                            Your 4-Digit OTP:{' '}
                            <strong className="font-mono-num text-sm tracking-widest text-[#D6B46C]">{sentOtpPreview}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => setOtpInput(sentOtpPreview)}
                            className="rounded-md px-2.5 py-1 text-[11px] whitespace-nowrap abms-auth-utility"
                          >
                            Fill OTP
                          </button>
                        </div>
                      )}
                      {errorMsg && (
                        <div className="rounded-lg border border-red-500/55 bg-[#1B1220] px-3 py-2 text-xs font-medium text-red-300 flex items-center justify-between gap-2">
                          <span>{errorMsg}</span>
                          {errorMsg.includes('Sign Up') && (
                            <button
                              type="button"
                              onClick={() => {
                                setSignupMobile(mobileInput);
                                setMode('signup');
                                setErrorMsg(null);
                              }}
                              className="shrink-0 rounded-md px-2.5 py-1 text-[11px] whitespace-nowrap abms-auth-utility"
                            >
                              Sign Up
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#CBD5E1] mb-1.5">
                      Email Address
                    </label>
                    <div className="relative">
                      {renderPasteMenu('email', setEmailInput, 'email', emailRef)}
                      <input
                        ref={emailRef}
                        type="email"
                        autoComplete="email"
                        spellCheck={false}
                        value={emailInput}
                        onChange={(e) => {
                          setPasteMenuField(null);
                          setEmailInput(e.target.value);
                        }}
                        onPaste={(e) => handleNativePaste(e, setEmailInput, 'email')}
                        {...getLongPressHandlers('email')}
                        placeholder="ahmer.iqbal.khan@gmail.com"
                        required
                        className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] px-3.5 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#C5A059] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#CBD5E1] mb-1.5">Password</label>
                    <div className="relative">
                      {renderPasteMenu('password', setPasswordInput, 'password', passwordRef)}
                      <input
                        ref={passwordRef}
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        spellCheck={false}
                        value={passwordInput}
                        onChange={(e) => {
                          setPasteMenuField(null);
                          setPasswordInput(e.target.value);
                        }}
                        onPaste={(e) => handleNativePaste(e, setPasswordInput, 'password')}
                        {...getLongPressHandlers('password')}
                        placeholder="Enter password"
                        required
                        className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] pl-3.5 pr-10 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#C5A059] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#94A3B8] hover:text-[#E2E8F0]"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </>
              )}

              <label className="flex items-center gap-2.5 cursor-pointer text-xs font-medium text-[#CBD5E1]">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 accent-[#C5A059]"
                />
                Remember Me on this device
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl text-sm whitespace-nowrap abms-auth-cta disabled:opacity-60"
              >
                <Lock className="h-4 w-4" />
                {busy ? 'Verifying...' : 'Unlock & Login to ABMS'}
              </button>

              <p className="text-center text-xs text-[#94A3B8]">
                Pro access licensed exclusively to authorized owner · End-to-end encrypted
              </p>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[#223557]" />
                <span className="mx-3 text-xs font-medium text-[#94A3B8]">or continue with Google</span>
                <div className="flex-grow border-t border-[#223557]" />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setPasteMenuField(null);
                  setErrorMsg(null);
                  setBusy(true);
                  const res = await loginWithGoogle(rememberMe);
                  setBusy(false);
                  if (!res.ok) setErrorMsg(res.error || 'Google Sign-In failed.');
                }}
                className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl text-sm whitespace-nowrap abms-auth-utility"
              >
                <ShieldCheck className="h-4 w-4 text-[#D6B46C]" />
                Continue with Google Account
              </button>
            </form>
          )}

          {!pendingGoogleOwner && mode === 'signup' && (
            <form onSubmit={handleSignupSubmit} className="mt-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#CBD5E1] mb-1.5">Full Name *</label>
                <div className="relative">
                  {renderPasteMenu('fullName', setFullName, 'text', fullNameRef)}
                  <input
                    ref={fullNameRef}
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => {
                      setPasteMenuField(null);
                      setFullName(e.target.value);
                    }}
                    onPaste={(e) => handleNativePaste(e, setFullName, 'text')}
                    {...getLongPressHandlers('fullName')}
                    placeholder="Enter full name"
                    required
                    className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] px-3.5 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#C5A059] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#CBD5E1] mb-1.5">Shop / Business Name *</label>
                <div className="relative">
                  {renderPasteMenu('shopName', setShopName, 'text', shopNameRef)}
                  <input
                    ref={shopNameRef}
                    type="text"
                    autoComplete="organization"
                    value={shopName}
                    onChange={(e) => {
                      setPasteMenuField(null);
                      setShopName(e.target.value);
                    }}
                    onPaste={(e) => handleNativePaste(e, setShopName, 'text')}
                    {...getLongPressHandlers('shopName')}
                    placeholder="e.g. Al-Madina Gems"
                    required
                    className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] px-3.5 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#C5A059] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#CBD5E1] mb-1.5">Mobile Number (+92) *</label>
                <div className="relative">
                  {renderPasteMenu('signupMobile', setSignupMobile, 'mobile', signupMobileRef)}
                  <input
                    ref={signupMobileRef}
                    type="tel"
                    autoComplete="tel"
                    value={signupMobile}
                    onChange={(e) => handleMobileInputChange(e.target.value, setSignupMobile)}
                    onPaste={(e) => handleNativePaste(e, setSignupMobile, 'mobile')}
                    {...getLongPressHandlers('signupMobile')}
                    placeholder="+923001234567"
                    required
                    className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] px-3.5 text-sm font-mono-num text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#C5A059] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#CBD5E1] mb-1.5">Email Address *</label>
                <div className="relative">
                  {renderPasteMenu('signupEmail', setSignupEmail, 'email', signupEmailRef)}
                  <input
                    ref={signupEmailRef}
                    type="email"
                    autoComplete="email"
                    value={signupEmail}
                    onChange={(e) => {
                      setPasteMenuField(null);
                      setSignupEmail(e.target.value);
                    }}
                    onPaste={(e) => handleNativePaste(e, setSignupEmail, 'email')}
                    {...getLongPressHandlers('signupEmail')}
                    placeholder="shop@example.com"
                    required
                    className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] px-3.5 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#C5A059] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#CBD5E1] mb-1.5">Password *</label>
                <div className="relative">
                  {renderPasteMenu('signupPassword', setSignupPassword, 'password', signupPasswordRef)}
                  <input
                    ref={signupPasswordRef}
                    type={showSignupPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={signupPassword}
                    onChange={(e) => {
                      setPasteMenuField(null);
                      setSignupPassword(e.target.value);
                    }}
                    onPaste={(e) => handleNativePaste(e, setSignupPassword, 'password')}
                    {...getLongPressHandlers('signupPassword')}
                    placeholder="Create password (min 4 chars)"
                    required
                    className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] pl-3.5 pr-10 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#C5A059] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignupPassword((v) => !v)}
                    aria-label={showSignupPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#94A3B8] hover:text-[#E2E8F0]"
                  >
                    {showSignupPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <p className="text-xs text-[#94A3B8]">
                Includes 7-day trial · Mobile and email access the same isolated shop account
              </p>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl text-sm whitespace-nowrap abms-auth-cta disabled:opacity-60"
              >
                <UserPlus className="h-4 w-4" />
                {busy ? 'Creating Account...' : 'Create Shop Account'}
              </button>
            </form>
          )}

          {!pendingGoogleOwner && mode === 'forgot' && (
            <form onSubmit={handleForgotSubmit} className="mt-5 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setForgotChannel('mobile');
                    setPasteMenuField(null);
                  }}
                  className={`min-h-[42px] rounded-lg text-xs whitespace-nowrap shrink-0 ${
                    forgotChannel === 'mobile' ? 'abms-auth-seg-active' : 'abms-auth-seg-idle'
                  }`}
                >
                  Reset via Mobile OTP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForgotChannel('email');
                    setPasteMenuField(null);
                  }}
                  className={`min-h-[42px] rounded-lg text-xs whitespace-nowrap shrink-0 ${
                    forgotChannel === 'email' ? 'abms-auth-seg-active' : 'abms-auth-seg-idle'
                  }`}
                >
                  Reset via Email Link
                </button>
              </div>

              {forgotChannel === 'mobile' ? (
                <>
                  <div className="flex gap-2">
                    <div className="relative flex-1 min-w-0">
                      {renderPasteMenu('forgotMobile', setForgotMobile, 'mobile', forgotMobileRef)}
                      <input
                        ref={forgotMobileRef}
                        type="tel"
                        autoComplete="tel"
                        value={forgotMobile}
                        onChange={(e) => handleMobileInputChange(e.target.value, setForgotMobile)}
                        onPaste={(e) => handleNativePaste(e, setForgotMobile, 'mobile')}
                        {...getLongPressHandlers('forgotMobile')}
                        placeholder="+923..."
                        required
                        className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] px-3 text-sm font-mono-num text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#C5A059] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSendOtp(forgotMobile)}
                      className="shrink-0 min-h-[44px] rounded-xl px-4 text-xs abms-auth-utility whitespace-nowrap disabled:opacity-60"
                    >
                      {busy ? 'Sending...' : 'Send OTP'}
                    </button>
                  </div>
                  {sentOtpPreview && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-[#263B5E] bg-[#091224] px-3 py-2 text-xs text-[#E2E8F0]">
                      <span>
                        Your 4-Digit OTP:{' '}
                        <strong className="font-mono-num text-sm tracking-widest text-[#D6B46C]">{sentOtpPreview}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setForgotOtp(sentOtpPreview)}
                        className="rounded-md px-2.5 py-1 text-[11px] whitespace-nowrap abms-auth-utility"
                      >
                        Fill OTP
                      </button>
                    </div>
                  )}
                  <div className="relative">
                    {renderPasteMenu('forgotOtp', setForgotOtp, 'otp', forgotOtpRef)}
                    <input
                      ref={forgotOtpRef}
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={forgotOtp}
                      onChange={(e) => {
                        setPasteMenuField(null);
                        setForgotOtp(e.target.value.replace(/\D/g, '').slice(0, 4));
                      }}
                      onPaste={(e) => handleNativePaste(e, setForgotOtp, 'otp')}
                      {...getLongPressHandlers('forgotOtp')}
                      placeholder="Enter 4-digit OTP"
                      required
                      className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] px-3 text-sm font-mono-num text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#C5A059] focus:outline-none"
                    />
                  </div>
                  <div className="relative">
                    {renderPasteMenu('forgotPassword', setForgotNewPassword, 'password', forgotPasswordRef)}
                    <input
                      ref={forgotPasswordRef}
                      type={showForgotPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={forgotNewPassword}
                      onChange={(e) => {
                        setPasteMenuField(null);
                        setForgotNewPassword(e.target.value);
                      }}
                      onPaste={(e) => handleNativePaste(e, setForgotNewPassword, 'password')}
                      {...getLongPressHandlers('forgotPassword')}
                      placeholder="Enter New Password"
                      required
                      className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] pl-3 pr-10 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#C5A059] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowForgotPassword((v) => !v)}
                      aria-label={showForgotPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#94A3B8] hover:text-[#E2E8F0]"
                    >
                      {showForgotPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </>
              ) : (
                <div className="relative">
                  {renderPasteMenu('forgotEmail', setForgotEmail, 'email', forgotEmailRef)}
                  <input
                    ref={forgotEmailRef}
                    type="email"
                    autoComplete="email"
                    value={forgotEmail}
                    onChange={(e) => {
                      setPasteMenuField(null);
                      setForgotEmail(e.target.value);
                    }}
                    onPaste={(e) => handleNativePaste(e, setForgotEmail, 'email')}
                    {...getLongPressHandlers('forgotEmail')}
                    placeholder="Enter registered Email"
                    required
                    className="abms-auth-input w-full min-h-[44px] rounded-xl border border-[#263B5E] bg-[#091224] px-3 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#C5A059] focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl text-sm whitespace-nowrap abms-auth-cta disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                {forgotChannel === 'email' ? 'Send Password Reset Link' : 'Verify OTP & Reset Password'}
              </button>
            </form>
          )}
        </div>
      </div>
      <DeveloperFooter />
    </div>
  );
};
