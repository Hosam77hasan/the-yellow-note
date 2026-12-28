import React, { useState } from 'react';
import { Check, CloudDownload, Delete, Lock, Rocket, Sparkles, Store, X } from 'lucide-react';
import type { AppSettings } from '../types/ledger';
import { tryEnterFullscreen } from '../utils/fullscreen';

interface RealSetupModalProps {
  initialMode: 'prompt' | 'setup';
  actionLabel?: string;
  existingSettings?: AppSettings | null;
  onGoHome?: () => void;
  onOpenRecovery?: () => void;
  onComplete: (params: {
    tradeName: string;
    pinCode: string;
    keepStarterCategories: boolean;
  }) => Promise<void>;
  onClose: () => void;
}

export const RealSetupModal: React.FC<RealSetupModalProps> = ({
  initialMode,
  actionLabel,
  existingSettings,
  onGoHome,
  onOpenRecovery,
  onComplete,
  onClose,
}) => {
  const [mode, setMode] = useState<'prompt' | 'setup'>(initialMode);
  const [tradeName, setTradeName] = useState(existingSettings?.tradeName || '');
  const [pinCode, setPinCode] = useState(existingSettings?.pinCode || '');
  const [keepStarterCategories, setKeepStarterCategories] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const handleTapDigit = (d: string) => {
    setErrorText(null);
    setPinCode((prev) => (prev.length < 4 ? prev + d : prev));
  };

  const handleBackspace = () => {
    setPinCode((prev) => prev.slice(0, -1));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = tradeName.trim();
    if (!cleanName) {
      setErrorText('يرجى كتابة اسم التجارة أو التاجر أولاً.');
      return;
    }
    if (pinCode.length !== 4) {
      setErrorText('يرجى اختيار باسوورد من 4 أرقام لحماية حسابك.');
      return;
    }
    setSaving(true);
    setErrorText(null);
    tryEnterFullscreen();
    try {
      await onComplete({
        tradeName: cleanName,
        pinCode,
        keepStarterCategories,
      });
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : 'تعذر حفظ الحساب — تأكد من الاتصال بالإنترنت.'
      );
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel flex max-h-[92dvh] w-full sm:max-w-md flex-col rounded-t-3xl sm:rounded-3xl text-[#111827] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#111827]/10 px-4 py-3">
          <div className="flex items-center gap-2">
            {mode === 'prompt' ? (
              <Sparkles className="h-5 w-5 text-amber-700" />
            ) : (
              <Rocket className="h-5 w-5 text-[#15803d]" />
            )}
            <h2 className="text-sm sm:text-base font-extrabold text-[#111827]">
              {mode === 'prompt' ? 'وضع المعاينة والبدء' : 'ابدأ العمل الآن مع Cash Dash'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-[#111827]/[0.06]"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
          {mode === 'prompt' ? (
            <div className="space-y-4 text-center">
              <div className="rounded-2xl border border-amber-400/60 bg-amber-50 p-3.5 text-xs sm:text-sm text-amber-900 font-bold leading-relaxed">
                {actionLabel
                  ? `لا يمكن "${actionLabel}" هنا — اذهب للشاشة الرئيسية واضغط على زر «ابدأ العمل الآن مع Cash Dash».`
                  : 'اذهب للشاشة الرئيسية واضغط على زر «ابدأ العمل الآن مع Cash Dash».'}
              </div>

              <div className="space-y-2">
                {onGoHome && (
                  <button
                    type="button"
                    onClick={onGoHome}
                    className="gold-metallic-card w-full min-h-[46px] rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2"
                  >
                    <Rocket className="h-4 w-4 text-[#1A1103]" />
                    <span>الذهاب للشاشة الرئيسية</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMode('setup')}
                  className="white-key w-full min-h-[44px] rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2"
                >
                  <Check className="h-4 w-4 text-[#1A422E]" />
                  <span>ابدأ العمل الآن وتصفير الشاشات</span>
                </button>
                {onOpenRecovery && (
                  <button
                    type="button"
                    onClick={onOpenRecovery}
                    className="glass-key w-full min-h-[42px] rounded-2xl text-xs font-extrabold text-[#15803d] flex items-center justify-center gap-1.5 border border-[#1faa53]/35"
                  >
                    <CloudDownload className="h-4 w-4" />
                    <span>لدي حساب سابق — استرجاع من جهاز آخر</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="glass-key w-full min-h-[40px] rounded-2xl text-xs font-bold text-[#374151]"
                >
                  إغلاق
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="rounded-xl border border-amber-400/60 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-900 text-center leading-relaxed">
                سيتم تصفير جميع الفواتير والعملاء والأصناف السابقة نهائياً لتبدأ عملك من الصفر باحترافية.
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#374151] mb-1">
                  <Store className="h-3.5 w-3.5 text-[#15803d]" />
                  <span>اسم التجارة أو المحل (يظهر على الفواتير) *</span>
                </label>
                <input
                  autoFocus
                  required
                  type="text"
                  value={tradeName}
                  onChange={(e) => setTradeName(e.target.value)}
                  placeholder="مثال: تجارة البركة — الحاج أحمد"
                  className="w-full min-h-[42px] rounded-xl border border-[#111827]/14 bg-white/88 px-3.5 text-sm font-bold text-[#111827] placeholder:text-[#6b7280] focus:border-[#1faa53] outline-none"
                />
              </div>

              <div className="space-y-2 text-center">
                <div className="flex items-center justify-center gap-1.5 text-xs font-extrabold text-[#15803d]">
                  <Lock className="h-3.5 w-3.5" />
                  <span>اختر باسوورد سريع (4 أرقام) *</span>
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

              <label className="flex items-start gap-2 rounded-xl border border-[#111827]/10 bg-[#f9fafb]/60 p-2.5 cursor-pointer text-right">
                <input
                  type="checkbox"
                  checked={keepStarterCategories}
                  onChange={(e) => setKeepStarterCategories(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#6CC497]"
                />
                <span className="text-[11px] font-semibold text-[#374151] leading-snug">
                  الاحتفاظ بأسماء الأقسام الجاهزة فقط (أجبان، لحوم، ألبان، بقالة) بدون أي فواتير أو عملاء
                </span>
              </label>

              {errorText && (
                <p className="rounded-xl border border-rose-300 bg-rose-50 p-2 text-xs font-bold text-rose-800 text-center">
                  {errorText}
                </p>
              )}

              <button
                type="submit"
                disabled={saving || !tradeName.trim() || pinCode.length !== 4}
                className="gold-metallic-card w-full min-h-[46px] rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-45"
              >
                <Check className="h-4 w-4 text-[#1A1103]" />
                <span>{saving ? 'جاري تصفير الشاشات والبدء...' : 'تصفير الشاشات وبدء العمل الآن'}</span>
              </button>

              {onOpenRecovery && (
                <button
                  type="button"
                  onClick={onOpenRecovery}
                  className="glass-key w-full min-h-[42px] rounded-2xl text-xs font-extrabold text-[#15803d] flex items-center justify-center gap-1.5 border border-[#1faa53]/35"
                >
                  <CloudDownload className="h-4 w-4" />
                  <span>لدي حساب سابق (نقل حسابي من جهاز آخر)</span>
                </button>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
