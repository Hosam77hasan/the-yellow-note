import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ImagePlus,
  Loader2,
  RefreshCw,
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
import {
  checkExternalLicenseByDevice,
  checkExternalOrderStatus,
  LICENSE_UPDATED_EVENT,
  loadCachedLicenseRecord,
  mergeSubscriptionRecords,
  type PaymentMethodCode,
} from '../db/licenseApi';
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
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodCode>('vodafone_cash');
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfigRecord>(DEFAULT_PAYMENT_CONFIG);
  const [firestoreSub, setFirestoreSub] = useState<UserSubscriptionRecord | null>(null);
  const [externalSub, setExternalSub] = useState<UserSubscriptionRecord | null>(() =>
    loadCachedLicenseRecord()
  );
  const [pendingLocal, setPendingLocal] = useState(() => loadLocalPendingInfo());

  const [flowStarted, setFlowStarted] = useState<boolean>(() => Boolean(loadLocalPendingInfo()));
  const [showRenewForm, setShowRenewForm] = useState(false);

  const [merchantName, setMerchantName] = useState(() =>
    tradeName && !tradeName.includes('(معاينة)') ? tradeName : ''
  );
  const [nameTouched, setNameTouched] = useState(false);
  const [customerPhone, setCustomerPhone] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [receiptDataUrl, setReceiptDataUrl] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'instapay' | 'voda' | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const sub = useMemo(
    () => mergeSubscriptionRecords(externalSub, firestoreSub),
    [externalSub, firestoreSub]
  );

  const verifyExternalStatusNow = useCallback(async (manual = false) => {
    if (manual) setCheckingStatus(true);
    try {
      const curPending = loadLocalPendingInfo();
      const targetOrderId = curPending?.orderId || curPending?.requestId || '';

      if (targetOrderId) {
        const ordRes = await checkExternalOrderStatus(targetOrderId);
        if (ordRes.state === 'rejected') {
          saveLocalPendingInfo(null);
          setPendingLocal(null);
          setExternalSub(loadCachedLicenseRecord());
          setFlowStarted(true);
          setInlineError(
            ordRes.reason
              ? `تم رفض إيصال الدفع: ${ordRes.reason}`
              : 'تم رفض إيصال الدفع — يرجى رفع صورة واضحة وإعادة الإرسال.'
          );
          return;
        }
      }

      const devRes = await checkExternalLicenseByDevice();
      setExternalSub(devRes.record);
      setPendingLocal(loadLocalPendingInfo());

      if (devRes.state === 'active') {
        setInlineError(null);
        setShowRenewForm(false);
      } else if (devRes.state === 'revoked') {
        setInlineError(devRes.reason || 'تم إلغاء الاشتراك من الإدارة.');
      } else if (devRes.state === 'rejected') {
        setFlowStarted(true);
        setInlineError(
          devRes.reason || 'تم رفض إيصال الدفع — يرجى رفع صورة واضحة وإعادة الإرسال.'
        );
      } else if (manual && devRes.state === 'pending') {
        setInlineError(null);
      }
    } catch {
      if (manual) {
        setInlineError('تعذر التحقق الآن، تأكد من الاتصال بالإنترنت.');
      }
    } finally {
      if (manual) setCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    fetchPaymentConfig().then(setPaymentConfig);
    verifyExternalStatusNow(false);

    const onLicenseUpdated = (ev: Event) => {
      setExternalSub(loadCachedLicenseRecord());
      setPendingLocal(loadLocalPendingInfo());
      const detail = (ev as CustomEvent<{ state?: string; reason?: string }>).detail;
      if (detail?.state === 'rejected') {
        setFlowStarted(true);
        setInlineError(
          detail.reason
            ? `تم رفض إيصال الدفع: ${detail.reason}`
            : 'تم رفض إيصال الدفع — يرجى مراجعة الصورة وإعادة الإرسال.'
        );
      }
    };
    window.addEventListener(LICENSE_UPDATED_EVENT, onLicenseUpdated);

    const unsub = subscribeMySubscription(
      (record) => {
        setFirestoreSub(record);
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
    return () => {
      window.removeEventListener(LICENSE_UPDATED_EVENT, onLicenseUpdated);
      unsub();
    };
  }, [verifyExternalStatusNow]);

  useEffect(() => {
    if (!pendingLocal?.requestId) return;
    const unsub = subscribePendingRequestStatus(pendingLocal.requestId, () => {
      setPendingLocal(loadLocalPendingInfo());
    });
    const pollId = setInterval(() => {
      verifyExternalStatusNow(false);
    }, 5_000);
    return () => {
      clearInterval(pollId);
      unsub();
    };
  }, [pendingLocal?.requestId, verifyExternalStatusNow]);

  const isPendingCurrent = Boolean(
    pendingLocal && (!sub || (sub.status !== 'active' && sub.status !== 'canceled'))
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
    setUploadError(null);
    setInlineError(null);
    try {
      const compressed = await compressReceiptImage(file);
      setReceiptDataUrl(compressed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'تعذر قراءة صورة الإيصال.');
    }
  };

  const cleanName = merchantName.trim();
  const cleanPhone = normalizeNumericInput(customerPhone).replace(/\s+/g, '');
  const isNameValid = cleanName.length >= 2;
  const isPhoneValid = cleanPhone.length >= 8;
  const isReceiptReady = Boolean(receiptDataUrl);
  const isFormComplete = isNameValid && isPhoneValid && isReceiptReady;

  const activePlan = SUBSCRIPTION_PLANS[selectedPlan];
  const samePaymentNumber =
    paymentConfig.instapayNumber.trim() === paymentConfig.vodafoneCashNumber.trim();

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameTouched(true);
    setPhoneTouched(true);
    setInlineError(null);

    if (!isFormComplete || submitting) {
      return;
    }

    setSubmitting(true);

    try {
      await submitSubscriptionRequest({
        tradeName: cleanName,
        customerPhone: cleanPhone,
        planType: selectedPlan,
        paymentMethod,
        receiptProof: receiptDataUrl,
      });
      setPendingLocal(loadLocalPendingInfo());
      setReceiptDataUrl('');
      setInlineError(null);
    } catch (err) {
      setInlineError(
        err instanceof Error ? err.message : 'تعذر إرسال الطلب، تأكد من الاتصال بالإنترنت.'
      );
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
        <div className="mx-auto w-full max-w-xl px-3.5 sm:px-6 py-4 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] space-y-4">
          {/* Top Active Subscription Card */}
          {isSubActive && sub && (
            <div className="rounded-3xl border border-[#6CC497]/45 bg-gradient-to-br from-[#1C4731]/90 via-[#122D1F]/95 to-[#0D1E15]/95 p-5 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#6CC497]/20 border border-[#6CC497]/50 shrink-0">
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
                  <span className="font-num text-xs sm:text-sm font-extrabold text-[#FDE047] shrink-0 tabular-nums">
                    {activePlanMeta.badge}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl border border-white/10 bg-black/30 p-3 text-center">
                  <span className="block text-[10px] sm:text-[11px] font-bold text-[#9AB3A4]">
                    تاريخ التفعيل
                  </span>
                  <span className="font-num text-xs sm:text-sm font-extrabold text-white mt-0.5 block tabular-nums">
                    {sub.startDate}
                  </span>
                </div>
                <div className="rounded-2xl border border-white/10 bg-black/30 p-3 text-center">
                  <span className="block text-[10px] sm:text-[11px] font-bold text-[#9AB3A4]">
                    ساري حتى
                  </span>
                  <span className="font-num text-xs sm:text-sm font-extrabold text-[#FDE047] mt-0.5 block tabular-nums">
                    {sub.endDate}
                  </span>
                </div>
                <div className="rounded-2xl border border-[#6CC497]/30 bg-[#255C40]/30 p-3 text-center">
                  <span className="block text-[10px] sm:text-[11px] font-bold text-[#B6C9BD]">
                    المتبقي
                  </span>
                  <span className="text-xs sm:text-sm font-extrabold text-[#6CC497] mt-0.5 block">
                    {formatDaysArabic(daysLeft)}
                  </span>
                </div>
              </div>

              {!showRenewForm && (
                <button
                  type="button"
                  onClick={() => {
                    setShowRenewForm(true);
                    setFlowStarted(true);
                  }}
                  className="glass-key w-full min-h-[42px] rounded-2xl text-xs font-extrabold text-[#DCECE3]"
                >
                  تجديد أو تمديد الاشتراك
                </button>
              )}
            </div>
          )}

          {/* Pending Verification Card (Transforms in-place when submitted) */}
          {isPendingCurrent ? (
            <div className="glass-panel rounded-3xl border border-[#EAB308]/45 p-5 sm:p-6 space-y-4 shadow-2xl">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAB308]/15 border border-[#EAB308]/40 shrink-0">
                  <Clock className="h-6 w-6 text-[#EAB308] animate-pulse" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-extrabold text-[#FDE047]">
                    جاري مراجعة الطلب والتأكيد...
                  </h3>
                  <p className="text-xs text-[#B6C9BD] mt-0.5">
                    تم إرسال إيصال الدفع بنجاح وسيتم التفعيل تلقائياً فور المراجعة.
                  </p>
                </div>
              </div>

              {pendingLocal && (
                <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5 text-xs space-y-1.5 text-[#DCECE3]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#8CA697]">الاسم:</span>
                    <span className="font-bold">{pendingLocal.tradeName}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#8CA697]">الباقة:</span>
                    <span className="font-bold text-[#FDE047]">
                      {SUBSCRIPTION_PLANS[pendingLocal.planType]?.title}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#8CA697]">رقم التواصل:</span>
                    <span className="font-num font-bold" dir="ltr">
                      {pendingLocal.customerPhone}
                    </span>
                  </div>
                </div>
              )}

              {inlineError && (
                <p className="text-xs font-bold text-rose-300 text-center">{inlineError}</p>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={checkingStatus}
                  onClick={() => verifyExternalStatusNow(true)}
                  className="emerald-key flex-1 min-h-[44px] rounded-2xl text-xs sm:text-sm font-extrabold text-white inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 ${checkingStatus ? 'animate-spin' : ''}`} />
                  <span>{checkingStatus ? 'جاري التحقق...' : 'التحقق من التفعيل الآن'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    saveLocalPendingInfo(null);
                    setPendingLocal(null);
                    setFlowStarted(true);
                    setInlineError(null);
                  }}
                  className="glass-key min-h-[44px] rounded-2xl px-4 text-xs font-bold text-[#B6C9BD] hover:text-white"
                >
                  إلغاء وإرسال طلب جديد
                </button>
              </div>
            </div>
          ) : (!isSubActive || showRenewForm) && !flowStarted ? (
            /* Step 0: Clean Initial Subscribe Now Card */
            <div className="glass-panel rounded-3xl border border-[#EAB308]/35 p-5 sm:p-6 text-center space-y-4 shadow-2xl">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAB308]/15 border border-[#EAB308]/40">
                <Crown className="h-7 w-7 text-[#EAB308]" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base sm:text-lg font-extrabold text-white">
                  تفعيل اشتراك Cash Dash الكامل
                </h3>
                <p className="text-xs sm:text-sm font-semibold text-[#9AB3A4] leading-relaxed">
                  {accessState?.badgeText ||
                    'استمتع بكامل مميزات الفواتير، المخزن، المديونيات، ومناديب البيع بدون قيود.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-right">
                <div className="rounded-2xl border border-white/10 bg-black/30 p-3">
                  <p className="text-xs font-bold text-[#DCECE3]">نصف سنوي (6 شهور)</p>
                  <p className="font-num text-lg font-extrabold text-[#EAB308] mt-1 tabular-nums">
                    300 ج.م
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-black/30 p-3">
                  <p className="text-xs font-bold text-[#DCECE3]">سنوي (سنة كاملة)</p>
                  <p className="font-num text-lg font-extrabold text-[#EAB308] mt-1 tabular-nums">
                    600 ج.م
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setFlowStarted(true)}
                className="white-key w-full min-h-[48px] rounded-2xl text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg"
              >
                <Crown className="h-4 w-4 text-[#B45309]" />
                <span>اشترك الآن</span>
              </button>
            </div>
          ) : (!isSubActive || showRenewForm) && flowStarted ? (
            /* Guided Step-by-Step Subscription Form Card (All inline validation, zero top banners) */
            <form onSubmit={handleSubmitRequest} className="glass-panel rounded-3xl p-4 sm:p-5 space-y-4 border border-white/15 shadow-2xl">
              {/* 1. Plan Choice */}
              <div className="space-y-2">
                <label className="block text-xs font-extrabold text-[#DCECE3]">
                  ١. اختر الباقة
                </label>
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
              </div>

              {/* 2. Transfer Method & Number */}
              <div className="space-y-2">
                <label className="block text-xs font-extrabold text-[#DCECE3]">
                  ٢. اختر طريقة التحويل وانسخ الرقم ({activePlan.badge})
                </label>
                <div className="rounded-2xl border border-white/10 bg-black/30 p-3 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('vodafone_cash')}
                      className={`min-h-[38px] rounded-xl px-2.5 text-xs font-extrabold border transition ${
                        paymentMethod === 'vodafone_cash'
                          ? 'border-[#6CC497]/75 bg-[#255C40]/45 text-white'
                          : 'border-white/10 bg-black/25 text-[#9AB3A4] hover:text-white'
                      }`}
                    >
                      فودافون كاش
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('instapay')}
                      className={`min-h-[38px] rounded-xl px-2.5 text-xs font-extrabold border transition ${
                        paymentMethod === 'instapay'
                          ? 'border-[#6CC497]/75 bg-[#255C40]/45 text-white'
                          : 'border-white/10 bg-black/25 text-[#9AB3A4] hover:text-white'
                      }`}
                    >
                      إنستا باي
                    </button>
                  </div>

                  {samePaymentNumber ? (
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div>
                        <span className="block text-[11px] font-bold text-[#8CA697]">
                          {paymentMethod === 'instapay'
                            ? 'رقم التحويل (فودافون كاش / إنستا باي)'
                            : 'رقم التحويل (فودافون كاش / إنستا باي)'}
                        </span>
                        <span className="font-num text-base font-extrabold text-[#EAB308] tabular-nums" dir="ltr">
                          {paymentMethod === 'instapay'
                            ? paymentConfig.instapayNumber
                            : paymentConfig.vodafoneCashNumber}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyNumber(
                            paymentMethod === 'instapay' ? 'instapay' : 'voda',
                            paymentMethod === 'instapay'
                              ? paymentConfig.instapayNumber
                              : paymentConfig.vodafoneCashNumber
                          )
                        }
                        className="glass-key min-h-[38px] rounded-xl px-3 text-xs font-extrabold text-[#E8F0EC] inline-flex items-center gap-1.5"
                      >
                        {copiedKey === 'voda' || copiedKey === 'instapay' ? (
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
                    <div className="space-y-2 pt-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="block text-[10px] font-bold text-[#8CA697]">إنستا باي</span>
                          <span className="font-num text-sm font-extrabold text-[#EAB308]" dir="ltr">
                            {paymentConfig.instapayNumber}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyNumber('instapay', paymentConfig.instapayNumber)}
                          className="glass-key min-h-[36px] rounded-lg px-2.5 text-[11px] font-extrabold text-[#E8F0EC] inline-flex items-center gap-1"
                        >
                          {copiedKey === 'instapay' ? <Check className="h-3 w-3 text-[#6CC497]" /> : <Copy className="h-3 w-3 text-[#EAB308]" />}
                          <span>{copiedKey === 'instapay' ? 'تم النسخ' : 'نسخ'}</span>
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                        <div>
                          <span className="block text-[10px] font-bold text-[#8CA697]">فودافون كاش</span>
                          <span className="font-num text-sm font-extrabold text-[#EAB308]" dir="ltr">
                            {paymentConfig.vodafoneCashNumber}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyNumber('voda', paymentConfig.vodafoneCashNumber)}
                          className="glass-key min-h-[36px] rounded-lg px-2.5 text-[11px] font-extrabold text-[#E8F0EC] inline-flex items-center gap-1"
                        >
                          {copiedKey === 'voda' ? <Check className="h-3 w-3 text-[#6CC497]" /> : <Copy className="h-3 w-3 text-[#EAB308]" />}
                          <span>{copiedKey === 'voda' ? 'تم النسخ' : 'نسخ'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 3. Customer / Shop Name (Inline validation) */}
              <div>
                <label className="block text-xs font-extrabold text-[#DCECE3] mb-1.5">
                  ٣. أدخل اسمك أو اسم المحل *
                </label>
                <input
                  type="text"
                  value={merchantName}
                  onChange={(e) => setMerchantName(e.target.value)}
                  onBlur={() => setNameTouched(true)}
                  placeholder="مثال: سوبر ماركت النور أو أحمد محمد"
                  className={`w-full min-h-[44px] rounded-xl border bg-[#0C1510] px-3.5 text-sm font-bold text-[#E8F0EC] outline-none transition ${
                    nameTouched && !isNameValid
                      ? 'border-rose-400/70'
                      : isNameValid
                        ? 'border-[#6CC497]/65'
                        : 'border-white/15 focus:border-[#6CC497]'
                  }`}
                />
                {nameTouched && !isNameValid && (
                  <p className="mt-1 text-[11px] font-bold text-rose-300">
                    أدخل اسم المحل أو اسمك للمتابعة
                  </p>
                )}
              </div>

              {/* 4. Phone Number (Inline validation) */}
              <div>
                <label className="block text-xs font-extrabold text-[#DCECE3] mb-1.5">
                  ٤. أدخل رقم الهاتف للتواصل *
                </label>
                <div className="relative">
                  <Smartphone className="h-4 w-4 absolute right-3.5 top-3.5 text-[#8CA697]" />
                  <input
                    type="tel"
                    inputMode="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    onBlur={() => setPhoneTouched(true)}
                    placeholder="01xxxxxxxxx"
                    className={`w-full min-h-[44px] rounded-xl border bg-[#0C1510] pr-10 pl-3.5 font-num text-sm font-bold text-[#E8F0EC] outline-none transition ${
                      phoneTouched && !isPhoneValid
                        ? 'border-rose-400/70'
                        : isPhoneValid
                          ? 'border-[#6CC497]/65'
                          : 'border-white/15 focus:border-[#6CC497]'
                    }`}
                  />
                </div>
                {phoneTouched && !isPhoneValid && (
                  <p className="mt-1 text-[11px] font-bold text-rose-300">
                    أدخل رقم هاتف صحيح للتواصل (مثال: 01xxxxxxxxx)
                  </p>
                )}
              </div>

              {/* 5. Receipt Upload / Camera (Reveals cleanly once Name & Phone are valid) */}
              {isNameValid && isPhoneValid ? (
                <div className="space-y-2 pt-1">
                  <label className="block text-xs font-extrabold text-[#DCECE3]">
                    ٥. ارفع أو التقط صورة إيصال الدفع *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="glass-key min-h-[46px] rounded-xl px-3 py-2 flex items-center justify-center gap-1.5 cursor-pointer text-xs font-extrabold text-[#EAB308]">
                      <ImagePlus className="h-4 w-4 shrink-0" />
                      <span>{receiptDataUrl ? 'تغيير الصورة' : 'رفع صورة الإيصال'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                    <label className="glass-key min-h-[46px] rounded-xl px-3 py-2 flex items-center justify-center gap-1.5 cursor-pointer text-xs font-extrabold text-[#6CC497]">
                      <Camera className="h-4 w-4 shrink-0" />
                      <span>التقاط صورة</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {uploadError && (
                    <p className="text-[11px] font-bold text-rose-300">{uploadError}</p>
                  )}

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
              ) : (
                <p className="text-[11px] font-bold text-[#8CA697] rounded-xl border border-white/10 bg-black/25 px-3 py-2.5">
                  أدخل الاسم ورقم الهاتف أولاً ليظهر لك رفع صورة إيصال الدفع.
                </p>
              )}

              {/* Submit / In-Place Status Area */}
              <div className="space-y-2 pt-1">
                {inlineError && (
                  <p className="rounded-xl border border-rose-400/40 bg-rose-950/35 px-3 py-2 text-xs font-bold text-rose-200 text-center">
                    {inlineError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={!isFormComplete || submitting}
                  className={`w-full min-h-[48px] rounded-2xl text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg transition ${
                    submitting
                      ? 'bg-[#EAB308]/20 border border-[#EAB308]/50 text-[#FDE047]'
                      : isFormComplete
                        ? 'emerald-key text-white'
                        : 'bg-white/10 text-white/40 cursor-not-allowed'
                  }`}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>جاري مراجعة الطلب والتأكيد...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      <span>إرسال طلب الدفع والتفعيل ({activePlan.badge})</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      </main>
    </div>
  );
};
