import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CloudDownload,
  Delete,
  KeyRound,
  Lock,
  ShieldCheck,
  Store,
  X,
} from 'lucide-react';
import {
  activateRecoveredClientKey,
  lookupAccountRecovery,
  verifyRecoverySecurityAnswers,
  type AccountRecoveryRecord,
} from '../db/ledgerDb';
import { tryEnterFullscreen } from '../utils/fullscreen';

interface RecoverAccountModalProps {
  onRecovered: () => Promise<void>;
  onClose: () => void;
}

export const RecoverAccountModal: React.FC<RecoverAccountModalProps> = ({
  onRecovered,
  onClose,
}) => {
  const [step, setStep] = useState<'credentials' | 'questions' | 'success'>('credentials');
  const [identifier, setIdentifier] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [foundRecord, setFoundRecord] = useState<AccountRecoveryRecord | null>(null);
  const [answers, setAnswers] = useState<[string, string, string]>(['', '', '']);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const handleTapDigit = (d: string) => {
    setErrorText(null);
    setPinCode((prev) => (prev.length < 4 ? prev + d : prev));
  };

  const handleBackspace = () => {
    setErrorText(null);
    setPinCode((prev) => prev.slice(0, -1));
  };

  const finishRecovery = async (record: AccountRecoveryRecord) => {
    activateRecoveredClientKey(record.clientKey);
    setStep('success');
    await onRecovered();
  };

  const handleLookupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = identifier.trim();
    if (!cleanId) {
      setErrorText('يرجى كتابة اسم التجارة أو كود استرجاع الحساب.');
      return;
    }
    if (pinCode.length !== 4) {
      setErrorText('يرجى إدخال الباسوورد المكوّن من 4 أرقام.');
      return;
    }

    setBusy(true);
    setErrorText(null);
    tryEnterFullscreen();
    try {
      const rec = await lookupAccountRecovery({ identifier: cleanId, pinCode });
      if (!rec) {
        setErrorText(
          'لم نجد حساباً مطابقاً لهذا الاسم/الكود والباسوورد — تأكد من كتابة اسم التجارة أو كود الاسترجاع بدقة والرقم السري الصحيح.'
        );
        return;
      }

      setFoundRecord(rec);
      if (rec.hasSecurityQuestions && rec.securityQuestions.length >= 3) {
        setAnswers(['', '', '']);
        setStep('questions');
      } else {
        await finishRecovery(rec);
      }
    } catch {
      setErrorText('تعذر الاتصال بالسحابة — تأكد من اتصال الإنترنت وحاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyQuestionsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!foundRecord) return;
    setBusy(true);
    setErrorText(null);
    try {
      const ok = await verifyRecoverySecurityAnswers(foundRecord, answers);
      if (!ok) {
        setErrorText('إجابة واحدة أو أكثر غير مطابقة لما سجلته مسبقاً — تأكد وأعد المحاولة.');
        return;
      }
      await finishRecovery(foundRecord);
    } catch {
      setErrorText('تعذر التحقق من الإجابات — حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md p-0 sm:p-4"
      onClick={() => !busy && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel flex max-h-[92dvh] w-full sm:max-w-md flex-col rounded-t-3xl sm:rounded-3xl text-[#111827] shadow-2xl border border-[#1faa53]/35"
      >
        <div className="flex items-center justify-between border-b border-[#111827]/10 px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <CloudDownload className="h-5 w-5 text-[#15803d] shrink-0" />
            <h2 className="text-sm sm:text-base font-extrabold text-[#111827] truncate">
              لدي حساب سابق — استرجاع الحساب
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-[#111827]/[0.06] shrink-0"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
          {step === 'credentials' && (
            <form onSubmit={handleLookupSubmit} className="space-y-3.5">
              <div className="rounded-2xl border border-[#1faa53]/35 bg-[#1faa53]/10 p-3 text-[11px] sm:text-xs text-white leading-relaxed">
                إذا انتقلت لهاتف جديد أو مسحت بيانات المتصفح، أدخل <strong className="text-[#111827]">اسم التجارة</strong> (أو <strong className="text-[#111827]">كود الاسترجاع</strong>) مع <strong className="text-[#111827]">الباسوورد</strong> لاستعادة كافة منتجاتك وعملائك وفواتيرك واشتراكك فوراً.
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#374151] mb-1">
                  <Store className="h-3.5 w-3.5 text-[#15803d]" />
                  <span>اسم التجارة المسجل أو كود الاسترجاع (CD-...) *</span>
                </label>
                <input
                  autoFocus
                  required
                  type="text"
                  value={identifier}
                  onChange={(e) => {
                    setErrorText(null);
                    setIdentifier(e.target.value);
                  }}
                  placeholder="مثال: تجارة البركة أو CD-ABCD-1234"
                  className="w-full min-h-[44px] rounded-xl border border-[#111827]/14 bg-white/88 px-3.5 text-sm font-bold text-[#111827] placeholder:text-[#6b7280] focus:border-[#1faa53] outline-none"
                />
              </div>

              <div className="space-y-2 text-center">
                <div className="flex items-center justify-center gap-1.5 text-xs font-extrabold text-[#15803d]">
                  <Lock className="h-3.5 w-3.5" />
                  <span>أدخل باسوورد الحساب القديم (4 أرقام) *</span>
                </div>

                <div className="flex items-center justify-center gap-3 py-1">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className={`h-3.5 w-3.5 rounded-full border-2 transition ${
                        idx < pinCode.length
                          ? 'border-[#6CC497] bg-[#6CC497] scale-110'
                          : 'border-[#111827]/20 bg-[#f9fafb]/65'
                      }`}
                    />
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-2 max-w-[230px] mx-auto" dir="ltr">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => handleTapDigit(d)}
                      className="glass-key h-10 rounded-xl font-num text-base font-extrabold text-[#111827]"
                    >
                      {d}
                    </button>
                  ))}
                  <div />
                  <button
                    type="button"
                    onClick={() => handleTapDigit('0')}
                    className="glass-key h-10 rounded-xl font-num text-base font-extrabold text-[#111827]"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={handleBackspace}
                    className="glass-key h-10 rounded-xl text-[#4b5563] hover:text-[#111827] flex items-center justify-center"
                    aria-label="مسح"
                  >
                    <Delete className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {errorText && (
                <p className="rounded-xl border border-rose-300 bg-rose-950/45 p-2.5 text-xs font-bold text-rose-800 text-center leading-relaxed">
                  {errorText}
                </p>
              )}

              <button
                type="submit"
                disabled={busy || !identifier.trim() || pinCode.length !== 4}
                className="white-key w-full min-h-[46px] rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-45"
              >
                <KeyRound className="h-4 w-4 text-[#1E4D36]" />
                <span>{busy ? 'جاري البحث عن حسابك...' : 'متابعة والتحقق من الحساب'}</span>
              </button>
            </form>
          )}

          {step === 'questions' && foundRecord && (
            <form onSubmit={handleVerifyQuestionsSubmit} className="space-y-3">
              <div className="rounded-2xl border border-[#1faa53]/35 bg-[#1faa53]/10 p-3 space-y-1">
                <div className="flex items-center gap-2 text-[#15803d]">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span className="text-xs sm:text-sm font-extrabold text-[#111827]">
                    تم العثور على حساب: {foundRecord.tradeName}
                  </span>
                </div>
                <p className="text-[11px] text-[#374151]">
                  أجب عن أسئلة الأمان الثلاثة كما سجلتها لإكمال فتح حسابك على هذا الجهاز:
                </p>
              </div>

              {foundRecord.securityQuestions.slice(0, 3).map((sq, idx) => (
                <div key={sq.question}>
                  <label className="block text-[11px] font-bold text-[#374151] mb-1">
                    {idx + 1}. {sq.question}
                  </label>
                  <input
                    required
                    type="text"
                    value={answers[idx]}
                    onChange={(e) => {
                      setErrorText(null);
                      const next = [...answers] as [string, string, string];
                      next[idx] = e.target.value;
                      setAnswers(next);
                    }}
                    placeholder="اكتب إجابتك المسجلة..."
                    className="w-full min-h-[42px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 text-xs sm:text-sm font-semibold text-[#111827] outline-none focus:border-[#1faa53]"
                  />
                </div>
              ))}

              {errorText && (
                <p className="rounded-xl border border-rose-300 bg-rose-950/45 p-2.5 text-xs font-bold text-rose-800 text-center leading-relaxed">
                  {errorText}
                </p>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setErrorText(null);
                    setStep('credentials');
                  }}
                  className="glass-key min-h-[44px] rounded-xl px-4 text-xs font-bold text-[#111827] inline-flex items-center gap-1"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  <span>رجوع</span>
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="white-key flex-1 min-h-[44px] rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4 text-[#1E4D36]" />
                  <span>{busy ? 'جاري استعادة البيانات...' : 'تحقق واسترجع الحساب'}</span>
                </button>
              </div>
            </form>
          )}

          {step === 'success' && (
            <div className="py-6 text-center space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1faa53]/12 border border-[#1faa53]/35">
                <CheckCircle2 className="h-8 w-8 text-[#15803d]" />
              </div>
              <h3 className="text-base font-extrabold text-[#111827]">تم استرجاع حسابك بنجاح!</h3>
              <p className="text-xs text-[#374151]">
                تم ربط هذا الجهاز بحسابك السحابي وإعادة تحميل جميع شاشاتك كما كانت.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
