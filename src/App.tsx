import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Crown, Lock, Settings } from 'lucide-react';
import type {
  AppSettings,
  Category,
  Customer,
  Invoice,
  Payment,
  Product,
  ReturnRecord,
  SalesRep,
} from './types/ledger';
import {
  loadAllLedgerData,
  resetMerchantLedgerData,
  saveAppSettings,
  saveCategory,
  subscribeMerchantLiveSync,
  type AllLedgerData,
} from './db/ledgerDb';
import { getDemoPreviewData, PREVIEW_CATEGORIES_META } from './db/demoPreviewData';
import { AppLogo } from './components/AppLogo';
import { AuthGate } from './components/AuthGate';
import { InstallFirstScreen } from './components/InstallFirstScreen';
import { SettingsModal } from './components/SettingsModal';
import { SubscriptionModal } from './components/SubscriptionModal';
import { AdminPanelModal } from './components/AdminPanelModal';
import { RealSetupModal } from './components/RealSetupModal';
import { RecoverAccountModal } from './components/RecoverAccountModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { HomeHub } from './components/HomeHub';
import { NewSaleTab } from './components/NewSaleTab';
import { CustomersTab } from './components/CustomersTab';
import { DebtTab } from './components/DebtTab';
import { ProductsTab } from './components/ProductsTab';
import { MySalesTab } from './components/MySalesTab';
import { SalesRepsTab } from './components/SalesRepsTab';
import { RepWorkspace } from './components/RepWorkspace';
import {
  getOrCreateClientKey,
  loadLocalPendingInfo,
  saveLocalPendingInfo,
  subscribeMySubscription,
  subscribePendingRequestStatus,
  type UserSubscriptionRecord,
} from './db/subscriptionDb';
import {
  checkExternalLicenseByDevice,
  checkExternalOrderStatus,
  LICENSE_UPDATED_EVENT,
  loadCachedLicenseRecord,
  mergeSubscriptionRecords,
} from './db/licenseApi';
import { showInstantNotification } from './utils/pushNotifications';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  computeAccessState,
  resolveDeviceTrialAnchor,
} from './utils/deviceTrial';
import { tryEnterFullscreen } from './utils/fullscreen';

type AppTab = 'home' | 'products' | 'sale' | 'customers' | 'debt' | 'sales' | 'reps';

const TAB_TITLES: Record<AppTab, string> = {
  home: 'حساباتي',
  sale: 'عملية بيع جديدة',
  customers: 'عملائي',
  debt: 'المديونية',
  products: 'منتجاتي والمخزن',
  sales: 'مبيعاتي والتقارير',
  reps: 'مناديب البيع',
};

interface RepLaunchParams {
  mk: string;
  rid: string;
  rn: string;
  tn: string;
}

function readRepLaunchParams(): RepLaunchParams | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const isRepPath = window.location.pathname === '/rep' || window.location.pathname === '/rep/';
    if (!isRepPath && params.get('rep') !== '1') return null;
    const mk = (params.get('mk') || '').trim();
    const rid = (params.get('rid') || '').trim();
    if (!/^[a-zA-Z0-9_-]{24,64}$/.test(mk) || !/^[a-zA-Z0-9_-]{1,128}$/.test(rid)) {
      return null;
    }
    return {
      mk,
      rid,
      rn: (params.get('rn') || '').trim(),
      tn: (params.get('tn') || '').trim(),
    };
  } catch {
    return null;
  }
}

export default function App() {
  const repLaunch = useMemo(() => readRepLaunchParams(), []);
  if (repLaunch) {
    return (
      <RepWorkspace
        merchantKey={repLaunch.mk}
        repId={repLaunch.rid}
        initialRepName={repLaunch.rn}
        initialTradeName={repLaunch.tn}
      />
    );
  }
  return <MerchantOwnerApp />;
}

const OWNER_INSTALL_GATE_KEY = 'cd_owner_install_gate_skipped_v1';
const LEDGER_SNAP_PREFIX = 'cd_ledger_snapshot_v1_';

function readLedgerSnapshot(): AllLedgerData | null {
  try {
    const key = getOrCreateClientKey();
    const raw = localStorage.getItem(`${LEDGER_SNAP_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AllLedgerData>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      settings: parsed.settings ?? null,
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      products: Array.isArray(parsed.products) ? parsed.products : [],
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      returns: Array.isArray(parsed.returns) ? parsed.returns : [],
      salesReps: Array.isArray(parsed.salesReps) ? parsed.salesReps : [],
    };
  } catch {
    return null;
  }
}

function writeLedgerSnapshot(data: AllLedgerData): void {
  try {
    const key = getOrCreateClientKey();
    localStorage.setItem(`${LEDGER_SNAP_PREFIX}${key}`, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function MerchantOwnerApp() {
  const { isInstalled, justInstalled } = usePWAInstall('owner');
  const [installGateDismissed, setInstallGateDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(OWNER_INSTALL_GATE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const initialSnapshot = useMemo(() => readLedgerSnapshot(), []);

  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [loading, setLoading] = useState(() => !initialSnapshot);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState(() =>
    Boolean(initialSnapshot && (!initialSnapshot.settings || !initialSnapshot.settings.workStarted))
  );
  const [showSettings, setShowSettings] = useState(false);
  const [showSubscription, setShowSubscription] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [realSetupModal, setRealSetupModal] = useState<{
    mode: 'prompt' | 'setup';
    actionLabel?: string;
  } | null>(null);
  const secretTapRef = useRef<{ count: number; lastTap: number }>({ count: 0, lastTap: 0 });

  const [settings, setSettings] = useState<AppSettings | null>(() => initialSnapshot?.settings ?? null);
  const [categories, setCategories] = useState<Category[]>(() => initialSnapshot?.categories ?? []);
  const [products, setProducts] = useState<Product[]>(() => initialSnapshot?.products ?? []);
  const [customers, setCustomers] = useState<Customer[]>(() => initialSnapshot?.customers ?? []);
  const [invoices, setInvoices] = useState<Invoice[]>(() => initialSnapshot?.invoices ?? []);
  const [payments, setPayments] = useState<Payment[]>(() => initialSnapshot?.payments ?? []);
  const [returns, setReturns] = useState<ReturnRecord[]>(() => initialSnapshot?.returns ?? []);
  const [salesReps, setSalesReps] = useState<SalesRep[]>(() => initialSnapshot?.salesReps ?? []);
  const [selectedSaleCustomerId, setSelectedSaleCustomerId] = useState<string | null>(null);

  // Device 7-day trial & live subscription state
  const [trialFirstSeenMs, setTrialFirstSeenMs] = useState<number | null>(null);
  const [mySub, setMySub] = useState<UserSubscriptionRecord | null>(null);
  const [externalSub, setExternalSub] = useState<UserSubscriptionRecord | null>(() =>
    loadCachedLicenseRecord()
  );
  const [timeTick, setTimeTick] = useState(0);

  const [liveAlert, setLiveAlert] = useState<string | null>(null);
  const lastEffectiveStatusRef = useRef<string | null>(null);
  const hadPendingInSessionRef = useRef<boolean>(Boolean(loadLocalPendingInfo()?.requestId));
  const [accountEpoch, setAccountEpoch] = useState(0);
  const [showRecoverModal, setShowRecoverModal] = useState(false);
  const [blankAfterLogout, setBlankAfterLogout] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cd_blank_workspace_v1') === '1';
    } catch {
      return false;
    }
  });

  const handleDismissInstallGate = useCallback(() => {
    try {
      sessionStorage.setItem(OWNER_INSTALL_GATE_KEY, '1');
    } catch {
      // Ignore storage restriction
    }
    setInstallGateDismissed(true);
  }, []);

  const refreshData = useCallback(async () => {
    try {
      setLoadError(null);
      const data = await Promise.race<AllLedgerData>([
        loadAllLedgerData(),
        new Promise<AllLedgerData>((_, reject) =>
          setTimeout(() => reject(new Error('__STARTUP_TIMEOUT__')), 7_000)
        ),
      ]);
      setSettings(data.settings);
      setCategories(data.categories);
      setProducts(data.products);
      setCustomers(data.customers);
      setInvoices(data.invoices);
      setPayments(data.payments);
      setReturns(data.returns);
      setSalesReps(data.salesReps);
      writeLedgerSnapshot(data);
      // Preview mode when account is unconfigured or workStarted is false
      if (!data.settings || !data.settings.workStarted) {
        setUnlocked(true);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const hasSnap = Boolean(readLedgerSnapshot());
      if (msg === '__STARTUP_TIMEOUT__' || hasSnap) {
        // Offline / slow startup fallback: keep cached data or preview mode without hanging
        if (!hasSnap) {
          setUnlocked(true);
        }
      } else {
        console.error('Failed to initialize ledger database:', err);
        setLoadError(
          msg || 'تعذر تحميل بيانات الحساب من السحابة.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
    resolveDeviceTrialAnchor()
      .then((anchor) => setTrialFirstSeenMs(anchor.firstSeenMs))
      .catch(() => {});
  }, [refreshData]);

  // Live Firestore sync so invoices from sales reps appear instantly on owner's device
  useEffect(() => {
    if (!unlocked || !settings?.workStarted) return;
    const unsub = subscribeMerchantLiveSync(() => {
      refreshData();
    });
    return () => unsub();
  }, [unlocked, settings?.workStarted, accountEpoch, refreshData]);

  // Periodically re-evaluate time-based expiry & countdown when returning to app
  useEffect(() => {
    const id = setInterval(() => setTimeTick((t) => t + 1), 60_000);
    const onFocus = () => setTimeTick((t) => t + 1);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);

  // Firestore subscription listener
  useEffect(() => {
    const unsub = subscribeMySubscription(
      (sub) => {
        setMySub(sub);
        const pendingLocal = loadLocalPendingInfo();
        if (sub && pendingLocal && sub.lastRequestId === pendingLocal.requestId) {
          saveLocalPendingInfo(null);
        }
      },
      () => {
        // Offline safe
      }
    );
    return () => unsub();
  }, [accountEpoch]);

  // External Railway License Server & Telegram sync
  useEffect(() => {
    let active = true;

    const syncFromExternal = async () => {
      if (!active) return;
      try {
        const pending = loadLocalPendingInfo();
        const targetOrderId = pending?.orderId || pending?.requestId || '';
        if (targetOrderId) {
          hadPendingInSessionRef.current = true;
          const ord = await checkExternalOrderStatus(targetOrderId);
          if (active && ord.state === 'rejected') {
            setExternalSub(loadCachedLicenseRecord());
            const rejSig = `rejected:${targetOrderId}:${ord.reason || ''}`;
            let alreadyNotified = '';
            try {
              alreadyNotified = localStorage.getItem('cd_notified_sub_sig_v1') || '';
            } catch {
              alreadyNotified = '';
            }
            if (alreadyNotified !== rejSig) {
              try {
                localStorage.setItem('cd_notified_sub_sig_v1', rejSig);
              } catch {
                // Ignore
              }
              const msg = ord.reason
                ? `تم رفض طلب الاشتراك: ${ord.reason}`
                : 'تم رفض طلب الاشتراك — يرجى مراجعة صورة الدفع.';
              setLiveAlert(msg);
              showInstantNotification('تحديث طلب الاشتراك', msg);
            }
            hadPendingInSessionRef.current = false;
            return;
          }
        }
        const res = await checkExternalLicenseByDevice();
        if (active) {
          setExternalSub(res.record);
        }
      } catch {
        // Offline safe
      }
    };

    const onLicenseUpdated = (ev: Event) => {
      if (loadLocalPendingInfo()?.requestId) {
        hadPendingInSessionRef.current = true;
      }
      setExternalSub(loadCachedLicenseRecord());
      const detail = (ev as CustomEvent<{ state?: string; reason?: string; orderId?: string }>).detail;
      if (detail?.state === 'rejected') {
        const rejSig = `rejected:${detail.orderId || ''}:${detail.reason || ''}`;
        let alreadyNotified = '';
        try {
          alreadyNotified = localStorage.getItem('cd_notified_sub_sig_v1') || '';
        } catch {
          alreadyNotified = '';
        }
        if (alreadyNotified !== rejSig) {
          try {
            localStorage.setItem('cd_notified_sub_sig_v1', rejSig);
          } catch {
            // Ignore
          }
          const msg = detail.reason
            ? `تم رفض طلب الاشتراك: ${detail.reason}`
            : 'تم رفض طلب الاشتراك — يرجى مراجعة صورة الدفع.';
          setLiveAlert(msg);
          showInstantNotification('تحديث طلب الاشتراك', msg);
        }
        hadPendingInSessionRef.current = false;
      }
    };

    window.addEventListener(LICENSE_UPDATED_EVENT, onLicenseUpdated);
    syncFromExternal();

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        syncFromExternal();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    // Fast poll while waiting on payment approval, normal background check otherwise
    let lastFastCheck = 0;
    const intervalId = setInterval(() => {
      const hasPending = Boolean(loadLocalPendingInfo()?.requestId);
      if (hasPending) {
        hadPendingInSessionRef.current = true;
      }
      const now = Date.now();
      if (hasPending || now - lastFastCheck >= 40_000) {
        lastFastCheck = now;
        syncFromExternal();
      }
    }, 5_000);

    return () => {
      active = false;
      clearInterval(intervalId);
      window.removeEventListener(LICENSE_UPDATED_EVENT, onLicenseUpdated);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [accountEpoch]);

  // Unified authoritative subscription (Railway external server + Firestore)
  const effectiveSub = useMemo(
    () => mergeSubscriptionRecords(externalSub, mySub),
    [externalSub, mySub]
  );

  // Trigger instant alert + notification ONLY once per real status transition or pending approval
  useEffect(() => {
    const prev = lastEffectiveStatusRef.current;
    const nextStatus = effectiveSub ? effectiveSub.status : 'none';
    const subSig = effectiveSub
      ? effectiveSub.status === 'active'
        ? `active:${effectiveSub.endDate || ''}`
        : `${effectiveSub.status}:${effectiveSub.endDate || ''}:${effectiveSub.lastRequestId || ''}`
      : 'none';

    let lastNotifiedSig = '';
    try {
      lastNotifiedSig = localStorage.getItem('cd_notified_sub_sig_v1') || '';
    } catch {
      lastNotifiedSig = '';
    }

    const wasWaitingPending =
      hadPendingInSessionRef.current || Boolean(loadLocalPendingInfo()?.requestId);

    // On initial mount with no pending order, silently record already-active state so app launch never re-notifies
    if (prev === null) {
      if (nextStatus === 'active' && !wasWaitingPending && !lastNotifiedSig) {
        try {
          localStorage.setItem('cd_notified_sub_sig_v1', subSig);
        } catch {
          // Ignore
        }
      }
      lastEffectiveStatusRef.current = nextStatus;
      return;
    }

    const isFreshPendingResolution = wasWaitingPending && nextStatus !== 'none';
    const isGenuineLiveChange = prev !== nextStatus;

    if ((isGenuineLiveChange || isFreshPendingResolution) && subSig !== lastNotifiedSig) {
      // Do not pop an activation banner if app started with an empty cache and immediately loaded an already-existing active license without a pending request
      const shouldNotifyActive =
        nextStatus === 'active' &&
        Boolean(effectiveSub) &&
        (wasWaitingPending ||
          prev === 'canceled' ||
          prev === 'rejected' ||
          prev === 'expired' ||
          Boolean(lastNotifiedSig && lastNotifiedSig !== 'none'));

      if (shouldNotifyActive && effectiveSub) {
        const msg = `تم تفعيل اشتراكك في Cash Dash حتى ${effectiveSub.endDate} ✅`;
        setLiveAlert(msg);
        showInstantNotification('تم تفعيل اشتراك Cash Dash ✅', msg);
        hadPendingInSessionRef.current = false;
      } else if (nextStatus === 'canceled') {
        const msg = effectiveSub?.adminNote || 'تم إلغاء الاشتراك من لوحة الإدارة.';
        setLiveAlert(msg);
        showInstantNotification('تحديث اشتراك Cash Dash', msg);
        hadPendingInSessionRef.current = false;
      } else if (nextStatus === 'rejected') {
        const msg = effectiveSub?.adminNote
          ? `تم رفض طلب الاشتراك: ${effectiveSub.adminNote}`
          : 'تم رفض طلب الاشتراك — يرجى مراجعة صورة الدفع.';
        setLiveAlert(msg);
        showInstantNotification('تحديث طلب الاشتراك', msg);
        hadPendingInSessionRef.current = false;
      }

      if (nextStatus !== 'none') {
        try {
          localStorage.setItem('cd_notified_sub_sig_v1', subSig);
        } catch {
          // Ignore
        }
      }
    }

    lastEffectiveStatusRef.current = nextStatus;
  }, [effectiveSub]);

  // Automatically clear stale/deleted pending request status in background on app start
  useEffect(() => {
    const pendingLocal = loadLocalPendingInfo();
    if (!pendingLocal?.requestId) return;
    const unsub = subscribePendingRequestStatus(pendingLocal.requestId, () => {});
    return () => unsub();
  }, []);

  // Auto-dismiss transient top alert after 6 seconds
  useEffect(() => {
    if (!liveAlert) return;
    const id = setTimeout(() => setLiveAlert(null), 6000);
    return () => clearTimeout(id);
  }, [liveAlert]);

  const accessState = useMemo(() => {
    void timeTick;
    return computeAccessState(trialFirstSeenMs, effectiveSub);
  }, [trialFirstSeenMs, effectiveSub, timeTick]);

  // Seed initial history guard once unlocked so hardware Back / edge-swipe stays inside the app
  useEffect(() => {
    if (!unlocked) return;
    try {
      window.history.replaceState({ cdView: 'home' }, '');
      window.history.pushState({ cdView: 'home', cdGuard: true }, '');
    } catch {
      // Ignore history restrictions
    }
  }, [unlocked]);

  // Keep refs of current UI states for popstate handler
  const navStateRef = useRef({
    activeTab,
    showSettings,
    showSubscription,
    showAdminPanel,
    hasRealSetupModal: Boolean(realSetupModal),
  });
  navStateRef.current = {
    activeTab,
    showSettings,
    showSubscription,
    showAdminPanel,
    hasRealSetupModal: Boolean(realSetupModal),
  };

  useEffect(() => {
    if (!unlocked) return;
    const handlePopState = (e: PopStateEvent) => {
      const cur = navStateRef.current;
      if (cur.hasRealSetupModal) {
        setRealSetupModal(null);
        return;
      }
      if (cur.showAdminPanel) {
        setShowAdminPanel(false);
        return;
      }
      if (cur.showSubscription) {
        setShowSubscription(false);
        return;
      }
      if (cur.showSettings) {
        setShowSettings(false);
        return;
      }
      if (cur.activeTab !== 'home') {
        const nextTab = (e.state as { cdView?: AppTab } | null)?.cdView;
        setActiveTab(nextTab && nextTab !== cur.activeTab ? nextTab : 'home');
        return;
      }
      // On home screen: re-arm guard so accidental single back-swipe doesn't exit immediately
      try {
        window.history.pushState({ cdView: 'home', cdGuard: true }, '');
      } catch {
        // Ignore
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [unlocked]);

  const navigateToTab = useCallback((nextTab: AppTab) => {
    tryEnterFullscreen();
    if (nextTab === 'home') {
      setActiveTab('home');
      return;
    }
    try {
      window.history.pushState({ cdView: nextTab }, '');
    } catch {
      // Ignore
    }
    setActiveTab(nextTab);
  }, []);

  const handleBackToHome = useCallback(() => {
    if (realSetupModal) {
      setRealSetupModal(null);
      return;
    }
    if (showAdminPanel) {
      setShowAdminPanel(false);
      return;
    }
    if (showSubscription) {
      setShowSubscription(false);
      return;
    }
    if (showSettings) {
      setShowSettings(false);
      return;
    }
    if (activeTab !== 'home') {
      try {
        if ((window.history.state as { cdView?: string } | null)?.cdView === activeTab) {
          window.history.back();
          return;
        }
      } catch {
        // Fallback below
      }
      setActiveTab('home');
    }
  }, [activeTab, realSetupModal, showAdminPanel, showSettings, showSubscription]);

  const openModalWithHistory = useCallback((which: 'settings' | 'subscription' | 'admin') => {
    tryEnterFullscreen();
    try {
      window.history.pushState({ cdView: activeTab, cdModal: which }, '');
    } catch {
      // Ignore
    }
    if (which === 'settings') setShowSettings(true);
    else if (which === 'subscription') setShowSubscription(true);
    else setShowAdminPanel(true);
  }, [activeTab]);

  const openRealSetup = useCallback(
    (mode: 'prompt' | 'setup', actionLabel?: string) => {
      tryEnterFullscreen();
      try {
        window.history.pushState({ cdView: activeTab, cdModal: 'real_setup' }, '');
      } catch {
        // Ignore
      }
      setRealSetupModal({ mode, actionLabel });
    },
    [activeTab]
  );

  const handleStartInvoiceForCustomer = (customerId: string) => {
    setSelectedSaleCustomerId(customerId);
    navigateToTab('sale');
  };

  const isPreviewMode = !settings || !settings.workStarted;
  const demoData = useMemo(() => getDemoPreviewData(), []);
  const showEmptyWorkspace = isPreviewMode && blankAfterLogout;

  const activeCategories = showEmptyWorkspace ? [] : isPreviewMode ? demoData.categories : categories;
  const activeProducts = showEmptyWorkspace ? [] : isPreviewMode ? demoData.products : products;
  const activeCustomers = showEmptyWorkspace ? [] : isPreviewMode ? demoData.customers : customers;
  const activeInvoices = showEmptyWorkspace ? [] : isPreviewMode ? demoData.invoices : invoices;
  const activePayments = showEmptyWorkspace ? [] : isPreviewMode ? demoData.payments : payments;
  const activeReturns = showEmptyWorkspace ? [] : isPreviewMode ? demoData.returns : returns;

  const tradeName = showEmptyWorkspace
    ? 'Cash Dash'
    : isPreviewMode
      ? 'Cash Dash (معاينة)'
      : settings?.tradeName || 'Cash Dash';

  const handleCompleteRealSetup = async (params: {
    tradeName: string;
    pinCode: string;
    keepStarterCategories: boolean;
  }) => {
    try {
      localStorage.removeItem('cd_blank_workspace_v1');
    } catch {
      // Ignore storage error
    }
    setBlankAfterLogout(false);
    const nowIso = new Date().toISOString();
    const newSettings: AppSettings = {
      id: 'app_settings',
      tradeName: params.tradeName,
      pinCode: params.pinCode,
      securityQuestions: settings?.securityQuestions || [],
      workStarted: true,
      createdAt: settings?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    await saveAppSettings(newSettings, { isFirstOnboarding: true });
    if (params.keepStarterCategories) {
      for (const catMeta of PREVIEW_CATEGORIES_META) {
        await saveCategory({
          id: catMeta.id,
          name: catMeta.name,
          sortOrder: catMeta.sortOrder,
          createdAt: nowIso,
        });
      }
    }
    setRealSetupModal(null);
    setSelectedSaleCustomerId(null);
    await refreshData();
    setUnlocked(true);
    setLiveAlert('تم تصفير الشاشات وتفعيل حسابك الحقيقي بنجاح — ابدأ عملك الآن ✅');
    setTimeout(() => setLiveAlert(null), 4500);
  };

  const handleAccountRecovered = async () => {
    setBlankAfterLogout(false);
    setSelectedSaleCustomerId(null);
    setShowSettings(false);
    setRealSetupModal(null);
    setShowRecoverModal(false);
    setActiveTab('home');
    setAccountEpoch((e) => e + 1);
    await refreshData();
    setUnlocked(true);
    setLiveAlert('تم استرجاع حسابك السحابي بالكامل بنجاح ✅');
    setTimeout(() => setLiveAlert(null), 5000);
  };

  const handleLogoutReset = async () => {
    try {
      localStorage.setItem('cd_blank_workspace_v1', '1');
      localStorage.removeItem(`${LEDGER_SNAP_PREFIX}${getOrCreateClientKey()}`);
    } catch {
      // Ignore storage error
    }
    setBlankAfterLogout(true);
    await resetMerchantLedgerData('reset_full_account');
    setSelectedSaleCustomerId(null);
    setShowSettings(false);
    setActiveTab('home');
    setAccountEpoch((e) => e + 1);
    await refreshData();
    setLiveAlert('تم تسجيل الخروج ومسح جميع البيانات من الشاشات.');
    setTimeout(() => setLiveAlert(null), 4500);
  };

  if ((!isInstalled || justInstalled) && !installGateDismissed) {
    return (
      <InstallFirstScreen
        variant="owner"
        installScope="owner"
        onContinueInBrowser={handleDismissInstallGate}
      />
    );
  }

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[#0A110D] text-[#E8F0EC] flex flex-col items-center justify-center gap-3 p-6">
        <div className="h-10 w-10 rounded-full border-3 border-[#6CC497]/30 border-t-[#6CC497] animate-spin" />
        <p className="text-xs font-bold text-[#9AC5AE]">جاري فتح Cash Dash...</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-[100dvh] bg-[#0A110D] text-[#E8F0EC] flex flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="glass-panel max-w-md w-full rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-extrabold text-white">تعذر فتح Cash Dash</h2>
          <p className="text-xs text-[#9AB3A4] leading-relaxed">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              refreshData();
            }}
            className="white-key w-full min-h-[42px] rounded-xl text-xs font-extrabold"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <AuthGate
        settings={settings}
        onAccountRecovered={handleAccountRecovered}
        onUnlocked={async (updatedSettings) => {
          setSettings(updatedSettings);
          await refreshData();
          setUnlocked(true);
        }}
      />
    );
  }

  return (
    <div className="h-[100dvh] flex flex-col bg-[#0A110D] text-[#E8F0EC] relative overflow-hidden">
      {/* Soft Muted Olive Ambient Backdrop */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-28 right-1/4 h-72 w-72 rounded-full bg-[#1E4D36]/18 blur-[120px]" />
        <div className="absolute bottom-10 left-1/5 h-64 w-64 rounded-full bg-[#163828]/14 blur-[110px]" />
      </div>

      <OfflineIndicator />

      {liveAlert && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[80] w-[92%] max-w-md rounded-2xl border border-[#6CC497]/35 bg-[#122219]/95 px-4 py-2.5 text-xs font-bold text-[#E8F0EC] shadow-2xl flex items-center justify-between gap-2">
          <span>{liveAlert}</span>
          <button
            type="button"
            onClick={() => setLiveAlert(null)}
            className="rounded-lg bg-white/10 px-2 py-1 text-[11px]"
          >
            تم
          </button>
        </div>
      )}

      {/* Compact Top App Bar */}
      <header className="shrink-0 z-30 border-b border-white/10 bg-[#0A110D]/90 backdrop-blur-xl pt-safe">
        <div className="mx-auto max-w-6xl px-3.5 sm:px-6 h-12 sm:h-14 flex items-center justify-between gap-3">
          {activeTab !== 'home' && !accessState.isLocked ? (
            /* Calm Sub-Screen Header: ONLY Back Button + Full Screen Title */
            <div className="flex items-center justify-between gap-3 w-full">
              <button
                type="button"
                onClick={handleBackToHome}
                className="glass-key min-h-[36px] sm:min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-extrabold text-white shrink-0"
                aria-label="رجوع"
              >
                <ArrowRight className="h-4 w-4 text-[#6CC497]" />
                <span>رجوع</span>
              </button>
              <h1 className="text-sm sm:text-base font-extrabold text-[#E8F0EC] truncate">
                {TAB_TITLES[activeTab]}
              </h1>
              <div className="w-[68px] shrink-0" aria-hidden="true" />
            </div>
          ) : (
            /* Home Screen (or Paywall) Header: Logo + Settings (or Subscribe CTA) */
            <>
              <div
                onClick={() => {
                  const now = Date.now();
                  if (now - secretTapRef.current.lastTap > 2500) {
                    secretTapRef.current.count = 1;
                  } else {
                    secretTapRef.current.count += 1;
                  }
                  secretTapRef.current.lastTap = now;
                  if (secretTapRef.current.count >= 5) {
                    secretTapRef.current.count = 0;
                    openModalWithHistory('admin');
                  }
                }}
                className="whitespace-nowrap shrink-0 text-right cursor-default select-none"
              >
                <AppLogo size="sm" tradeName={isPreviewMode ? undefined : settings?.tradeName} />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {accessState.isLocked ? (
                  <button
                    type="button"
                    onClick={() => openModalWithHistory('subscription')}
                    className="white-key min-h-[34px] sm:min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-[11px] sm:text-xs font-extrabold whitespace-nowrap"
                  >
                    <Crown className="h-3.5 w-3.5 text-[#B45309]" />
                    <span>{accessState.ctaText}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openModalWithHistory('settings')}
                    className="glass-key min-h-[34px] sm:min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-bold text-[#DCE9E1] whitespace-nowrap"
                  >
                    <Settings className="h-3.5 w-3.5 text-[#8AB89E]" />
                    <span>الإعدادات</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </header>

      {/* Main Content App Viewport */}
      <main className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-6xl px-3 sm:px-6 py-3 sm:py-5 pb-10">
          {accessState.isLocked ? (
            /* Hard Paywall Screen after 7-day trial or subscription expiry */
            <div className="min-h-[70dvh] flex items-center justify-center p-2">
              <div className="glass-panel max-w-md w-full rounded-3xl p-6 text-center space-y-4 border border-[#EAB308]/35">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAB308]/15 border border-[#EAB308]/40">
                  <Lock className="h-7 w-7 text-[#EAB308]" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base sm:text-lg font-extrabold text-white">
                    {accessState.phase === 'sub_expired'
                      ? 'انتهى اشتراكك — فعّل الآن'
                      : accessState.phase === 'sub_canceled'
                        ? 'تم إيقاف الاشتراك — اشترك الآن'
                        : 'انتهت الفترة المجانية (7 أيام)'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#9BB3A4] leading-relaxed">
                    {accessState.phase === 'sub_expired'
                      ? 'انتهت مدة باقتك الحالية. جدّد الاشتراك الآن لمواصلة إدارة مبيعاتك وعملائك وفواتيرك بأمان.'
                      : 'انتهت مدة التجربة المجانية الخاصة بهذا الجهاز. اشترك الآن لمواصلة استخدام Cash Dash بكامل بياناتك المحفوظة.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openModalWithHistory('subscription')}
                  className="white-key w-full min-h-[46px] rounded-2xl text-sm font-extrabold flex items-center justify-center gap-2"
                >
                  <Crown className="h-4 w-4 text-[#B45309]" />
                  <span>{accessState.ctaText}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'home' && (
                <HomeHub
                  products={activeProducts}
                  customers={activeCustomers}
                  invoices={activeInvoices}
                  payments={activePayments}
                  returns={activeReturns}
                  salesReps={isPreviewMode ? [] : salesReps}
                  accessState={accessState}
                  isPreviewMode={isPreviewMode}
                  onStartRealWork={() => openRealSetup('setup')}
                  onStartNewSale={() => navigateToTab('sale')}
                  onOpenCustomers={() => navigateToTab('customers')}
                  onOpenDebt={() => navigateToTab('debt')}
                  onOpenProducts={() => navigateToTab('products')}
                  onOpenMySales={() => navigateToTab('sales')}
                  onOpenReps={() => navigateToTab('reps')}
                  onOpenSubscription={() => openModalWithHistory('subscription')}
                />
              )}

              {activeTab === 'sale' && (
                <NewSaleTab
                  tradeName={tradeName}
                  categories={activeCategories}
                  products={activeProducts}
                  customers={activeCustomers}
                  invoices={activeInvoices}
                  payments={activePayments}
                  returns={activeReturns}
                  selectedCustomerId={selectedSaleCustomerId}
                  onSelectCustomerId={setSelectedSaleCustomerId}
                  onDataChanged={refreshData}
                  isPreviewMode={isPreviewMode}
                  onPromptRealSetup={(label) => openRealSetup('prompt', label)}
                />
              )}

              {activeTab === 'customers' && (
                <CustomersTab
                  tradeName={tradeName}
                  categories={activeCategories}
                  products={activeProducts}
                  customers={activeCustomers}
                  invoices={activeInvoices}
                  payments={activePayments}
                  returns={activeReturns}
                  openAddTrigger={0}
                  onStartInvoiceForCustomer={handleStartInvoiceForCustomer}
                  onDataChanged={refreshData}
                  isPreviewMode={isPreviewMode}
                  onPromptRealSetup={(label) => openRealSetup('prompt', label)}
                />
              )}

              {activeTab === 'debt' && (
                <DebtTab
                  tradeName={tradeName}
                  categories={activeCategories}
                  products={activeProducts}
                  customers={activeCustomers}
                  invoices={activeInvoices}
                  payments={activePayments}
                  returns={activeReturns}
                  onStartInvoiceForCustomer={handleStartInvoiceForCustomer}
                  onDataChanged={refreshData}
                  isPreviewMode={isPreviewMode}
                  onPromptRealSetup={(label) => openRealSetup('prompt', label)}
                />
              )}

              {activeTab === 'products' && (
                <ProductsTab
                  categories={activeCategories}
                  products={activeProducts}
                  customers={activeCustomers}
                  returns={activeReturns}
                  openAddTrigger={0}
                  onDataChanged={refreshData}
                  isPreviewMode={isPreviewMode}
                  onPromptRealSetup={(label) => openRealSetup('prompt', label)}
                />
              )}

              {activeTab === 'sales' && (
                <MySalesTab
                  tradeName={tradeName}
                  categories={activeCategories}
                  products={activeProducts}
                  customers={activeCustomers}
                  invoices={activeInvoices}
                  payments={activePayments}
                  returns={activeReturns}
                  salesReps={isPreviewMode ? [] : salesReps}
                  onDataChanged={refreshData}
                  isPreviewMode={isPreviewMode}
                  onPromptRealSetup={(label) => openRealSetup('prompt', label)}
                />
              )}

              {activeTab === 'reps' && (
                <SalesRepsTab
                  tradeName={tradeName}
                  categories={activeCategories}
                  products={activeProducts}
                  customers={activeCustomers}
                  salesReps={isPreviewMode ? [] : salesReps}
                  invoices={activeInvoices}
                  payments={activePayments}
                  returns={activeReturns}
                  onDataChanged={refreshData}
                  isPreviewMode={isPreviewMode}
                  onPromptRealSetup={(label) => openRealSetup('prompt', label)}
                />
              )}
            </>
          )}
        </div>
      </main>

      {/* Settings Modal (Full-Screen) */}
      {showSettings && !accessState.isLocked && (
        <SettingsModal
          settings={settings}
          isPreviewMode={isPreviewMode}
          onRequestStartRealWork={() => openRealSetup('setup')}
          onAccountRecovered={handleAccountRecovered}
          onSaved={refreshData}
          onLogoutReset={handleLogoutReset}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Customer Subscription Modal */}
      {showSubscription && (
        <SubscriptionModal
          tradeName={tradeName}
          accessState={accessState}
          onClose={() => setShowSubscription(false)}
        />
      )}

      {/* Real Onboarding Setup Modal (from Preview Mode) */}
      {realSetupModal && !accessState.isLocked && (
        <RealSetupModal
          initialMode={realSetupModal.mode}
          actionLabel={realSetupModal.actionLabel}
          existingSettings={settings}
          onComplete={handleCompleteRealSetup}
          onOpenRecovery={() => {
            setRealSetupModal(null);
            setShowRecoverModal(true);
          }}
          onGoHome={() => {
            setRealSetupModal(null);
            setActiveTab('home');
          }}
          onClose={() => setRealSetupModal(null)}
        />
      )}

      {/* Direct Account Recovery Modal */}
      {showRecoverModal && (
        <RecoverAccountModal
          onRecovered={handleAccountRecovered}
          onClose={() => setShowRecoverModal(false)}
        />
      )}

      {/* Hidden 5-Tap Admin Panel */}
      {showAdminPanel && (
        <AdminPanelModal onClose={() => setShowAdminPanel(false)} />
      )}
    </div>
  );
}
