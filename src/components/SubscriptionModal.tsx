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
  Send,
  ShieldCheck,
  Smartphone,
  X,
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
  subscribePendingRequestStatus,
  type PaymentConfigRecord,
  type SubscriptionPlanType,
  type UserSubscriptionRecord,
} from '../db/subscriptionDb';
import { normalizeNumericInput } from '../utils/formatters';
import { formatDaysArabic, type AccessState } from '../utils/deviceTrial';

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

  useEffect(() => {
    if (sub?.status === 'active' && accessState?.phase !== 'sub_expired') {
      setFeedback(null);
    }
  }, [sub?.status, accessState?.phase]);

  useEffect(() => {
    if (!pendingLocal?.requestId) return;
    const unsub = subscribePendingRequestStatus(pendingLocal.requestId, () => {
      setPendingLocal(null);
    });
    return () => unsub();
  }, [pendingLocal?.requestId]);

  const isPendingCurrent = Boolean(
    pendingLocal && (!sub || sub.lastRequestId !== pendingLocal.requestId)
  );

  const isSubActive = Boolean(sub?.status === 'active' && accessState?.phase !== 'sub_expired');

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

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = merchantName.trim();
    const cleanPhone = normalizeNumericInput(customerPhone).replace(/\s+/g, '');

    if (!cleanName) {
      setFeedback({ type: 'err', text: 'يرجى كتابة اسمك أو اسم المحل.' });
      return;
    }
    if (cleanPhone.length < 8) {
      setFeedback({ type: 'err', text: 'يرجى كتابة رقم هاتف صحيح للتواصل.' });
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

      setFeedback({
        type: 'ok',
        text: 'تم إرسال طلب الدفع ورفع صورة الإيصال بنجاح، وسيتم تفعيله فور المراجعة.',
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

  const activePlanMeta = sub ? SUBSCRIPTION_PLANS[sub.planType] : null;
  const daysLeft = accessState?.daysRemaining ?? 0;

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

      {/* Scrollable Content */}
      <main className="relative z-10 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-3xl px-3.5 sm:px-6 py-4 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] space-y-4">
          {/* Live Status Card */}
          {isSubActive && sub ? (
            <div className="rounded-3xl border border-[#6CC497]/45 bg-gradient-to-br from-[#1C4731]/90 via-[#122D1F]/95 to-[#0D1E15]/95 p-5 sm:p-6 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#6CC497]/20 border border-[#6CC497]/50 shrink-0 shadow-inner">
                    <ShieldCheck className="h-6 w-6 text-[#6CC497]" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-[#6CC497] shrink-0" />
                      <h3 className="text-base sm:text-lg font-extrabold text-white">
                        اشتراكك مفعّل ويعمل بنجاح
                      </h3>
                    </div>
                    <p className="text-xs sm:text-sm font-bold text-[#B6C9BD] mt-0.5">
                      {activePlanMeta?.title || 'باقة Cash Dash المدفوعة'}
                      {sub.tradeName ? ` · ${sub.tradeName}` : ''}
                    </p>
                  </div>
                </div>

                {activePlanMeta?.badge && (
                  <span className="rounded-xl bg-[#EAB308]/20 border border-[#EAB308]/45 px-3 py-1.5 font-num text-xs sm:text-sm font-extrabold text-[#FDE047] shrink-0">
                    {activePlanMeta.badge}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="rounded-2xl border border-white/10 bg-black/30 p-3 text-center">
                  <span className="block text-[11px] font-bold text-[#9AB3A4]">تاريخ التفعيل</span>
                  <span className="font-num text-sm sm:text-base font-extrabold text-white mt-0.5 block">
                    {sub.startDate}
                  </span>
                </div>
                <div className="rounded-2xl border border-white/10 bg-black/30 p-3 text-center">
                  <span className="block text-[11px] font-bold text-[#9AB3A4]">ساري حتى تاريخ</span>
                  <span className="font-num text-sm sm:text-base font-extrabold text-[#FDE047] mt-0.5 block">
                    {sub.endDate}
                  </span>
                </div>
                <div className="rounded-2xl border border-[#6CC497]/30 bg-[#255C40]/30 p-3 text-center">
                  <span className="block text-[11px] font-bold text-[#B6C9BD]">المدة المتبقية</span>
                  <span className="text-sm sm:text-base font-extrabold text-[#6CC497] mt-0.5 block">
                    {formatDaysArabic(daysLeft)}
                  </span>
                </div>
              </div>
            </div>
          ) : isPendingCurrent ? (
            <div className="rounded-2xl border border-[#EAB308]/40 bg-[#EAB308]/10 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="h-5 w-5 text-[#EAB308] shrink-0" />
                  <p className="text-xs sm:text-sm font-extrabold text-[#FDE047]">
                    طلبك قيد المراجعة الآن
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    saveLocalPendingInfo(null);
                    setPendingLocal(null);
                  }}
                  className="text-[11px] font-bold text-[#B6C9BD] hover:text-white underline shrink-0"
                >
                  إلغاء وإرسال طلب جديد
                </button>
              </div>
              <p className="text-xs font-semibold text-[#E8F0EC] leading-relaxed">
                تم استلام طلب الدفع وصورة الإيصال بنجاح، وسيتم تفعيل اشتراكك فور المراجعة.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/15 bg-black/30 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-[#E8F0EC]">
                  <CalendarCheck className="h-4 w-4 text-[#EAB308] shrink-0" />
                  <span>{accessState?.badgeText || 'اختر الباقة وحوّل ثم ارفع صورة الإيصال'}</span>
                </span>
              </div>
            </div>
          )}

          {feedback && (
            <div
              className={`rounded-2xl border p-3.5 text-xs sm:text-sm font-bold leading-relaxed ${
                feedback.type === 'ok'
                  ? 'border-[#6CC497]/45 bg-[#255C40]/30 text-[#DCECE3]'
                  : 'border-rose-400/40 bg-rose-950/35 text-rose-200'
              }`}
            >
              <p>{feedback.text}</p>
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

          {/* 3-Field Payment Proof Form (Direct App Submission Only — No WhatsApp) */}
          <form onSubmit={handleSubmitRequest} className="space-y-3">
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
                رقم الهاتف للتواصل *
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
              className="emerald-key w-full min-h-[48px] rounded-2xl text-sm font-extrabold text-white flex items-center justify-center gap-2 shadow-lg transition disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span>
                {submitting
                  ? 'جاري إرسال طلب الدفع...'
                  : `إرسال طلب الدفع والتفعيل (${activePlan.badge})`}
              </span>
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
