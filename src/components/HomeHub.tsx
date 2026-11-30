import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, ChevronLeft, Crown, Rocket, Wallet } from 'lucide-react';
import type { Customer, Invoice, Payment, Product, ReturnRecord } from '../types/ledger';
import { computeCustomerBalance } from '../db/ledgerDb';
import { formatMoney } from '../utils/formatters';
import type { AccessState } from '../utils/deviceTrial';
import { PWAInstallButton } from './PWAInstallButton';

interface HomeHubProps {
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  returns: ReturnRecord[];
  accessState: AccessState;
  isPreviewMode?: boolean;
  onStartRealWork?: () => void;
  onStartNewSale: () => void;
  onOpenCustomers: () => void;
  onOpenDebt: () => void;
  onOpenProducts: () => void;
  onOpenMySales: () => void;
  onOpenSubscription: () => void;
}

export const HomeHub: React.FC<HomeHubProps> = ({
  products,
  customers,
  invoices,
  payments,
  returns,
  accessState,
  isPreviewMode = false,
  onStartRealWork,
  onStartNewSale,
  onOpenCustomers,
  onOpenDebt,
  onOpenProducts,
  onOpenMySales,
  onOpenSubscription,
}) => {
  const stats = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const todayInvoices = invoices.filter((i) => i.createdAt.startsWith(todayPrefix));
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

    return {
      todayCount: todayInvoices.length,
      todaySales,
      totalOutsideDebt,
      debtorsCount,
      totalStockUnits: Math.round(totalStockUnits * 1000) / 1000,
    };
  }, [products, customers, invoices, payments, returns]);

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

      {/* Direct 1-Tap PWA Install on supported browsers (hidden once installed) */}
      <PWAInstallButton />
    </div>
  );
};
