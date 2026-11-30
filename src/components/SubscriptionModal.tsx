import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ImagePlus,
  MessageCircle,
  Smartphone,
  X,
  XCircle,
} from 'lucide-react';
import {
  compressReceiptImage,
  DEFAULT_PAYMENT_CONFIG,
  fetchPaymentConfig,
  loadLocalPendingInfo,
  saveLocalPendingInfo,
  SUBSCRIPTION_PLANS,
  submitSubscriptionRequest,
  subscribeMySubscription,
  type PaymentConfigRecord,
  type SubscriptionPlanType,
  type UserSubscriptionRecord,
} from '../db/subscriptionDb';
import { normalizeNumericInput } from '../utils/formatters';
import { buildWhatsAppSendUrl } from '../utils/pushNotifications';
import type { AccessState } from '../utils/deviceTrial';

interface SubscriptionModalProps {
  tradeName: string;
  accessState?: AccessState;
  onClose: () => void;
}

function dataUrlToFile(dataUrl: string, fileName: string): File | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const bstr = atob(parts[1]);
    const u8arr = new Uint8Array(bstr.length);
    for (let i = 0; i < bstr.length; i += 1) {
      u8arr[i] = bstr.charCodeAt(i);
    }
    return new File([u8arr], fileName, { type: mime });
  } catch {
    return null;
  }
}

export const SubscriptionModal: React.FC<SubscriptionModalProps> = ({
  tradeName,
  accessState,
  onClose,
}) => {
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanType>('semi_annual');
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfigRecord>(DEFAULT_PAYMENT_CONFIG);
  const [sub, setSub] = useState<UserSubscriptionRecord | null>(null);
  const [pendingLocal, setPendingLocal] = useState(() => loadLocalPendingInfo());

  const [merchantName, setMerchantName] = useState(tradeName || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'instapay' | 'voda' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    fetchPaymentConfig().then(setPaymentConfig);
    const unsub = subscribeMySubscription(
      (record) => {
        setSub(record);
        const curPending = loadLocalPendingInfo();
        if (record && curPending && record.lastRequestId === curPending.requestId) {
          saveLocalPendingInfo(null);
          setPendingLocal(null);
        }
      },
      () => {
        // Offline safe
      }
    );
    return () => unsub();
  }, []);

  const isPendingCurrent = Boolean(
    pendingLocal && (!sub || sub.lastRequestId !== pendingLocal.requestId)
  );

  const handleCopyNumber = async (type: 'instapay' | 'voda', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(type);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard restricted
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    try {
      const compressed = await compressReceiptImage(file);
      setReceiptDataUrl(compressed);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر قراءة صورة الإيصال.',
      });
    }
  };

  const activePlan = SUBSCRIPTION_PLANS[selectedPlan];
  const samePaymentNumber =
    paymentConfig.instapayNumber.trim() === paymentConfig.vodafoneCashNumber.trim();

  const buildWhatsappText = (name: string, phone: string, plan: typeof activePlan) =>
    [
      `طلب اشتراك جديد — Cash Dash`,
      `الاسم: ${name}`,
      phone ? `رقم الواتساب: ${phone}` : '',
      `الباقة: ${plan.title} (${plan.badge})`,
      `مرفق صورة إيصال الدفع للتفعيل.`,
    ]
      .filter(Boolean)
      .join('\n');

  const whatsappDisplayName = (
    merchantName.trim() ||
    pendingLocal?.tradeName ||
    tradeName ||
    'عميل Cash Dash'
  ).trim();
  const whatsappPhoneDisplay = (
    normalizeNumericInput(customerPhone).trim() ||
    pendingLocal?.customerPhone ||
    ''
  ).trim();
  const whatsappPlan = pendingLocal
    ? SUBSCRIPTION_PLANS[pendingLocal.planType] || activePlan
    : activePlan;
  const whatsappMessage = buildWhatsappText(
    whatsappDisplayName,
    whatsappPhoneDisplay,
    whatsappPlan
  );
  const whatsappSendUrl = buildWhatsAppSendUrl(
    paymentConfig.adminWhatsappNumber || paymentConfig.vodafoneCashNumber,
    whatsappMessage
  );

  const handleSubmitAndWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = merchantName.trim();
    const cleanPhone = normalizeNumericInput(customerPhone).replace(/\s+/g, '');

    if (!cleanName) {
      setFeedback({ type: 'err', text: 'يرجى كتابة اسمك أو اسم المحل.' });
      return;
    }
    if (cleanPhone.length < 8) {
      setFeedback({ type: 'err', text: 'يرجى كتابة رقم هاتف صحيح عليه واتساب.' });
      return;
    }
    if (!receiptDataUrl) {
      setFeedback({ type: 'err', text: 'يرجى رفع صورة إيصال الدفع أولاً.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    const savedReceiptUrl = receiptDataUrl;
    const msgToSend = buildWhatsappText(cleanName, cleanPhone, activePlan);

    try {
      await submitSubscriptionRequest({
        tradeName: cleanName,
        customerPhone: cleanPhone,
        planType: selectedPlan,
        receiptProof: savedReceiptUrl,
      });
      setPendingLocal(loadLocalPendingInfo());
      setReceiptDataUrl('');

      // Try native share with the receipt image + text (sends actual photo + details to WhatsApp on mobile)
      let sharedWithImage = false;
      const receiptFile = dataUrlToFile(savedReceiptUrl, `CashDash-Receipt-${Date.now()}.jpg`);
      if (
        receiptFile &&
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        (!navigator.canShare || navigator.canShare({ files: [receiptFile] }))
      ) {
        try {
          await navigator.share({
            title: 'طلب اشتراك Cash Dash',
            text: msgToSend,
            files: [receiptFile],
          });
          sharedWithImage = true;
        } catch {
          // User closed share sheet or desktop unsupported; fallback link shown below
        }
      }

      setFeedback({
        type: 'ok',
        text: sharedWithImage
          ? 'تم إرسال طلبك وصورة الدفع بنجاح — سيتم التفعيل فور المراجعة.'
          : 'تم تسجيل طلبك وصورة الدفع بنجاح! اضغط بالأسفل لفتح واتساب الإدارة مباشرة وإرسال الصورة.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر إرسال الطلب، تأكد من الاتصال بالإنترنت.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col w-full h-[100dvh] bg-[#0A110D] text-[#E8F0EC] overflow-hidden">
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-28 right-1/4 h-72 w-72 rounded-full bg-[#1E4D36]/18 blur-[120px]" />
        <div className="absolute bottom-10 left-1/5 h-64 w-64 rounded-full bg-[#163828]/14 blur-[110px]" />
      </div>

      {/* Header */}
      <header className="relative z-10 shrink-0 border-b border-white/10 bg-[#0A110D]/95 backdrop-blur-xl pt-safe">
        <div className="mx-auto w-full max-w-3xl px-3.5 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="glass-key min-h-[38px] inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-extrabold text-white shrink-0"
              aria-label="رجوع"
            >
              <ArrowRight className="h-4 w-4 text-[#6CC497]" />
              <span>رجوع</span>
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <Crown className="h-5 w-5 text-[#EAB308] shrink-0" />
              <h2 className="text-sm sm:text-base font-extrabold text-[#E8F0EC] truncate">
                اشتراك Cash Dash
              </h2>
            </div>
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
      </header>

      {/* Simplified Single-Flow Scrollable Content */}
      <main className="relative z-10 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-3xl px-3.5 sm:px-6 py-4 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] space-y-3.5">
          {/* Live Status Card */}
          <div className="rounded-2xl border border-white/15 bg-black/30 p-3 space-y-2">
            {isPendingCurrent ? (
              <>
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[#EAB308] shrink-0" />
                  <p className="text-xs sm:text-sm font-extrabold text-[#EAB308]">
                    طلبك قيد المراجعة الآن
                  </p>
                </div>
                {whatsappSendUrl && (
                  <a
                    href={whatsappSendUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[42px] rounded-xl bg-[#25D366] text-[#052311] px-3 text-xs font-extrabold flex items-center justify-center gap-2 shadow-md"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>إرسال الصورة والطلب عبر واتساب</span>
                  </a>
                )}
              </>
            ) : sub?.status === 'active' && accessState?.phase !== 'sub_expired' ? (
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#6CC497] shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <p className="text-xs sm:text-sm font-extrabold text-[#6CC497]">
                    تم تفعيل الاشتراك ✅ ({SUBSCRIPTION_PLANS[sub.planType]?.title})
                  </p>
                  <p className="text-[#B6C9BD]">
                    من <strong className="font-num">{sub.startDate}</strong> حتى{' '}
                    <strong className="font-num text-[#EAB308]">{sub.endDate}</strong>
                  </p>
                </div>
              </div>
            ) : sub?.status === 'canceled' ? (
              <div className="flex items-start gap-2">
                <XCircle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <p className="text-xs sm:text-sm font-extrabold text-amber-300">
                    تم إلغاء الاشتراك
                  </p>
                  <p className="text-amber-100/80">
                    {sub.adminNote || 'يمكنك الاشتراك أو التجديد الآن.'}
                  </p>
                </div>
              </div>
            ) : sub?.status === 'rejected' ? (
              <div className="flex items-start gap-2">
                <XCircle className="h-4 w-4 text-rose-300 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <p className="text-xs sm:text-sm font-extrabold text-rose-300">
                    تم رفض الطلب السابق
                  </p>
                  <p className="text-rose-200/85">
                    {sub.adminNote || 'يرجى التأكد من صورة التحويل وإعادة الإرسال.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#E8F0EC]">
                  <CalendarCheck className="h-4 w-4 text-[#EAB308] shrink-0" />
                  <span>{accessState?.badgeText || 'اختر الباقة وحوّل ثم أرسل عبر واتساب'}</span>
                </span>
              </div>
            )}
          </div>

          {feedback && (
            <div
              className={`rounded-2xl border p-3 text-xs font-bold leading-relaxed space-y-2.5 ${
                feedback.type === 'ok'
                  ? 'border-[#6CC497]/40 bg-[#255C40]/25 text-[#B6C9BD]'
                  : 'border-rose-400/40 bg-rose-950/35 text-rose-200'
              }`}
            >
              <p>{feedback.text}</p>
              {feedback.type === 'ok' && whatsappSendUrl && (
                <a
                  href={whatsappSendUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] rounded-xl bg-[#25D366] text-[#052311] px-3.5 text-xs font-extrabold flex items-center justify-center gap-2 shadow-md"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>فتح واتساب الإدارة الآن</span>
                </a>
              )}
            </div>
          )}

          {/* 2 Clean Plan Cards */}
          <div className="grid grid-cols-2 gap-2.5">
            {(['semi_annual', 'annual'] as SubscriptionPlanType[]).map((key) => {
              const plan = SUBSCRIPTION_PLANS[key];
              const active = selectedPlan === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedPlan(key)}
                  className={`rounded-2xl p-3.5 text-right transition border ${
                    active
                      ? 'border-[#EAB308]/85 bg-[#EAB308]/12 shadow-md'
                      : 'border-white/15 bg-black/30 hover:border-white/25'
                  }`}
                >
                  <p className="text-xs sm:text-sm font-extrabold text-[#E8F0EC]">
                    {key === 'semi_annual' ? 'نصف سنوي (6 شهور)' : 'سنوي (سنة كاملة)'}
                  </p>
                  <p className="font-num text-lg sm:text-xl font-extrabold text-[#EAB308] mt-1 tabular-nums">
                    {plan.badge}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Single Compact Payment Transfer Number */}
          <div className="rounded-2xl border border-white/10 bg-black/30 p-3 space-y-2">
            {samePaymentNumber ? (
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="block text-[11px] font-bold text-[#8CA697]">
                    رقم التحويل (فودافون كاش / إنستا باي)
                  </span>
                  <span className="font-num text-base font-extrabold text-[#EAB308] tabular-nums" dir="ltr">
                    {paymentConfig.vodafoneCashNumber}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyNumber('voda', paymentConfig.vodafoneCashNumber)}
                  className="glass-key min-h-[36px] rounded-xl px-3 text-xs font-extrabold text-[#E8F0EC] inline-flex items-center gap-1.5"
                >
                  {copiedKey === 'voda' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#6CC497]" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-[#EAB308]" />
                      <span>نسخ الرقم</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="block text-[10px] font-bold text-[#8CA697]">إنستا باي (InstaPay)</span>
                    <span className="font-num text-sm font-extrabold text-[#EAB308]" dir="ltr">
                      {paymentConfig.instapayNumber}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyNumber('instapay', paymentConfig.instapayNumber)}
                    className="glass-key min-h-[34px] rounded-lg px-2.5 text-[11px] font-extrabold text-[#E8F0EC] inline-flex items-center gap-1"
                  >
                    {copiedKey === 'instapay' ? <Check className="h-3 w-3 text-[#6CC497]" /> : <Copy className="h-3 w-3 text-[#EAB308]" />}
                    <span>{copiedKey === 'instapay' ? 'تم النسخ' : 'نسخ'}</span>
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                  <div>
                    <span className="block text-[10px] font-bold text-[#8CA697]">فودافون كاش (Vodafone Cash)</span>
                    <span className="font-num text-sm font-extrabold text-[#EAB308]" dir="ltr">
                      {paymentConfig.vodafoneCashNumber}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyNumber('voda', paymentConfig.vodafoneCashNumber)}
                    className="glass-key min-h-[34px] rounded-lg px-2.5 text-[11px] font-extrabold text-[#E8F0EC] inline-flex items-center gap-1"
                  >
                    {copiedKey === 'voda' ? <Check className="h-3 w-3 text-[#6CC497]" /> : <Copy className="h-3 w-3 text-[#EAB308]" />}
                    <span>{copiedKey === 'voda' ? 'تم النسخ' : 'نسخ'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Minimal 3-Field Form + Single WhatsApp Submit CTA */}
          <form onSubmit={handleSubmitAndWhatsApp} className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-[#B6C9BD] mb-1">
                الاسم أو اسم المحل *
              </label>
              <input
                required
                type="text"
                value={merchantName}
                onChange={(e) => setMerchantName(e.target.value)}
                placeholder="اكتب اسمك هنا"
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#0C1510] px-3.5 text-sm font-bold text-[#E8F0EC] outline-none focus:border-[#6CC497]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#B6C9BD] mb-1">
                رقم الهاتف (عليه واتساب) *
              </label>
              <div className="relative">
                <Smartphone className="h-4 w-4 absolute right-3.5 top-3.5 text-[#8CA697]" />
                <input
                  required
                  type="tel"
                  inputMode="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="01xxxxxxxxx"
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#0C1510] pr-10 pl-3.5 font-num text-sm font-bold text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#B6C9BD] mb-1">
                صورة إيصال الدفع *
              </label>
              <label className="glass-key min-h-[48px] rounded-xl px-4 py-2.5 flex items-center justify-center gap-2 cursor-pointer text-xs sm:text-sm font-extrabold text-[#EAB308]">
                <ImagePlus className="h-4 w-4" />
                <span>{receiptDataUrl ? 'تغيير صورة الدفع' : 'رفع صورة الدفع'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              {receiptDataUrl && (
                <div className="relative mt-2 rounded-xl overflow-hidden border border-[#EAB308]/35 bg-black/50 p-2">
                  <button
                    type="button"
                    onClick={() => setReceiptDataUrl('')}
                    className="absolute top-2.5 left-2.5 rounded-full bg-black/80 text-white p-1 hover:bg-rose-600"
                    aria-label="إزالة الصورة"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                  <img
                    src={receiptDataUrl}
                    alt="صورة إيصال الدفع"
                    className="max-h-44 w-full object-contain rounded-lg"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-2xl bg-[#25D366] hover:bg-[#20BD5A] text-[#052311] text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg transition disabled:opacity-50"
            >
              <MessageCircle className="h-5 w-5" />
              <span>
                {submitting
                  ? 'جاري إرسال الطلب...'
                  : `إرسال الطلب وصورة الدفع عبر واتساب (${activePlan.badge})`}
              </span>
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
