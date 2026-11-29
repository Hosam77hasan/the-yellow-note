import { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, Home, Package, Plus, Settings, Users } from 'lucide-react';
import type {
  AppSettings,
  Category,
  Customer,
  Invoice,
  Payment,
  Product,
  ReturnRecord,
} from './types/ledger';
import { loadAllLedgerData } from './db/ledgerDb';
import { AppLogo } from './components/AppLogo';
import { AuthGate } from './components/AuthGate';
import { SettingsModal } from './components/SettingsModal';
import { SubscriptionModal } from './components/SubscriptionModal';
import { AdminPanelModal } from './components/AdminPanelModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { HomeHub } from './components/HomeHub';
import { NewSaleTab } from './components/NewSaleTab';
import { CustomersTab } from './components/CustomersTab';
import { ProductsTab } from './components/ProductsTab';
import { MySalesTab } from './components/MySalesTab';
import { subscribeMySubscription } from './db/subscriptionDb';
import { showInstantNotification } from './utils/pushNotifications';

type AppTab = 'home' | 'products' | 'sale' | 'customers' | 'sales';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showSubscription, setShowSubscription] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const secretTapRef = useRef<{ count: number; lastTap: number }>({ count: 0, lastTap: 0 });

  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [selectedSaleCustomerId, setSelectedSaleCustomerId] = useState<string | null>(null);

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
    } catch (err) {
      console.error('Failed to initialize ledger database:', err);
      setLoadError(
        err instanceof Error ? err.message : 'تعذر تحميل بيانات الحساب من السحابة.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const [liveAlert, setLiveAlert] = useState<string | null>(null);
  const lastSubStatusRef = useRef<string | null>(null);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  useEffect(() => {
    const unsub = subscribeMySubscription(
      (sub) => {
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

  const handleStartInvoiceForCustomer = (customerId: string) => {
    setSelectedSaleCustomerId(customerId);
    setActiveTab('sale');
  };

  const tradeName = settings?.tradeName || 'Cash Dash';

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

  // Exact requested order: حساباتي -> منتجاتي -> عملية بيع (center) -> عملائي -> مبيعاتي
  const navItems: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'حساباتي', icon: Home },
    { id: 'products', label: 'منتجاتي', icon: Package },
    { id: 'sale', label: 'عملية بيع', icon: Plus },
    { id: 'customers', label: 'عملائي', icon: Users },
    { id: 'sales', label: 'مبيعاتي', icon: BarChart3 },
  ];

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
        <div className="mx-auto max-w-6xl px-3.5 sm:px-6 h-12 sm:h-14 flex items-center justify-between gap-4 sm:gap-6">
          {/* Zone 1: Logo + Wordmark (5 silent consecutive taps open hidden Admin Panel) */}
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
                setShowAdminPanel(true);
              }
            }}
            className="whitespace-nowrap shrink-0 text-right cursor-default select-none"
          >
            <AppLogo size="sm" tradeName={settings?.tradeName} />
          </div>

          {/* Zone 2: Desktop Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-6">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-2 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    isActive
                      ? 'border-white text-white'
                      : 'border-transparent text-[#8CA697] hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Settings */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="glass-key min-h-[34px] sm:min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-bold text-[#DCE9E1] whitespace-nowrap"
            >
              <Settings className="h-3.5 w-3.5 text-[#8AB89E]" />
              <span>الإعدادات</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content App Viewport (NO z-index trap so child modals always sit cleanly above header/nav) */}
      <main className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-6xl px-3 sm:px-6 py-3 sm:py-5 pb-8">
          {activeTab === 'home' && (
            <HomeHub
              products={products}
              customers={customers}
              invoices={invoices}
              payments={payments}
              returns={returns}
              onStartNewSale={() => setActiveTab('sale')}
              onOpenCustomers={() => setActiveTab('customers')}
              onOpenProducts={() => setActiveTab('products')}
              onOpenMySales={() => setActiveTab('sales')}
              onOpenSubscription={() => setShowSubscription(true)}
            />
          )}

          {activeTab === 'sale' && (
            <NewSaleTab
              tradeName={tradeName}
              categories={categories}
              products={products}
              customers={customers}
              invoices={invoices}
              payments={payments}
              returns={returns}
              selectedCustomerId={selectedSaleCustomerId}
              onSelectCustomerId={setSelectedSaleCustomerId}
              onDataChanged={refreshData}
            />
          )}

          {activeTab === 'customers' && (
            <CustomersTab
              tradeName={tradeName}
              categories={categories}
              products={products}
              customers={customers}
              invoices={invoices}
              payments={payments}
              returns={returns}
              openAddTrigger={0}
              onStartInvoiceForCustomer={handleStartInvoiceForCustomer}
              onDataChanged={refreshData}
            />
          )}

          {activeTab === 'products' && (
            <ProductsTab
              categories={categories}
              products={products}
              customers={customers}
              returns={returns}
              openAddTrigger={0}
              onDataChanged={refreshData}
            />
          )}

          {activeTab === 'sales' && (
            <MySalesTab
              tradeName={tradeName}
              categories={categories}
              products={products}
              customers={customers}
              invoices={invoices}
              payments={payments}
              returns={returns}
              onDataChanged={refreshData}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar — Calm Olive + Crisp White Center Action */}
      <nav className="md:hidden shrink-0 z-30 border-t border-white/10 bg-[#0B140F]/95 backdrop-blur-xl pb-safe">
        <div className="grid grid-cols-5 h-[54px] items-center px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const isCenterSale = item.id === 'sale';

            if (isCenterSale) {
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab('sale')}
                  className="flex flex-col items-center justify-end pb-1 min-h-[44px] relative"
                >
                  <span
                    className={`-mt-5 h-11 w-11 rounded-full flex items-center justify-center ring-4 ring-[#0B140F] transition-all active:scale-95 ${
                      isActive
                        ? 'bg-white text-[#0B1610] shadow-[0_4px_14px_rgba(255,255,255,0.22)] ring-[#2E6B4B]'
                        : 'bg-[#EFF3F1] text-[#0B1610] shadow-[0_4px_12px_rgba(0,0,0,0.45)]'
                    }`}
                  >
                    <Plus className="h-5 w-5 stroke-[2.6]" />
                  </span>
                  <span
                    className={`mt-1 text-[10px] whitespace-nowrap leading-none ${
                      isActive ? 'font-extrabold text-white' : 'font-semibold text-[#8EA698]'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center min-h-[44px] gap-1 relative transition-colors ${
                  isActive ? 'text-white' : 'text-[#748C7E]'
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 inset-x-4 h-[2px] rounded-full bg-white" />
                )}
                <Icon className={`h-[18px] w-[18px] ${isActive ? 'stroke-[2.4]' : 'stroke-[1.75]'}`} />
                <span
                  className={`text-[10px] whitespace-nowrap leading-none ${
                    isActive ? 'font-extrabold' : 'font-medium'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Settings & Export Modal */}
      {showSettings && settings && (
        <SettingsModal
          settings={settings}
          onSaved={refreshData}
          onOpenSubscription={() => setShowSubscription(true)}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Customer Subscription Modal */}
      {showSubscription && (
        <SubscriptionModal
          tradeName={tradeName}
          onClose={() => setShowSubscription(false)}
        />
      )}

      {/* Hidden 5-Tap Admin Panel */}
      {showAdminPanel && (
        <AdminPanelModal onClose={() => setShowAdminPanel(false)} />
      )}
    </div>
  );
}
