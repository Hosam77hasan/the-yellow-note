import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ImagePlus,
  MessageCircle,
  Send,
  Smartphone,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import {
  compressReceiptImage,
  DEFAULT_PAYMENT_CONFIG,
  fetchPaymentConfig,
  getOrCreateClientKey,
  loadLocalPendingInfo,
  SUBSCRIPTION_PLANS,
  submitSubscriptionRequest,
  subscribeMySubscription,
  type PaymentConfigRecord,
  type SubscriptionPlanType,
  type UserSubscriptionRecord,
} from '../db/subscriptionDb';
import { normalizeNumericInput } from '../utils/formatters';
import { buildWhatsAppSendUrl, registerDevicePush } from '../utils/pushNotifications';
import type { AccessState } from '../utils/deviceTrial';

interface SubscriptionModalProps {
  tradeName: string;
  accessState?: AccessState;
  onClose: () => void;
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
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    fetchPaymentConfig().then(setPaymentConfig);
    const unsub = subscribeMySubscription(
      (record) => {
        setSub(record);
      },
      () => {
        // Keep graceful local status if offline
      }
    );
    return () => unsub();
  }, []);

  const handleCopyNumber = async (type: 'instapay' | 'voda', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(type);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleEnablePush = async () => {
    const clientKey = getOrCreateClientKey();
    const res = await registerDevicePush({ role: 'customer', clientKey });
    setPushStatusMsg(res.message);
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
        text: err instanceof Error ? err.message : 'تعذر معالجة صورة الإيصال.',
      });
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = merchantName.trim();
    const cleanPhone = normalizeNumericInput(customerPhone).replace(/\s+/g, '');

    if (!cleanName) {
      setFeedback({ type: 'err', text: 'يرجى كتابة اسمك أو اسم المحل.' });
      return;
    }
    if (cleanPhone.length < 8) {
      setFeedback({ type: 'err', text: 'يرجى كتابة رقم هاتف صحيح.' });
      return;
    }
    if (!receiptDataUrl) {
      setFeedback({ type: 'err', text: 'يرجى رفع صورة إيصال الدفع أولاً.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      await submitSubscriptionRequest({
        tradeName: cleanName,
        customerPhone: cleanPhone,
        planType: selectedPlan,
        receiptProof: receiptDataUrl,
      });
      setPendingLocal(loadLocalPendingInfo());
      setReceiptDataUrl('');

      // Request notification permission nicely if not yet asked so user gets activation alert
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        const clientKey = getOrCreateClientKey();
        registerDevicePush({ role: 'customer', clientKey })
          .then((res) => setPushStatusMsg(res.message))
          .catch(() => {});
      }

      setFeedback({
        type: 'ok',
        text: 'تم إرسال وتأكيد الدفع بنجاح! جاري مراجعة صورة الإيصال وسيصلك إشعار فور التفعيل.',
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

  const activePlan = SUBSCRIPTION_PLANS[selectedPlan];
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
  const whatsappMessage = [
    `طلب اشتراك جديد في Cash Dash`,
    `الاسم: ${whatsappDisplayName}`,
    whatsappPhoneDisplay ? `رقم الهاتف: ${whatsappPhoneDisplay}` : '',
    `الباقة: ${whatsappPlan.label} (${whatsappPlan.badge})`,
    `مرفق صورة إيصال الدفع لتفعيل الاشتراك.`,
  ]
    .filter(Boolean)
    .join('\n');
  const whatsappSendUrl = buildWhatsAppSendUrl(
    paymentConfig.adminWhatsappNumber || paymentConfig.vodafoneCashNumber,
    whatsappMessage
  );

  return (
    <div className="fixed inset-0 z-[60] flex flex-col w-full h-[100dvh] bg-[#0A110D] text-[#E8F0EC] overflow-hidden">
      {/* Subtle Muted Olive Ambient Backdrop */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-28 right-1/4 h-72 w-72 rounded-full bg-[#1E4D36]/18 blur-[120px]" />
        <div className="absolute bottom-10 left-1/5 h-64 w-64 rounded-full bg-[#163828]/14 blur-[110px]" />
      </div>

      {/* Full-Screen Sticky Header (Flush to top edge, zero empty space above) */}
      <header className="relative z-10 shrink-0 border-b border-white/10 bg-[#0A110D]/95 backdrop-blur-xl pt-safe">
        <div className="mx-auto w-full max-w-4xl px-3.5 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="glass-key min-h-[36px] inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-extrabold text-white shrink-0"
              aria-label="رجوع"
            >
              <ArrowRight className="h-4 w-4 text-[#6CC497]" />
              <span>رجوع</span>
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <Crown className="h-5 w-5 text-[#EAB308] shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-extrabold text-[#E8F0EC] truncate">
                  اشتراك Cash Dash
                </h2>
                <p className="text-[11px] text-[#8CA697] truncate">
                  خصم خاص لفترة محدودة — بدون تسجيل معقد
                </p>
              </div>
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

      {/* Full-Screen Scrollable Content */}
      <main className="relative z-10 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-4xl px-3.5 sm:px-6 py-4 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] space-y-3.5">
          {feedback && (
            <div
              className={`rounded-xl border p-3 text-xs font-bold leading-relaxed space-y-2.5 ${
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
                  className="w-full min-h-[42px] rounded-xl bg-[#25D366] text-[#052311] px-3.5 text-xs font-extrabold flex items-center justify-center gap-2 shadow-md"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>إرسال صورة الدفع وطلب التفعيل عبر واتساب الآن</span>
                </a>
              )}
            </div>
          )}

          {/* Current Subscription Live Status */}
          <div className="rounded-2xl border border-white/15 bg-black/30 p-3 space-y-1.5">
            {accessState && (
              <div
                className={`rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold mb-1.5 ${
                  accessState.isLocked
                    ? 'bg-rose-500/20 text-rose-200 border border-rose-400/35'
                    : accessState.showWarningBanner
                      ? 'bg-[#EAB308]/20 text-[#FEF08A] border border-[#EAB308]/40'
                      : 'bg-[#255C40]/35 text-[#86EFAC] border border-[#6CC497]/30'
                }`}
              >
                {accessState.badgeText}
              </div>
            )}
            {sub?.status === 'active' && accessState?.phase !== 'sub_expired' ? (
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#6CC497] shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <p className="text-xs sm:text-sm font-extrabold text-[#6CC497]">
                    اشتراكك مفعّل ({SUBSCRIPTION_PLANS[sub.planType]?.title})
                  </p>
                  <p className="text-[#B6C9BD]">
                    تاريخ الدفع/التفعيل: <strong className="font-num">{sub.startDate}</strong>
                  </p>
                  <p className="text-[#B6C9BD]">
                    تاريخ الانتهاء: <strong className="font-num text-[#EAB308]">{sub.endDate}</strong>
                  </p>
                  {sub.adminNote && <p className="text-[#8CA697]">{sub.adminNote}</p>}
                </div>
              </div>
            ) : sub?.status === 'canceled' ? (
              <div className="flex items-start gap-2">
                <XCircle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <p className="text-xs sm:text-sm font-extrabold text-amber-300">تم إلغاء الاشتراك</p>
                  <p className="text-amber-100/80">{sub.adminNote || 'يمكنك الاشتراك أو التجديد في أي وقت.'}</p>
                </div>
              </div>
            ) : sub?.status === 'rejected' ? (
              <div className="flex items-start gap-2">
                <XCircle className="h-4 w-4 text-rose-300 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <p className="text-xs sm:text-sm font-extrabold text-rose-300">تم رفض الإيصال السابق</p>
                  <p className="text-rose-200/85">{sub.adminNote}</p>
                </div>
              </div>
            ) : pendingLocal ? (
              <div className="space-y-2.5">
                <div className="flex items-start gap-2">
                  <Clock className="h-4 w-4 text-[#EAB308] shrink-0 mt-0.5" />
                  <div className="text-xs space-y-0.5">
                    <p className="text-xs sm:text-sm font-extrabold text-[#EAB308]">طلبك قيد المراجعة الآن</p>
                    <p className="text-[#9BB3A4]">
                      تم إرسال صورة الدفع بتاريخ <span className="font-num">{pendingLocal.submittedAt}</span> وجاري المراجعة.
                    </p>
                  </div>
                </div>
                {whatsappSendUrl && (
                  <a
                    href={whatsappSendUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[40px] rounded-xl bg-[#25D366] text-[#052311] px-3 text-xs font-extrabold flex items-center justify-center gap-2 shadow-md"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>تأكيد الطلب وإرفاق صورة الدفع عبر واتساب</span>
                  </a>
                )}
              </div>
            ) : (
              <div className="flex items-start gap-2">
                <CalendarCheck className="h-4 w-4 text-[#EAB308] shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <p className="text-xs sm:text-sm font-extrabold text-[#E8F0EC]">
                    اختر الباقة وحوّل على إنستا باي أو فودافون كاش
                  </p>
                  <p className="text-[11px] text-[#8CA697]">
                    بعد التحويل اكتب اسمك ورقم هاتفك وارفع صورة الإيصال ليصلك إشعار التفعيل فوراً.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* 2 Plans */}
          <div className="grid grid-cols-2 gap-2">
            {(['semi_annual', 'annual'] as SubscriptionPlanType[]).map((key) => {
              const plan = SUBSCRIPTION_PLANS[key];
              const active = selectedPlan === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedPlan(key)}
                  className={`relative rounded-2xl p-3 text-right transition border ${
                    active
                      ? 'border-[#EAB308]/80 bg-[#EAB308]/10'
                      : 'border-white/15 bg-black/30 hover:border-white/25'
                  }`}
                >
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#255C40] px-1.5 py-0.5 text-[10px] font-extrabold text-white mb-1">
                    <Sparkles className="h-2.5 w-2.5" />
                    <span>{plan.promoTag}</span>
                  </span>
                  <p className="text-xs font-extrabold text-[#E8F0EC]">{plan.title}</p>
                  <p className="font-num text-base sm:text-lg font-extrabold text-[#EAB308] mt-0.5">
                    {plan.badge}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Payment Accounts (InstaPay + Vodafone Cash) */}
          <div className="rounded-2xl border border-white/10 bg-black/30 p-3 space-y-2">
            <p className="text-xs font-extrabold text-[#6CC497]">
              حسابات الدفع المعتمدة ({activePlan.badge}):
            </p>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0C1510] px-3 py-2">
              <div>
                <span className="block text-[10px] font-bold text-[#8CA697]">حساب إنستا باي (InstaPay)</span>
                <span className="font-num text-sm font-extrabold text-[#EAB308]" dir="ltr">
                  {paymentConfig.instapayNumber}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleCopyNumber('instapay', paymentConfig.instapayNumber)}
                className="glass-key min-h-[32px] rounded-lg px-2.5 text-[11px] font-extrabold text-[#E8F0EC] inline-flex items-center gap-1"
              >
                {copiedKey === 'instapay' ? (
                  <>
                    <Check className="h-3 w-3 text-[#6CC497]" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3 text-[#EAB308]" />
                    <span>نسخ</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0C1510] px-3 py-2">
              <div>
                <span className="block text-[10px] font-bold text-[#8CA697]">حساب فودافون كاش (Vodafone Cash)</span>
                <span className="font-num text-sm font-extrabold text-[#EAB308]" dir="ltr">
                  {paymentConfig.vodafoneCashNumber}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleCopyNumber('voda', paymentConfig.vodafoneCashNumber)}
                className="glass-key min-h-[32px] rounded-lg px-2.5 text-[11px] font-extrabold text-[#E8F0EC] inline-flex items-center gap-1"
              >
                {copiedKey === 'voda' ? (
                  <>
                    <Check className="h-3 w-3 text-[#6CC497]" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3 text-[#EAB308]" />
                    <span>نسخ</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Receipt Submission Form */}
          <form onSubmit={handleSubmitRequest} className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
                  اسمك أو اسم المحل *
                </label>
                <input
                  required
                  type="text"
                  value={merchantName}
                  onChange={(e) => setMerchantName(e.target.value)}
                  placeholder="مثال: سوبر ماركت البركة"
                  className="w-full min-h-[40px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs sm:text-sm font-bold text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
                  رقم هاتفك *
                </label>
                <div className="relative">
                  <Smartphone className="h-4 w-4 absolute right-3 top-3 text-[#8CA697]" />
                  <input
                    required
                    type="tel"
                    inputMode="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="01xxxxxxxxx"
                    className="w-full min-h-[40px] rounded-xl border border-white/15 bg-[#0C1510] pr-9 pl-3 font-num text-xs sm:text-sm font-bold text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
                رفع صورة إيصال الدفع (لقطة شاشة من فودافون كاش أو إنستا باي) *
              </label>
              <label className="glass-key min-h-[46px] rounded-xl px-4 py-2.5 flex items-center justify-center gap-2 cursor-pointer text-xs font-extrabold text-[#EAB308]">
                <ImagePlus className="h-4 w-4" />
                <span>{receiptDataUrl ? 'تغيير صورة الإيصال' : 'اختيار صورة الإيصال من الهاتف'}</span>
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
              className="white-key w-full min-h-[44px] rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span>
                {submitting
                  ? 'جاري إرسال وتأكيد الدفع...'
                  : `إرسال وتأكيد الدفع (${activePlan.badge})`}
              </span>
            </button>
          </form>

          {/* Direct WhatsApp Receipt Submission Option */}
          {whatsappSendUrl && (
            <a
              href={whatsappSendUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[44px] rounded-2xl bg-[#25D366]/18 border border-[#25D366]/55 text-[#86EFAC] px-4 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 hover:bg-[#25D366]/25 transition"
            >
              <MessageCircle className="h-4 w-4 text-[#25D366]" />
              <span>إرسال طلب الاشتراك وصورة الدفع عبر واتساب مباشرة</span>
            </a>
          )}

          {/* Notification Permission Button */}
          <div className="pt-0.5 space-y-1.5">
            <button
              type="button"
              onClick={handleEnablePush}
              className="glass-key w-full min-h-[38px] rounded-xl px-4 text-xs font-extrabold text-[#B6C9BD] flex items-center justify-center gap-2"
            >
              <Bell className="h-3.5 w-3.5 text-[#EAB308]" />
              <span>تفعيل إشعارات الموبايل ليصلك تنبيه التفعيل فوراً</span>
            </button>
            {pushStatusMsg && (
              <p className="text-[11px] text-center text-[#8CA697]">{pushStatusMsg}</p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
