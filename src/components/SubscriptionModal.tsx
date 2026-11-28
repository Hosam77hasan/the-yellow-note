import React, { useEffect, useState } from 'react';
import {
  Bell,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ImagePlus,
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
import { registerDevicePush } from '../utils/pushNotifications';

interface SubscriptionModalProps {
  tradeName: string;
  onClose: () => void;
}

export const SubscriptionModal: React.FC<SubscriptionModalProps> = ({
  tradeName,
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel flex max-h-[93vh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-3xl text-[#ECFDF5] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-emerald-400/20 px-5 py-4">
          <div className="flex items-center gap-2">
            <Crown className="h-5 w-5 text-[#FACC15]" />
            <div>
              <h2 className="text-lg font-extrabold text-[#FACC15]">اشتراك الكراسة الصفرا</h2>
              <p className="text-[11px] text-[#A7F3D0]/80">خصم خاص لفترة محدودة — بدون تسجيل معقد</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {feedback && (
            <div
              className={`rounded-2xl border p-3 text-xs font-bold leading-relaxed ${
                feedback.type === 'ok'
                  ? 'border-[#4ADE80]/50 bg-[#22C55E]/15 text-[#86EFAC]'
                  : 'border-rose-400/50 bg-rose-950/40 text-rose-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Current Subscription Live Status */}
          <div className="rounded-2xl border border-[#FACC15]/35 bg-black/40 p-4 space-y-2">
            {sub?.status === 'active' ? (
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-[#4ADE80] shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="text-sm font-extrabold text-[#4ADE80]">
                    اشتراكك مفعّل ({SUBSCRIPTION_PLANS[sub.planType]?.title})
                  </p>
                  <p className="text-[#D1FAE5]">
                    تاريخ الدفع/التفعيل: <strong className="font-num">{sub.startDate}</strong>
                  </p>
                  <p className="text-[#D1FAE5]">
                    تاريخ الانتهاء: <strong className="font-num text-[#FACC15]">{sub.endDate}</strong>
                  </p>
                  {sub.adminNote && <p className="text-[#A7F3D0]/80">{sub.adminNote}</p>}
                </div>
              </div>
            ) : sub?.status === 'canceled' ? (
              <div className="flex items-start gap-2.5">
                <XCircle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="text-sm font-extrabold text-amber-300">تم إلغاء الاشتراك</p>
                  <p className="text-amber-100/80">{sub.adminNote || 'يمكنك الاشتراك أو التجديد في أي وقت.'}</p>
                </div>
              </div>
            ) : sub?.status === 'rejected' ? (
              <div className="flex items-start gap-2.5">
                <XCircle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="text-sm font-extrabold text-rose-300">تم رفض الإيصال السابق</p>
                  <p className="text-rose-200/85">{sub.adminNote}</p>
                </div>
              </div>
            ) : pendingLocal ? (
              <div className="flex items-start gap-2.5">
                <Clock className="h-5 w-5 text-[#FACC15] shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="text-sm font-extrabold text-[#FACC15]">طلبك قيد المراجعة الآن</p>
                  <p className="text-[#A7F3D0]/85">
                    تم إرسال صورة الدفع بتاريخ <span className="font-num">{pendingLocal.submittedAt}</span> وجاري المراجعة.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2.5">
                <CalendarCheck className="h-5 w-5 text-[#FACC15] shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="text-sm font-extrabold text-[#ECFDF5]">
                    اختر الباقة وحوّل على إنستا باي أو فودافون كاش
                  </p>
                  <p className="text-[#A7F3D0]/80">
                    بعد التحويل اكتب اسمك ورقم هاتفك وارفع صورة الإيصال ليصلك إشعار التفعيل فوراً.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* 2 Tabs: Semi-Annual (300 EGP) & Annual (600 EGP) with Limited-Time Promo */}
          <div className="grid grid-cols-2 gap-2.5">
            {(['semi_annual', 'annual'] as SubscriptionPlanType[]).map((key) => {
              const plan = SUBSCRIPTION_PLANS[key];
              const active = selectedPlan === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedPlan(key)}
                  className={`relative rounded-2xl p-3.5 text-right transition border-2 ${
                    active
                      ? 'border-[#FACC15] bg-[#FACC15]/15 shadow-[0_0_20px_rgba(250,204,21,0.18)]'
                      : 'border-emerald-400/20 bg-black/35 hover:border-emerald-400/40'
                  }`}
                >
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[#22C55E] px-2 py-0.5 text-[10px] font-extrabold text-[#04130B] mb-1.5">
                    <Sparkles className="h-3 w-3" />
                    <span>{plan.promoTag}</span>
                  </span>
                  <p className="text-xs font-extrabold text-[#ECFDF5]">{plan.title}</p>
                  <p className="font-num text-xl font-extrabold text-[#FACC15] mt-1">
                    {plan.badge}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Payment Accounts (InstaPay + Vodafone Cash) */}
          <div className="rounded-2xl border border-emerald-400/25 bg-black/45 p-3.5 space-y-2.5">
            <p className="text-xs font-extrabold text-[#4ADE80]">
              حسابات الدفع المعتمدة ({activePlan.badge}):
            </p>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/20 bg-black/40 px-3 py-2.5">
              <div>
                <span className="block text-[11px] font-bold text-[#A7F3D0]">حساب إنستا باي (InstaPay)</span>
                <span className="font-num text-base font-extrabold text-[#FACC15]" dir="ltr">
                  {paymentConfig.instapayNumber}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleCopyNumber('instapay', paymentConfig.instapayNumber)}
                className="glass-key min-h-[34px] rounded-xl px-3 text-[11px] font-extrabold text-[#ECFDF5] inline-flex items-center gap-1"
              >
                {copiedKey === 'instapay' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#FACC15]" />
                    <span>نسخ</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/20 bg-black/40 px-3 py-2.5">
              <div>
                <span className="block text-[11px] font-bold text-[#A7F3D0]">حساب فودافون كاش (Vodafone Cash)</span>
                <span className="font-num text-base font-extrabold text-[#FACC15]" dir="ltr">
                  {paymentConfig.vodafoneCashNumber}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleCopyNumber('voda', paymentConfig.vodafoneCashNumber)}
                className="glass-key min-h-[34px] rounded-xl px-3 text-[11px] font-extrabold text-[#ECFDF5] inline-flex items-center gap-1"
              >
                {copiedKey === 'voda' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#FACC15]" />
                    <span>نسخ</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Receipt Submission Form (No Google Sign-In) */}
          <form onSubmit={handleSubmitRequest} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-[#D1FAE5] mb-1">
                  اسمك أو اسم المحل *
                </label>
                <input
                  required
                  type="text"
                  value={merchantName}
                  onChange={(e) => setMerchantName(e.target.value)}
                  placeholder="مثال: سوبر ماركت البركة"
                  className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 text-sm font-bold text-[#ECFDF5]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#D1FAE5] mb-1">
                  رقم هاتفك *
                </label>
                <div className="relative">
                  <Smartphone className="h-4 w-4 absolute right-3 top-3.5 text-[#86EFAC]" />
                  <input
                    required
                    type="tel"
                    inputMode="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="01xxxxxxxxx"
                    className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-black/40 pr-9 pl-3 font-num text-sm font-bold text-[#ECFDF5]"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#D1FAE5] mb-1.5">
                رفع صورة إيصال الدفع (لقطة شاشة من فودافون كاش أو إنستا باي) *
              </label>
              <label className="glass-key min-h-[52px] rounded-2xl px-4 py-3 flex items-center justify-center gap-2 cursor-pointer text-xs font-extrabold text-[#FACC15]">
                <ImagePlus className="h-5 w-5" />
                <span>{receiptDataUrl ? 'تغيير صورة الإيصال' : 'اختيار صورة الإيصال من الهاتف'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              {receiptDataUrl && (
                <div className="relative mt-2.5 rounded-2xl overflow-hidden border border-[#FACC15]/40 bg-black/50 p-2">
                  <button
                    type="button"
                    onClick={() => setReceiptDataUrl('')}
                    className="absolute top-3 left-3 rounded-full bg-black/80 text-white p-1.5 hover:bg-rose-600"
                    aria-label="إزالة الصورة"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <img
                    src={receiptDataUrl}
                    alt="صورة إيصال الدفع"
                    className="max-h-48 w-full object-contain rounded-xl"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="emerald-key w-full min-h-[48px] rounded-2xl text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span>
                {submitting
                  ? 'جاري إرسال وتأكيد الدفع...'
                  : `إرسال وتأكيد الدفع (${activePlan.badge})`}
              </span>
            </button>
          </form>

          {/* Notification Permission Button */}
          <div className="pt-1 space-y-2">
            <button
              type="button"
              onClick={handleEnablePush}
              className="glass-key w-full min-h-[42px] rounded-2xl px-4 text-xs font-extrabold text-[#86EFAC] flex items-center justify-center gap-2"
            >
              <Bell className="h-4 w-4 text-[#FACC15]" />
              <span>تفعيل إشعارات الموبايل ليصلك تنبيه التفعيل فوراً</span>
            </button>
            {pushStatusMsg && (
              <p className="text-[11px] text-center text-[#A7F3D0]/85">{pushStatusMsg}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
