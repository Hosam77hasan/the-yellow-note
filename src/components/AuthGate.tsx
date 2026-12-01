import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, CloudDownload, Delete, KeyRound, Lock, Share2, ShieldCheck, Store } from 'lucide-react';
import type { AppSettings } from '../types/ledger';
import { DEFAULT_SECURITY_QUESTIONS } from '../types/ledger';
import { saveAppSettings } from '../db/ledgerDb';
import { PWAInstallButton } from './PWAInstallButton';
import { shareCashDashApp, tryEnterFullscreen } from '../utils/fullscreen';
import { RecoverAccountModal } from './RecoverAccountModal';

interface AuthGateProps {
  settings: AppSettings | null;
  onUnlocked: (updatedSettings: AppSettings) => Promise<void>;
  onAccountRecovered?: () => Promise<void>;
}

export const AuthGate: React.FC<AuthGateProps> = ({ settings, onUnlocked, onAccountRecovered }) => {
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
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [showRecoverModal, setShowRecoverModal] = useState(false);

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
    tryEnterFullscreen();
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
      workStarted: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await saveAppSettings(newSettings, { isFirstOnboarding: true });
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
      className="flex items-center justify-center gap-3.5 py-1.5"
    >
      {[0, 1, 2, 3].map((idx) => {
        const filled = idx < value.length;
        return (
          <motion.div
            key={idx}
            animate={{ scale: filled ? 1.12 : 1 }}
            transition={{ type: 'spring', stiffness: 450, damping: 22 }}
            className={`h-4 w-4 rounded-full border-2 transition-colors ${
              filled
                ? 'border-[#6CC497] bg-[#6CC497]'
                : 'border-white/25 bg-white/5'
            }`}
          />
        );
      })}
    </motion.div>
  );

  const renderKeypad = (target: 'onboarding' | 'login' | 'reset') => {
    const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
    return (
      <div className="grid grid-cols-3 gap-2.5 max-w-[256px] mx-auto" dir="ltr">
        {digits.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => {
              tryEnterFullscreen();
              handleTapDigit(d, target);
            }}
            className="glass-key h-12 rounded-2xl font-num text-lg font-extrabold text-[#E8F0EC] hover:border-white/30 flex items-center justify-center"
          >
            {d}
          </button>
        ))}
        <div />
        <button
          type="button"
          onClick={() => handleTapDigit('0', target)}
          className="glass-key h-12 rounded-2xl font-num text-lg font-extrabold text-[#E8F0EC] hover:border-white/30 flex items-center justify-center"
        >
          0
        </button>
        <button
          type="button"
          onClick={() => handleBackspace(target)}
          className="glass-key h-12 rounded-2xl text-[#8CA697] hover:text-white flex items-center justify-center"
          aria-label="مسح"
        >
          <Delete className="h-5 w-5" />
        </button>
      </div>
    );
  };

  return (
    <div className="min-h-[100dvh] relative overflow-x-hidden bg-[#0A110D] text-[#E8F0EC] flex items-center justify-center p-4 pt-safe pb-safe">
      {/* Subtle Matte Olive Ambient Backdrop */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-24 right-1/4 h-72 w-72 rounded-full bg-[#255C40]/20 blur-[110px]" />
        <div className="absolute bottom-0 left-1/4 h-64 w-64 rounded-full bg-[#1A422E]/20 blur-[100px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-md space-y-2.5"
      >
        {/* Brand Header: Cash Dash Emblem */}
        <div className="flex flex-col items-center text-center gap-1.5">
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 20 }}
          >
            <img
              src="./cd-emblem-192.png"
              alt="Cash Dash"
              referrerPolicy="no-referrer"
              className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl object-cover shadow-xl"
            />
          </motion.div>
          <span dir="ltr" className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#E8F0EC] leading-tight">
            Cash Dash
          </span>
          {settings?.tradeName && (
            <span className="text-xs font-bold text-[#8CA697]">
              {settings.tradeName}
            </span>
          )}
        </div>

        {/* Open Frameless PIN Entry on Screen; Glass Card only for Multi-Field Setup/Recovery */}
        <div
          className={
            !isFirstTime && forgotMode === 'none' && !unlocking
              ? 'w-full py-1.5'
              : 'glass-panel rounded-3xl p-4 sm:p-5 shadow-2xl'
          }
        >
          <AnimatePresence mode="wait">
            {unlocking ? (
              <motion.div
                key="unlocking"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                className="py-8 flex flex-col items-center gap-3 text-center"
              >
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
                  className="h-12 w-12 rounded-full border-4 border-white/15 border-t-[#6CC497]"
                />
                <div className="space-y-1">
                  <p className="text-sm sm:text-base font-extrabold text-[#E8F0EC]">جاري فتح Cash Dash...</p>
                  <p className="text-xs text-[#8CA697]">تحميل بيانات حسابك السحابي</p>
                </div>
              </motion.div>
            ) : isFirstTime ? (
              <motion.div
                key={`onboard-${step}`}
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.2 }}
                className="space-y-3.5"
              >
                {step === 'info' && (
                  <div className="space-y-3.5">
                    <div className="flex items-center gap-2 text-[#6CC497]">
                      <Store className="h-4 w-4" />
                      <h2 className="text-sm sm:text-base font-extrabold text-[#E8F0EC]">أهلاً بك — إعداد حسابك لأول مرة</h2>
                    </div>
                    <p className="text-xs text-[#8CA697] leading-relaxed">
                      اكتب اسمك أو اسم تجارتك ليظهر على الفواتير وحسابك السحابي المحفوظ.
                    </p>
                    <div>
                      <label className="block text-[11px] font-bold mb-1 text-[#B6C9BD]">
                        اسم التجارة أو التاجر *
                      </label>
                      <input
                        type="text"
                        value={tradeName}
                        onChange={(e) => setTradeName(e.target.value)}
                        placeholder="مثال: تجارة البركة — الحاج أحمد"
                        className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#0C1510] px-3.5 text-sm font-bold text-[#E8F0EC] placeholder:text-[#748C7E] focus:border-[#6CC497] outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={!tradeName.trim()}
                      onClick={() => setStep('pin')}
                      className="white-key w-full min-h-[44px] rounded-2xl text-xs sm:text-sm font-extrabold disabled:opacity-40"
                    >
                      التالي: تعيين رقم سري (4 أرقام)
                    </button>
                  </div>
                )}

                {step === 'pin' && (
                  <div className="space-y-3.5 text-center">
                    <div className="flex items-center justify-center gap-2 text-[#6CC497]">
                      <Lock className="h-4 w-4" />
                      <h2 className="text-sm sm:text-base font-extrabold text-[#E8F0EC]">اختر باسوورد من 4 أرقام</h2>
                    </div>
                    {renderPinDots(pinInput)}
                    {renderKeypad('onboarding')}
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setStep('info')}
                        className="glass-key min-h-[42px] rounded-xl px-4 text-xs font-bold text-[#B6C9BD]"
                      >
                        رجوع
                      </button>
                      <button
                        type="button"
                        disabled={pinInput.length !== 4}
                        onClick={() => setStep('questions')}
                        className="white-key flex-1 min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold disabled:opacity-40"
                      >
                        التالي: 3 أسئلة أمان
                      </button>
                    </div>
                  </div>
                )}

                {step === 'questions' && (
                  <form onSubmit={handleCompleteOnboarding} className="space-y-3">
                    <div className="flex items-center gap-2 text-[#6CC497]">
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                      <h2 className="text-xs sm:text-sm font-extrabold text-[#E8F0EC]">
                        3 أسئلة إجبارية (تُستخدم لو نسيت الباسوورد)
                      </h2>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
                        ١. {DEFAULT_SECURITY_QUESTIONS[0]}
                      </label>
                      <input
                        required
                        type="text"
                        value={q1}
                        onChange={(e) => setQ1(e.target.value)}
                        placeholder="إجابتك..."
                        className="w-full min-h-[40px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs sm:text-sm text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
                        ٢. {DEFAULT_SECURITY_QUESTIONS[1]}
                      </label>
                      <input
                        required
                        type="text"
                        value={q2}
                        onChange={(e) => setQ2(e.target.value)}
                        placeholder="إجابتك..."
                        className="w-full min-h-[40px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs sm:text-sm text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
                        ٣. {DEFAULT_SECURITY_QUESTIONS[2]}
                      </label>
                      <input
                        required
                        type="text"
                        value={q3}
                        onChange={(e) => setQ3(e.target.value)}
                        placeholder="إجابتك..."
                        className="w-full min-h-[40px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs sm:text-sm text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                      />
                    </div>

                    {errorText && (
                      <p className="text-xs font-bold text-rose-300">{errorText}</p>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setStep('pin')}
                        className="glass-key min-h-[42px] rounded-xl px-4 text-xs font-bold text-[#B6C9BD]"
                      >
                        رجوع
                      </button>
                      <button
                        type="submit"
                        className="white-key flex-1 min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5"
                      >
                        <Check className="h-4 w-4" />
                        <span>حفظ وبدء العمل</span>
                      </button>
                    </div>
                  </form>
                )}
              </motion.div>
            ) : forgotMode === 'questions' ? (
              settings && settings.securityQuestions.length < 3 ? (
                <motion.div
                  key="forgot-no-questions"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-3.5 text-center"
                >
                  <div className="flex items-center justify-center gap-2 text-[#6CC497]">
                    <KeyRound className="h-4 w-4" />
                    <h2 className="text-sm sm:text-base font-extrabold text-[#E8F0EC]">استرجاع الباسوورد</h2>
                  </div>
                  <p className="text-xs text-[#B6C9BD] leading-relaxed rounded-2xl border border-white/10 bg-black/30 p-3.5">
                    لم يتم إعداد أسئلة أمان لهذا الحساب بعد — يمكنك إضافتها لاحقاً من الإعدادات بعد الدخول، أو تواصل مع الإدارة لاسترجاع الحساب.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotMode('none');
                      setErrorText(null);
                    }}
                    className="white-key w-full min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold"
                  >
                    رجوع لإدخال الباسوورد
                  </button>
                </motion.div>
              ) : (
              <motion.form
                key="forgot-questions"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                onSubmit={handleVerifySecurityQuestions}
                className="space-y-3"
              >
                <div className="flex items-center gap-2 text-[#6CC497]">
                  <KeyRound className="h-4 w-4" />
                  <h2 className="text-sm sm:text-base font-extrabold text-[#E8F0EC]">استرجاع الباسوورد</h2>
                </div>
                <p className="text-xs text-[#8CA697]">
                  أجب عن الأسئلة الثلاثة كما سجلتها لإنشاء باسوورد جديد:
                </p>

                {settings.securityQuestions.map((sq, idx) => (
                  <div key={sq.question}>
                    <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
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
                      className="w-full min-h-[40px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs sm:text-sm text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                    />
                  </div>
                ))}

                {errorText && <p className="text-xs font-bold text-rose-300">{errorText}</p>}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setForgotMode('none');
                      setErrorText(null);
                    }}
                    className="glass-key min-h-[42px] rounded-xl px-4 text-xs font-bold"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="white-key flex-1 min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold"
                  >
                    تحقق من الإجابات
                  </button>
                </div>
              </motion.form>
              )
            ) : forgotMode === 'new_pin' ? (
              <motion.div
                key="forgot-new-pin"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-3.5 text-center"
              >
                <h2 className="text-sm sm:text-base font-extrabold text-[#E8F0EC]">إنشاء باسوورد جديد (4 أرقام)</h2>
                {renderPinDots(newPin)}
                {renderKeypad('reset')}
                <button
                  type="button"
                  disabled={newPin.length !== 4}
                  onClick={handleSaveNewPin}
                  className="white-key w-full min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold disabled:opacity-40"
                >
                  حفظ الباسوورد الجديد والدخول
                </button>
              </motion.div>
            ) : (
              <motion.div
                key="login-pin"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="space-y-3 text-center"
              >
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-[#E8F0EC]">أدخل الباسوورد للدخول</h2>
                  <p className="text-[11px] text-[#8CA697] mt-0.5">4 أرقام</p>
                </div>

                {renderPinDots(loginPin)}

                {errorText && (
                  <p className="text-xs font-bold text-rose-300">{errorText}</p>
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
                  className="text-xs font-bold text-[#8CA697] hover:text-[#E8F0EC] underline pt-1"
                >
                  نسيت الباسوورد؟
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Single Install Button + Quick Share Link — ONLY on Lock/Entry Screen */}
        <PWAInstallButton />

        <div className="flex flex-col items-center gap-1 pt-0.5">
          {onAccountRecovered && (
            <button
              type="button"
              onClick={() => setShowRecoverModal(true)}
              className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#6CC497] hover:text-white py-1.5 px-3 rounded-xl"
            >
              <CloudDownload className="h-3.5 w-3.5" />
              <span>لدي حساب سابق (استرجاع من جهاز آخر)</span>
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              const res = await shareCashDashApp();
              if (res === 'copied') {
                setShareMsg('تم نسخ رابط Cash Dash بنجاح');
                setTimeout(() => setShareMsg(null), 2500);
              }
            }}
            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#8CA697] hover:text-white py-1 px-3 rounded-xl"
          >
            <Share2 className="h-3.5 w-3.5 text-[#6CC497]" />
            <span>مشاركة رابط التطبيق</span>
          </button>
          {shareMsg && (
            <span className="text-[11px] font-bold text-[#6CC497]">{shareMsg}</span>
          )}
        </div>
      </motion.div>

      {showRecoverModal && onAccountRecovered && (
        <RecoverAccountModal
          onRecovered={async () => {
            await onAccountRecovered();
            setShowRecoverModal(false);
          }}
          onClose={() => setShowRecoverModal(false)}
        />
      )}
    </div>
  );
};
