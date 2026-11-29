import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  ChevronLeft,
  Cloud,
  Crown,
  Globe,
  Info,
  KeyRound,
  Rocket,
  Share2,
  ShieldCheck,
  Store,
  X,
} from 'lucide-react';
import type { AppSettings } from '../types/ledger';
import { DEFAULT_SECURITY_QUESTIONS } from '../types/ledger';
import { saveAppSettings } from '../db/ledgerDb';
import {
  DEFAULT_PAYMENT_CONFIG,
  fetchPaymentConfig,
  type PaymentConfigRecord,
} from '../db/subscriptionDb';
import { shareCashDashApp } from '../utils/fullscreen';
import { buildWhatsAppSendUrl } from '../utils/pushNotifications';

interface SettingsModalProps {
  settings: AppSettings | null;
  isPreviewMode?: boolean;
  onRequestStartRealWork?: () => void;
  onSaved: () => Promise<void>;
  onOpenSubscription: () => void;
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
  onSaved,
  onOpenSubscription,
  onClose,
}) => {
  const [section, setSection] = useState<'account' | 'about'>('account');
  const [tradeName, setTradeName] = useState(settings?.tradeName || '');
  const [newPin, setNewPin] = useState(settings?.pinCode || '');
  const [secA1, setSecA1] = useState(settings?.securityQuestions?.[0]?.answer || '');
  const [secA2, setSecA2] = useState(settings?.securityQuestions?.[1]?.answer || '');
  const [secA3, setSecA3] = useState(settings?.securityQuestions?.[2]?.answer || '');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [companyLinks, setCompanyLinks] = useState<PaymentConfigRecord>(DEFAULT_PAYMENT_CONFIG);
  const [missingLinkMsg, setMissingLinkMsg] = useState<string | null>(null);

  useEffect(() => {
    fetchPaymentConfig().then(setCompanyLinks);
  }, []);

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
    <div className="fixed inset-0 z-[60] flex flex-col w-full h-[100dvh] bg-[#0A110D] text-[#E8F0EC] overflow-hidden">
      {/* Subtle Muted Olive Ambient Backdrop */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-28 right-1/4 h-72 w-72 rounded-full bg-[#1E4D36]/18 blur-[120px]" />
        <div className="absolute bottom-10 left-1/5 h-64 w-64 rounded-full bg-[#163828]/14 blur-[110px]" />
      </div>

      {/* Full-Screen Sticky Header */}
      <header className="relative z-10 shrink-0 border-b border-white/10 bg-[#0A110D]/95 backdrop-blur-xl pt-safe">
        <div className="mx-auto w-full max-w-4xl px-3.5 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (section === 'about') {
                  setSection('account');
                } else {
                  onClose();
                }
              }}
              className="glass-key min-h-[36px] inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-extrabold text-white shrink-0"
              aria-label="رجوع"
            >
              <ArrowRight className="h-4 w-4 text-[#6CC497]" />
              <span>رجوع</span>
            </button>
            <h2 className="text-sm sm:text-base font-extrabold text-[#E8F0EC] truncate">
              {section === 'about' ? 'من نحن' : 'الإعدادات'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-white/10 shrink-0"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="mx-auto w-full max-w-4xl px-3.5 sm:px-6 pb-2.5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSection('account')}
            className={`flex-1 min-h-[38px] rounded-xl text-xs font-extrabold transition ${
              section === 'account'
                ? 'emerald-key text-white'
                : 'glass-key text-[#9BB3A4]'
            }`}
          >
            إعدادات الحساب
          </button>
          <button
            type="button"
            onClick={() => setSection('about')}
            className={`flex-1 min-h-[38px] rounded-xl text-xs font-extrabold transition inline-flex items-center justify-center gap-1.5 ${
              section === 'about'
                ? 'emerald-key text-white'
                : 'glass-key text-[#9BB3A4]'
            }`}
          >
            <Info className="h-3.5 w-3.5" />
            <span>من نحن</span>
          </button>
        </div>
      </header>

      {/* Full-Screen Scrollable Content */}
      <main className="relative z-10 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-4xl px-3.5 sm:px-6 py-4 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] space-y-4">
          {section === 'account' ? (
            <>
              {statusMsg && (
                <div className="rounded-xl border border-[#6CC497]/40 bg-[#255C40]/25 p-3 text-xs font-bold text-[#B6C9BD]">
                  {statusMsg}
                </div>
              )}

              {isPreviewMode || !settings ? (
                <div className="rounded-2xl border border-[#EAB308]/40 bg-[#EAB308]/10 p-4 space-y-3 text-center">
                  <p className="text-xs sm:text-sm font-extrabold text-[#FEF08A] leading-relaxed">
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
                      <span>ابدأ العمل الآن مع كاش داش</span>
                    </button>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSaveSettings} className="space-y-3">
                  <div>
                    <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#9BB3A4] mb-1">
                      <Store className="h-3.5 w-3.5 text-[#6CC497]" />
                      <span>اسم التجارة / التاجر (يظهر على الفواتير)</span>
                    </label>
                    <input
                      required
                      type="text"
                      value={tradeName}
                      onChange={(e) => setTradeName(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs sm:text-sm font-bold text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                    />
                  </div>

                  <div>
                    <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#9BB3A4] mb-1">
                      <KeyRound className="h-3.5 w-3.5 text-[#6CC497]" />
                      <span>تغيير الباسوورد (4 أرقام)</span>
                    </label>
                    <input
                      required
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#0C1510] px-3 font-num text-base font-extrabold tracking-widest text-center text-[#6CC497] outline-none focus:border-[#6CC497]"
                    />
                  </div>

                  {/* Optional Security Questions for PIN Recovery */}
                  <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#6CC497]">
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                      <span>أسئلة الأمان لاسترجاع الباسوورد (اختياري)</span>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#9BB3A4] mb-1">
                        ١. {DEFAULT_SECURITY_QUESTIONS[0]}
                      </label>
                      <input
                        type="text"
                        value={secA1}
                        onChange={(e) => setSecA1(e.target.value)}
                        placeholder="اختياري..."
                        className="w-full min-h-[38px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs font-semibold text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#9BB3A4] mb-1">
                        ٢. {DEFAULT_SECURITY_QUESTIONS[1]}
                      </label>
                      <input
                        type="text"
                        value={secA2}
                        onChange={(e) => setSecA2(e.target.value)}
                        placeholder="اختياري..."
                        className="w-full min-h-[38px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs font-semibold text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#9BB3A4] mb-1">
                        ٣. {DEFAULT_SECURITY_QUESTIONS[2]}
                      </label>
                      <input
                        type="text"
                        value={secA3}
                        onChange={(e) => setSecA3(e.target.value)}
                        placeholder="اختياري..."
                        className="w-full min-h-[38px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs font-semibold text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="emerald-key w-full min-h-[44px] rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5"
                  >
                    <Check className="h-4 w-4" />
                    <span>حفظ الإعدادات</span>
                  </button>
                </form>
              )}

              {/* About Us Quick Entry Button */}
              <button
                type="button"
                onClick={() => setSection('about')}
                className="glass-key w-full rounded-2xl p-3.5 flex items-center justify-between gap-3 text-right hover:border-[#6CC497]/35"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#255C40]/40 border border-[#6CC497]/30 shrink-0">
                    <Building2 className="h-5 w-5 text-[#6CC497]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-extrabold text-white">من نحن</p>
                    <p dir="ltr" className="text-[11px] font-bold text-[#9BB3A4] truncate">
                      Emperor Software Development
                    </p>
                  </div>
                </div>
                <ChevronLeft className="h-4 w-4 text-[#8CA697] shrink-0" />
              </button>

              {/* Cloud Account Info */}
              <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5 space-y-1.5">
                <h3 className="text-xs sm:text-sm font-extrabold text-[#6CC497] flex items-center gap-1.5">
                  <Cloud className="h-4 w-4" />
                  <span>حفظ سحابي تلقائي لحسابك</span>
                </h3>
                <p className="text-[11px] text-[#9BB3A4] leading-relaxed">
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
                className="glass-key w-full min-h-[44px] rounded-2xl text-xs sm:text-sm font-extrabold text-[#E8F0EC] flex items-center justify-center gap-2"
              >
                <Share2 className="h-4 w-4 text-[#6CC497]" />
                <span>نسخ ومشاركة رابط التطبيق</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSubscription();
                }}
                className="white-key w-full min-h-[46px] rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2"
              >
                <Crown className="h-4 w-4 text-[#B45309]" />
                <span>الاشتراكات وتفعيل الحساب</span>
              </button>
            </>
          ) : (
            /* About Us — Emperor Software Development */
            <div className="space-y-4">
              <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4 border border-[#D4AF37]/30 text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#255C40] to-[#0E1E15] border border-[#D4AF37]/50 shadow-xl">
                  <span dir="ltr" className="text-lg font-extrabold tracking-wider text-[#F6DE86]">
                    ESD
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h3
                    dir="ltr"
                    className="text-lg sm:text-2xl font-extrabold tracking-tight text-white"
                  >
                    Emperor Software Development
                  </h3>
                  <p className="text-xs sm:text-sm font-extrabold text-[#EAB308]">
                    شركة برمجيات متأسسة منذ عام 2018
                  </p>
                </div>

                <p className="text-xs sm:text-sm text-[#B6C9BD] leading-relaxed max-w-2xl mx-auto">
                  شركة متخصصة في تطوير التطبيقات والأنظمة البرمجية التجارية والمحاسبية منذ عام{' '}
                  <strong className="font-num text-white">2018</strong>، ولدينا العديد من المشاريع والأنظمة البرمجية الناجحة المصممة بأعلى معايير الجودة والسرعة لخدمة الأعمال والتجار.
                </p>
              </div>

              {missingLinkMsg && (
                <div className="rounded-xl border border-[#EAB308]/40 bg-[#EAB308]/12 px-3 py-2 text-xs font-bold text-[#FEF08A] text-center">
                  {missingLinkMsg}
                </div>
              )}

              {/* 4 Social & Contact Icon Cards */}
              <div className="space-y-2">
                <p className="text-xs font-extrabold text-[#9BB3A4]">
                  تواصل معنا وتابع مشاريعنا:
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {/* Facebook */}
                  {facebookHref ? (
                    <a
                      href={facebookHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="glass-key rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 text-center hover:border-[#1877F2]/60"
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1877F2] text-white shadow-lg">
                        <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
                          <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.7V4.9c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2V11H7.5v3h2.7v8h3.3z" />
                        </svg>
                      </div>
                      <span className="text-xs font-extrabold text-white">فيسبوك</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleUnavailableSocialClick('فيسبوك')}
                      className="glass-key rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 text-center opacity-80"
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1877F2] text-white shadow-lg">
                        <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
                          <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.7V4.9c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2V11H7.5v3h2.7v8h3.3z" />
                        </svg>
                      </div>
                      <span className="text-xs font-extrabold text-white">فيسبوك</span>
                    </button>
                  )}

                  {/* TikTok */}
                  {tiktokHref ? (
                    <a
                      href={tiktokHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="glass-key rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 text-center hover:border-[#25F4EE]/50"
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#111111] border border-white/20 text-white shadow-lg">
                        <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
                          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .58.04.86.12V9.4a6.33 6.33 0 0 0-.86-.06A6.34 6.34 0 0 0 3 15.68 6.34 6.34 0 0 0 9.34 22a6.34 6.34 0 0 0 6.34-6.34V8.81a8.23 8.23 0 0 0 4.78 1.52V6.89c-.3 0-.59-.07-.87-.2z" />
                        </svg>
                      </div>
                      <span className="text-xs font-extrabold text-white">تيك توك</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleUnavailableSocialClick('تيك توك')}
                      className="glass-key rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 text-center opacity-80"
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#111111] border border-white/20 text-white shadow-lg">
                        <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
                          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .58.04.86.12V9.4a6.33 6.33 0 0 0-.86-.06A6.34 6.34 0 0 0 3 15.68 6.34 6.34 0 0 0 9.34 22a6.34 6.34 0 0 0 6.34-6.34V8.81a8.23 8.23 0 0 0 4.78 1.52V6.89c-.3 0-.59-.07-.87-.2z" />
                        </svg>
                      </div>
                      <span className="text-xs font-extrabold text-white">تيك توك</span>
                    </button>
                  )}

                  {/* WhatsApp */}
                  {whatsappHref ? (
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="glass-key rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 text-center hover:border-[#25D366]/60"
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#25D366] text-white shadow-lg">
                        <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
                          <path d="M12 2a10 10 0 0 0-8.62 15.08L2 22l5.06-1.33A10 10 0 1 0 12 2zm5.47 14.12c-.23.65-1.34 1.24-1.86 1.31-.48.07-1.09.1-1.76-.11-.4-.13-.92-.3-1.59-.59-2.8-1.21-4.63-4.05-4.77-4.24-.14-.19-1.14-1.52-1.14-2.9 0-1.38.72-2.06.98-2.34.26-.28.56-.35.75-.35h.54c.17 0 .41-.07.64.49.23.56.79 1.94.86 2.08.07.14.12.31.02.5-.09.19-.14.31-.28.47-.14.17-.29.37-.42.5-.14.14-.28.29-.12.56.16.28.72 1.19 1.55 1.93 1.07.95 1.97 1.25 2.25 1.39.28.14.44.12.6-.07.16-.19.7-.82.89-1.1.19-.28.37-.23.63-.14.26.09 1.63.77 1.91.91.28.14.47.21.54.33.07.12.07.68-.16 1.33z" />
                        </svg>
                      </div>
                      <span className="text-xs font-extrabold text-white">واتساب</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleUnavailableSocialClick('واتساب')}
                      className="glass-key rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 text-center opacity-80"
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#25D366] text-white shadow-lg">
                        <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
                          <path d="M12 2a10 10 0 0 0-8.62 15.08L2 22l5.06-1.33A10 10 0 1 0 12 2zm5.47 14.12c-.23.65-1.34 1.24-1.86 1.31-.48.07-1.09.1-1.76-.11-.4-.13-.92-.3-1.59-.59-2.8-1.21-4.63-4.05-4.77-4.24-.14-.19-1.14-1.52-1.14-2.9 0-1.38.72-2.06.98-2.34.26-.28.56-.35.75-.35h.54c.17 0 .41-.07.64.49.23.56.79 1.94.86 2.08.07.14.12.31.02.5-.09.19-.14.31-.28.47-.14.17-.29.37-.42.5-.14.14-.28.29-.12.56.16.28.72 1.19 1.55 1.93 1.07.95 1.97 1.25 2.25 1.39.28.14.44.12.6-.07.16-.19.7-.82.89-1.1.19-.28.37-.23.63-.14.26.09 1.63.77 1.91.91.28.14.47.21.54.33.07.12.07.68-.16 1.33z" />
                        </svg>
                      </div>
                      <span className="text-xs font-extrabold text-white">واتساب</span>
                    </button>
                  )}

                  {/* Website */}
                  {websiteHref ? (
                    <a
                      href={websiteHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="glass-key rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 text-center hover:border-[#6CC497]/60"
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#255C40] border border-[#6CC497]/40 text-[#86EFAC] shadow-lg">
                        <Globe className="h-6 w-6" />
                      </div>
                      <span className="text-xs font-extrabold text-white">الموقع الإلكتروني</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleUnavailableSocialClick('الموقع الإلكتروني')}
                      className="glass-key rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 text-center opacity-80"
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#255C40] border border-[#6CC497]/40 text-[#86EFAC] shadow-lg">
                        <Globe className="h-6 w-6" />
                      </div>
                      <span className="text-xs font-extrabold text-white">الموقع الإلكتروني</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
