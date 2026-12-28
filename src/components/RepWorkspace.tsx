import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  FileText,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import type {
  Category,
  Customer,
  Invoice,
  Payment,
  Product,
  ReturnRecord,
  SalesRep,
} from '../types/ledger';
import {
  loadAllLedgerData,
  setMerchantClientKeyOverride,
  subscribeMerchantLiveSync,
  subscribeRepAccess,
} from '../db/ledgerDb';
import { formatDateTimeAr, formatMoney, toLocalYyyyMmDd } from '../utils/formatters';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { NewSaleTab } from './NewSaleTab';
import { InvoiceEditorModal } from './InvoiceEditorModal';
import { OfflineIndicator } from './OfflineIndicator';
import { InstallFirstScreen } from './InstallFirstScreen';

interface RepWorkspaceProps {
  merchantKey: string;
  repId: string;
  initialRepName: string;
  initialTradeName: string;
}

export const RepWorkspace: React.FC<RepWorkspaceProps> = ({
  merchantKey,
  repId,
  initialRepName,
  initialTradeName,
}) => {
  const repInstallScope = `rep_${repId}`;
  const repGateSkipKey = `cd_rep_install_gate_skipped_v1_${repId}`;
  const { isInstalled, justInstalled } = usePWAInstall(repInstallScope);
  const [repInstallGateDismissed, setRepInstallGateDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(repGateSkipKey) === '1';
    } catch {
      return false;
    }
  });
  const showInstallGate = (!isInstalled || justInstalled) && !repInstallGateDismissed;

  const handleDismissInstallGate = () => {
    try {
      sessionStorage.setItem(repGateSkipKey, '1');
    } catch {
      // Ignore storage restriction
    }
    setRepInstallGateDismissed(true);
  };

  const [accessState, setAccessState] = useState<{
    loaded: boolean;
    exists: boolean;
    active: boolean;
    rep: SalesRep | null;
    tradeName: string;
    workStarted: boolean;
  }>({
    loaded: false,
    exists: true,
    active: true,
    rep: null,
    tradeName: initialTradeName || 'Cash Dash',
    workStarted: true,
  });

  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [viewingInvoice, setViewingInvoice] = useState<Invoice | null>(null);

  const refreshData = useCallback(async () => {
    try {
      setLoadError(null);
      setMerchantClientKeyOverride(merchantKey);
      const data = await loadAllLedgerData();
      setCategories(data.categories);
      setProducts(data.products);
      setCustomers(data.customers);
      setInvoices(data.invoices);
      setPayments(data.payments);
      setReturns(data.returns);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'تعذر تحميل بيانات المتجر.');
    } finally {
      setLoadingData(false);
    }
  }, [merchantKey]);

  useEffect(() => {
    setMerchantClientKeyOverride(merchantKey);
    refreshData();

    const unsubRep = subscribeRepAccess(
      merchantKey,
      repId,
      (status) => {
        setAccessState(status);
      },
      () => {
        // Keep last state while offline
      }
    );

    const unsubSync = subscribeMerchantLiveSync(() => {
      refreshData();
    });

    return () => {
      unsubRep();
      unsubSync();
      setMerchantClientKeyOverride(null);
    };
  }, [merchantKey, repId, refreshData]);

  const repDisplayName = accessState.rep?.name || initialRepName || 'مندوب مبيعات';
  const tradeDisplayName = accessState.tradeName || initialTradeName || 'Cash Dash';

  const myInvoices = useMemo(
    () => invoices.filter((inv) => inv.repId === repId),
    [invoices, repId]
  );

  const myTodayStats = useMemo(() => {
    const todayPrefix = toLocalYyyyMmDd();
    const todayList = myInvoices.filter((i) => toLocalYyyyMmDd(i.createdAt) === todayPrefix);
    const total = Math.round(todayList.reduce((s, i) => s + i.totalAmount, 0) * 100) / 100;
    return { count: todayList.length, total };
  }, [myInvoices]);

  if (accessState.loaded && (!accessState.exists || !accessState.active)) {
    return (
      <div className="min-h-[100dvh] cd-app-bg text-[#111827] flex items-center justify-center p-5">
        <div className="glass-panel max-w-md w-full rounded-[20px] p-6 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 border border-rose-300">
            <ShieldAlert className="h-7 w-7 text-rose-700" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base sm:text-lg font-bold text-[#111827] cd-text-shadow">
              {!accessState.exists
                ? 'تم إيقاف صلاحية المندوب'
                : 'حساب المندوب متوقف مؤقتاً'}
            </h2>
            <p className="text-xs sm:text-sm text-[#374151] leading-relaxed">
              {!accessState.exists
                ? 'قام صاحب العمل بحذف هذا المندوب من قائمة المناديب، لذلك لم يعد هذا الرابط فعالاً.'
                : 'قام صاحب العمل بإيقاف حساب المندوب مؤقتاً. تواصل مع الإدارة لإعادة التفعيل.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => refreshData()}
            className="white-key w-full min-h-[42px] rounded-[8px] text-xs font-bold text-[#111827] inline-flex items-center justify-center gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#1faa53]" />
            <span>تحقق من الحالة</span>
          </button>
        </div>
      </div>
    );
  }

  if (showInstallGate) {
    return (
      <InstallFirstScreen
        variant="rep"
        installScope={repInstallScope}
        repName={repDisplayName}
        tradeName={tradeDisplayName}
        onContinueInBrowser={handleDismissInstallGate}
      />
    );
  }

  if (!accessState.loaded || loadingData) {
    return (
      <div className="min-h-[100dvh] cd-app-bg text-[#111827] flex flex-col items-center justify-center gap-3 p-6">
        <div className="glass-panel rounded-[20px] px-8 py-6 flex flex-col items-center gap-3">
          <div className="h-14 w-14 rounded-2xl bg-white border border-[#111827]/15 p-2 shadow-sm flex items-center justify-center">
            <img
              src={`${import.meta.env.BASE_URL || '/'}rep-emblem-192.png`}
              alt="Cash Dash"
              className="h-full w-full object-contain rounded-lg"
            />
          </div>
          <div className="h-6 w-6 rounded-full border-2 border-[#1faa53]/25 border-t-[#1faa53] animate-spin" />
          <p className="text-xs font-bold text-[#374151]">جاري فتح حساب المندوب {repDisplayName}...</p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-[100dvh] cd-app-bg text-[#111827] flex items-center justify-center p-5 text-center">
        <div className="glass-panel max-w-md w-full rounded-[20px] p-5 space-y-3">
          <h2 className="text-base font-bold text-[#111827] cd-text-shadow">تعذر تحميل بيانات المتجر</h2>
          <p className="text-xs text-[#374151]">{loadError}</p>
          <button
            type="button"
            onClick={() => refreshData()}
            className="emerald-key w-full min-h-[42px] rounded-[8px] text-xs font-bold"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] flex flex-col cd-app-bg text-[#111827] relative overflow-hidden">
      <OfflineIndicator />

      {/* Restricted Rep Top Bar */}
      <header className="shrink-0 z-30 border-b border-[#111827]/15 bg-white/80 backdrop-blur-xl pt-safe shadow-sm">
        <div className="mx-auto max-w-4xl px-2.5 sm:px-6 min-h-14 py-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-white border border-[#111827]/15 p-1 shadow-sm shrink-0 flex items-center justify-center">
              <img
                src={`${import.meta.env.BASE_URL || '/'}rep-emblem-192.png`}
                alt="Cash Dash"
                className="h-full w-full object-contain rounded-lg"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="text-[11px] sm:text-sm font-bold text-[#111827] cd-text-shadow-soft truncate">
                  {repDisplayName}
                </span>
                <BadgeCheck className="h-3.5 w-3.5 text-[#1faa53] shrink-0" />
              </div>
              <p className="text-[9.5px] sm:text-[11px] font-bold text-[#4b5563] truncate">
                {tradeDisplayName} · Cash Dash
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="text-left rounded-xl border border-[#111827]/14 bg-[#f9fafb]/80 px-2.5 py-1">
              <span className="block text-[8.5px] sm:text-[9.5px] font-bold text-[#4b5563] whitespace-nowrap">
                مبيعاتي اليوم
              </span>
              <span className="font-num text-[11px] sm:text-xs font-bold text-[#15803d] whitespace-nowrap">
                {formatMoney(myTodayStats.total)} ج.م
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-4xl px-3 sm:px-6 py-3 sm:py-4 pb-10 space-y-4">
          {/* Invoice Creation Paper Sheet */}
          <NewSaleTab
            tradeName={tradeDisplayName}
            categories={categories}
            products={products}
            customers={customers}
            invoices={invoices}
            payments={payments}
            returns={returns}
            selectedCustomerId={selectedCustomerId}
            onSelectCustomerId={setSelectedCustomerId}
            onDataChanged={refreshData}
            isPreviewMode={false}
            repMode={true}
            activeRep={{ id: repId, name: repDisplayName }}
          />

          {/* Compact Read-Only List of ONLY This Rep's Invoices */}
          <section className="glass-panel rounded-[20px] overflow-hidden">
            <div className="border-b border-[#111827]/10 bg-[#f9fafb]/75 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <h3 className="text-xs sm:text-sm font-bold text-[#111827] cd-text-shadow-soft">
                فواتيري الصادرة ({myInvoices.length})
              </h3>
              <span className="font-num text-[11px] font-bold text-[#15803d]">
                اليوم: {myTodayStats.count} فاتورة
              </span>
            </div>

            {myInvoices.length === 0 ? (
              <div className="p-5 text-center text-xs text-[#4b5563]">
                لم تصدر أي فواتير بعد — أنشئ أول فاتورة من الأعلى لتصل لصاحب العمل فوراً.
              </div>
            ) : (
              <div className="divide-y divide-[#111827]/10 max-h-[320px] overflow-y-auto">
                {myInvoices.slice(0, 30).map((inv) => (
                  <div
                    key={inv.id}
                    onClick={() => setViewingInvoice(inv)}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-[#111827]/[0.04] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-[#111827] truncate">
                        #{inv.invoiceNumber} — {inv.customerName}
                      </p>
                      <p className="text-[11px] text-[#4b5563]">
                        {formatDateTimeAr(inv.createdAt)} · {inv.items.length} أصناف
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-num text-xs sm:text-sm font-bold text-[#15803d]">
                        {formatMoney(inv.totalAmount)} ج.م
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setViewingInvoice(inv);
                        }}
                        className="white-key min-h-[32px] inline-flex items-center gap-1 rounded-lg px-2 text-[10px] font-bold text-[#111827]"
                      >
                        <FileText className="h-3 w-3" />
                        <span>مشاركة</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      {viewingInvoice && (
        <InvoiceEditorModal
          mode="view"
          tradeName={tradeDisplayName}
          initialInvoice={viewingInvoice}
          categories={categories}
          products={products}
          customers={customers}
          repMode={true}
          onSave={async () => {}}
          onClose={() => setViewingInvoice(null)}
        />
      )}
    </div>
  );
};
