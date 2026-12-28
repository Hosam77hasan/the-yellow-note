import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Cloud,
  CloudDownload,
  Copy,
  Globe,
  Headphones,
  KeyRound,
  Lock,
  LogOut,
  Rocket,
  Share2,
  ShieldCheck,
  Store,
  X,
} from 'lucide-react';
import type { AppSettings } from '../types/ledger';
import { DEFAULT_SECURITY_QUESTIONS } from '../types/ledger';
import { getAccountRecoveryCode, saveAppSettings } from '../db/ledgerDb';
import {
  DEFAULT_PAYMENT_CONFIG,
  fetchPaymentConfig,
  type PaymentConfigRecord,
} from '../db/subscriptionDb';
import { shareCashDashApp } from '../utils/fullscreen';
import { buildWhatsAppSendUrl } from '../utils/pushNotifications';
import { HowItWorksModal } from './HowItWorksModal';
import { RecoverAccountModal } from './RecoverAccountModal';

interface SettingsModalProps {
  settings: AppSettings | null;
  isPreviewMode?: boolean;
  onRequestStartRealWork?: () => void;
  onAccountRecovered?: () => Promise<void>;
  onSaved: () => Promise<void>;
  onLogoutReset: () => Promise<void>;
  onClose: () => void;
}

function toSafeExternalUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  isPreviewMode = false,
  onRequestStartRealWork,
  onAccountRecovered,
  onSaved,
  onLogoutReset,
  onClose,
}) => {
  const [tradeName, setTradeName] = useState(settings?.tradeName || '');
  const [newPin, setNewPin] = useState(settings?.pinCode || '');
  const [secA1, setSecA1] = useState(settings?.securityQuestions?.[0]?.answer || '');
  const [secA2, setSecA2] = useState(settings?.securityQuestions?.[1]?.answer || '');
  const [secA3, setSecA3] = useState(settings?.securityQuestions?.[2]?.answer || '');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [companyLinks, setCompanyLinks] = useState<PaymentConfigRecord>(DEFAULT_PAYMENT_CONFIG);
  const [missingLinkMsg, setMissingLinkMsg] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [showRecoverAccount, setShowRecoverAccount] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [showAccountSecurity, setShowAccountSecurity] = useState(false);
  const [showSecurityQuestions, setShowSecurityQuestions] = useState(false);

  useEffect(() => {
    fetchPaymentConfig().then(setCompanyLinks);
  }, []);

  useEffect(() => {
    if (!isPreviewMode && settings) {
      getAccountRecoveryCode().then(setRecoveryCode).catch(() => {});
    } else {
      setRecoveryCode('');
    }
  }, [isPreviewMode, settings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreviewMode || !settings) {
      onRequestStartRealWork?.();
      return;
    }
    const cleanPin = newPin.replace(/\D/g, '').slice(0, 4);
    if (cleanPin.length !== 4) {
      setStatusMsg('يجب أن يكون الباسوورد 4 أرقام.');
      return;
    }
    const answers = [secA1.trim(), secA2.trim(), secA3.trim()];
    const hasAnyAnswer = answers.some((a) => a.length > 0);
    const hasAllAnswers = answers.every((a) => a.length > 0);
    if (hasAnyAnswer && !hasAllAnswers) {
      setStatusMsg('يرجى إكمال إجابات الأسئلة الثلاثة معاً لتفعيل استرجاع الباسوورد، أو تركها فارغة.');
      return;
    }

    const updated: AppSettings = {
      ...settings,
      tradeName: tradeName.trim() || settings.tradeName,
      pinCode: cleanPin,
      securityQuestions: hasAllAnswers
        ? [
            { question: DEFAULT_SECURITY_QUESTIONS[0], answer: answers[0] },
            { question: DEFAULT_SECURITY_QUESTIONS[1], answer: answers[1] },
            { question: DEFAULT_SECURITY_QUESTIONS[2], answer: answers[2] },
          ]
        : [],
      workStarted: Boolean(settings.workStarted),
      updatedAt: new Date().toISOString(),
    };
    await saveAppSettings(updated);
    await onSaved();
    setStatusMsg('تم حفظ الإعدادات ومزامنة الحساب بنجاح.');
  };

  const facebookHref = toSafeExternalUrl(companyLinks.facebookUrl);
  const tiktokHref = toSafeExternalUrl(companyLinks.tiktokUrl);
  const websiteHref = toSafeExternalUrl(companyLinks.websiteUrl);
  const whatsappHref =
    toSafeExternalUrl(companyLinks.whatsappUrl) ||
    buildWhatsAppSendUrl(
      companyLinks.adminWhatsappNumber || companyLinks.vodafoneCashNumber,
      'مرحباً شركة Emperor Software Development، أتواصل معكم من تطبيق Cash Dash.'
    );

  const handleUnavailableSocialClick = (platformName: string) => {
    setMissingLinkMsg(`لم يتم إضافة رابط ${platformName} من لوحة الإدارة بعد.`);
    setTimeout(() => setMissingLinkMsg(null), 3000);
  };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col w-full h-[100dvh] cd-app-bg text-[#111827] overflow-hidden">
      {/* Subtle Muted Olive Ambient Backdrop */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-28 right-1/4 h-72 w-72 rounded-full bg-[#1faa53]/12 blur-[120px]" />
        <div className="absolute bottom-10 left-1/5 h-64 w-64 rounded-full bg-[#163828]/14 blur-[110px]" />
      </div>

      {/* Full-Screen Sticky Header */}
      <header className="relative z-10 shrink-0 border-b border-[#111827]/10 bg-white/85 backdrop-blur-xl backdrop-blur-xl pt-safe">
        <div className="mx-auto w-full max-w-4xl px-3.5 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="glass-key min-h-[36px] inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-extrabold text-[#111827] shrink-0"
              aria-label="رجوع"
            >
              <ArrowRight className="h-4 w-4 text-[#15803d]" />
              <span>رجوع</span>
            </button>
            <h2 className="text-sm sm:text-base font-extrabold text-[#111827] truncate">
              الإعدادات
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-[#111827]/[0.06] shrink-0"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Full-Screen Scrollable Content (Single Unified Screen) */}
      <main className="relative z-10 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-4xl px-3.5 sm:px-6 py-4 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] space-y-4">
          {statusMsg && (
            <div className="rounded-xl border border-[#1faa53]/35 bg-[#1faa53]/10 p-3 text-xs font-bold text-[#166534]">
              {statusMsg}
            </div>
          )}

          {/* Card 1: How It Works (White Card like Technical Support) */}
          <button
            type="button"
            onClick={() => setShowHowItWorks(true)}
            className="white-key w-full min-h-[54px] rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-right"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1faa53]/10 border border-[#255C40]/30 shrink-0">
                <BookOpen className="h-5 w-5 text-[#1E6B45]" />
              </div>
              <div className="min-w-0">
                <span className="block text-sm sm:text-base font-extrabold text-[#0B1610]">
                  كيف يعمل النظام
                </span>
                <span className="block text-[11px] font-bold text-neutral-600 truncate">
                  دليل شامل مبسّط لشرح كل شاشات وأزرار Cash Dash
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1 text-[#1E6B45] shrink-0">
              <span className="text-[11px] font-extrabold">فتح الدليل</span>
              <ChevronLeft className="h-4 w-4" />
            </div>
          </button>

          {/* Card 2: Existing Account / Transfer ("لدي حساب سابق") */}
          {onAccountRecovered && (
            <button
              type="button"
              onClick={() => setShowRecoverAccount(true)}
              className="glass-key w-full min-h-[56px] rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-right border border-[#1faa53]/35"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1faa53]/14 border border-[#1faa53]/35 shrink-0">
                  <CloudDownload className="h-5 w-5 text-[#15803d]" />
                </div>
                <div className="min-w-0">
                  <span className="block text-sm sm:text-base font-extrabold text-[#111827]">
                    لدي حساب سابق
                  </span>
                  <span className="block text-[11px] font-bold text-[#4b5563] truncate">
                    نقل حسابك وبياناتك لهذا الجهاز باستخدام الباسوورد وأسئلة الأمان
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 text-[#15803d] shrink-0">
                <span className="text-[11px] font-extrabold">استرجاع</span>
                <ChevronLeft className="h-4 w-4" />
              </div>
            </button>
          )}

          {/* Card 2: Account Security ("تأمين حساباتي") */}
          <div className="glass-panel rounded-2xl border border-[#111827]/14 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAccountSecurity((v) => !v)}
              aria-expanded={showAccountSecurity}
              className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-right hover:bg-[#111827]/[0.04] transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1faa53]/12 border border-[#1faa53]/35 shrink-0">
                  <Lock className="h-4 w-4 text-[#15803d]" />
                </div>
                <div className="min-w-0">
                  <span className="block text-sm sm:text-base font-extrabold text-[#111827]">
                    تأمين حساباتي
                  </span>
                  <span className="block text-[11px] font-bold text-[#4b5563] truncate">
                    {isPreviewMode || !settings
                      ? 'وضع المعاينة · ابدأ عملك لتعيين اسم التاجر والباسوورد'
                      : `التاجر: ${settings.tradeName} · تعديل الاسم والباسوورد والأمان`}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#15803d] shrink-0">
                <span>{showAccountSecurity ? 'إغلاق' : 'تعديل'}</span>
                {showAccountSecurity ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </div>
            </button>

            {showAccountSecurity && (
              <div className="border-t border-[#111827]/10 p-4 space-y-3.5 bg-[#f9fafb]/55">
                {isPreviewMode || !settings ? (
                  <div className="rounded-2xl border border-amber-400/60 bg-amber-50 p-4 space-y-3 text-center">
                    <p className="text-xs sm:text-sm font-extrabold text-amber-900 leading-relaxed">
                      أنت في وضع المعاينة — ابدأ عملك الحقيقي لتتمكن من تخصيص اسم التجارة والباسوورد.
                    </p>
                    {onRequestStartRealWork && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onRequestStartRealWork();
                        }}
                        className="gold-metallic-card w-full min-h-[44px] rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2"
                      >
                        <Rocket className="h-4 w-4 text-[#1A1103]" />
                        <span>ابدأ العمل الآن مع Cash Dash</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <form onSubmit={handleSaveSettings} className="space-y-3">
                    <div>
                      <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#4b5563] mb-1">
                        <Store className="h-3.5 w-3.5 text-[#15803d]" />
                        <span>اسم التجارة / التاجر (يظهر على الفواتير)</span>
                      </label>
                      <input
                        required
                        type="text"
                        value={tradeName}
                        onChange={(e) => setTradeName(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 text-xs sm:text-sm font-bold text-[#111827] outline-none focus:border-[#1faa53]"
                      />
                    </div>

                    <div>
                      <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#4b5563] mb-1">
                        <KeyRound className="h-3.5 w-3.5 text-[#15803d]" />
                        <span>تغيير الباسوورد (4 أرقام)</span>
                      </label>
                      <input
                        required
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={newPin}
                        onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        className="w-full min-h-[44px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 font-num text-base font-extrabold tracking-widest text-center text-[#15803d] outline-none focus:border-[#1faa53]"
                      />
                    </div>

                    {/* Collapsible Security Questions (Closed by default) */}
                    <div className="rounded-xl border border-[#111827]/10 bg-[#f9fafb]/65 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setShowSecurityQuestions((v) => !v)}
                        aria-expanded={showSecurityQuestions}
                        className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-right hover:bg-[#111827]/[0.04] transition"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <ShieldCheck className="h-4 w-4 text-[#15803d] shrink-0" />
                          <span className="text-xs font-extrabold text-[#111827] truncate">
                            أسئلة الأمان لاسترجاع الباسوورد (اختياري)
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#4b5563] shrink-0">
                          <span>
                            {settings.securityQuestions?.length === 3 ? 'مفعّلة' : 'إعداد'}
                          </span>
                          {showSecurityQuestions ? (
                            <ChevronUp className="h-4 w-4 text-[#15803d]" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-[#15803d]" />
                          )}
                        </div>
                      </button>

                      {showSecurityQuestions && (
                        <div className="border-t border-[#111827]/10 p-3.5 space-y-2.5">
                          <div>
                            <label className="block text-[11px] font-bold text-[#4b5563] mb-1">
                              ١. {DEFAULT_SECURITY_QUESTIONS[0]}
                            </label>
                            <input
                              type="text"
                              value={secA1}
                              onChange={(e) => setSecA1(e.target.value)}
                              placeholder="اختياري..."
                              className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 text-xs font-semibold text-[#111827] outline-none focus:border-[#1faa53]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-[#4b5563] mb-1">
                              ٢. {DEFAULT_SECURITY_QUESTIONS[1]}
                            </label>
                            <input
                              type="text"
                              value={secA2}
                              onChange={(e) => setSecA2(e.target.value)}
                              placeholder="اختياري..."
                              className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 text-xs font-semibold text-[#111827] outline-none focus:border-[#1faa53]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-[#4b5563] mb-1">
                              ٣. {DEFAULT_SECURITY_QUESTIONS[2]}
                            </label>
                            <input
                              type="text"
                              value={secA3}
                              onChange={(e) => setSecA3(e.target.value)}
                              placeholder="اختياري..."
                              className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 text-xs font-semibold text-[#111827] outline-none focus:border-[#1faa53]"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {recoveryCode && (
                      <div className="rounded-xl border border-[#1faa53]/35 bg-[#1faa53]/10 p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-extrabold text-[#1f2937]">
                            كود استرجاع الحساب (احتفظ به):
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard?.writeText(recoveryCode);
                                setCopiedCode(true);
                                setTimeout(() => setCopiedCode(false), 2200);
                              } catch {
                                // Ignore clipboard errors
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#111827]/[0.06] hover:bg-white/20 px-2.5 py-1 text-[11px] font-bold text-white"
                          >
                            {copiedCode ? (
                              <>
                                <Check className="h-3 w-3" />
                                <span>تم النسخ</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>نسخ الكود</span>
                              </>
                            )}
                          </button>
                        </div>
                        <p
                          dir="ltr"
                          className="rounded-lg bg-[#f3f4f6]/80 border border-[#111827]/10 px-3 py-2 text-center font-num text-sm font-extrabold tracking-widest text-amber-700 select-all"
                        >
                          {recoveryCode}
                        </p>
                        <p className="text-[10px] text-[#4b5563] leading-relaxed">
                          استخدم هذا الكود (أو اسم التجارة) مع الباسوورد وأسئلة الأمان من «لدي حساب سابق» لاسترجاع حسابك على أي هاتف جديد.
                        </p>
                      </div>
                    )}

                    <button
                      type="submit"
                      className="emerald-key w-full min-h-[44px] rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5"
                    >
                      <Check className="h-4 w-4" />
                      <span>حفظ الإعدادات</span>
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>

              {/* Cloud Account Info */}
              <div className="rounded-2xl border border-[#111827]/10 bg-[#f9fafb]/65 p-3.5 space-y-1.5">
                <h3 className="text-xs sm:text-sm font-extrabold text-[#15803d] flex items-center gap-1.5">
                  <Cloud className="h-4 w-4" />
                  <span>حفظ سحابي تلقائي لحسابك</span>
                </h3>
                <p className="text-[11px] text-[#4b5563] leading-relaxed">
                  جميع بيانات منتجاتك وعملائك وفواتيرك محفوظة تلقائياً في حسابك السحابي مع دعم العمل دون إنترنت والمزامنة التلقائية فور الاتصال.
                </p>
              </div>

              <button
                type="button"
                onClick={async () => {
                  const res = await shareCashDashApp();
                  if (res === 'copied') {
                    setStatusMsg('تم نسخ رابط Cash Dash بنجاح — يمكنك إرساله الآن.');
                  }
                }}
                className="glass-key w-full min-h-[44px] rounded-2xl text-xs sm:text-sm font-extrabold text-[#111827] flex items-center justify-center gap-2"
              >
                <Share2 className="h-4 w-4 text-[#15803d]" />
                <span>نسخ ومشاركة رابط التطبيق</span>
              </button>

              {whatsappHref ? (
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="white-key w-full min-h-[48px] rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#25D366]/15 border border-[#25D366]/40 shrink-0">
                      <Headphones className="h-4 w-4 text-[#16A34A]" />
                    </div>
                    <div className="text-right min-w-0">
                      <span className="block text-xs sm:text-sm font-extrabold text-[#0B1610]">
                        الدعم الفني
                      </span>
                      <span className="block text-[11px] font-bold text-neutral-600 truncate">
                        تواصل معنا مباشرة عبر واتساب للمساعدة والاستفسار
                      </span>
                    </div>
                  </div>
                  <span className="rounded-xl bg-[#25D366] text-[#052311] px-2.5 py-1 text-[11px] font-extrabold shrink-0">
                    واتساب
                  </span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => handleUnavailableSocialClick('الدعم الفني')}
                  className="white-key w-full min-h-[48px] rounded-2xl px-4 py-2.5 flex items-center justify-center gap-2 text-xs sm:text-sm font-extrabold"
                >
                  <Headphones className="h-4 w-4 text-[#16A34A]" />
                  <span>الدعم الفني</span>
                </button>
              )}

              {/* About Us — Emperor Software Development (Unified in same screen) */}
              <div className="pt-2 space-y-4">
                <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4 border border-[#D4AF37]/30 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#255C40] to-[#0E1E15] border border-[#D4AF37]/50 shadow-xl">
                    <span dir="ltr" className="text-base font-extrabold tracking-wider text-[#F6DE86]">
                      ESD
                    </span>
                  </div>

                <div className="space-y-1.5">
                  <h3
                    dir="ltr"
                    className="text-lg sm:text-2xl font-extrabold tracking-tight text-[#111827]"
                  >
                    Emperor Software Development
                  </h3>
                  <p className="text-xs sm:text-sm font-extrabold text-amber-700">
                    شركة برمجيات متأسسة منذ عام 2018
                  </p>
                </div>

                <p className="text-xs sm:text-sm text-[#374151] leading-relaxed max-w-2xl mx-auto">
                  شركة متخصصة في تطوير التطبيقات والأنظمة البرمجية التجارية والمحاسبية منذ عام{' '}
                  <strong className="font-num text-[#111827]">2018</strong>، ولدينا العديد من المشاريع والأنظمة البرمجية الناجحة المصممة بأعلى معايير الجودة والسرعة لخدمة الأعمال والتجار.
                </p>
              </div>

              {missingLinkMsg && (
                <div className="rounded-xl border border-amber-400/60 bg-[#EAB308]/12 px-3 py-2 text-xs font-bold text-amber-900 text-center">
                  {missingLinkMsg}
                </div>
              )}

              {/* 4 Standalone Social & Contact Icons Side-by-Side (No Cards) */}
              <div className="pt-1 space-y-3 text-center">
                <p className="text-xs font-extrabold text-[#4b5563]">
                  تواصل معنا وتابع مشاريعنا:
                </p>
                <div className="flex items-center justify-center gap-4 sm:gap-5">
                  {/* Facebook */}
                  {facebookHref ? (
                    <a
                      href={facebookHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Facebook"
                      aria-label="Facebook"
                      className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1877F2] text-[#111827] shadow-lg transition hover:scale-105 active:scale-95"
                    >
                      <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
                        <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.7V4.9c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2V11H7.5v3h2.7v8h3.3z" />
                      </svg>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleUnavailableSocialClick('فيسبوك')}
                      title="Facebook"
                      aria-label="Facebook"
                      className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1877F2] text-[#111827] shadow-lg opacity-75"
                    >
                      <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
                        <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.7V4.9c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2V11H7.5v3h2.7v8h3.3z" />
                      </svg>
                    </button>
                  )}

                  {/* TikTok */}
                  {tiktokHref ? (
                    <a
                      href={tiktokHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="TikTok"
                      aria-label="TikTok"
                      className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#111111] border border-[#111827]/20 text-[#111827] shadow-lg transition hover:scale-105 active:scale-95"
                    >
                      <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
                        <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .58.04.86.12V9.4a6.33 6.33 0 0 0-.86-.06A6.34 6.34 0 0 0 3 15.68 6.34 6.34 0 0 0 9.34 22a6.34 6.34 0 0 0 6.34-6.34V8.81a8.23 8.23 0 0 0 4.78 1.52V6.89c-.3 0-.59-.07-.87-.2z" />
                      </svg>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleUnavailableSocialClick('تيك توك')}
                      title="TikTok"
                      aria-label="TikTok"
                      className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#111111] border border-[#111827]/20 text-[#111827] shadow-lg opacity-75"
                    >
                      <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
                        <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .58.04.86.12V9.4a6.33 6.33 0 0 0-.86-.06A6.34 6.34 0 0 0 3 15.68 6.34 6.34 0 0 0 9.34 22a6.34 6.34 0 0 0 6.34-6.34V8.81a8.23 8.23 0 0 0 4.78 1.52V6.89c-.3 0-.59-.07-.87-.2z" />
                      </svg>
                    </button>
                  )}

                  {/* WhatsApp */}
                  {whatsappHref ? (
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="WhatsApp"
                      aria-label="WhatsApp"
                      className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#25D366] text-white shadow-lg transition hover:scale-105 active:scale-95"
                    >
                      <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
                        <path d="M12 2a10 10 0 0 0-8.62 15.08L2 22l5.06-1.33A10 10 0 1 0 12 2zm5.47 14.12c-.23.65-1.34 1.24-1.86 1.31-.48.07-1.09.1-1.76-.11-.4-.13-.92-.3-1.59-.59-2.8-1.21-4.63-4.05-4.77-4.24-.14-.19-1.14-1.52-1.14-2.9 0-1.38.72-2.06.98-2.34.26-.28.56-.35.75-.35h.54c.17 0 .41-.07.64.49.23.56.79 1.94.86 2.08.07.14.12.31.02.5-.09.19-.14.31-.28.47-.14.17-.29.37-.42.5-.14.14-.28.29-.12.56.16.28.72 1.19 1.55 1.93 1.07.95 1.97 1.25 2.25 1.39.28.14.44.12.6-.07.16-.19.7-.82.89-1.1.19-.28.37-.23.63-.14.26.09 1.63.77 1.91.91.28.14.47.21.54.33.07.12.07.68-.16 1.33z" />
                      </svg>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleUnavailableSocialClick('واتساب')}
                      title="WhatsApp"
                      aria-label="WhatsApp"
                      className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#25D366] text-white shadow-lg opacity-75"
                    >
                      <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
                        <path d="M12 2a10 10 0 0 0-8.62 15.08L2 22l5.06-1.33A10 10 0 1 0 12 2zm5.47 14.12c-.23.65-1.34 1.24-1.86 1.31-.48.07-1.09.1-1.76-.11-.4-.13-.92-.3-1.59-.59-2.8-1.21-4.63-4.05-4.77-4.24-.14-.19-1.14-1.52-1.14-2.9 0-1.38.72-2.06.98-2.34.26-.28.56-.35.75-.35h.54c.17 0 .41-.07.64.49.23.56.79 1.94.86 2.08.07.14.12.31.02.5-.09.19-.14.31-.28.47-.14.17-.29.37-.42.5-.14.14-.28.29-.12.56.16.28.72 1.19 1.55 1.93 1.07.95 1.97 1.25 2.25 1.39.28.14.44.12.6-.07.16-.19.7-.82.89-1.1.19-.28.37-.23.63-.14.26.09 1.63.77 1.91.91.28.14.47.21.54.33.07.12.07.68-.16 1.33z" />
                      </svg>
                    </button>
                  )}

                  {/* Website */}
                  {websiteHref ? (
                    <a
                      href={websiteHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="الموقع الإلكتروني"
                      aria-label="الموقع الإلكتروني"
                      className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1faa53] border border-[#1faa53] text-white shadow-lg transition hover:scale-105 active:scale-95"
                    >
                      <Globe className="h-6 w-6" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleUnavailableSocialClick('الموقع الإلكتروني')}
                      title="الموقع الإلكتروني"
                      aria-label="الموقع الإلكتروني"
                      className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1faa53] border border-[#1faa53] text-white shadow-lg opacity-75"
                    >
                      <Globe className="h-6 w-6" />
                    </button>
                  )}
                </div>
              </div>
              </div>

              {/* Logout & Full Reset Button at Bottom */}
              <div className="pt-3 border-t border-[#111827]/10">
                {!confirmLogout ? (
                  <button
                    type="button"
                    onClick={() => setConfirmLogout(true)}
                    className="w-full min-h-[46px] rounded-2xl border border-rose-300 bg-rose-950/30 hover:bg-rose-50 text-rose-800 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition"
                  >
                    <LogOut className="h-4 w-4 text-rose-700" />
                    <span>تسجيل الخروج</span>
                  </button>
                ) : (
                  <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 space-y-3 text-center">
                    <div className="space-y-1">
                      <p className="text-sm font-extrabold text-[#111827]">هل أنت متأكد؟</p>
                      <p className="text-[11px] sm:text-xs text-rose-800/85 leading-relaxed">
                        سيتم تسجيل الخروج ومسح جميع المنتجات والعملاء والفواتير والحسابات من التطبيق لتعود جميع الشاشات فارغة تماماً.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={loggingOut}
                        onClick={async () => {
                          setLoggingOut(true);
                          try {
                            await onLogoutReset();
                          } finally {
                            setLoggingOut(false);
                          }
                        }}
                        className="min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-60"
                      >
                        <LogOut className="h-4 w-4" />
                        <span>{loggingOut ? 'جاري تسجيل الخروج...' : 'تأكيد تسجيل الخروج'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={loggingOut}
                        onClick={() => setConfirmLogout(false)}
                        className="glass-key min-h-[42px] rounded-xl text-xs sm:text-sm font-bold text-[#111827]"
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                )}
              </div>
        </div>
      </main>

      {showHowItWorks && (
        <HowItWorksModal onClose={() => setShowHowItWorks(false)} />
      )}

      {showRecoverAccount && onAccountRecovered && (
        <RecoverAccountModal
          onRecovered={async () => {
            await onAccountRecovered();
            setShowRecoverAccount(false);
          }}
          onClose={() => setShowRecoverAccount(false)}
        />
      )}
    </div>
  );
};
