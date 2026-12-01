import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Download,
  FileText,
  PlusSquare,
  RefreshCw,
  Share,
  ShieldAlert,
  Smartphone,
  X,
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
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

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

  if (!accessState.loaded || loadingData) {
    return (
      <div className="min-h-[100dvh] bg-[#0A110D] text-[#E8F0EC] flex flex-col items-center justify-center gap-3 p-6">
        <div className="h-14 w-14 rounded-2xl bg-white p-2 shadow-xl flex items-center justify-center">
          <img
            src="./rep-emblem-192.png"
            alt="Cash Dash"
            className="h-full w-full object-contain rounded-lg"
          />
        </div>
        <div className="h-6 w-6 rounded-full border-2 border-[#6CC497]/30 border-t-[#6CC497] animate-spin" />
        <p className="text-xs font-bold text-[#9AC5AE]">جاري فتح حساب المندوب {repDisplayName}...</p>
      </div>
    );
  }

  if (!accessState.exists || !accessState.active) {
    return (
      <div className="min-h-[100dvh] bg-[#0A110D] text-[#E8F0EC] flex items-center justify-center p-5">
        <div className="glass-panel max-w-md w-full rounded-3xl p-6 text-center space-y-4 border border-rose-400/30">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 border border-rose-400/35">
            <ShieldAlert className="h-7 w-7 text-rose-300" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base sm:text-lg font-extrabold text-white">
              {!accessState.exists
                ? 'تم إيقاف صلاحية المندوب'
                : 'حساب المندوب متوقف مؤقتاً'}
            </h2>
            <p className="text-xs sm:text-sm text-[#9BB3A4] leading-relaxed">
              {!accessState.exists
                ? 'قام صاحب العمل بحذف هذا المندوب من قائمة المناديب، لذلك لم يعد هذا الرابط فعالاً.'
                : 'قام صاحب العمل بإيقاف حساب المندوب مؤقتاً. تواصل مع الإدارة لإعادة التفعيل.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => refreshData()}
            className="glass-key w-full min-h-[42px] rounded-xl text-xs font-bold text-white inline-flex items-center justify-center gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#6CC497]" />
            <span>تحقق من الحالة</span>
          </button>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-[100dvh] bg-[#0A110D] text-[#E8F0EC] flex items-center justify-center p-5 text-center">
        <div className="glass-panel max-w-md w-full rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-extrabold text-white">تعذر تحميل بيانات المتجر</h2>
          <p className="text-xs text-[#9AB3A4]">{loadError}</p>
          <button
            type="button"
            onClick={() => refreshData()}
            className="white-key w-full min-h-[42px] rounded-xl text-xs font-extrabold"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] flex flex-col bg-[#0A110D] text-[#E8F0EC] relative overflow-hidden">
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-28 right-1/4 h-72 w-72 rounded-full bg-[#1E4D36]/18 blur-[120px]" />
      </div>

      <OfflineIndicator />

      {/* Restricted Rep Top Bar (White Emblem + Rep Name + Today Sales + Install Now) */}
      <header className="shrink-0 z-30 border-b border-white/10 bg-[#0A110D]/95 backdrop-blur-xl pt-safe">
        <div className="mx-auto max-w-4xl px-2.5 sm:px-6 min-h-14 py-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-white p-1 shadow-sm shrink-0 flex items-center justify-center">
              <img
                src="./rep-emblem-192.png"
                alt="Cash Dash"
                className="h-full w-full object-contain rounded-lg"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="text-[11px] sm:text-sm font-extrabold text-white truncate">
                  {repDisplayName}
                </span>
                <BadgeCheck className="h-3.5 w-3.5 text-[#6CC497] shrink-0" />
              </div>
              <p className="text-[9.5px] sm:text-[11px] font-bold text-[#8AB89E] truncate">
                {tradeDisplayName} · Cash Dash
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="text-left rounded-xl border border-white/10 bg-white/5 px-2 sm:px-2.5 py-1">
              <span className="block text-[8.5px] sm:text-[9.5px] text-[#8EA698] whitespace-nowrap">
                مبيعاتي اليوم
              </span>
              <span className="font-num text-[11px] sm:text-xs font-extrabold text-[#6CC497] whitespace-nowrap">
                {formatMoney(myTodayStats.total)} ج.م
              </span>
            </div>

            {!isInstalled && (
              <button
                type="button"
                onClick={() => {
                  if (isInstallable) {
                    install();
                  } else {
                    setShowIOSGuide(true);
                  }
                }}
                className="white-key rounded-xl px-2 sm:px-3 py-1 min-h-[38px] text-right flex flex-col justify-center shrink-0"
              >
                <span className="inline-flex items-center gap-1 text-[10px] sm:text-xs font-extrabold text-[#0B1610] whitespace-nowrap leading-tight">
                  <Download className="h-3 w-3 text-[#1E4D36] shrink-0" />
                  <span>تثبيت الآن</span>
                </span>
                <span className="block text-[8px] sm:text-[9.5px] font-bold text-neutral-700 whitespace-nowrap leading-tight mt-0.5">
                  أضف التطبيق إلى الشاشة الرئيسية
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-4xl px-3 sm:px-6 py-3 sm:py-4 pb-10 space-y-4">
          {/* Custom Rep PWA Install Banner removed in favor of compact header Install Now card */}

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
          <section className="glass-panel rounded-2xl overflow-hidden">
            <div className="border-b border-white/10 bg-[#15241C] px-3.5 py-2.5 flex items-center justify-between gap-2">
              <h3 className="text-xs sm:text-sm font-extrabold text-white">
                فواتيري الصادرة ({myInvoices.length})
              </h3>
              <span className="font-num text-[11px] font-bold text-[#6CC497]">
                اليوم: {myTodayStats.count} فاتورة
              </span>
            </div>

            {myInvoices.length === 0 ? (
              <div className="p-5 text-center text-xs text-[#8EA698]">
                لم تصدر أي فواتير بعد — أنشئ أول فاتورة من الأعلى لتصل لصاحب العمل فوراً.
              </div>
            ) : (
              <div className="divide-y divide-white/10 max-h-[320px] overflow-y-auto">
                {myInvoices.slice(0, 30).map((inv) => (
                  <div
                    key={inv.id}
                    onClick={() => setViewingInvoice(inv)}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-white/5 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-[#E8F0EC] truncate">
                        #{inv.invoiceNumber} — {inv.customerName}
                      </p>
                      <p className="text-[11px] text-[#8EA698]">
                        {formatDateTimeAr(inv.createdAt)} · {inv.items.length} أصناف
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-num text-xs sm:text-sm font-extrabold text-[#6CC497]">
                        {formatMoney(inv.totalAmount)} ج.م
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setViewingInvoice(inv);
                        }}
                        className="glass-key min-h-[32px] inline-flex items-center gap-1 rounded-lg px-2 text-[10px] font-bold text-[#DCE9E1]"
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

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-3.5 text-[#E8F0EC]"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h3 className="text-base font-extrabold text-white">
                تثبيت تطبيق المندوب على الشاشة الرئيسية
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5 rounded-2xl border border-white/10 bg-black/35 p-3.5 text-xs leading-relaxed text-[#B6C9BD]">
              {isIOS ? (
                <>
                  <p className="font-bold text-[#6CC497]">خطوات التثبيت على آيفون (Safari):</p>
                  <div className="flex items-start gap-2">
                    <Share className="h-4 w-4 shrink-0 text-[#6CC497] mt-0.5" />
                    <span>١. اضغط على زر <strong>المشاركة</strong> أسفل المتصفح.</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <PlusSquare className="h-4 w-4 shrink-0 text-[#6CC497] mt-0.5" />
                    <span>
                      ٢. اختر <strong>إضافة إلى الشاشة الرئيسية</strong> ليظهر بالأيقونة البيضاء وباسم «Cash Dash · {repDisplayName}».
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <p className="font-bold text-[#6CC497]">خطوات التثبيت على أندرويد (Chrome):</p>
                  <div className="flex items-start gap-2">
                    <Smartphone className="h-4 w-4 shrink-0 text-[#6CC497] mt-0.5" />
                    <span>١. افتح قائمة المتصفح (⋮) بالأعلى.</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <PlusSquare className="h-4 w-4 shrink-0 text-[#6CC497] mt-0.5" />
                    <span>
                      ٢. اختر <strong>تثبيت التطبيق</strong> أو <strong>الإضافة إلى الشاشة الرئيسية</strong> ليظهر بالأيقونة البيضاء وباسم «Cash Dash · {repDisplayName}».
                    </span>
                  </div>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="white-key w-full min-h-[42px] rounded-2xl text-xs font-extrabold"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
