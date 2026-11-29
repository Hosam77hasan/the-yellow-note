import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  ArrowRight,
  Ban,
  Bell,
  CheckCircle2,
  Eye,
  KeyRound,
  LogOut,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Trash2,
  UserPlus,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import {
  adminActivateSubscription,
  adminAddCoAdmin,
  adminCancelOrToggleSubscriptionRecord,
  adminCancelSubscriptionFromRequest,
  adminDeleteRequestCard,
  adminDeleteSubscriptionRecord,
  adminFetchAdmins,
  adminFetchAllSubscriptions,
  adminRejectSubscription,
  adminRemoveCoAdmin,
  adminSavePaymentConfig,
  checkIsCurrentUserAdmin,
  DEFAULT_PAYMENT_CONFIG,
  fetchPaymentConfig,
  PRIMARY_ADMIN_EMAIL,
  SUBSCRIPTION_PLANS,
  subscribeAdminRequests,
  verifyAdminPasscode,
  type AdminRecord,
  type PaymentConfigRecord,
  type SubscriptionRequestRecord,
  type UserSubscriptionRecord,
} from '../db/subscriptionDb';
import { registerDevicePush, showInstantNotification } from '../utils/pushNotifications';
import { computeAccessState } from '../utils/deviceTrial';

interface AdminPanelModalProps {
  onClose: () => void;
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({ onClose }) => {
  // Passcode Gate State (keeps session token strictly in memory)
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeUnlocked, setPasscodeUnlocked] = useState(false);
  const [passcodeError, setPasscodeError] = useState<string | null>(null);
  const [verifyingPass, setVerifyingPass] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  // Firebase Admin Auth State
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [checking, setChecking] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  // Admin Dashboard Data
  const [tab, setTab] = useState<'requests' | 'subscriptions' | 'settings'>('requests');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pending' | 'active' | 'canceled' | 'rejected'
  >('all');
  const [requests, setRequests] = useState<SubscriptionRequestRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<UserSubscriptionRecord[]>([]);
  const [admins, setAdmins] = useState<AdminRecord[]>([]);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfigRecord>(DEFAULT_PAYMENT_CONFIG);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [pushMsg, setPushMsg] = useState<string | null>(null);

  // Receipt Zoom Lightbox
  const [previewReceipt, setPreviewReceipt] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState(1);

  // Reject Reason Modal
  const [rejectTarget, setRejectTarget] = useState<SubscriptionRequestRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Add Co-Admin Form
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPhone, setNewAdminPhone] = useState('');
  const [newAdminName, setNewAdminName] = useState('');

  const prevPendingCountRef = useRef<number | null>(null);

  const loadExtraAdminData = async () => {
    try {
      const [subsList, adms, payCfg] = await Promise.all([
        adminFetchAllSubscriptions(),
        adminFetchAdmins(),
        fetchPaymentConfig(),
      ]);
      setSubscriptions(subsList);
      setAdmins(adms);
      setPaymentConfig(payCfg);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر تحميل بيانات الإدارة.');
    }
  };

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setChecking(true);
      try {
        const ok = await checkIsCurrentUserAdmin();
        setIsAdmin(ok);
        if (ok) {
          await loadExtraAdminData();
        }
      } finally {
        setChecking(false);
      }
    });
    return () => unsubAuth();
  }, []);

  // Real-time Firestore listener for new payment receipts once unlocked & verified
  useEffect(() => {
    if (!passcodeUnlocked || !isAdmin) return;
    const unsubReqs = subscribeAdminRequests(
      (list) => {
        setRequests(list);
        const pendingNow = list.filter((r) => r.status === 'pending').length;
        if (
          prevPendingCountRef.current !== null &&
          pendingNow > prevPendingCountRef.current
        ) {
          const newest = list.find((r) => r.status === 'pending');
          showInstantNotification(
            'طلب اشتراك جديد - Cash Dash',
            newest
              ? `${newest.tradeName} (${newest.customerPhone}) — ${newest.amount} ج.م`
              : 'وصل إيصال دفع جديد للمراجعة.'
          );
        }
        prevPendingCountRef.current = pendingNow;
      },
      (err) => {
        setStatusMsg(err.message);
      }
    );
    return () => unsubReqs();
  }, [passcodeUnlocked, isAdmin]);

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyingPass(true);
    setPasscodeError(null);
    try {
      const res = await verifyAdminPasscode(passcodeInput);
      if (!res.ok) {
        setPasscodeError('كلمة مرور لوحة الإدارة غير صحيحة.');
        return;
      }
      setAdminToken(res.token);
      setPasscodeUnlocked(true);
      setPasscodeInput('');
    } finally {
      setVerifyingPass(false);
    }
  };

  useEffect(() => {
    if (!passcodeUnlocked || !isAdmin) return;
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      registerDevicePush({ role: 'admin', adminToken })
        .then((res) => {
          setPushMsg(res.message);
        })
        .catch(() => {});
    }
  }, [passcodeUnlocked, isAdmin, adminToken]);

  const handleEnableAdminPush = async () => {
    const res = await registerDevicePush({ role: 'admin', adminToken });
    setPushMsg(res.message);
  };

  const filteredRequests = useMemo(() => {
    if (statusFilter === 'all') return requests;
    return requests.filter((r) => r.status === statusFilter);
  }, [requests, statusFilter]);

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'pending').length,
    [requests]
  );

  const handleActivate = async (
    req: SubscriptionRequestRecord,
    monthsOverride?: number
  ) => {
    setBusyId(req.id);
    setStatusMsg(null);
    try {
      const res = await adminActivateSubscription({
        request: req,
        monthsOverride,
        adminToken,
      });
      setStatusMsg(
        `تم تفعيل اشتراك "${req.tradeName}" من ${res.startDate} حتى ${res.endDate} وإرسال إشعار التفعيل.`
      );
      await loadExtraAdminData();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'فشل التفعيل.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelFromRequest = async (req: SubscriptionRequestRecord) => {
    setBusyId(req.id);
    setStatusMsg(null);
    try {
      await adminCancelSubscriptionFromRequest({
        request: req,
        adminToken,
      });
      setStatusMsg(`تم إلغاء اشتراك "${req.tradeName}".`);
      await loadExtraAdminData();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر إلغاء الاشتراك.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRequestCard = async (req: SubscriptionRequestRecord) => {
    setBusyId(req.id);
    setStatusMsg(null);
    try {
      await adminDeleteRequestCard(req.id);
      setStatusMsg(`تم مسح كارت "${req.tradeName}".`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر مسح الكارت.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    try {
      await adminRejectSubscription(rejectTarget, rejectReason, adminToken);
      setRejectTarget(null);
      setRejectReason('');
      setStatusMsg('تم رفض الإيصال وحفظ السبب.');
      await loadExtraAdminData();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'فشل الرفض.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSavePaymentConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    try {
      await adminSavePaymentConfig(paymentConfig);
      setStatusMsg('تم تحديث أرقام إنستا باي وفودافون كاش بنجاح.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر حفظ أرقام الدفع.');
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    try {
      await adminAddCoAdmin({
        email: newAdminEmail,
        phone: newAdminPhone,
        displayName: newAdminName,
      });
      setNewAdminEmail('');
      setNewAdminPhone('');
      setNewAdminName('');
      setStatusMsg('تمت إضافة المشرف بنجاح.');
      await loadExtraAdminData();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر إضافة المشرف.');
    }
  };

  const openReceiptLightbox = (src: string) => {
    setZoomScale(1);
    setPreviewReceipt(src);
  };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col w-full h-[100dvh] bg-[#0A110D] text-[#E8F0EC] overflow-hidden">
      {/* Subtle Muted Olive Ambient Backdrop */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-28 right-1/4 h-72 w-72 rounded-full bg-[#1E4D36]/18 blur-[120px]" />
        <div className="absolute bottom-10 left-1/5 h-64 w-64 rounded-full bg-[#163828]/14 blur-[110px]" />
      </div>

      {/* Full-Screen Top Header */}
      <header className="relative z-10 shrink-0 border-b border-white/10 bg-[#0A110D]/95 backdrop-blur-xl pt-safe">
        <div className="mx-auto w-full max-w-5xl px-3.5 sm:px-6 h-14 flex items-center justify-between gap-3">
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
              <Shield className="h-5 w-5 text-[#EAB308] shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-extrabold text-[#E8F0EC] truncate">
                  لوحة إدارة الاشتراكات
                </h2>
                <p className="text-[11px] text-[#8CA697] truncate">
                  فحص الإيصالات، التفعيل والإلغاء، وإدارة المشرفين
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {passcodeUnlocked && isAdmin && (
              <button
                type="button"
                onClick={loadExtraAdminData}
                className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-white/10 text-[#6CC497]"
                aria-label="تحديث"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-white/10"
              aria-label="إغلاق"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Full-Screen Viewport */}
      <main className="relative z-10 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-5xl min-h-full px-4 sm:px-6 py-5 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] flex flex-col space-y-4">
          {!passcodeUnlocked ? (
            <form
              onSubmit={handlePasscodeSubmit}
              className="my-auto mx-auto w-full max-w-md py-8 text-center space-y-5"
            >
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#FACC15]/15 border border-[#FACC15]/40 shadow-lg">
                <KeyRound className="h-8 w-8 text-[#FACC15]" />
              </div>
              <div>
                <h3 className="text-lg sm:text-xl font-extrabold text-[#ECFDF5]">
                  دخول لوحة الإدارة
                </h3>
                <p className="text-xs sm:text-sm text-[#A7F3D0]/75 mt-1">
                  أدخل كلمة مرور الإدارة لفتح الطلبات والإيصالات
                </p>
              </div>
              {passcodeError && (
                <p className="rounded-xl border border-rose-400/40 bg-rose-950/40 px-3 py-2.5 text-xs font-bold text-rose-200">
                  {passcodeError}
                </p>
              )}
              <input
                autoFocus
                required
                type="password"
                inputMode="numeric"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="أدخل الباسورد..."
                className="w-full min-h-[52px] rounded-2xl border border-[#FACC15]/40 bg-black/55 px-4 text-center font-num text-2xl font-extrabold tracking-widest text-[#FACC15] outline-none focus:border-[#4ADE80]"
              />
              <button
                type="submit"
                disabled={verifyingPass}
                className="emerald-key w-full min-h-[48px] rounded-2xl text-sm font-extrabold disabled:opacity-50"
              >
                {verifyingPass ? 'جاري التحقق...' : 'فتح لوحة الإدارة'}
              </button>
            </form>
          ) : checking ? (
            <div className="my-auto py-16 text-center text-sm font-bold text-[#FACC15]">
              جاري التحقق من جلسة قاعدة البيانات...
            </div>
          ) : !user ? (
            <div className="my-auto mx-auto w-full max-w-md py-8 text-center space-y-4">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-400/35">
                <Shield className="h-8 w-8 text-[#6CC497]" />
              </div>
              <p className="text-base font-extrabold text-[#ECFDF5]">
                اربط جلسة الأدمن بحساب جوجل المعتمد (مرة واحدة على هذا الجهاز)
              </p>
              <p className="text-xs sm:text-sm text-[#A7F3D0]/75 leading-relaxed">
                لضمان حماية صور إيصالات العملاء وقواعد بيانات Firebase من أي دخول غير مصرح به.
              </p>
              {statusMsg && (
                <p className="rounded-xl border border-rose-400/40 bg-rose-950/40 px-3 py-2 text-xs font-bold text-rose-200">
                  {statusMsg}
                </p>
              )}
              <button
                type="button"
                onClick={async () => {
                  setStatusMsg(null);
                  try {
                    await signInWithPopup(auth, googleProvider);
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : String(err);
                    if (msg.includes('unauthorized-domain')) {
                      setStatusMsg(
                        `النطاق الحالي (${window.location.hostname}) غير مضاف في Authorized domains داخل إعدادات Firebase Authentication.`
                      );
                    } else if (msg.includes('popup-closed-by-user')) {
                      setStatusMsg('تم إغلاق نافذة تسجيل الدخول قبل الإتمام.');
                    } else {
                      setStatusMsg('تعذر تسجيل الدخول بجوجل — تأكد من السماح بالنوافذ المنبثقة.');
                    }
                  }
                }}
                className="emerald-key w-full min-h-[48px] rounded-2xl text-sm font-extrabold"
              >
                تأكيد حساب الأدمن (Google)
              </button>
            </div>
          ) : !isAdmin ? (
            <div className="my-auto mx-auto w-full max-w-md py-8 text-center space-y-4">
              <p className="text-sm sm:text-base font-extrabold text-rose-300">
                الحساب الحالي ({user.email}) غير مسجل كأدمن.
              </p>
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="glass-key min-h-[44px] rounded-xl px-5 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
              >
                <LogOut className="h-4 w-4" />
                <span>تبديل حساب Google</span>
              </button>
            </div>
          ) : (
            <>
              {statusMsg && (
                <div className="rounded-2xl border border-[#4ADE80]/50 bg-[#22C55E]/15 p-3 text-xs font-bold text-[#86EFAC]">
                  {statusMsg}
                </div>
              )}

              {/* Push Notification Activation Bar for Admin */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#FACC15]/25 bg-black/40 px-3.5 py-2.5">
                <div className="text-xs">
                  <span className="font-extrabold text-[#FACC15]">إشعارات الطلبات الجديدة: </span>
                  <span className="text-[#A7F3D0]/85">
                    {pushMsg || 'فعّل الإشعارات ليصلك تنبيه فور رفع أي إيصال جديد'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleEnableAdminPush}
                  className="emerald-key min-h-[34px] rounded-xl px-3 text-[11px] font-extrabold inline-flex items-center gap-1.5"
                >
                  <Bell className="h-3.5 w-3.5" />
                  <span>تفعيل إشعارات الأدمن</span>
                </button>
              </div>

              {/* Admin Tabs */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 rounded-2xl bg-black/40 p-1 border border-emerald-400/20 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setTab('requests')}
                    className={`min-h-[38px] rounded-xl px-3.5 text-xs font-extrabold transition ${
                      tab === 'requests'
                        ? 'bg-[#FACC15] text-[#050D09]'
                        : 'text-[#D1FAE5] hover:bg-white/5'
                    }`}
                  >
                    كروت الطلبات ({pendingCount} معلق)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('subscriptions')}
                    className={`min-h-[38px] rounded-xl px-3.5 text-xs font-extrabold transition ${
                      tab === 'subscriptions'
                        ? 'bg-[#FACC15] text-[#050D09]'
                        : 'text-[#D1FAE5] hover:bg-white/5'
                    }`}
                  >
                    الاشتراكات ({subscriptions.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('settings')}
                    className={`min-h-[38px] rounded-xl px-3.5 text-xs font-extrabold transition ${
                      tab === 'settings'
                        ? 'bg-[#FACC15] text-[#050D09]'
                        : 'text-[#D1FAE5] hover:bg-white/5'
                    }`}
                  >
                    أرقام الدفع والمشرفين
                  </button>
                </div>

                <div className="flex items-center gap-2 text-[11px] text-[#A7F3D0]/80">
                  <span>{user.email}</span>
                  <button
                    type="button"
                    onClick={() => signOut(auth)}
                    className="text-rose-300 underline font-bold"
                  >
                    خروج
                  </button>
                </div>
              </div>

              {tab === 'requests' && (
                <div className="space-y-3">
                  {/* Status Filter */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {(
                      [
                        ['all', 'الكل'],
                        ['pending', 'قيد المراجعة'],
                        ['active', 'مفعّل'],
                        ['canceled', 'ملغي'],
                        ['rejected', 'مرفوض'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setStatusFilter(key)}
                        className={`min-h-[34px] rounded-xl px-3 text-xs font-bold whitespace-nowrap ${
                          statusFilter === key
                            ? 'bg-[#255C40] text-white border border-[#6CC497]/35'
                            : 'glass-key text-[#E8F0EC]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {filteredRequests.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-emerald-400/25 p-8 text-center text-xs text-[#A7F3D0]/75">
                      لا توجد طلبات اشتراك في هذا القسم حالياً.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredRequests.map((req) => (
                        <div
                          key={req.id}
                          className="relative rounded-2xl border border-emerald-400/25 bg-black/40 p-4 space-y-3"
                        >
                          {/* Top-left X Delete Card Button */}
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => handleDeleteRequestCard(req)}
                            title="مسح الكارت"
                            aria-label="مسح الكارت"
                            className="absolute top-3 left-3 flex h-8 w-8 items-center justify-center rounded-full border border-rose-400/35 bg-rose-950/50 text-rose-300 hover:bg-rose-600 hover:text-white transition disabled:opacity-40"
                          >
                            <X className="h-4 w-4" />
                          </button>

                          <div className="flex items-start justify-between gap-3 pl-10">
                            <div>
                              <h3 className="text-base font-extrabold text-[#ECFDF5]">
                                {req.tradeName}
                              </h3>
                              <p className="text-xs text-[#A7F3D0]/85 mt-0.5">
                                هاتف العميل:{' '}
                                <span className="font-num font-bold text-[#FACC15]">
                                  {req.customerPhone}
                                </span>
                              </p>
                              <p className="text-xs font-bold mt-1 text-[#4ADE80]">
                                {SUBSCRIPTION_PLANS[req.planType]?.title} —{' '}
                                <span className="font-num">{req.amount} ج.م</span>
                              </p>
                              {req.startDate && req.endDate && (
                                <p className="text-[11px] text-[#D1FAE5] mt-1">
                                  الصلاحية: <span className="font-num">{req.startDate}</span> إلى{' '}
                                  <span className="font-num text-[#FACC15]">{req.endDate}</span>
                                </p>
                              )}
                              {req.adminNote && (
                                <p className="text-[11px] text-amber-300 mt-1">{req.adminNote}</p>
                              )}
                            </div>

                            <span
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold shrink-0 ${
                                req.status === 'active'
                                  ? 'bg-[#22C55E]/20 text-[#4ADE80]'
                                  : req.status === 'canceled'
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : req.status === 'rejected'
                                      ? 'bg-rose-500/20 text-rose-300'
                                      : 'bg-[#FACC15]/20 text-[#FACC15]'
                              }`}
                            >
                              {req.status === 'active'
                                ? 'مفعّل'
                                : req.status === 'canceled'
                                  ? 'ملغي'
                                  : req.status === 'rejected'
                                    ? 'مرفوض'
                                    : 'قيد المراجعة'}
                            </span>
                          </div>

                          {/* Payment Receipt Thumbnail + Actions */}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-emerald-400/15 pt-3">
                            <button
                              type="button"
                              onClick={() => openReceiptLightbox(req.receiptProof)}
                              className="inline-flex items-center gap-2 rounded-xl border border-[#FACC15]/40 bg-black/50 px-3 py-2 text-xs font-bold text-[#FACC15] hover:bg-black/70"
                            >
                              <img
                                src={req.receiptProof}
                                alt="إيصال الدفع"
                                className="h-11 w-11 rounded-lg object-cover"
                              />
                              <Eye className="h-4 w-4" />
                              <span>فحص وتكبير صورة الدفع</span>
                            </button>

                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() => handleActivate(req, 6)}
                                className="emerald-key min-h-[38px] rounded-xl px-3 text-xs font-extrabold inline-flex items-center gap-1 disabled:opacity-40"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>تفعيل 6 شهور</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() => handleActivate(req, 12)}
                                className="min-h-[38px] rounded-xl bg-[#FACC15] text-[#050D09] px-3 text-xs font-extrabold inline-flex items-center gap-1 disabled:opacity-40"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>تفعيل سنة</span>
                              </button>
                              {req.status === 'active' && (
                                <button
                                  type="button"
                                  disabled={busyId === req.id}
                                  onClick={() => handleCancelFromRequest(req)}
                                  className="glass-key min-h-[38px] rounded-xl px-3 text-xs font-bold text-amber-300 inline-flex items-center gap-1 disabled:opacity-40"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  <span>إلغاء الاشتراك</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() => {
                                  setRejectTarget(req);
                                  setRejectReason('صورة الدفع غير صحيحة أو غير مطابقة');
                                }}
                                className="glass-key min-h-[38px] rounded-xl px-3 text-xs font-bold text-rose-300 inline-flex items-center gap-1 disabled:opacity-40"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                <span>رفض</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'subscriptions' && (
                <div className="space-y-3">
                  {subscriptions.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-emerald-400/25 p-8 text-center text-xs text-[#A7F3D0]/75">
                      لا توجد اشتراكات مسجلة بعد.
                    </div>
                  ) : (
                    subscriptions.map((sub) => (
                      <div
                        key={sub.clientKey}
                        className="relative rounded-2xl border border-emerald-400/25 bg-black/40 p-4 space-y-2.5"
                      >
                        <button
                          type="button"
                          onClick={async () => {
                            await adminDeleteSubscriptionRecord(sub.clientKey);
                            await loadExtraAdminData();
                          }}
                          title="مسح السجل"
                          className="absolute top-3 left-3 flex h-8 w-8 items-center justify-center rounded-full border border-rose-400/35 bg-rose-950/50 text-rose-300 hover:bg-rose-600 hover:text-white"
                        >
                          <X className="h-4 w-4" />
                        </button>

                        <div className="flex items-start justify-between gap-2 pl-10">
                          <div>
                            <h3 className="text-base font-extrabold text-[#ECFDF5]">{sub.tradeName}</h3>
                            <p className="text-xs text-[#4ADE80] font-bold">
                              {SUBSCRIPTION_PLANS[sub.planType]?.title} ·{' '}
                              <span className="font-num">{sub.amount} ج.م</span>
                            </p>
                            <p className="text-[11px] text-[#D1FAE5] mt-1">
                              من <span className="font-num">{sub.startDate}</span> إلى{' '}
                              <span className="font-num text-[#FACC15]">{sub.endDate}</span>
                            </p>
                            <p className="text-[11px] font-bold text-[#FACC15] mt-0.5">
                              {computeAccessState(null, sub).badgeText}
                            </p>
                          </div>
                          <span
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold ${
                              sub.status === 'active'
                                ? 'bg-[#22C55E]/20 text-[#4ADE80]'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {sub.status === 'active' ? 'مفعّل' : sub.status === 'canceled' ? 'ملغي' : 'مرفوض'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-emerald-400/15">
                          {sub.status === 'active' ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await adminCancelOrToggleSubscriptionRecord({
                                  sub,
                                  nextStatus: 'canceled',
                                  adminToken,
                                });
                                await loadExtraAdminData();
                              }}
                              className="glass-key min-h-[36px] rounded-xl px-3 text-xs font-bold text-amber-300 inline-flex items-center gap-1"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              <span>إلغاء الاشتراك</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={async () => {
                                await adminCancelOrToggleSubscriptionRecord({
                                  sub,
                                  nextStatus: 'active',
                                  monthsToAdd: 6,
                                  adminToken,
                                });
                                await loadExtraAdminData();
                              }}
                              className="emerald-key min-h-[36px] rounded-xl px-3 text-xs font-extrabold inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>إعادة تفعيل 6 شهور</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              await adminCancelOrToggleSubscriptionRecord({
                                sub,
                                nextStatus: 'active',
                                monthsToAdd: 12,
                                adminToken,
                              });
                              await loadExtraAdminData();
                            }}
                            className="min-h-[36px] rounded-xl bg-[#FACC15] text-[#050D09] px-3 text-xs font-extrabold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>تجديد سنة</span>
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'settings' && (
                <div className="space-y-4">
                  {/* Edit Payment Numbers, Admin WhatsApp & Company Social Links */}
                  <form
                    onSubmit={handleSavePaymentConfig}
                    className="rounded-2xl border border-[#FACC15]/30 bg-black/40 p-4 space-y-3"
                  >
                    <h3 className="text-sm font-extrabold text-[#FACC15]">
                      أرقام الاستلام وروابط شركة Emperor Software Development
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-[#A7F3D0] mb-1">
                          رقم حساب إنستا باي (InstaPay)
                        </label>
                        <input
                          required
                          type="text"
                          value={paymentConfig.instapayNumber}
                          onChange={(e) =>
                            setPaymentConfig((p) => ({ ...p, instapayNumber: e.target.value }))
                          }
                          className="w-full min-h-[42px] rounded-xl border border-emerald-400/25 bg-[#050D09] px-3 font-num text-xs text-[#FACC15]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#A7F3D0] mb-1">
                          رقم فودافون كاش (Vodafone Cash)
                        </label>
                        <input
                          required
                          type="text"
                          value={paymentConfig.vodafoneCashNumber}
                          onChange={(e) =>
                            setPaymentConfig((p) => ({
                              ...p,
                              vodafoneCashNumber: e.target.value,
                            }))
                          }
                          className="w-full min-h-[42px] rounded-xl border border-emerald-400/25 bg-[#050D09] px-3 font-num text-xs text-[#FACC15]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#A7F3D0] mb-1">
                          رقم واتساب استلام طلبات الاشتراك
                        </label>
                        <input
                          required
                          type="tel"
                          value={paymentConfig.adminWhatsappNumber}
                          onChange={(e) =>
                            setPaymentConfig((p) => ({
                              ...p,
                              adminWhatsappNumber: e.target.value,
                            }))
                          }
                          placeholder="01xxxxxxxxx"
                          className="w-full min-h-[42px] rounded-xl border border-emerald-400/25 bg-[#050D09] px-3 font-num text-xs text-[#4ADE80]"
                        />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-white/10 space-y-2.5">
                      <p className="text-[11px] font-extrabold text-[#6CC497]">
                        روابط صفحة «من نحن» (Emperor Software Development):
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
                            رابط صفحة فيسبوك (Facebook)
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={paymentConfig.facebookUrl}
                            onChange={(e) =>
                              setPaymentConfig((p) => ({ ...p, facebookUrl: e.target.value }))
                            }
                            placeholder="https://facebook.com/..."
                            className="w-full min-h-[40px] rounded-xl border border-emerald-400/25 bg-[#050D09] px-3 text-xs text-[#ECFDF5]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
                            رابط حساب تيك توك (TikTok)
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={paymentConfig.tiktokUrl}
                            onChange={(e) =>
                              setPaymentConfig((p) => ({ ...p, tiktokUrl: e.target.value }))
                            }
                            placeholder="https://tiktok.com/@..."
                            className="w-full min-h-[40px] rounded-xl border border-emerald-400/25 bg-[#050D09] px-3 text-xs text-[#ECFDF5]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
                            رابط واتساب الشركة (اختياري)
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={paymentConfig.whatsappUrl}
                            onChange={(e) =>
                              setPaymentConfig((p) => ({ ...p, whatsappUrl: e.target.value }))
                            }
                            placeholder="https://wa.me/201..."
                            className="w-full min-h-[40px] rounded-xl border border-emerald-400/25 bg-[#050D09] px-3 text-xs text-[#ECFDF5]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
                            رابط الموقع الإلكتروني (Website)
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={paymentConfig.websiteUrl}
                            onChange={(e) =>
                              setPaymentConfig((p) => ({ ...p, websiteUrl: e.target.value }))
                            }
                            placeholder="https://..."
                            className="w-full min-h-[40px] rounded-xl border border-emerald-400/25 bg-[#050D09] px-3 text-xs text-[#ECFDF5]"
                          />
                        </div>
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="emerald-key w-full min-h-[42px] rounded-2xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                    >
                      <Save className="h-4 w-4" />
                      <span>حفظ الأرقام والروابط</span>
                    </button>
                  </form>

                  {/* Primary & Co-Admins */}
                  <div className="rounded-2xl border border-emerald-400/20 bg-black/40 p-4 space-y-2.5">
                    <h3 className="text-sm font-extrabold text-[#FACC15]">حسابات الإدارة</h3>
                    <div className="flex items-center justify-between rounded-xl border border-[#FACC15]/35 bg-[#FACC15]/10 px-3.5 py-2.5 text-xs">
                      <p className="font-extrabold text-[#ECFDF5]">
                        الأدمن الرئيسي · {PRIMARY_ADMIN_EMAIL}
                      </p>
                      <span className="rounded-lg bg-[#FACC15] text-[#050D09] px-2 py-0.5 text-[10px] font-extrabold">
                        أساسي
                      </span>
                    </div>

                    {admins.map((adm) => (
                      <div
                        key={adm.email}
                        className="flex items-center justify-between rounded-xl border border-emerald-400/20 bg-black/35 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-extrabold text-[#ECFDF5]">
                            {adm.displayName} · {adm.email}
                          </p>
                          <p className="font-num text-[#4ADE80]">{adm.phone}</p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminRemoveCoAdmin(adm.email);
                            await loadExtraAdminData();
                          }}
                          className="text-rose-400 hover:text-rose-300 p-1.5"
                          aria-label="حذف المشرف"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Add Co-Admin */}
                  <form
                    onSubmit={handleAddAdmin}
                    className="rounded-2xl border border-emerald-400/25 bg-black/40 p-4 space-y-3"
                  >
                    <h4 className="text-sm font-extrabold text-[#4ADE80] flex items-center gap-1.5">
                      <UserPlus className="h-4 w-4" />
                      <span>إضافة أدمن آخر</span>
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        required
                        type="email"
                        value={newAdminEmail}
                        onChange={(e) => setNewAdminEmail(e.target.value)}
                        placeholder="بريد جوجل للأدمن"
                        className="min-h-[42px] rounded-xl border border-emerald-400/25 bg-[#050D09] px-3 text-xs text-[#ECFDF5]"
                      />
                      <input
                        required
                        type="tel"
                        value={newAdminPhone}
                        onChange={(e) => setNewAdminPhone(e.target.value)}
                        placeholder="رقم الهاتف"
                        className="min-h-[42px] rounded-xl border border-emerald-400/25 bg-[#050D09] px-3 font-num text-xs text-[#ECFDF5]"
                      />
                      <input
                        required
                        type="text"
                        value={newAdminName}
                        onChange={(e) => setNewAdminName(e.target.value)}
                        placeholder="اسم المشرف"
                        className="min-h-[42px] rounded-xl border border-emerald-400/25 bg-[#050D09] px-3 text-xs text-[#ECFDF5]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="emerald-key w-full min-h-[44px] rounded-2xl text-xs font-extrabold"
                    >
                      حفظ وإضافة الأدمن
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {/* Receipt Image Interactive Zoom Lightbox */}
      {previewReceipt && (
        <div
          className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-black/95 p-4"
          onClick={() => setPreviewReceipt(null)}
        >
          <div
            className="flex items-center gap-2 mb-3 rounded-2xl border border-white/15 bg-black/70 px-3 py-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.min(3.5, Math.round((z + 0.4) * 10) / 10))}
              className="flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-extrabold text-[#6CC497] hover:bg-white/20"
            >
              <ZoomIn className="h-4 w-4" />
              <span>تكبير</span>
            </button>
            <span className="font-num text-xs font-extrabold text-[#EAB308] px-2">
              {Math.round(zoomScale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.max(0.5, Math.round((z - 0.4) * 10) / 10))}
              className="flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-extrabold text-[#E8F0EC] hover:bg-white/20"
            >
              <ZoomOut className="h-4 w-4" />
              <span>تصغير</span>
            </button>
            <button
              type="button"
              onClick={() => setZoomScale(1)}
              className="flex items-center gap-1 rounded-xl bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white/80 hover:bg-white/20"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPreviewReceipt(null)}
              className="flex items-center gap-1 rounded-xl bg-rose-600/80 px-3 py-1.5 text-xs font-extrabold text-white"
            >
              <X className="h-4 w-4" />
              <span>إغلاق</span>
            </button>
          </div>

          <div
            className="w-full max-w-3xl max-h-[80vh] overflow-auto rounded-2xl border border-white/20 bg-black flex items-center justify-center p-2"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={previewReceipt}
              alt="صورة إيصال الدفع بالحجم الكامل"
              onClick={() => setZoomScale((z) => (z === 1 ? 2 : 1))}
              style={{ transform: `scale(${zoomScale})`, transformOrigin: 'center center' }}
              className="max-h-[75vh] w-auto object-contain transition-transform duration-150 cursor-zoom-in"
            />
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setRejectTarget(null)}
        >
          <form
            onSubmit={handleConfirmReject}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-md rounded-3xl p-5 space-y-4"
          >
            <h3 className="text-base font-extrabold text-rose-300">
              رفض تفعيل: {rejectTarget.tradeName}
            </h3>
            <input
              required
              type="text"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="سبب الرفض..."
              className="w-full min-h-[44px] rounded-xl border border-rose-400/35 bg-black/40 px-3 text-sm text-[#ECFDF5]"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="glass-key min-h-[42px] rounded-xl px-4 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[42px] rounded-xl bg-rose-500 text-white text-xs font-extrabold"
              >
                تأكيد رفض التفعيل
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
