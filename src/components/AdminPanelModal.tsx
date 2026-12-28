import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  ArrowRight,
  Ban,
  Calendar,
  CheckCircle2,
  Eye,
  KeyRound,
  LogOut,
  MessageCircle,
  Phone,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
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
  adminFetchMerchantDirectory,
  adminRejectSubscription,
  adminRemoveCoAdmin,
  adminSavePaymentConfig,
  adminSyncExternalLicenseToFirestore,
  checkIsCurrentUserAdmin,
  DEFAULT_PAYMENT_CONFIG,
  fetchPaymentConfig,
  PRIMARY_ADMIN_EMAIL,
  SUBSCRIPTION_PLANS,
  subscribeAdminRequests,
  todayDateStr,
  verifyAdminPasscode,
  type AdminRecord,
  type MerchantSummaryRecord,
  type PaymentConfigRecord,
  type SubscriptionPlanType,
  type SubscriptionRequestRecord,
  type UserSubscriptionRecord,
} from '../db/subscriptionDb';
import {
  deriveLicenseDeviceId,
  fetchExternalLicenseSnapshot,
  type ExternalLicenseState,
} from '../db/licenseApi';
import { buildWhatsAppSendUrl } from '../utils/pushNotifications';
import { computeAccessState } from '../utils/deviceTrial';

interface AdminPanelModalProps {
  onClose: () => void;
}

type CustomerEffectiveStatus =
  | 'active'
  | 'expiring_soon'
  | 'expired'
  | 'pending'
  | 'canceled'
  | 'rejected';

interface LiveExternalSnapshot {
  state: ExternalLicenseState;
  startDate: string;
  exp: string;
  planType: SubscriptionPlanType;
  amount: number;
  tradeName: string;
  orderId: string;
  reason: string;
}

interface MergedCustomerItem {
  clientKey: string;
  tradeName: string;
  customerPhone: string;
  planType: SubscriptionPlanType;
  amount: number;
  effectiveStatus: CustomerEffectiveStatus;
  rawStatus: 'active' | 'expired' | 'canceled' | 'rejected' | 'pending';
  startDate: string;
  endDate: string;
  daysDiff: number | null;
  timeSummaryText: string;
  subRecord: UserSubscriptionRecord | null;
  latestRequest: SubscriptionRequestRecord | null;
  adminNote: string;
}

function diffDaysYyyyMmDd(fromYmd: string, toYmd: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromYmd) || !/^\d{4}-\d{2}-\d{2}$/.test(toYmd)) {
    return null;
  }
  const [y1, m1, d1] = fromYmd.split('-').map(Number);
  const [y2, m2, d2] = toYmd.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86_400_000);
}

function buildFollowUpWhatsAppMessage(item: MergedCustomerItem): string {
  const storeName = item.tradeName || 'متجركم';
  if (item.effectiveStatus === 'expired' || item.effectiveStatus === 'canceled') {
    return `أهلاً بحضرتك من فريق Cash Dash، لاحظنا عدم تجديد اشتراك «${storeName}» (انتهى بتاريخ ${item.endDate || 'مؤخراً'}). هل واجهت أي مشكلة في التطبيق أو تحب نساعدك في التجديد؟`;
  }
  if (item.effectiveStatus === 'expiring_soon') {
    const daysText =
      item.daysDiff === 0
        ? 'اليوم'
        : item.daysDiff === 1
          ? 'غداً'
          : `خلال ${item.daysDiff} أيام (${item.endDate})`;
    return `أهلاً بحضرتك من فريق Cash Dash، نذكّرك بأن اشتراك «${storeName}» سينتهي ${daysText}. يمكنك التجديد بسهولة من داخل التطبيق لتستمر بياناتك دون توقف.`;
  }
  if (item.effectiveStatus === 'pending') {
    return `أهلاً بحضرتك من فريق Cash Dash، بخصوص طلب اشتراك «${storeName}» جاري المراجعة والتأكيد، لو احتجت أي مساعدة تواصل معنا هنا.`;
  }
  return `أهلاً بحضرتك من فريق Cash Dash بخصوص حساب «${storeName}» (ينتهي في ${item.endDate || '—'}). كيف تسير تجربة العمل مع التطبيق؟`;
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
  const [tab, setTab] = useState<'customers' | 'requests' | 'settings'>('customers');
  const [customerFilter, setCustomerFilter] = useState<
    'all' | 'active' | 'expiring_soon' | 'expired' | 'pending' | 'canceled'
  >('all');
  const [customerQuery, setCustomerQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pending' | 'active' | 'canceled' | 'rejected'
  >('all');

  const [requests, setRequests] = useState<SubscriptionRequestRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<UserSubscriptionRecord[]>([]);
  const [merchants, setMerchants] = useState<MerchantSummaryRecord[]>([]);
  const [liveExternalByKey, setLiveExternalByKey] = useState<Record<string, LiveExternalSnapshot>>(
    {}
  );
  const [syncingBot, setSyncingBot] = useState(false);

  const [admins, setAdmins] = useState<AdminRecord[]>([]);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfigRecord>(DEFAULT_PAYMENT_CONFIG);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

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

  const lastSyncedKeysSigRef = useRef<string>('');

  const syncWithExternalLicenseServer = useCallback(
    async (
      subsList: UserSubscriptionRecord[],
      reqsList: SubscriptionRequestRecord[]
    ) => {
      const reqByKey = new Map<string, SubscriptionRequestRecord>();
      for (const r of reqsList) {
        if (!reqByKey.has(r.clientKey)) {
          reqByKey.set(r.clientKey, r);
        }
      }
      const subByKey = new Map<string, UserSubscriptionRecord>();
      for (const s of subsList) {
        subByKey.set(s.clientKey, s);
      }

      const uniqueKeys = Array.from(
        new Set([
          ...subsList.map((s) => s.clientKey),
          ...reqsList.map((r) => r.clientKey),
        ])
      ).slice(0, 60);

      if (uniqueKeys.length === 0) return;

      setSyncingBot(true);
      try {
        const nextSnapshots: Record<string, LiveExternalSnapshot> = {};
        let anyFirestoreSynced = false;

        for (let i = 0; i < uniqueKeys.length; i += 5) {
          const batchKeys = uniqueKeys.slice(i, i + 5);
          const results = await Promise.all(
            batchKeys.map(async (clientKey) => {
              const deviceId = deriveLicenseDeviceId(clientKey);
              const snap = await fetchExternalLicenseSnapshot(deviceId);
              return { clientKey, snap };
            })
          );

          for (const { clientKey, snap } of results) {
            if (!snap.ok || snap.state === 'none') continue;
            nextSnapshots[clientKey] = {
              state: snap.state,
              startDate: snap.startDate,
              exp: snap.exp,
              planType: snap.planType,
              amount: snap.amount,
              tradeName: snap.tradeName,
              orderId: snap.orderId,
              reason: snap.reason,
            };

            const existingSub = subByKey.get(clientKey);
            const existingReq = reqByKey.get(clientKey);
            const mappedSubStatus: UserSubscriptionRecord['status'] | null =
              snap.state === 'active'
                ? 'active'
                : snap.state === 'revoked'
                  ? 'canceled'
                  : snap.state === 'expired'
                    ? 'expired'
                    : snap.state === 'rejected'
                      ? 'rejected'
                      : null;

            if (mappedSubStatus) {
              const needsMirror =
                !existingSub ||
                existingSub.status !== mappedSubStatus ||
                (snap.exp && existingSub.endDate !== snap.exp) ||
                (existingReq && existingReq.status === 'pending');

              if (needsMirror) {
                anyFirestoreSynced = true;
                await adminSyncExternalLicenseToFirestore({
                  clientKey,
                  tradeName: snap.tradeName || existingSub?.tradeName || existingReq?.tradeName || 'تاجر Cash Dash',
                  planType: snap.planType || existingSub?.planType || existingReq?.planType || 'semi_annual',
                  amount: snap.amount || existingSub?.amount || existingReq?.amount || 300,
                  status: mappedSubStatus,
                  startDate: snap.startDate || existingSub?.startDate || todayDateStr(),
                  endDate: snap.exp || existingSub?.endDate || todayDateStr(),
                  lastRequestId: snap.orderId || existingSub?.lastRequestId || existingReq?.id,
                  adminNote: snap.reason || 'مزامنة من بوت التليجرام',
                  syncRequestId: existingReq?.id,
                });
              }
            }
          }
        }

        if (Object.keys(nextSnapshots).length > 0) {
          setLiveExternalByKey((prev) => ({ ...prev, ...nextSnapshots }));
        }
        if (anyFirestoreSynced) {
          const freshSubs = await adminFetchAllSubscriptions();
          setSubscriptions(freshSubs);
        }
      } finally {
        setSyncingBot(false);
      }
    },
    []
  );

  const loadExtraAdminData = useCallback(
    async (withBotSync = false) => {
      try {
        const [subsList, merchList, adms, payCfg] = await Promise.all([
          adminFetchAllSubscriptions(),
          adminFetchMerchantDirectory(),
          adminFetchAdmins(),
          fetchPaymentConfig(),
        ]);
        setSubscriptions(subsList);
        setMerchants(merchList);
        setAdmins(adms);
        setPaymentConfig(payCfg);
        if (withBotSync) {
          await syncWithExternalLicenseServer(subsList, requests);
        }
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : 'تعذر تحميل بيانات الإدارة.');
      }
    },
    [requests, syncWithExternalLicenseServer]
  );

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setChecking(true);
      try {
        const ok = await checkIsCurrentUserAdmin();
        setIsAdmin(ok);
        if (ok) {
          await loadExtraAdminData(false);
        }
      } finally {
        setChecking(false);
      }
    });
    return () => unsubAuth();
  }, [loadExtraAdminData]);

  // Real-time Firestore listener for customer payment requests (without any in-browser popup notification)
  useEffect(() => {
    if (!passcodeUnlocked || !isAdmin) return;
    const unsubReqs = subscribeAdminRequests(
      (list) => {
        setRequests(list);
      },
      (err) => {
        setStatusMsg(err.message);
      }
    );
    return () => unsubReqs();
  }, [passcodeUnlocked, isAdmin]);

  // Auto-sync once when requests/subscriptions first populate after Admin unlock
  useEffect(() => {
    if (!passcodeUnlocked || !isAdmin) return;
    const sig = `${subscriptions.length}:${requests.length}`;
    if ((subscriptions.length > 0 || requests.length > 0) && lastSyncedKeysSigRef.current !== sig) {
      lastSyncedKeysSigRef.current = sig;
      syncWithExternalLicenseServer(subscriptions, requests);
    }
  }, [passcodeUnlocked, isAdmin, subscriptions, requests, syncWithExternalLicenseServer]);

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

  // Merge Subscriptions + Requests + Merchants + Live External Bot State into Unified Customer Directory
  const mergedCustomers = useMemo<MergedCustomerItem[]>(() => {
    const today = todayDateStr();
    const subByKey = new Map<string, UserSubscriptionRecord>();
    for (const s of subscriptions) {
      subByKey.set(s.clientKey, s);
    }

    const reqByKey = new Map<string, SubscriptionRequestRecord>();
    const phoneByKey = new Map<string, string>();
    for (const r of requests) {
      if (!reqByKey.has(r.clientKey)) {
        reqByKey.set(r.clientKey, r);
      }
      if (r.customerPhone && !phoneByKey.has(r.clientKey)) {
        phoneByKey.set(r.clientKey, r.customerPhone);
      }
    }

    const merchantByKey = new Map<string, MerchantSummaryRecord>();
    for (const m of merchants) {
      merchantByKey.set(m.clientKey, m);
    }

    const allKeys = Array.from(
      new Set([
        ...subscriptions.map((s) => s.clientKey),
        ...requests.map((r) => r.clientKey),
      ])
    );

    const items: MergedCustomerItem[] = allKeys.map((clientKey) => {
      const sub = subByKey.get(clientKey) || null;
      const latestReq = reqByKey.get(clientKey) || null;
      const merchant = merchantByKey.get(clientKey) || null;
      const live = liveExternalByKey[clientKey] || null;

      const tradeName =
        live?.tradeName ||
        sub?.tradeName ||
        latestReq?.tradeName ||
        merchant?.tradeName ||
        'تاجر Cash Dash';
      const customerPhone = phoneByKey.get(clientKey) || latestReq?.customerPhone || '';
      const planType: SubscriptionPlanType =
        live?.planType || sub?.planType || latestReq?.planType || 'semi_annual';
      const amount =
        live?.amount || sub?.amount || latestReq?.amount || SUBSCRIPTION_PLANS[planType].amount;

      let rawStatus: MergedCustomerItem['rawStatus'] = 'pending';
      let startDate = '';
      let endDate = '';
      let adminNote = '';

      if (live && live.state !== 'none') {
        rawStatus =
          live.state === 'active'
            ? 'active'
            : live.state === 'revoked'
              ? 'canceled'
              : live.state === 'expired'
                ? 'expired'
                : live.state === 'rejected'
                  ? 'rejected'
                  : 'pending';
        startDate = live.startDate || sub?.startDate || latestReq?.startDate || '';
        endDate = live.exp || sub?.endDate || latestReq?.endDate || '';
        adminNote = live.reason || sub?.adminNote || latestReq?.adminNote || '';
      } else if (sub) {
        rawStatus = sub.status;
        startDate = sub.startDate || '';
        endDate = sub.endDate || '';
        adminNote = sub.adminNote || '';
      } else if (latestReq) {
        rawStatus = latestReq.status;
        startDate = latestReq.startDate || '';
        endDate = latestReq.endDate || '';
        adminNote = latestReq.adminNote || '';
      }

      const daysDiff = endDate ? diffDaysYyyyMmDd(today, endDate) : null;
      let effectiveStatus: CustomerEffectiveStatus;
      let timeSummaryText = 'بانتظار التأكيد';

      if (rawStatus === 'active') {
        if (daysDiff !== null && daysDiff < 0) {
          effectiveStatus = 'expired';
          const overdue = Math.abs(daysDiff);
          timeSummaryText = overdue === 1 ? 'منتهي منذ يوم واحد' : `منتهي منذ ${overdue} يوم`;
        } else if (daysDiff !== null && daysDiff <= 7) {
          effectiveStatus = 'expiring_soon';
          timeSummaryText =
            daysDiff === 0
              ? 'ينتهي اليوم'
              : daysDiff === 1
                ? 'ينتهي غداً'
                : `ينتهي خلال ${daysDiff} أيام`;
        } else {
          effectiveStatus = 'active';
          timeSummaryText = daysDiff !== null ? `متبقي ${daysDiff} يوم` : 'اشتراك ساري';
        }
      } else if (rawStatus === 'expired') {
        effectiveStatus = 'expired';
        if (daysDiff !== null && daysDiff < 0) {
          timeSummaryText = `منتهي منذ ${Math.abs(daysDiff)} يوم`;
        } else {
          timeSummaryText = 'انتهى الاشتراك';
        }
      } else if (rawStatus === 'canceled') {
        effectiveStatus = 'canceled';
        timeSummaryText = endDate ? `أُوقف (ينتهي ${endDate})` : 'اشتراك ملغي';
      } else if (rawStatus === 'rejected') {
        effectiveStatus = 'rejected';
        timeSummaryText = 'تم رفض الطلب';
      } else {
        effectiveStatus = 'pending';
        timeSummaryText = 'قيد المراجعة';
      }

      return {
        clientKey,
        tradeName,
        customerPhone,
        planType,
        amount,
        effectiveStatus,
        rawStatus,
        startDate,
        endDate,
        daysDiff,
        timeSummaryText,
        subRecord: sub,
        latestRequest: latestReq,
        adminNote,
      };
    });

    // Order: expiring_soon & active & pending & expired cleanly (expired / expiring prioritized or most recent end date)
    const priority: Record<CustomerEffectiveStatus, number> = {
      pending: 0,
      expiring_soon: 1,
      expired: 2,
      active: 3,
      canceled: 4,
      rejected: 5,
    };

    return items.sort((a, b) => {
      const pa = priority[a.effectiveStatus];
      const pb = priority[b.effectiveStatus];
      if (pa !== pb) return pa - pb;
      return (b.endDate || b.startDate).localeCompare(a.endDate || a.startDate);
    });
  }, [subscriptions, requests, merchants, liveExternalByKey]);

  const customerMetrics = useMemo(() => {
    let active = 0;
    let expiringSoon = 0;
    let expiredOrFollowUp = 0;
    let pending = 0;
    for (const c of mergedCustomers) {
      if (c.effectiveStatus === 'active') active += 1;
      else if (c.effectiveStatus === 'expiring_soon') expiringSoon += 1;
      else if (
        c.effectiveStatus === 'expired' ||
        c.effectiveStatus === 'canceled' ||
        c.effectiveStatus === 'rejected'
      ) {
        expiredOrFollowUp += 1;
      } else if (c.effectiveStatus === 'pending') {
        pending += 1;
      }
    }
    return {
      totalCustomers: mergedCustomers.length,
      registeredStores: merchants.length,
      activeTotal: active + expiringSoon,
      expiringSoon,
      expiredOrFollowUp,
      pending,
    };
  }, [mergedCustomers, merchants.length]);

  const filteredCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    return mergedCustomers.filter((item) => {
      if (customerFilter === 'active') {
        if (item.effectiveStatus !== 'active' && item.effectiveStatus !== 'expiring_soon') {
          return false;
        }
      } else if (customerFilter === 'expiring_soon') {
        if (item.effectiveStatus !== 'expiring_soon') return false;
      } else if (customerFilter === 'expired') {
        if (item.effectiveStatus !== 'expired') return false;
      } else if (customerFilter === 'pending') {
        if (item.effectiveStatus !== 'pending') return false;
      } else if (customerFilter === 'canceled') {
        if (item.effectiveStatus !== 'canceled' && item.effectiveStatus !== 'rejected') {
          return false;
        }
      }

      if (!q) return true;
      return (
        item.tradeName.toLowerCase().includes(q) ||
        item.customerPhone.toLowerCase().includes(q)
      );
    });
  }, [mergedCustomers, customerFilter, customerQuery]);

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
        `تم تفعيل اشتراك "${req.tradeName}" من ${res.startDate} حتى ${res.endDate}.`
      );
      await loadExtraAdminData(false);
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
      setStatusMsg(`تم إيقاف اشتراك "${req.tradeName}".`);
      await loadExtraAdminData(false);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر إيقاف الاشتراك.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCustomerQuickAction = async (
    item: MergedCustomerItem,
    action: 'activate_6m' | 'activate_12m' | 'cancel'
  ) => {
    setBusyId(item.clientKey);
    setStatusMsg(null);
    try {
      if (action === 'cancel') {
        if (item.subRecord) {
          await adminCancelOrToggleSubscriptionRecord({
            sub: item.subRecord,
            nextStatus: 'canceled',
            adminToken,
          });
        } else if (item.latestRequest) {
          await adminCancelSubscriptionFromRequest({
            request: item.latestRequest,
            adminToken,
          });
        }
        setStatusMsg(`تم إيقاف اشتراك "${item.tradeName}".`);
      } else {
        const months = action === 'activate_12m' ? 12 : 6;
        if (item.subRecord) {
          await adminCancelOrToggleSubscriptionRecord({
            sub: item.subRecord,
            nextStatus: 'active',
            monthsToAdd: months,
            adminToken,
          });
        } else if (item.latestRequest) {
          await adminActivateSubscription({
            request: item.latestRequest,
            monthsOverride: months,
            adminToken,
          });
        }
        setStatusMsg(
          `تم تفعيل/تجديد اشتراك "${item.tradeName}" لمدة ${months === 12 ? 'سنة كاملة' : '6 شهور'}.`
        );
      }
      await loadExtraAdminData(false);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر تحديث حالة الاشتراك.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRequestCard = async (req: SubscriptionRequestRecord) => {
    setBusyId(req.id);
    setStatusMsg(null);
    try {
      await adminDeleteRequestCard(req);
      setStatusMsg(`تم مسح سجل الطلب "${req.tradeName}" بنجاح.`);
      await loadExtraAdminData(false);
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
      await loadExtraAdminData(false);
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
      await loadExtraAdminData(false);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر إضافة المشرف.');
    }
  };

  const openReceiptLightbox = (src: string) => {
    setZoomScale(1);
    setPreviewReceipt(src);
  };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col w-full h-[100dvh] cd-app-bg text-[#111827] overflow-hidden">
      {/* Subtle Muted Olive Ambient Backdrop */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-28 right-1/4 h-72 w-72 rounded-full bg-[#1faa53]/12 blur-[120px]" />
        <div className="absolute bottom-10 left-1/5 h-64 w-64 rounded-full bg-[#163828]/14 blur-[110px]" />
      </div>

      {/* Full-Screen Top Header */}
      <header className="relative z-10 shrink-0 border-b border-[#111827]/10 bg-white/85 backdrop-blur-xl backdrop-blur-xl pt-safe">
        <div className="mx-auto w-full max-w-5xl px-3.5 sm:px-6 h-14 flex items-center justify-between gap-3">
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
            <div className="flex items-center gap-2 min-w-0">
              <Shield className="h-5 w-5 text-amber-700 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-extrabold text-[#111827] truncate">
                  لوحة إدارة عملاء Cash Dash
                </h2>
                <p className="text-[11px] text-[#4b5563] truncate">
                  بيانات العملاء، تواريخ الاشتراكات، والمتابعة عبر واتساب
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {passcodeUnlocked && isAdmin && (
              <button
                type="button"
                disabled={syncingBot}
                onClick={() => loadExtraAdminData(true)}
                className="glass-key min-h-[36px] inline-flex items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold text-[#15803d] disabled:opacity-50"
                aria-label="مزامنة وتحديث"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingBot ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">
                  {syncingBot ? 'جاري المزامنة...' : 'تحديث ومزامنة'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-[#111827]/[0.06]"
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
                <KeyRound className="h-8 w-8 text-amber-700" />
              </div>
              <div>
                <h3 className="text-lg sm:text-xl font-extrabold text-[#111827]">
                  دخول لوحة الإدارة
                </h3>
                <p className="text-xs sm:text-sm text-[#A7F3D0]/75 mt-1">
                  أدخل كلمة مرور الإدارة لمتابعة العملاء وتواريخ الاشتراكات
                </p>
              </div>
              {passcodeError && (
                <p className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-800">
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
                className="w-full min-h-[52px] rounded-2xl border border-[#FACC15]/40 bg-black/55 px-4 text-center font-num text-2xl font-extrabold tracking-widest text-amber-700 outline-none focus:border-[#4ADE80]"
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
            <div className="my-auto py-16 text-center text-sm font-bold text-amber-700">
              جاري التحقق من جلسة قاعدة البيانات...
            </div>
          ) : !user ? (
            <div className="my-auto mx-auto w-full max-w-md py-8 text-center space-y-4">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-400/35">
                <Shield className="h-8 w-8 text-[#15803d]" />
              </div>
              <p className="text-base font-extrabold text-[#111827]">
                اربط جلسة الأدمن بحساب جوجل المعتمد (مرة واحدة على هذا الجهاز)
              </p>
              <p className="text-xs sm:text-sm text-[#A7F3D0]/75 leading-relaxed">
                لضمان حماية بيانات العملاء وقواعد بيانات Firebase من أي دخول غير مصرح به.
              </p>
              {statusMsg && (
                <p className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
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
              <p className="text-sm sm:text-base font-extrabold text-rose-700">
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
                <div className="rounded-2xl border border-[#4ADE80]/50 bg-[#22C55E]/15 p-3 text-xs font-bold text-[#15803d]">
                  {statusMsg}
                </div>
              )}

              {/* Top Summary KPIs */}
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="rounded-2xl border border-[#111827]/10 bg-[#f3f4f6]/75 p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#4b5563]">
                    <span>إجمالي العملاء</span>
                    <Users className="h-4 w-4 text-[#15803d]" />
                  </div>
                  <p className="font-num tabular-nums text-2xl font-extrabold text-[#111827]">
                    {customerMetrics.totalCustomers}
                  </p>
                  {customerMetrics.registeredStores > 0 && (
                    <p className="font-num text-[11px] text-[#4b5563]">
                      من {customerMetrics.registeredStores} متجر مسجل بالتطبيق
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-[#111827]/10 bg-[#f3f4f6]/75 p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#4b5563]">
                    <span>اشتراكات سارية</span>
                    <CheckCircle2 className="h-4 w-4 text-[#15803d]" />
                  </div>
                  <p className="font-num tabular-nums text-2xl font-extrabold text-[#15803d]">
                    {customerMetrics.activeTotal}
                  </p>
                  <p className="text-[11px] text-[#4b5563]">نشط ويعمل حالياً</p>
                </div>

                <div className="rounded-2xl border border-[#111827]/10 bg-[#f3f4f6]/75 p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#4b5563]">
                    <span>ينتهي خلال 7 أيام</span>
                    <Calendar className="h-4 w-4 text-amber-700" />
                  </div>
                  <p className="font-num tabular-nums text-2xl font-extrabold text-amber-700">
                    {customerMetrics.expiringSoon}
                  </p>
                  <p className="text-[11px] text-[#4b5563]">يستحق التذكير بالتجديد</p>
                </div>

                <div className="rounded-2xl border border-[#111827]/10 bg-[#f3f4f6]/75 p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#4b5563]">
                    <span>منتهي / متابعة واتساب</span>
                    <MessageCircle className="h-4 w-4 text-rose-700" />
                  </div>
                  <p className="font-num tabular-nums text-2xl font-extrabold text-rose-700">
                    {customerMetrics.expiredOrFollowUp}
                  </p>
                  <p className="text-[11px] text-[#4b5563]">انتهى أو لم يُجدد بعد</p>
                </div>
              </section>

              {/* Admin Tabs */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 rounded-2xl bg-[#f3f4f6]/75 p-1 border border-emerald-400/20 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setTab('customers')}
                    className={`min-h-[38px] rounded-xl px-3.5 text-xs font-extrabold transition ${
                      tab === 'customers'
                        ? 'bg-[#FACC15] text-[#050D09]'
                        : 'text-[#D1FAE5] hover:bg-[#111827]/[0.04]'
                    }`}
                  >
                    العملاء والاشتراكات ({mergedCustomers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('requests')}
                    className={`min-h-[38px] rounded-xl px-3.5 text-xs font-extrabold transition ${
                      tab === 'requests'
                        ? 'bg-[#FACC15] text-[#050D09]'
                        : 'text-[#D1FAE5] hover:bg-[#111827]/[0.04]'
                    }`}
                  >
                    سجل الطلبات ({pendingCount > 0 ? `${pendingCount} معلق` : requests.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('settings')}
                    className={`min-h-[38px] rounded-xl px-3.5 text-xs font-extrabold transition ${
                      tab === 'settings'
                        ? 'bg-[#FACC15] text-[#050D09]'
                        : 'text-[#D1FAE5] hover:bg-[#111827]/[0.04]'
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
                    className="text-rose-700 underline font-bold"
                  >
                    خروج
                  </button>
                </div>
              </div>

              {/* TAB 1: Unified Customers & Subscriptions Directory */}
              {tab === 'customers' && (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4b5563]" />
                      <input
                        type="text"
                        value={customerQuery}
                        onChange={(e) => setCustomerQuery(e.target.value)}
                        placeholder="ابحث باسم العميل، المحل، أو رقم الهاتف..."
                        className="w-full min-h-[42px] rounded-xl border border-[#111827]/14 bg-[#f3f4f6]/80 pr-9 pl-3 text-xs sm:text-sm text-[#111827] outline-none focus:border-[#1faa53]"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                      {(
                        [
                          ['all', 'الكل'],
                          ['active', 'ساري الآن'],
                          ['expiring_soon', 'ينتهي قريباً'],
                          ['expired', 'منتهي'],
                          ['pending', 'قيد المراجعة'],
                          ['canceled', 'ملغي'],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setCustomerFilter(key)}
                          className={`min-h-[36px] rounded-xl px-3 text-xs font-bold whitespace-nowrap transition ${
                            customerFilter === key
                              ? 'bg-[#111827] text-white border border-[#111827]'
                              : 'glass-key text-[#111827]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredCustomers.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-emerald-400/25 p-8 text-center text-xs text-[#A7F3D0]/75">
                      لا يوجد عملاء مطابقون لهذا البحث أو التصفية حالياً.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredCustomers.map((item) => {
                        const waUrl = item.customerPhone
                          ? buildWhatsAppSendUrl(
                              item.customerPhone,
                              buildFollowUpWhatsAppMessage(item)
                            )
                          : null;
                        const cleanTel = item.customerPhone.replace(/[^\d+]/g, '');
                        const statusText =
                          item.effectiveStatus === 'active'
                            ? 'ساري'
                            : item.effectiveStatus === 'expiring_soon'
                              ? 'ينتهي قريباً'
                              : item.effectiveStatus === 'expired'
                                ? 'منتهي'
                                : item.effectiveStatus === 'canceled'
                                  ? 'ملغي'
                                  : item.effectiveStatus === 'rejected'
                                    ? 'مرفوض'
                                    : 'قيد المراجعة';

                        const statusColorClass =
                          item.effectiveStatus === 'active'
                            ? 'text-[#15803d]'
                            : item.effectiveStatus === 'expiring_soon'
                              ? 'text-[#FACC15]'
                              : item.effectiveStatus === 'expired' ||
                                  item.effectiveStatus === 'rejected'
                                ? 'text-rose-300'
                                : item.effectiveStatus === 'pending'
                                  ? 'text-[#FDE047]'
                                  : 'text-amber-300';

                        return (
                          <div
                            key={item.clientKey}
                            className="rounded-2xl border border-[#111827]/14 bg-[#f3f4f6]/75 p-4 space-y-3"
                          >
                            {/* Header: Name + Plan Metadata + Status */}
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <h3 className="text-base font-extrabold text-[#111827] truncate">
                                  {item.tradeName}
                                </h3>
                                <div className="flex items-center flex-wrap gap-1.5 text-xs text-[#4b5563] mt-0.5">
                                  <span>{SUBSCRIPTION_PLANS[item.planType]?.title}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-num tabular-nums font-bold text-[#166534]">
                                    {item.amount} ج.م
                                  </span>
                                </div>
                              </div>

                              <span className={`text-xs font-extrabold shrink-0 ${statusColorClass}`}>
                                {statusText}
                              </span>
                            </div>

                            {/* Phone & Direct WhatsApp / Call Follow-Up */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-[#111827]/10 pt-2.5">
                              <div className="flex items-center gap-2 text-xs">
                                <Phone className="h-3.5 w-3.5 text-[#15803d] shrink-0" />
                                <span className="text-[#4b5563]">رقم العميل:</span>
                                {item.customerPhone ? (
                                  <span className="font-num tabular-nums font-extrabold text-amber-700">
                                    {item.customerPhone}
                                  </span>
                                ) : (
                                  <span className="text-[#4b5563]">غير مسجل</span>
                                )}
                              </div>

                              {item.customerPhone && (
                                <div className="flex items-center gap-2">
                                  {waUrl && (
                                    <a
                                      href={waUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="emerald-key min-h-[36px] rounded-xl px-3 text-xs font-extrabold inline-flex items-center gap-1.5"
                                    >
                                      <MessageCircle className="h-3.5 w-3.5" />
                                      <span>تواصل واتساب</span>
                                    </a>
                                  )}
                                  {cleanTel && (
                                    <a
                                      href={`tel:${cleanTel}`}
                                      className="glass-key min-h-[36px] rounded-xl px-3 text-xs font-bold text-[#1f2937] inline-flex items-center gap-1.5"
                                    >
                                      <Phone className="h-3.5 w-3.5 text-[#15803d]" />
                                      <span>اتصال</span>
                                    </a>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Exact Start Date / End Date / Time Status Strip */}
                            <div className="grid grid-cols-3 gap-2 border-t border-[#111827]/10 pt-2.5 text-xs">
                              <div className="min-w-0">
                                <span className="block text-[10px] text-[#4b5563]">بداية الاشتراك</span>
                                <p className="font-num tabular-nums font-bold text-[#111827] mt-0.5 truncate">
                                  {item.startDate || '—'}
                                </p>
                              </div>
                              <div className="min-w-0">
                                <span className="block text-[10px] text-[#4b5563]">انتهاء الاشتراك</span>
                                <p className="font-num tabular-nums font-bold text-amber-700 mt-0.5 truncate">
                                  {item.endDate || '—'}
                                </p>
                              </div>
                              <div className="min-w-0">
                                <span className="block text-[10px] text-[#4b5563]">المتبقي / الحالة</span>
                                <p className={`font-num tabular-nums font-bold mt-0.5 truncate ${statusColorClass}`}>
                                  {item.timeSummaryText}
                                </p>
                              </div>
                            </div>

                            {/* Admin Quick Controls */}
                            <div className="flex items-center justify-between gap-2 flex-wrap border-t border-[#111827]/10 pt-2.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                {item.latestRequest?.receiptProof && (
                                  <button
                                    type="button"
                                    onClick={() => openReceiptLightbox(item.latestRequest!.receiptProof)}
                                    className="glass-key min-h-[36px] rounded-xl px-3 text-xs font-bold text-amber-700 inline-flex items-center gap-1.5"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    <span>عرض الإيصال</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busyId === item.clientKey}
                                  onClick={() => handleCustomerQuickAction(item, 'activate_6m')}
                                  className="glass-key min-h-[36px] rounded-xl px-3 text-xs font-bold text-[#15803d] inline-flex items-center gap-1 disabled:opacity-40"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>
                                    {item.effectiveStatus === 'active' ||
                                    item.effectiveStatus === 'expiring_soon'
                                      ? 'تمديد 6 شهور'
                                      : 'تفعيل 6 شهور'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === item.clientKey}
                                  onClick={() => handleCustomerQuickAction(item, 'activate_12m')}
                                  className="min-h-[36px] rounded-xl bg-[#FACC15] text-[#050D09] px-3 text-xs font-extrabold inline-flex items-center gap-1 disabled:opacity-40"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>تجديد سنة</span>
                                </button>
                              </div>

                              {(item.effectiveStatus === 'active' ||
                                item.effectiveStatus === 'expiring_soon') && (
                                <button
                                  type="button"
                                  disabled={busyId === item.clientKey}
                                  onClick={() => handleCustomerQuickAction(item, 'cancel')}
                                  className="glass-key min-h-[36px] rounded-xl px-3 text-xs font-bold text-amber-800 inline-flex items-center gap-1 disabled:opacity-40"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  <span>إيقاف الاشتراك</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: Payment Requests & Receipt History */}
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
                            ? 'bg-[#111827] text-white border border-[#111827]'
                            : 'glass-key text-[#111827]'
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
                      {filteredRequests.map((req) => {
                        const reqWa = req.customerPhone
                          ? buildWhatsAppSendUrl(
                              req.customerPhone,
                              `أهلاً بحضرتك من فريق Cash Dash بخصوص طلب اشتراك «${req.tradeName}».`
                            )
                          : null;

                        return (
                          <div
                            key={req.id}
                            className="relative rounded-2xl border border-emerald-400/25 bg-[#f3f4f6]/75 p-4 space-y-3"
                          >
                            {/* Top-left X Delete Card Button */}
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => handleDeleteRequestCard(req)}
                              title="مسح وإغلاق الكارت"
                              aria-label="مسح وإغلاق الكارت"
                              className="absolute top-3 left-3 flex h-8 w-8 items-center justify-center rounded-full border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white transition disabled:opacity-40"
                            >
                              <X className="h-4 w-4" />
                            </button>

                            <div className="flex items-start justify-between gap-3 pl-10">
                              <div>
                                <h3 className="text-base font-extrabold text-[#111827]">
                                  {req.tradeName}
                                </h3>
                                <div className="flex items-center flex-wrap gap-2 text-xs text-[#A7F3D0]/85 mt-0.5">
                                  <span>هاتف العميل:</span>
                                  <span className="font-num tabular-nums font-bold text-amber-700">
                                    {req.customerPhone}
                                  </span>
                                  {reqWa && (
                                    <a
                                      href={reqWa}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[#15803d] underline font-bold"
                                    >
                                      <MessageCircle className="h-3.5 w-3.5" />
                                      <span>واتساب</span>
                                    </a>
                                  )}
                                </div>
                                <p className="text-xs font-bold mt-1 text-[#15803d]">
                                  {SUBSCRIPTION_PLANS[req.planType]?.title} ·{' '}
                                  <span className="font-num tabular-nums">{req.amount} ج.م</span>
                                </p>
                                {req.startDate && req.endDate && (
                                  <p className="text-[11px] text-[#166534] mt-1">
                                    الصلاحية:{' '}
                                    <span className="font-num tabular-nums">{req.startDate}</span> إلى{' '}
                                    <span className="font-num tabular-nums text-amber-700">
                                      {req.endDate}
                                    </span>
                                  </p>
                                )}
                                {req.adminNote && (
                                  <p className="text-[11px] text-amber-800 mt-1">{req.adminNote}</p>
                                )}
                              </div>

                              <span
                                className={`text-xs font-extrabold shrink-0 ${
                                  req.status === 'active'
                                    ? 'text-[#15803d]'
                                    : req.status === 'canceled'
                                      ? 'text-amber-800'
                                      : req.status === 'rejected'
                                        ? 'text-rose-700'
                                        : 'text-amber-700'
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
                                className="inline-flex items-center gap-2 rounded-xl border border-[#FACC15]/40 bg-black/50 px-3 py-2 text-xs font-bold text-amber-700 hover:bg-black/70"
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
                                {req.planType === 'annual' ? (
                                  <button
                                    type="button"
                                    disabled={busyId === req.id}
                                    onClick={() => handleActivate(req, 12)}
                                    className="min-h-[38px] rounded-xl bg-[#FACC15] text-[#050D09] px-3.5 text-xs font-extrabold inline-flex items-center gap-1 disabled:opacity-40"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>تفعيل سنوي (سنة كاملة)</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busyId === req.id}
                                    onClick={() => handleActivate(req, 6)}
                                    className="emerald-key min-h-[38px] rounded-xl px-3.5 text-xs font-extrabold inline-flex items-center gap-1 disabled:opacity-40"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>تفعيل نصف سنوي (6 شهور)</span>
                                  </button>
                                )}
                                {req.status === 'active' && (
                                  <button
                                    type="button"
                                    disabled={busyId === req.id}
                                    onClick={() => handleCancelFromRequest(req)}
                                    className="glass-key min-h-[38px] rounded-xl px-3 text-xs font-bold text-amber-800 inline-flex items-center gap-1 disabled:opacity-40"
                                  >
                                    <Ban className="h-3.5 w-3.5" />
                                    <span>إيقاف الاشتراك</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busyId === req.id}
                                  onClick={() => {
                                    setRejectTarget(req);
                                    setRejectReason('صورة الدفع غير صحيحة أو غير مطابقة');
                                  }}
                                  className="glass-key min-h-[38px] rounded-xl px-3 text-xs font-bold text-rose-700 inline-flex items-center gap-1 disabled:opacity-40"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  <span>رفض</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: Payment Numbers & Co-Admins */}
              {tab === 'settings' && (
                <div className="space-y-4">
                  {/* Edit Payment Numbers, Admin WhatsApp & Company Social Links */}
                  <form
                    onSubmit={handleSavePaymentConfig}
                    className="rounded-2xl border border-[#FACC15]/30 bg-[#f3f4f6]/75 p-4 space-y-3"
                  >
                    <h3 className="text-sm font-extrabold text-amber-700">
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
                          className="w-full min-h-[42px] rounded-xl border border-emerald-400/25 bg-[#f9fafb]/85 px-3 font-num text-xs text-amber-700"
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
                          className="w-full min-h-[42px] rounded-xl border border-emerald-400/25 bg-[#f9fafb]/85 px-3 font-num text-xs text-amber-700"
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
                          className="w-full min-h-[42px] rounded-xl border border-emerald-400/25 bg-[#f9fafb]/85 px-3 font-num text-xs text-[#15803d]"
                        />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#111827]/10 space-y-2.5">
                      <p className="text-[11px] font-extrabold text-[#15803d]">
                        روابط صفحة «من نحن» (Emperor Software Development):
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-[#374151] mb-1">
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
                            className="w-full min-h-[40px] rounded-xl border border-emerald-400/25 bg-[#f9fafb]/85 px-3 text-xs text-[#111827]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#374151] mb-1">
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
                            className="w-full min-h-[40px] rounded-xl border border-emerald-400/25 bg-[#f9fafb]/85 px-3 text-xs text-[#111827]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#374151] mb-1">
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
                            className="w-full min-h-[40px] rounded-xl border border-emerald-400/25 bg-[#f9fafb]/85 px-3 text-xs text-[#111827]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#374151] mb-1">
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
                            className="w-full min-h-[40px] rounded-xl border border-emerald-400/25 bg-[#f9fafb]/85 px-3 text-xs text-[#111827]"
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
                  <div className="rounded-2xl border border-emerald-400/20 bg-[#f3f4f6]/75 p-4 space-y-2.5">
                    <h3 className="text-sm font-extrabold text-amber-700">حسابات الإدارة</h3>
                    <div className="flex items-center justify-between rounded-xl border border-[#FACC15]/35 bg-[#FACC15]/10 px-3.5 py-2.5 text-xs">
                      <p className="font-extrabold text-[#111827]">
                        الأدمن الرئيسي · {PRIMARY_ADMIN_EMAIL}
                      </p>
                      <span className="text-[11px] font-extrabold text-amber-700">أساسي</span>
                    </div>

                    {admins.map((adm) => (
                      <div
                        key={adm.email}
                        className="flex items-center justify-between rounded-xl border border-emerald-400/20 bg-[#f3f4f6]/70 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-extrabold text-[#111827]">
                            {adm.displayName} · {adm.email}
                          </p>
                          <p className="font-num text-[#15803d]">{adm.phone}</p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminRemoveCoAdmin(adm.email);
                            await loadExtraAdminData(false);
                          }}
                          className="text-rose-700 hover:text-rose-700 p-1.5"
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
                    className="rounded-2xl border border-emerald-400/25 bg-[#f3f4f6]/75 p-4 space-y-3"
                  >
                    <h4 className="text-sm font-extrabold text-[#15803d] flex items-center gap-1.5">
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
                        className="min-h-[42px] rounded-xl border border-emerald-400/25 bg-[#f9fafb]/85 px-3 text-xs text-[#111827]"
                      />
                      <input
                        required
                        type="tel"
                        value={newAdminPhone}
                        onChange={(e) => setNewAdminPhone(e.target.value)}
                        placeholder="رقم الهاتف"
                        className="min-h-[42px] rounded-xl border border-emerald-400/25 bg-[#f9fafb]/85 px-3 font-num text-xs text-[#111827]"
                      />
                      <input
                        required
                        type="text"
                        value={newAdminName}
                        onChange={(e) => setNewAdminName(e.target.value)}
                        placeholder="اسم المشرف"
                        className="min-h-[42px] rounded-xl border border-emerald-400/25 bg-[#f9fafb]/85 px-3 text-xs text-[#111827]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="emerald-key w-full min-h-[44px] rounded-2xl text-xs font-extrabold"
                    >
                      حفظ وإضافة الأدمن
                    </button>
                  </form>

                  {/* Raw Subscriptions Cleanup Fallback (if any orphan record needs removal) */}
                  {subscriptions.length > 0 && (
                    <div className="rounded-2xl border border-[#111827]/10 bg-[#f9fafb]/65 p-4 space-y-2">
                      <p className="text-xs font-bold text-[#4b5563]">
                        سجلات الاشتراكات المسجلة ({subscriptions.length})
                      </p>
                      <div className="divide-y divide-[#111827]/10 max-h-56 overflow-y-auto">
                        {subscriptions.map((sub) => (
                          <div
                            key={sub.clientKey}
                            className="py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-[#111827] truncate">{sub.tradeName}</p>
                              <p className="text-[11px] text-[#4b5563] font-num">
                                {sub.startDate} → {sub.endDate} · {computeAccessState(null, sub).badgeText}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await adminDeleteSubscriptionRecord(sub.clientKey);
                                await loadExtraAdminData(false);
                              }}
                              title="مسح السجل"
                              className="p-1.5 text-rose-700 hover:text-rose-700 shrink-0"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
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
            className="flex items-center gap-2 mb-3 rounded-2xl border border-[#111827]/14 bg-black/70 px-3 py-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.min(3.5, Math.round((z + 0.4) * 10) / 10))}
              className="flex items-center gap-1 rounded-xl bg-[#111827]/[0.06] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-white/20"
            >
              <ZoomIn className="h-4 w-4" />
              <span>تكبير</span>
            </button>
            <span className="font-num text-xs font-extrabold text-amber-700 px-2">
              {Math.round(zoomScale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.max(0.5, Math.round((z - 0.4) * 10) / 10))}
              className="flex items-center gap-1 rounded-xl bg-[#111827]/[0.06] px-3 py-1.5 text-xs font-extrabold text-[#111827] hover:bg-white/20"
            >
              <ZoomOut className="h-4 w-4" />
              <span>تصغير</span>
            </button>
            <button
              type="button"
              onClick={() => setZoomScale(1)}
              className="flex items-center gap-1 rounded-xl bg-[#111827]/[0.06] px-2.5 py-1.5 text-xs font-bold text-white/80 hover:bg-white/20"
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
            className="w-full max-w-3xl max-h-[80vh] overflow-auto rounded-2xl border border-[#111827]/18 bg-black flex items-center justify-center p-2"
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
            <h3 className="text-base font-extrabold text-rose-700">
              رفض تفعيل: {rejectTarget.tradeName}
            </h3>
            <input
              required
              type="text"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="سبب الرفض..."
              className="w-full min-h-[44px] rounded-xl border border-rose-300 bg-[#f3f4f6]/75 px-3 text-sm text-[#111827]"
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
                className="flex-1 min-h-[42px] rounded-xl bg-rose-500 text-[#111827] text-xs font-extrabold"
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
