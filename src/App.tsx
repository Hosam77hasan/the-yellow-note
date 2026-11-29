import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Crown, Lock, Rocket, Settings, Sparkles } from 'lucide-react';
import type {
  AppSettings,
  Category,
  Customer,
  Invoice,
  Payment,
  Product,
  ReturnRecord,
} from './types/ledger';
import { loadAllLedgerData, saveAppSettings, saveCategory } from './db/ledgerDb';
import { getDemoPreviewData, PREVIEW_CATEGORIES_META } from './db/demoPreviewData';
import { AppLogo } from './components/AppLogo';
import { AuthGate } from './components/AuthGate';
import { SettingsModal } from './components/SettingsModal';
import { SubscriptionModal } from './components/SubscriptionModal';
import { AdminPanelModal } from './components/AdminPanelModal';
import { RealSetupModal } from './components/RealSetupModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { HomeHub } from './components/HomeHub';
import { NewSaleTab } from './components/NewSaleTab';
import { CustomersTab } from './components/CustomersTab';
import { ProductsTab } from './components/ProductsTab';
import { MySalesTab } from './components/MySalesTab';
import {
  subscribeMySubscription,
  type UserSubscriptionRecord,
} from './db/subscriptionDb';
import { showInstantNotification } from './utils/pushNotifications';
import {
  computeAccessState,
  resolveDeviceTrialAnchor,
} from './utils/deviceTrial';
import { tryEnterFullscreen } from './utils/fullscreen';

type AppTab = 'home' | 'products' | 'sale' | 'customers' | 'sales';

const TAB_TITLES: Record<AppTab, string> = {
  home: 'حساباتي',
  sale: 'عملية بيع جديدة',
  customers: 'عملائي والآجل',
  products: 'منتجاتي والمخزن',
  sales: 'مبيعاتي والتقارير',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showSubscription, setShowSubscription] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [realSetupModal, setRealSetupModal] = useState<{
    mode: 'prompt' | 'setup';
    actionLabel?: string;
  } | null>(null);
  const secretTapRef = useRef<{ count: number; lastTap: number }>({ count: 0, lastTap: 0 });

  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [selectedSaleCustomerId, setSelectedSaleCustomerId] = useState<string | null>(null);

  // Device 7-day trial & live subscription state
  const [trialFirstSeenMs, setTrialFirstSeenMs] = useState<number | null>(null);
  const [mySub, setMySub] = useState<UserSubscriptionRecord | null>(null);
  const [timeTick, setTimeTick] = useState(0);

  const [liveAlert, setLiveAlert] = useState<string | null>(null);
  const lastSubStatusRef = useRef<string | null>(null);

  const refreshData = useCallback(async () => {
    try {
      setLoadError(null);
      const data = await loadAllLedgerData();
      setSettings(data.settings);
      setCategories(data.categories);
      setProducts(data.products);
      setCustomers(data.customers);
      setInvoices(data.invoices);
      setPayments(data.payments);
      setReturns(data.returns);
      // First-open experience: when no real account is configured yet, enter live Preview Mode directly
      if (!data.settings) {
        setUnlocked(true);
      }
    } catch (err) {
      console.error('Failed to initialize ledger database:', err);
      setLoadError(
        err instanceof Error ? err.message : 'تعذر تحميل بيانات الحساب من السحابة.'
      );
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

  useEffect(() => {
    const unsub = subscribeMySubscription(
      (sub) => {
        setMySub(sub);
        if (!sub) return;
        const prev = lastSubStatusRef.current;
        if (prev !== null && prev !== sub.status) {
          if (sub.status === 'active') {
            const msg = `تم تفعيل اشتراكك في Cash Dash حتى ${sub.endDate} ✅`;
            setLiveAlert(msg);
            showInstantNotification('تم تفعيل اشتراك Cash Dash ✅', msg);
          } else if (sub.status === 'canceled') {
            const msg = 'تم إيقاف اشتراكك من لوحة الإدارة.';
            setLiveAlert(msg);
            showInstantNotification('تحديث اشتراك Cash Dash', msg);
          }
        }
        lastSubStatusRef.current = sub.status;
      },
      () => {
        // Offline safe
      }
    );
    return () => unsub();
  }, []);

  const accessState = useMemo(() => {
    void timeTick;
    return computeAccessState(trialFirstSeenMs, mySub);
  }, [trialFirstSeenMs, mySub, timeTick]);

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

  const isPreviewMode = !settings;
  const demoData = useMemo(() => getDemoPreviewData(), []);

  const activeCategories = isPreviewMode ? demoData.categories : categories;
  const activeProducts = isPreviewMode ? demoData.products : products;
  const activeCustomers = isPreviewMode ? demoData.customers : customers;
  const activeInvoices = isPreviewMode ? demoData.invoices : invoices;
  const activePayments = isPreviewMode ? demoData.payments : payments;
  const activeReturns = isPreviewMode ? demoData.returns : returns;

  const tradeName = isPreviewMode
    ? 'Cash Dash (معاينة)'
    : settings?.tradeName || 'Cash Dash';

  const handleCompleteRealSetup = async (params: {
    tradeName: string;
    pinCode: string;
    keepStarterCategories: boolean;
  }) => {
    const nowIso = new Date().toISOString();
    const newSettings: AppSettings = {
      id: 'app_settings',
      tradeName: params.tradeName,
      pinCode: params.pinCode,
      securityQuestions: [],
      createdAt: nowIso,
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
    setLiveAlert('تم تفعيل حسابك الحقيقي بنجاح — ابدأ بإضافة شغلك الآن ✅');
    setTimeout(() => setLiveAlert(null), 4500);
  };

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
          {/* Zone 1: Back Arrow (inside sub-screens) + Logo/Wordmark (5 silent consecutive taps open hidden Admin Panel) */}
          <div className="flex items-center gap-2 min-w-0">
            {activeTab !== 'home' && !accessState.isLocked && (
              <button
                type="button"
                onClick={handleBackToHome}
                className="glass-key min-h-[34px] sm:min-h-[38px] inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-extrabold text-white shrink-0"
                aria-label="رجوع"
              >
                <ArrowRight className="h-4 w-4 text-[#6CC497]" />
                <span>رجوع</span>
              </button>
            )}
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
              <AppLogo size="sm" tradeName={settings?.tradeName} />
            </div>
          </div>

          {/* Zone 2: Current Screen Title on Sub-screens */}
          {activeTab !== 'home' && !accessState.isLocked && (
            <span className="hidden sm:inline-block text-xs sm:text-sm font-extrabold text-[#DCE9E1] truncate">
              {TAB_TITLES[activeTab]}
            </span>
          )}

          {/* Zone 3: Settings (or Subscribe CTA when locked) */}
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
                onClick={() =>
                  isPreviewMode
                    ? openRealSetup('prompt', 'تخصيص اسم التجارة والباسوورد')
                    : openModalWithHistory('settings')
                }
                className="glass-key min-h-[34px] sm:min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-bold text-[#DCE9E1] whitespace-nowrap"
              >
                <Settings className="h-3.5 w-3.5 text-[#8AB89E]" />
                <span>الإعدادات</span>
              </button>
            )}
          </div>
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
              {/* Interactive Preview Mode Sticky Banner */}
              {isPreviewMode && (
                <div className="mb-3 rounded-2xl border border-[#EAB308]/40 bg-[#EAB308]/12 px-3 py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="h-4 w-4 text-[#EAB308] shrink-0" />
                    <span className="text-[11px] sm:text-xs font-extrabold text-[#FEF08A] truncate">
                      وضع معاينة ببيانات توضيحية
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openRealSetup('setup')}
                    className="white-key min-h-[32px] inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0"
                  >
                    <Rocket className="h-3.5 w-3.5 text-[#1A422E]" />
                    <span>ابدأ شغلك الحقيقي</span>
                  </button>
                </div>
              )}

              {/* Mobile/Desktop Sub-Screen Sticky Header Bar with Clear Back Button */}
              {activeTab !== 'home' && (
                <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/30 px-3 py-2">
                  <button
                    type="button"
                    onClick={handleBackToHome}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-[#6CC497] hover:text-white"
                  >
                    <ArrowRight className="h-4 w-4" />
                    <span>العودة للرئيسية</span>
                  </button>
                  <span className="text-xs sm:text-sm font-extrabold text-white">
                    {TAB_TITLES[activeTab]}
                  </span>
                </div>
              )}

              {activeTab === 'home' && (
                <HomeHub
                  products={activeProducts}
                  customers={activeCustomers}
                  invoices={activeInvoices}
                  payments={activePayments}
                  returns={activeReturns}
                  accessState={accessState}
                  isPreviewMode={isPreviewMode}
                  onStartRealWork={() => openRealSetup('setup')}
                  onStartNewSale={() => navigateToTab('sale')}
                  onOpenCustomers={() => navigateToTab('customers')}
                  onOpenProducts={() => navigateToTab('products')}
                  onOpenMySales={() => navigateToTab('sales')}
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
                  onDataChanged={refreshData}
                  isPreviewMode={isPreviewMode}
                  onPromptRealSetup={(label) => openRealSetup('prompt', label)}
                />
              )}
            </>
          )}
        </div>
      </main>

      {/* Settings Modal */}
      {showSettings && settings && !accessState.isLocked && (
        <SettingsModal
          settings={settings}
          onSaved={refreshData}
          onOpenSubscription={() => openModalWithHistory('subscription')}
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
          onComplete={handleCompleteRealSetup}
          onGoHome={() => {
            setRealSetupModal(null);
            setActiveTab('home');
          }}
          onClose={() => setRealSetupModal(null)}
        />
      )}

      {/* Hidden 5-Tap Admin Panel */}
      {showAdminPanel && (
        <AdminPanelModal onClose={() => setShowAdminPanel(false)} />
      )}
    </div>
  );
}
