import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, Delete, KeyRound, Lock, ShieldCheck, Store } from 'lucide-react';
import type { AppSettings } from '../types/ledger';
import { DEFAULT_SECURITY_QUESTIONS } from '../types/ledger';
import { saveAppSettings } from '../db/ledgerDb';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateProps {
  settings: AppSettings | null;
  onUnlocked: (updatedSettings: AppSettings) => Promise<void>;
}

export const AuthGate: React.FC<AuthGateProps> = ({ settings, onUnlocked }) => {
  const isFirstTime = !settings;

  // Onboarding state
  const [step, setStep] = useState<'info' | 'pin' | 'questions'>('info');
  const [tradeName, setTradeName] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [q1, setQ1] = useState('');
  const [q2, setQ2] = useState('');
  const [q3, setQ3] = useState('');

  // Login / Unlock state
  const [loginPin, setLoginPin] = useState('');
  const [shakeError, setShakeError] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  // Forgot PIN recovery flow
  const [forgotMode, setForgotMode] = useState<'none' | 'questions' | 'new_pin'>('none');
  const [recA1, setRecA1] = useState('');
  const [recA2, setRecA2] = useState('');
  const [recA3, setRecA3] = useState('');
  const [newPin, setNewPin] = useState('');

  // Auto-check 4-digit login PIN
  useEffect(() => {
    if (!isFirstTime && forgotMode === 'none' && loginPin.length === 4 && settings) {
      if (loginPin === settings.pinCode) {
        setUnlocking(true);
        setErrorText(null);
        const t = setTimeout(() => {
          onUnlocked(settings);
        }, 650);
        return () => clearTimeout(t);
      } else {
        setShakeError(true);
        setErrorText('الرقم السري غير صحيح، حاول مرة أخرى');
        const t = setTimeout(() => {
          setShakeError(false);
          setLoginPin('');
        }, 550);
        return () => clearTimeout(t);
      }
    }
  }, [loginPin, isFirstTime, forgotMode, settings, onUnlocked]);

  // Support physical keyboard digits for login
  useEffect(() => {
    if (isFirstTime || forgotMode !== 'none' || unlocking) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        setLoginPin((prev) => (prev.length < 4 ? prev + e.key : prev));
        setErrorText(null);
      } else if (e.key === 'Backspace') {
        setLoginPin((prev) => prev.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFirstTime, forgotMode, unlocking]);

  const handleTapDigit = (digit: string, target: 'onboarding' | 'login' | 'reset') => {
    setErrorText(null);
    if (target === 'onboarding') {
      setPinInput((p) => (p.length < 4 ? p + digit : p));
    } else if (target === 'login') {
      setLoginPin((p) => (p.length < 4 ? p + digit : p));
    } else {
      setNewPin((p) => (p.length < 4 ? p + digit : p));
    }
  };

  const handleBackspace = (target: 'onboarding' | 'login' | 'reset') => {
    if (target === 'onboarding') setPinInput((p) => p.slice(0, -1));
    else if (target === 'login') setLoginPin((p) => p.slice(0, -1));
    else setNewPin((p) => p.slice(0, -1));
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!q1.trim() || !q2.trim() || !q3.trim()) {
      setErrorText('يرجى الإجابة على الأسئلة الثلاثة الإجبارية لاسترجاع الحساب مستقبلاً.');
      return;
    }
    setUnlocking(true);
    const nowIso = new Date().toISOString();
    const newSettings: AppSettings = {
      id: 'app_settings',
      tradeName: tradeName.trim() || 'تجارة Cash Dash',
      pinCode: pinInput,
      securityQuestions: [
        { question: DEFAULT_SECURITY_QUESTIONS[0], answer: q1.trim() },
        { question: DEFAULT_SECURITY_QUESTIONS[1], answer: q2.trim() },
        { question: DEFAULT_SECURITY_QUESTIONS[2], answer: q3.trim() },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await saveAppSettings(newSettings);
    setTimeout(() => {
      onUnlocked(newSettings);
    }, 650);
  };

  const handleVerifySecurityQuestions = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const saved = settings.securityQuestions;
    const norm = (s: string) => s.trim().toLowerCase();
    const ok =
      saved.length === 3 &&
      norm(recA1) === norm(saved[0].answer) &&
      norm(recA2) === norm(saved[1].answer) &&
      norm(recA3) === norm(saved[2].answer);

    if (ok) {
      setErrorText(null);
      setNewPin('');
      setForgotMode('new_pin');
    } else {
      setErrorText('الإجابات غير مطابقة لما سجلته أول مرة.');
    }
  };

  const handleSaveNewPin = async () => {
    if (!settings || newPin.length !== 4) return;
    setUnlocking(true);
    const updated: AppSettings = {
      ...settings,
      pinCode: newPin,
      updatedAt: new Date().toISOString(),
    };
    await saveAppSettings(updated);
    setTimeout(() => {
      onUnlocked(updated);
    }, 600);
  };

  const renderPinDots = (value: string) => (
    <motion.div
      animate={shakeError ? { x: [0, -10, 10, -8, 8, 0] } : { x: 0 }}
      transition={{ duration: 0.4 }}
      className="flex items-center justify-center gap-4 py-2"
    >
      {[0, 1, 2, 3].map((idx) => {
        const filled = idx < value.length;
        return (
          <motion.div
            key={idx}
            animate={{ scale: filled ? 1.15 : 1 }}
            transition={{ type: 'spring', stiffness: 450, damping: 22 }}
            className={`h-5 w-5 rounded-full border-2 transition-colors ${
              filled
                ? 'border-[#4ADE80] bg-[#4ADE80] shadow-[0_0_14px_rgba(74,222,128,0.75)]'
                : 'border-[#4ADE80]/35 bg-white/5'
            }`}
          />
        );
      })}
    </motion.div>
  );

  const renderKeypad = (target: 'onboarding' | 'login' | 'reset') => {
    const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
    return (
      <div className="grid grid-cols-3 gap-3 max-w-[280px] mx-auto" dir="ltr">
        {digits.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => handleTapDigit(d, target)}
            className="glass-key h-14 rounded-2xl font-num text-xl font-extrabold text-[#ECFDF5] hover:border-[#4ADE80]/60 flex items-center justify-center"
          >
            {d}
          </button>
        ))}
        <div />
        <button
          type="button"
          onClick={() => handleTapDigit('0', target)}
          className="glass-key h-14 rounded-2xl font-num text-xl font-extrabold text-[#ECFDF5] hover:border-[#4ADE80]/60 flex items-center justify-center"
        >
          0
        </button>
        <button
          type="button"
          onClick={() => handleBackspace(target)}
          className="glass-key h-14 rounded-2xl text-[#86EFAC] hover:border-[#4ADE80]/60 flex items-center justify-center"
          aria-label="مسح"
        >
          <Delete className="h-5 w-5" />
        </button>
      </div>
    );
  };

  return (
    <div className="min-h-[100dvh] relative overflow-x-hidden bg-[#050D09] text-[#ECFDF5] flex items-center justify-center p-4 pt-safe pb-safe">
      {/* Ambient Emerald Glass Glow */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-24 right-1/4 h-80 w-80 rounded-full bg-[#22C55E]/20 blur-[110px]" />
        <div className="absolute bottom-0 left-1/4 h-72 w-72 rounded-full bg-[#10B981]/15 blur-[100px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-md space-y-3"
      >
        {/* Brand Header: Cash Dash Emblem */}
        <div className="flex flex-col items-center text-center gap-2">
          <motion.div
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 20 }}
          >
            <img
              src="./cash-dash-icon.png"
              alt="Cash Dash"
              referrerPolicy="no-referrer"
              className="h-20 w-20 sm:h-24 sm:w-24 rounded-3xl object-cover border border-[#4ADE80]/35 shadow-[0_12px_32px_rgba(34,197,94,0.3)]"
            />
          </motion.div>
          <span dir="ltr" className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#4ADE80] leading-tight">
            Cash Dash
          </span>
          {settings?.tradeName && (
            <span className="text-xs font-bold text-[#A7F3D0]/80">
              {settings.tradeName}
            </span>
          )}
        </div>

        {/* Open Frameless PIN Entry on Screen; Glass Card only for Multi-Field Setup/Recovery */}
        <div
          className={
            !isFirstTime && forgotMode === 'none' && !unlocking
              ? 'w-full py-2'
              : 'glass-panel rounded-3xl p-5 sm:p-6 shadow-2xl'
          }
        >
          <AnimatePresence mode="wait">
            {unlocking ? (
              <motion.div
                key="unlocking"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                className="py-10 flex flex-col items-center gap-4 text-center"
              >
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
                  className="h-14 w-14 rounded-full border-4 border-[#4ADE80]/25 border-t-[#4ADE80]"
                />
                <div className="space-y-1">
                  <p className="text-base font-extrabold text-[#4ADE80]">جاري فتح Cash Dash...</p>
                  <p className="text-xs text-[#A7F3D0]/80">تحميل بيانات حسابك السحابي</p>
                </div>
              </motion.div>
            ) : isFirstTime ? (
              <motion.div
                key={`onboard-${step}`}
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.22 }}
                className="space-y-4"
              >
                {step === 'info' && (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 text-[#4ADE80]">
                      <Store className="h-5 w-5" />
                      <h2 className="text-base font-extrabold">أهلاً بك — إعداد حسابك لأول مرة</h2>
                    </div>
                    <p className="text-xs text-[#A7F3D0]/85 leading-relaxed">
                      اكتب اسمك أو اسم تجارتك ليظهر على الفواتير وحسابك السحابي المحفوظ.
                    </p>
                    <div>
                      <label className="block text-xs font-bold mb-1.5 text-[#D1FAE5]">
                        اسم التجارة أو التاجر *
                      </label>
                      <input
                        type="text"
                        value={tradeName}
                        onChange={(e) => setTradeName(e.target.value)}
                        placeholder="مثال: تجارة البركة — الحاج أحمد"
                        className="w-full min-h-[48px] rounded-2xl border border-emerald-400/30 bg-black/40 px-4 text-sm font-bold text-[#ECFDF5] placeholder:text-emerald-100/40 focus:border-[#4ADE80] outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={!tradeName.trim()}
                      onClick={() => setStep('pin')}
                      className="emerald-key w-full min-h-[48px] rounded-2xl text-sm font-extrabold disabled:opacity-40"
                    >
                      التالي: تعيين رقم سري (4 أرقام)
                    </button>
                  </div>
                )}

                {step === 'pin' && (
                  <div className="space-y-4 text-center">
                    <div className="flex items-center justify-center gap-2 text-[#4ADE80]">
                      <Lock className="h-5 w-5" />
                      <h2 className="text-base font-extrabold">اختر باسوورد من 4 أرقام</h2>
                    </div>
                    {renderPinDots(pinInput)}
                    {renderKeypad('onboarding')}
                    <div className="flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setStep('info')}
                        className="glass-key min-h-[46px] rounded-2xl px-4 text-xs font-bold text-[#A7F3D0]"
                      >
                        رجوع
                      </button>
                      <button
                        type="button"
                        disabled={pinInput.length !== 4}
                        onClick={() => setStep('questions')}
                        className="emerald-key flex-1 min-h-[46px] rounded-2xl text-sm font-extrabold disabled:opacity-40"
                      >
                        التالي: 3 أسئلة أمان
                      </button>
                    </div>
                  </div>
                )}

                {step === 'questions' && (
                  <form onSubmit={handleCompleteOnboarding} className="space-y-3.5">
                    <div className="flex items-center gap-2 text-[#4ADE80]">
                      <ShieldCheck className="h-5 w-5 shrink-0" />
                      <h2 className="text-sm font-extrabold">
                        3 أسئلة إجبارية (تُستخدم لو نسيت الباسوورد)
                      </h2>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#D1FAE5] mb-1">
                        ١. {DEFAULT_SECURITY_QUESTIONS[0]}
                      </label>
                      <input
                        required
                        type="text"
                        value={q1}
                        onChange={(e) => setQ1(e.target.value)}
                        placeholder="إجابتك..."
                        className="w-full min-h-[42px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 text-sm text-[#ECFDF5] outline-none focus:border-[#4ADE80]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#D1FAE5] mb-1">
                        ٢. {DEFAULT_SECURITY_QUESTIONS[1]}
                      </label>
                      <input
                        required
                        type="text"
                        value={q2}
                        onChange={(e) => setQ2(e.target.value)}
                        placeholder="إجابتك..."
                        className="w-full min-h-[42px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 text-sm text-[#ECFDF5] outline-none focus:border-[#4ADE80]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#D1FAE5] mb-1">
                        ٣. {DEFAULT_SECURITY_QUESTIONS[2]}
                      </label>
                      <input
                        required
                        type="text"
                        value={q3}
                        onChange={(e) => setQ3(e.target.value)}
                        placeholder="إجابتك..."
                        className="w-full min-h-[42px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 text-sm text-[#ECFDF5] outline-none focus:border-[#4ADE80]"
                      />
                    </div>

                    {errorText && (
                      <p className="text-xs font-bold text-red-400">{errorText}</p>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setStep('pin')}
                        className="glass-key min-h-[46px] rounded-2xl px-4 text-xs font-bold text-[#A7F3D0]"
                      >
                        رجوع
                      </button>
                      <button
                        type="submit"
                        className="emerald-key flex-1 min-h-[46px] rounded-2xl text-sm font-extrabold flex items-center justify-center gap-1.5"
                      >
                        <Check className="h-4 w-4" />
                        <span>حفظ وبدء العمل</span>
                      </button>
                    </div>
                  </form>
                )}
              </motion.div>
            ) : forgotMode === 'questions' ? (
              <motion.form
                key="forgot-questions"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                onSubmit={handleVerifySecurityQuestions}
                className="space-y-3.5"
              >
                <div className="flex items-center gap-2 text-[#4ADE80]">
                  <KeyRound className="h-5 w-5" />
                  <h2 className="text-base font-extrabold">استرجاع الباسوورد</h2>
                </div>
                <p className="text-xs text-[#A7F3D0]/80">
                  أجب عن الأسئلة الثلاثة كما سجلتها لإنشاء باسوورد جديد:
                </p>

                {settings.securityQuestions.map((sq, idx) => (
                  <div key={sq.question}>
                    <label className="block text-xs font-bold text-[#D1FAE5] mb-1">
                      {idx + 1}. {sq.question}
                    </label>
                    <input
                      required
                      type="text"
                      value={idx === 0 ? recA1 : idx === 1 ? recA2 : recA3}
                      onChange={(e) => {
                        if (idx === 0) setRecA1(e.target.value);
                        else if (idx === 1) setRecA2(e.target.value);
                        else setRecA3(e.target.value);
                      }}
                      className="w-full min-h-[42px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 text-sm text-[#ECFDF5] outline-none focus:border-[#4ADE80]"
                    />
                  </div>
                ))}

                {errorText && <p className="text-xs font-bold text-red-400">{errorText}</p>}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setForgotMode('none');
                      setErrorText(null);
                    }}
                    className="glass-key min-h-[44px] rounded-2xl px-4 text-xs font-bold"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="emerald-key flex-1 min-h-[44px] rounded-2xl text-sm font-extrabold"
                  >
                    تحقق من الإجابات
                  </button>
                </div>
              </motion.form>
            ) : forgotMode === 'new_pin' ? (
              <motion.div
                key="forgot-new-pin"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-4 text-center"
              >
                <h2 className="text-base font-extrabold text-[#4ADE80]">إنشاء باسوورد جديد (4 أرقام)</h2>
                {renderPinDots(newPin)}
                {renderKeypad('reset')}
                <button
                  type="button"
                  disabled={newPin.length !== 4}
                  onClick={handleSaveNewPin}
                  className="emerald-key w-full min-h-[46px] rounded-2xl text-sm font-extrabold disabled:opacity-40"
                >
                  حفظ الباسوورد الجديد والدخول
                </button>
              </motion.div>
            ) : (
              <motion.div
                key="login-pin"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="space-y-4 text-center"
              >
                <div>
                  <h2 className="text-base font-extrabold text-[#ECFDF5]">أدخل الباسوورد للدخول</h2>
                  <p className="text-xs text-[#86EFAC]/75 mt-0.5">4 أرقام</p>
                </div>

                {renderPinDots(loginPin)}

                {errorText && (
                  <p className="text-xs font-bold text-red-400">{errorText}</p>
                )}

                {renderKeypad('login')}

                <button
                  type="button"
                  onClick={() => {
                    setErrorText(null);
                    setRecA1('');
                    setRecA2('');
                    setRecA3('');
                    setForgotMode('questions');
                  }}
                  className="text-xs font-bold text-[#86EFAC] hover:text-[#4ADE80] underline pt-1"
                >
                  نسيت الباسوورد؟
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Single Install Button — ONLY on the Lock/Home Entry Screen */}
        <PWAInstallButton />
      </motion.div>
    </div>
  );
};
