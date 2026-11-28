import { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, CheckSquare, Home, Package, Settings, Users } from 'lucide-react';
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

type AppTab = 'home' | 'sale' | 'customers' | 'products' | 'sales';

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
            const msg = `تم تفعيل اشتراكك في الكراسة الصفرا حتى ${sub.endDate} ✅`;
            setLiveAlert(msg);
            showInstantNotification('تم تفعيل اشتراك الكراسة الصفرا ✅', msg);
          } else if (sub.status === 'canceled') {
            const msg = 'تم إيقاف اشتراكك من لوحة الإدارة.';
            setLiveAlert(msg);
            showInstantNotification('تحديث اشتراك الكراسة الصفرا', msg);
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

  const tradeName = settings?.tradeName || 'الكراسة الصفرا';

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050D09] text-[#ECFDF5] flex flex-col items-center justify-center gap-3 p-6">
        <div className="h-12 w-12 rounded-full border-4 border-[#FACC15]/30 border-t-[#FACC15] animate-spin" />
        <p className="text-sm font-extrabold text-[#FACC15]">جاري فتح الكراسة الصفرا...</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-[#050D09] text-[#ECFDF5] flex flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="glass-panel max-w-md w-full rounded-3xl p-6 space-y-4">
          <h2 className="text-lg font-extrabold text-[#FACC15]">تعذر فتح الكراسة الصفرا</h2>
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

  const navItems: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'حساباتي', icon: Home },
    { id: 'sale', label: 'عملية بيع', icon: CheckSquare },
    { id: 'customers', label: 'عملائي', icon: Users },
    { id: 'products', label: 'منتجاتي', icon: Package },
    { id: 'sales', label: 'مبيعاتي', icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#050D09] text-[#ECFDF5] relative overflow-x-hidden">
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

      {/* Top Glass Navigation Bar (3-zone contract; no install button here) */}
      <header className="sticky top-0 z-40 border-b border-emerald-400/20 bg-[#050D09]/80 backdrop-blur-xl">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-6">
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
            <AppLogo size="md" tradeName={settings?.tradeName} />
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
              className="glass-key min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold text-[#ECFDF5] whitespace-nowrap"
            >
              <Settings className="h-4 w-4 text-[#4ADE80]" />
              <span>الإعدادات</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="relative z-10 flex-1 mx-auto w-full max-w-6xl px-3.5 sm:px-6 py-4 sm:py-6 pb-24 md:pb-8">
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
      </main>

      {/* Mobile Bottom Glass Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-emerald-400/20 bg-[#050D09]/85 backdrop-blur-xl pb-safe">
        <div className="grid grid-cols-5 h-14 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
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
                  className={`text-[10px] whitespace-nowrap ${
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
