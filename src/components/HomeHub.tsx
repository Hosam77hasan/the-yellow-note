import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, ChevronLeft, Crown, Rocket, Wallet } from 'lucide-react';
import type { Customer, Invoice, Payment, Product, ReturnRecord, SalesRep } from '../types/ledger';
import { computeCustomerBalance } from '../db/ledgerDb';
import { formatMoney, toLocalYyyyMmDd } from '../utils/formatters';
import type { AccessState } from '../utils/deviceTrial';
import { PWAInstallButton } from './PWAInstallButton';

interface HomeHubProps {
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  returns: ReturnRecord[];
  salesReps: SalesRep[];
  accessState: AccessState;
  isPreviewMode?: boolean;
  onStartRealWork?: () => void;
  onStartNewSale: () => void;
  onOpenCustomers: () => void;
  onOpenDebt: () => void;
  onOpenProducts: () => void;
  onOpenMySales: () => void;
  onOpenReps: () => void;
  onOpenSubscription: () => void;
}

type ChartViewMode = 'products' | 'sales' | 'customers';

interface DonutSlice {
  label: string;
  value: number;
  pct: number;
  color: string;
  subText: string;
}

const CHART_PALETTE = ['#1E6B45', '#D97706', '#0F766E', '#334155', '#94A3B8'];

export const HomeHub: React.FC<HomeHubProps> = ({
  products,
  customers,
  invoices,
  payments,
  returns,
  salesReps,
  accessState,
  isPreviewMode = false,
  onStartRealWork,
  onStartNewSale,
  onOpenCustomers,
  onOpenDebt,
  onOpenProducts,
  onOpenMySales,
  onOpenReps,
  onOpenSubscription,
}) => {
  const [chartMode, setChartMode] = useState<ChartViewMode>('products');

  const stats = useMemo(() => {
    const todayPrefix = toLocalYyyyMmDd();
    const todayInvoices = invoices.filter((i) => toLocalYyyyMmDd(i.createdAt) === todayPrefix);
    const todaySales = todayInvoices.reduce((s, i) => s + i.totalAmount, 0);

    let totalOutsideDebt = 0;
    let debtorsCount = 0;
    customers.forEach((c) => {
      const bal = computeCustomerBalance(c.id, invoices, payments, returns);
      totalOutsideDebt += bal.remainingDebt;
      if (bal.remainingDebt > 0) debtorsCount += 1;
    });
    const unlinkedDebt = invoices
      .filter((i) => !i.customerId && i.remainingAmount > 0)
      .reduce((s, i) => s + i.remainingAmount, 0);
    totalOutsideDebt = Math.round((totalOutsideDebt + unlinkedDebt) * 100) / 100;

    const totalStockUnits = products.reduce((s, p) => s + p.stockQty, 0);

    // 1) Sales & Collection Ratio
    const totalSalesAll = Math.round(invoices.reduce((s, i) => s + i.totalAmount, 0) * 100) / 100;
    const collectedAmount = Math.max(0, Math.round((totalSalesAll - totalOutsideDebt) * 100) / 100);
    const collectionDenom = collectedAmount + totalOutsideDebt;
    const collectionPct =
      collectionDenom > 0 ? Math.round((collectedAmount / collectionDenom) * 100) : 0;
    const debtPct = collectionDenom > 0 ? Math.max(0, 100 - collectionPct) : 0;
    const paidInvoicesCount = invoices.filter((i) => i.status === 'paid').length;
    const paidInvoicesPct =
      invoices.length > 0 ? Math.round((paidInvoicesCount / invoices.length) * 100) : 0;

    // 2) New vs Returning Customers Ratio
    const invCountByCustomer = new Map<string, number>();
    invoices.forEach((inv) => {
      if (inv.customerId) {
        invCountByCustomer.set(inv.customerId, (invCountByCustomer.get(inv.customerId) || 0) + 1);
      }
    });
    const nowMs = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    let newCustomersCount = 0;
    let oldCustomersCount = 0;
    customers.forEach((c) => {
      const createdMs = new Date(c.createdAt).getTime();
      const invCount = invCountByCustomer.get(c.id) || 0;
      const isRecent = !Number.isNaN(createdMs) && nowMs - createdMs <= sevenDaysMs;
      if (invCount <= 1 && isRecent) {
        newCustomersCount += 1;
      } else {
        oldCustomersCount += 1;
      }
    });
    const totalCust = newCustomersCount + oldCustomersCount;
    const newCustPct = totalCust > 0 ? Math.round((newCustomersCount / totalCust) * 100) : 0;
    const oldCustPct = totalCust > 0 ? Math.max(0, 100 - newCustPct) : 0;

    // 3) Products Distribution (by sales amount if any sales exist, otherwise by stock quantity)
    const productSalesMap = new Map<string, { name: string; value: number }>();
    invoices.forEach((inv) => {
      inv.items.forEach((it) => {
        const cur = productSalesMap.get(it.productId || it.productName) || {
          name: it.productName,
          value: 0,
        };
        cur.value += it.lineTotal;
        productSalesMap.set(it.productId || it.productName, cur);
      });
    });

    let productEntries = Array.from(productSalesMap.values()).filter((p) => p.value > 0);
    const usingSalesForProducts = productEntries.length > 0;
    if (!usingSalesForProducts) {
      productEntries = products
        .filter((p) => p.stockQty > 0)
        .map((p) => ({ name: p.name, value: p.stockQty }));
    }
    productEntries.sort((a, b) => b.value - a.value);

    const totalProdMetric = productEntries.reduce((s, p) => s + p.value, 0);
    const top4 = productEntries.slice(0, 4);
    const restSum = productEntries.slice(4).reduce((s, p) => s + p.value, 0);
    const rawSlices = restSum > 0 ? [...top4, { name: 'باقي المنتجات', value: restSum }] : top4;

    const productSlices: DonutSlice[] = rawSlices.map((item, idx) => {
      const pct = totalProdMetric > 0 ? Math.round((item.value / totalProdMetric) * 100) : 0;
      return {
        label: item.name,
        value: item.value,
        pct,
        color: CHART_PALETTE[idx % CHART_PALETTE.length],
        subText: usingSalesForProducts
          ? `${formatMoney(item.value)} ج.م`
          : `${Math.round(item.value * 100) / 100} وحدة`,
      };
    });
    // Adjust rounding drift on largest slice so slices sum cleanly to 100%
    if (productSlices.length > 0 && totalProdMetric > 0) {
      const sumPct = productSlices.reduce((s, x) => s + x.pct, 0);
      if (sumPct !== 100) {
        productSlices[0].pct = Math.max(0, productSlices[0].pct + (100 - sumPct));
      }
    }

    const salesSlices: DonutSlice[] =
      collectionDenom > 0
        ? [
            {
              label: 'المبيعات المحصّلة',
              value: collectedAmount,
              pct: collectionPct,
              color: '#1E6B45',
              subText: `${formatMoney(collectedAmount)} ج.م`,
            },
            {
              label: 'المديونية المتبقية',
              value: totalOutsideDebt,
              pct: debtPct,
              color: '#DC2626',
              subText: `${formatMoney(totalOutsideDebt)} ج.م`,
            },
          ]
        : [];

    const customerSlices: DonutSlice[] =
      totalCust > 0
        ? [
            {
              label: 'عملاء قدام ومتكررين',
              value: oldCustomersCount,
              pct: oldCustPct,
              color: '#1E6B45',
              subText: `${oldCustomersCount} عميل`,
            },
            {
              label: 'عملاء جدد',
              value: newCustomersCount,
              pct: newCustPct,
              color: '#D97706',
              subText: `${newCustomersCount} عميل`,
            },
          ]
        : [];

    return {
      todayCount: todayInvoices.length,
      todaySales,
      totalOutsideDebt,
      debtorsCount,
      totalStockUnits: Math.round(totalStockUnits * 1000) / 1000,
      totalSalesAll,
      collectionPct,
      paidInvoicesCount,
      paidInvoicesPct,
      newCustPct,
      oldCustPct,
      newCustomersCount,
      oldCustomersCount,
      productSlices,
      salesSlices,
      customerSlices,
      usingSalesForProducts,
    };
  }, [products, customers, invoices, payments, returns]);

  const activeSlices =
    chartMode === 'products'
      ? stats.productSlices
      : chartMode === 'sales'
        ? stats.salesSlices
        : stats.customerSlices;

  const donutRadius = 54;
  const donutCircumference = 2 * Math.PI * donutRadius;
  let cumulativeArc = 0;
  const donutSegments = activeSlices.map((slice) => {
    const segLen = (slice.pct / 100) * donutCircumference;
    const offset = -cumulativeArc;
    cumulativeArc += segLen;
    return { ...slice, segLen, offset };
  });

  return (
    <div className="space-y-2.5 sm:space-y-3.5">
      {/* Warning Banner when in last day of trial or <=3 days before paid expiry */}
      {accessState.showWarningBanner && (
        <motion.button
          type="button"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          onClick={onOpenSubscription}
          className="w-full rounded-2xl border border-[#EAB308]/50 bg-[#EAB308]/15 px-3.5 py-2.5 flex items-center justify-between gap-2 text-right"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 text-[#EAB308] shrink-0" />
            <span className="text-xs font-extrabold text-[#FEF08A] truncate">
              {accessState.bannerText}
            </span>
          </div>
          <span className="shrink-0 rounded-xl bg-[#EAB308] text-[#0B1610] px-2.5 py-1 text-[11px] font-extrabold">
            {accessState.ctaText}
          </span>
        </motion.button>
      )}

      {/* Shimmering 24K Metallic Gold Start Card in Preview / Unstarted Mode */}
      {isPreviewMode && onStartRealWork && (
        <motion.button
          type="button"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          whileTap={{ scale: 0.985 }}
          onClick={onStartRealWork}
          className="gold-metallic-card w-full rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 flex items-center justify-between gap-3 text-right"
        >
          <div className="relative z-10 flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-xl bg-[#1A1103] border border-[#FFF3B0]/40 shadow-md shrink-0">
              <Rocket className="h-5 w-5 text-[#F6DE86]" />
            </div>
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-extrabold text-[#1A1103] leading-snug truncate">
                ابدأ العمل الآن مع Cash Dash
              </p>
              <p className="text-[11px] sm:text-xs font-extrabold text-[#473007] truncate mt-0.5">
                أدر عملك باحترافية وبسهولة
              </p>
            </div>
          </div>
          <ChevronLeft className="relative z-10 h-5 w-5 text-[#1A1103] shrink-0" />
        </motion.button>
      )}

      {/* Top Card: Today's Sales ONLY */}
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-panel rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-3"
      >
        <span className="text-xs sm:text-sm font-bold text-[#9BB3A4]">مبيعات اليوم</span>
        <span className="font-num text-base sm:text-xl font-extrabold text-[#6CC497]">
          {formatMoney(stats.todaySales)} ج.م
        </span>
      </motion.div>

      {/* 2x3 Compact Horizontal Grid Cards (All 6 cards share the same crisp proportions) */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
        {/* Card 1: New Sale (Calm Deep Olive) */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={onStartNewSale}
          className="emerald-key rounded-2xl p-3 sm:p-4 text-right flex flex-col justify-between gap-2 sm:gap-3 min-h-[104px] sm:min-h-[140px]"
        >
          <div className="flex items-start justify-between gap-2">
            <img
              src="./src/assets/images/card_sale_icon_1795885076199.jpg"
              alt="عملية بيع جديدة"
              referrerPolicy="no-referrer"
              className="h-9 w-9 sm:h-11 sm:w-11 rounded-xl object-cover border border-white/15 shrink-0"
            />
            <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5 text-white/70 shrink-0" />
          </div>
          <div>
            <h2 className="text-[13px] sm:text-base font-extrabold text-white leading-snug truncate">
              عملية بيع جديدة
            </h2>
            <p className="hidden sm:block text-[11px] text-[#CBE4D6] mt-0.5">
              اختر المنتجات والعميل وأصدر الفاتورة
            </p>
          </div>
          <div className="flex items-center justify-between gap-1 border-t border-white/15 pt-1.5 text-[10px] sm:text-xs font-bold text-[#DCECE3]">
            <span className="whitespace-nowrap">ابدأ الآن</span>
            <span className="font-num whitespace-nowrap">{stats.todayCount} اليوم</span>
          </div>
        </motion.button>

        {/* Card 2: My Customers (عملائي) */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          whileTap={{ scale: 0.98 }}
          onClick={onOpenCustomers}
          className="glass-key rounded-2xl p-3 sm:p-4 text-right flex flex-col justify-between gap-2 sm:gap-3 hover:border-white/25 min-h-[104px] sm:min-h-[140px]"
        >
          <div className="flex items-start justify-between gap-2">
            <img
              src="./src/assets/images/card_customers_icon_1795885077127.jpg"
              alt="عملائي"
              referrerPolicy="no-referrer"
              className="h-9 w-9 sm:h-11 sm:w-11 rounded-xl object-cover border border-white/15 shrink-0"
            />
            <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5 text-[#8CA697] shrink-0" />
          </div>
          <div>
            <h2 className="text-[13px] sm:text-base font-extrabold text-[#E8F0EC] leading-snug truncate">
              عملائي
            </h2>
            <p className="hidden sm:block text-[11px] text-[#8CA697] mt-0.5">
              طلبات كل عميل بالتاريخ والحسابات
            </p>
          </div>
          <div className="flex items-center justify-between gap-1 border-t border-white/10 pt-1.5 text-[10px] sm:text-xs font-bold">
            <span className="text-[#B6C9BD] whitespace-nowrap">
              <span className="font-num text-white">{customers.length}</span> عميل
            </span>
            <span className="text-[#6CC497] whitespace-nowrap">الطلبات</span>
          </div>
        </motion.button>

        {/* Card 3: Products */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          whileTap={{ scale: 0.98 }}
          onClick={onOpenProducts}
          className="glass-key rounded-2xl p-3 sm:p-4 text-right flex flex-col justify-between gap-2 sm:gap-3 hover:border-white/25 min-h-[104px] sm:min-h-[140px]"
        >
          <div className="flex items-start justify-between gap-2">
            <img
              src="./src/assets/images/card_products_icon_1795885077269.jpg"
              alt="منتجاتي"
              referrerPolicy="no-referrer"
              className="h-9 w-9 sm:h-11 sm:w-11 rounded-xl object-cover border border-white/15 shrink-0"
            />
            <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5 text-[#8CA697] shrink-0" />
          </div>
          <div>
            <h2 className="text-[13px] sm:text-base font-extrabold text-[#E8F0EC] leading-snug truncate">
              منتجاتي
            </h2>
            <p className="hidden sm:block text-[11px] text-[#8CA697] mt-0.5">
              الأقسام، المخزن، والأسعار
            </p>
          </div>
          <div className="flex items-center justify-between gap-1 border-t border-white/10 pt-1.5 text-[10px] sm:text-xs font-bold">
            <span className="text-[#B6C9BD] whitespace-nowrap">
              <span className="font-num text-white">{products.length}</span> صنف
            </span>
            <span className="font-num text-[#8CA697] truncate">
              {stats.totalStockUnits} وحدة
            </span>
          </div>
        </motion.button>

        {/* Card 4: My Sales */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.11 }}
          whileTap={{ scale: 0.98 }}
          onClick={onOpenMySales}
          className="glass-key rounded-2xl p-3 sm:p-4 text-right flex flex-col justify-between gap-2 sm:gap-3 hover:border-white/25 min-h-[104px] sm:min-h-[140px]"
        >
          <div className="flex items-start justify-between gap-2">
            <img
              src="./src/assets/images/card_sales_icon_1795885077884.jpg"
              alt="مبيعاتي"
              referrerPolicy="no-referrer"
              className="h-9 w-9 sm:h-11 sm:w-11 rounded-xl object-cover border border-white/15 shrink-0"
            />
            <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5 text-[#8CA697] shrink-0" />
          </div>
          <div>
            <h2 className="text-[13px] sm:text-base font-extrabold text-[#E8F0EC] leading-snug truncate">
              مبيعاتي
            </h2>
            <p className="hidden sm:block text-[11px] text-[#8CA697] mt-0.5">
              تقارير اليوم والأسبوع والشهر
            </p>
          </div>
          <div className="flex items-center justify-between gap-1 border-t border-white/10 pt-1.5 text-[10px] sm:text-xs font-bold">
            <span className="text-[#6CC497] whitespace-nowrap">التفاصيل</span>
            <span className="font-num text-[#B6C9BD] whitespace-nowrap">{invoices.length} فاتورة</span>
          </div>
        </motion.button>

        {/* Card 5: Debt (المديونية) */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.14 }}
          whileTap={{ scale: 0.98 }}
          onClick={onOpenDebt}
          className="glass-key rounded-2xl p-3 sm:p-4 text-right flex flex-col justify-between gap-2 sm:gap-3 hover:border-rose-400/35 min-h-[104px] sm:min-h-[140px]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-300 shrink-0">
              <Wallet className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5 text-[#8CA697] shrink-0" />
          </div>
          <div>
            <h2 className="text-[13px] sm:text-base font-extrabold text-[#E8F0EC] leading-snug truncate">
              المديونية
            </h2>
            <p className="hidden sm:block text-[11px] text-[#8CA697] mt-0.5">
              كشف كامل بالمديونيات والدفعات والخصومات
            </p>
          </div>
          <div className="flex items-center justify-between gap-1 border-t border-white/10 pt-1.5 text-[10px] sm:text-xs font-bold">
            <span className="text-[#B6C9BD] whitespace-nowrap">
              <span className="font-num text-white">{stats.debtorsCount}</span> عملاء
            </span>
            <span className="font-num font-bold text-rose-300 truncate">
              {formatMoney(stats.totalOutsideDebt)} ج.م
            </span>
          </div>
        </motion.button>

        {/* Card 6: Subscriptions (White Key — matching size next to المديونية) */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.17 }}
          whileTap={{ scale: 0.98 }}
          onClick={onOpenSubscription}
          className="white-key rounded-2xl p-3 sm:p-4 text-right flex flex-col justify-between gap-2 sm:gap-3 min-h-[104px] sm:min-h-[140px]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-xl bg-[#0B1610] text-white shrink-0">
              <Crown className="h-4 w-4 sm:h-5 sm:w-5 text-[#EAB308]" />
            </div>
            <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5 text-[#0B1610] shrink-0" />
          </div>
          <div>
            <h2 className="text-[13px] sm:text-base font-extrabold text-[#0B1610] leading-snug truncate">
              الاشتراكات
            </h2>
            <p className="hidden sm:block text-[11px] font-bold text-neutral-700 mt-0.5 truncate">
              إدارة الباقة وتفعيل الحساب
            </p>
          </div>
          <div className="flex items-center justify-between gap-1 border-t border-black/10 pt-1.5 text-[10px] sm:text-xs font-bold text-neutral-800">
            <span className="truncate">{accessState.badgeText}</span>
          </div>
        </motion.button>
      </div>

      {/* Quarter-Cutout Bottom Composition: Full-Width White Analytics Card + Top-Left Quarter Sales Reps Card */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="relative drop-shadow-[0_6px_16px_rgba(0,0,0,0.32)]"
        aria-label="ملخص النسب ومناديب البيع"
      >
        {/* Top Row: White Analytics Header Shoulder (Right in RTL) + Cutout Quarter Sales Reps Card (Left in RTL) */}
        <div className="flex items-stretch">
          {/* Top-Right Shoulder of the White Analytics Card */}
          <div className="relative flex-1 min-w-0 bg-[#F4F6F5] text-[#0B1610] rounded-tr-[24px] sm:rounded-tr-[28px] rounded-tl-[20px] p-2.5 sm:p-5 pb-3 sm:pb-4 flex flex-col justify-between gap-2.5">
            <div className="min-w-0">
              <h2 className="text-[13px] sm:text-base font-extrabold text-[#0B1610] leading-snug">
                مؤشرات النشاط والنسب
              </h2>
              <p className="text-[10px] sm:text-[11px] font-bold text-neutral-600 mt-0.5 truncate">
                {chartMode === 'products'
                  ? stats.usingSalesForProducts
                    ? 'نسب المنتجات الأكثر مبيعاً'
                    : 'نسب المنتجات بالمخزن'
                  : chartMode === 'sales'
                    ? 'المبيعات المحصّلة مقابل المديونية'
                    : 'العملاء الجدد والقدام'}
              </p>
            </div>

            {/* Interactive Segmented Switch */}
            <div className="grid grid-cols-3 w-full sm:w-auto sm:inline-grid items-center gap-0.5 sm:gap-1 rounded-xl bg-neutral-200/85 p-0.5 sm:p-1 self-start">
              {(
                [
                  ['products', 'المنتجات'],
                  ['sales', 'المبيعات'],
                  ['customers', 'العملاء'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setChartMode(key)}
                  className={`min-h-[32px] sm:min-h-[34px] w-full rounded-lg px-1 sm:px-3 text-[10px] sm:text-[11px] font-extrabold whitespace-nowrap flex items-center justify-center transition ${
                    chartMode === key
                      ? 'bg-[#0B1610] text-white shadow-sm'
                      : 'text-neutral-700 hover:text-[#0B1610]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Seamless Concave Corner Fillet (2px overlap into both white surfaces prevents any hairline seam) */}
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              shapeRendering="geometricPrecision"
              className="pointer-events-none absolute bottom-[-1px] left-[-22px] z-10 h-6 w-6 text-[#F4F6F5]"
            >
              <path
                fill="currentColor"
                d="M 22 0 L 24 0 L 24 24 L 0 24 L 0 22 A 22 22 0 0 0 22 0 Z"
              />
            </svg>
          </div>

          {/* Transparent Horizontal Cutout Gap (exact match to grid gap-2.5 / sm:gap-3.5) */}
          <div className="w-2.5 sm:w-3.5 shrink-0" aria-hidden="true" />

          {/* Top-Left Quarter Card: Sales Reps (مناديب البيع) — Exact same width & height as الاشتراكات card above */}
          <div className="w-[calc((100%-0.625rem)/2)] sm:w-[calc((100%-0.875rem)/2)] lg:w-[calc((100%-1.75rem)/3)] shrink-0 pb-2.5 sm:pb-3.5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={onOpenReps}
              className="glass-key h-full w-full min-h-[104px] sm:min-h-[140px] rounded-2xl p-3 sm:p-4 text-right flex flex-col justify-between gap-2 sm:gap-3 hover:border-white/30"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="h-9 w-9 sm:h-11 sm:w-11 rounded-xl bg-white p-1 shadow-sm shrink-0 flex items-center justify-center">
                  <img
                    src="./rep-emblem-192.png"
                    alt="مناديب البيع"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain rounded-lg"
                  />
                </div>
                <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5 text-[#8CA697] shrink-0" />
              </div>

              <div className="min-w-0">
                <h2 className="text-[13px] sm:text-base font-extrabold text-white leading-snug truncate">
                  مناديب البيع
                </h2>
                <p className="hidden sm:block text-[11px] text-[#9BB3A4] mt-0.5 truncate">
                  فواتير وعمولات المناديب
                </p>
              </div>

              <div className="flex items-center justify-between gap-1 border-t border-white/10 pt-1.5 text-[10px] sm:text-xs font-bold">
                <span className="text-[#B6C9BD] whitespace-nowrap">
                  <span className="font-num text-white">{salesReps.length}</span> مندوب
                </span>
                <span className="text-[#6CC497] whitespace-nowrap font-extrabold">
                  + إضافة
                </span>
              </div>
            </motion.button>
          </div>
        </div>

        {/* Full-Width Bottom Body of the White Analytics Card (-mt-px prevents any horizontal subpixel hairline) */}
        <div className="-mt-px bg-[#F4F6F5] text-[#0B1610] rounded-b-[24px] sm:rounded-b-[28px] rounded-tl-[20px] p-3.5 sm:p-5 pt-2.5 sm:pt-3.5 space-y-3 sm:space-y-4">
          {/* Circular Donut Chart + Breakdown Legend (Full Width!) */}
          <div className="grid grid-cols-12 gap-3 sm:gap-5 items-center">
            {/* SVG Donut Chart */}
            <div className="col-span-5 sm:col-span-4 flex items-center justify-center">
              <div className="relative h-28 w-28 sm:h-36 sm:w-36 shrink-0">
                <svg viewBox="0 0 140 140" className="h-full w-full">
                  <circle
                    cx="70"
                    cy="70"
                    r={donutRadius}
                    fill="none"
                    stroke="#E5E7EB"
                    strokeWidth="20"
                  />
                  {donutSegments.length > 0 && (
                    <g transform="rotate(-90 70 70)">
                      {donutSegments.map((seg, i) => (
                        <circle
                          key={`${seg.label}-${i}`}
                          cx="70"
                          cy="70"
                          r={donutRadius}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth="20"
                          strokeDasharray={`${seg.segLen} ${donutCircumference}`}
                          strokeDashoffset={seg.offset}
                        />
                      ))}
                    </g>
                  )}
                </svg>

                {/* Center Metric Readout */}
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                  <span className="font-num text-base sm:text-xl font-extrabold text-[#0B1610] tabular-nums leading-tight">
                    {chartMode === 'products'
                      ? `${products.length}`
                      : chartMode === 'sales'
                        ? `${stats.collectionPct}%`
                        : `${customers.length}`}
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-extrabold text-neutral-600 mt-0.5 leading-tight">
                    {chartMode === 'products'
                      ? 'صنف'
                      : chartMode === 'sales'
                        ? 'تحصيل'
                        : 'عميل'}
                  </span>
                </div>
              </div>
            </div>

            {/* Color-coded Percentages Legend */}
            <div className="col-span-7 sm:col-span-8 space-y-1.5 sm:space-y-2.5 min-w-0">
              {donutSegments.length === 0 ? (
                <div className="py-3 text-center sm:text-right text-[11px] font-bold text-neutral-500">
                  ابدأ بإضافة المنتجات أو الفواتير لعرض النسب.
                </div>
              ) : (
                donutSegments.map((seg, i) => (
                  <div
                    key={`${seg.label}-${i}`}
                    className="flex items-center justify-between gap-1.5 pb-1.5 border-b border-black/10 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="h-2.5 w-2.5 sm:h-3 sm:w-3 rounded-sm shrink-0"
                        style={{ backgroundColor: seg.color }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-[11px] sm:text-sm font-extrabold text-[#0B1610] truncate">
                          {seg.label}
                        </p>
                        <p className="font-num text-[10px] sm:text-[11px] font-bold text-neutral-600 tabular-nums truncate">
                          {seg.subText}
                        </p>
                      </div>
                    </div>
                    <span className="font-num text-xs sm:text-base font-extrabold text-[#0B1610] tabular-nums shrink-0">
                      {seg.pct}%
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 4 Core KPI Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 pt-2.5 border-t border-black/10">
            <div className="min-w-0">
              <span className="block text-[9px] sm:text-[10px] font-bold text-neutral-600 truncate">
                المبيعات
              </span>
              <p className="font-num text-xs sm:text-sm font-extrabold text-[#1E6B45] tabular-nums truncate">
                {stats.collectionPct}% تحصيل
              </p>
            </div>

            <div className="min-w-0">
              <span className="block text-[9px] sm:text-[10px] font-bold text-neutral-600 truncate">
                العملاء
              </span>
              <p className="font-num text-xs sm:text-sm font-extrabold text-[#0B1610] tabular-nums truncate">
                {stats.newCustPct}% / {stats.oldCustPct}%
              </p>
            </div>

            <div className="min-w-0">
              <span className="block text-[9px] sm:text-[10px] font-bold text-neutral-600 truncate">
                الفواتير
              </span>
              <p className="font-num text-xs sm:text-sm font-extrabold text-[#0B1610] tabular-nums truncate">
                {invoices.length} ({stats.paidInvoicesPct}%)
              </p>
            </div>

            <div className="min-w-0">
              <span className="block text-[9px] sm:text-[10px] font-bold text-neutral-600 truncate">
                المنتجات
              </span>
              <p className="font-num text-xs sm:text-sm font-extrabold text-[#0B1610] tabular-nums truncate">
                {products.length} صنف
              </p>
            </div>
          </div>
        </div>
      </motion.section>

      {/* Direct 1-Tap PWA Install on supported browsers (hidden once installed) */}
      <PWAInstallButton />
    </div>
  );
};
