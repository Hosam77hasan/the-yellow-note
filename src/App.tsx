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
      <div className="min-h-[100dvh] bg-[#050D09] text-[#ECFDF5] flex flex-col items-center justify-center gap-3 p-6">
        <div className="h-12 w-12 rounded-full border-4 border-[#4ADE80]/30 border-t-[#4ADE80] animate-spin" />
        <p className="text-sm font-extrabold text-[#4ADE80]">جاري فتح Cash Dash...</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-[100dvh] bg-[#050D09] text-[#ECFDF5] flex flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="glass-panel max-w-md w-full rounded-3xl p-6 space-y-4">
          <h2 className="text-lg font-extrabold text-[#4ADE80]">تعذر فتح Cash Dash</h2>
          <p className="text-xs text-[#A7F3D0]/85 leading-relaxed">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              refreshData();
            }}
            className="emerald-key w-full min-h-[46px] rounded-2xl text-sm font-extrabold"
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
    <div className="h-[100dvh] flex flex-col bg-[#050D09] text-[#ECFDF5] relative overflow-hidden">
      {/* Subtle Ambient Emerald Backdrop Glow */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-28 right-1/4 h-80 w-80 rounded-full bg-[#22C55E]/14 blur-[120px]" />
        <div className="absolute bottom-10 left-1/5 h-72 w-72 rounded-full bg-[#10B981]/10 blur-[110px]" />
      </div>

      <OfflineIndicator />

      {liveAlert && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md rounded-2xl border border-[#4ADE80]/60 bg-[#052E16]/95 px-4 py-3 text-xs font-extrabold text-[#ECFDF5] shadow-2xl flex items-center justify-between gap-2">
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
      <header className="shrink-0 z-40 border-b border-emerald-400/20 bg-[#050D09]/85 backdrop-blur-xl pt-safe">
        <div className="mx-auto max-w-6xl px-3.5 sm:px-6 h-12 sm:h-16 flex items-center justify-between gap-4 sm:gap-6">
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
                  className={`py-2 text-sm font-bold whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    isActive
                      ? 'border-[#4ADE80] text-[#4ADE80]'
                      : 'border-transparent text-[#A7F3D0]/70 hover:text-[#ECFDF5]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Settings & Export */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="glass-key min-h-[36px] sm:min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-extrabold text-[#ECFDF5] whitespace-nowrap"
            >
              <Settings className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-[#4ADE80]" />
              <span>الإعدادات</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content App Viewport (Hidden Scrollbars, Smooth Native Touch Scroll) */}
      <main className="relative z-10 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-6xl px-3 sm:px-6 py-3 sm:py-6 pb-8">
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
              onOpenSettings={() => setShowSettings(true)}
              onDataChanged={refreshData}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Native App Navigation Bar with Raised Center Primary Sale Button */}
      <nav className="md:hidden shrink-0 z-40 border-t border-emerald-400/20 bg-[#050D09]/95 backdrop-blur-xl pb-safe">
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
                    className={`-mt-6 h-12 w-12 rounded-full flex items-center justify-center border border-[#BBF7D0]/60 ring-4 ring-[#050D09] transition-transform active:scale-95 ${
                      isActive
                        ? 'bg-gradient-to-br from-[#86EFAC] to-[#22C55E] text-[#04130B] shadow-[0_6px_22px_rgba(74,222,128,0.65)] scale-105'
                        : 'bg-gradient-to-br from-[#4ADE80] to-[#16A34A] text-[#04130B] shadow-[0_6px_18px_rgba(34,197,94,0.45)]'
                    }`}
                  >
                    <Plus className="h-6 w-6 stroke-[2.75]" />
                  </span>
                  <span
                    className={`mt-0.5 text-[10px] whitespace-nowrap leading-none ${
                      isActive ? 'font-extrabold text-[#4ADE80]' : 'font-bold text-[#D1FAE5]'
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
                className={`flex flex-col items-center justify-center min-h-[44px] gap-0.5 transition-colors ${
                  isActive ? 'text-[#4ADE80]' : 'text-[#A7F3D0]/65'
                }`}
              >
                <Icon className={`h-5 w-5 ${isActive ? 'stroke-[2.5]' : 'stroke-[1.75]'}`} />
                <span
                  className={`text-[10px] whitespace-nowrap leading-none ${
                    isActive ? 'font-extrabold' : 'font-semibold'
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
