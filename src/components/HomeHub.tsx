import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, Crown } from 'lucide-react';
import type { Customer, Invoice, Payment, Product, ReturnRecord } from '../types/ledger';
import { computeCustomerBalance } from '../db/ledgerDb';
import { formatMoney } from '../utils/formatters';

interface HomeHubProps {
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  returns: ReturnRecord[];
  onStartNewSale: () => void;
  onOpenCustomers: () => void;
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
  onStartNewSale,
  onOpenCustomers,
  onOpenProducts,
  onOpenMySales,
  onOpenSubscription,
}) => {
  const stats = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const todayInvoices = invoices.filter((i) => i.createdAt.startsWith(todayPrefix));
    const todaySales = todayInvoices.reduce((s, i) => s + i.totalAmount, 0);

    const totalOutsideCredit = customers.reduce((s, c) => {
      const bal = computeCustomerBalance(c.id, invoices, payments, returns);
      return s + bal.remainingDebt;
    }, 0);

    const totalStockUnits = products.reduce((s, p) => s + p.stockQty, 0);

    return {
      todayCount: todayInvoices.length,
      todaySales,
      totalOutsideCredit,
      totalStockUnits: Math.round(totalStockUnits * 1000) / 1000,
    };
  }, [products, customers, invoices, payments, returns]);

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Top Card: Today's Sales ONLY */}
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-panel rounded-2xl sm:rounded-3xl px-4 py-3 sm:px-5 sm:py-4 flex items-center justify-between gap-3"
      >
        <span className="text-xs sm:text-base font-extrabold text-[#A7F3D0]">مبيعات اليوم</span>
        <span className="font-num text-lg sm:text-2xl font-extrabold text-[#4ADE80]">
          {formatMoney(stats.todaySales)} ج.م
        </span>
      </motion.div>

      {/* 2x2 Compact Horizontal Grid Cards (Mobile & Desktop) */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
        {/* Card 1: New Sale */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.02 }}
          whileTap={{ scale: 0.97 }}
          onClick={onStartNewSale}
          className="emerald-key rounded-2xl sm:rounded-3xl p-3 sm:p-5 text-right flex flex-col justify-between gap-2.5 sm:gap-3.5 min-h-[126px] sm:min-h-[172px]"
        >
          <div className="flex items-start justify-between gap-2">
            <img
              src="./src/assets/images/card_sale_icon_1795885076199.jpg"
              alt="عملية بيع جديدة"
              referrerPolicy="no-referrer"
              className="h-10 w-10 sm:h-14 sm:w-14 rounded-xl sm:rounded-2xl object-cover border border-black/20 shadow-sm shrink-0"
            />
            <ChevronLeft className="h-4 w-4 sm:h-6 sm:w-6 text-[#04130B]/75 shrink-0" />
          </div>
          <div>
            <h2 className="text-[14px] sm:text-xl font-extrabold text-[#04130B] leading-snug truncate">
              عملية بيع جديدة
            </h2>
            <p className="hidden sm:block text-xs font-bold text-[#064E3B] mt-0.5">
              اختر العميل وحدد المنتجات وأصدر الفاتورة فوراً
            </p>
          </div>
          <div className="flex items-center justify-between gap-1 border-t border-black/15 pt-2 text-[11px] sm:text-xs font-extrabold text-[#04130B]">
            <span className="whitespace-nowrap">ابدأ الآن</span>
            <span className="font-num whitespace-nowrap">{stats.todayCount} اليوم</span>
          </div>
        </motion.button>

        {/* Card 2: Customers & Credit */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          whileTap={{ scale: 0.97 }}
          onClick={onOpenCustomers}
          className="glass-key rounded-2xl sm:rounded-3xl p-3 sm:p-5 text-right flex flex-col justify-between gap-2.5 sm:gap-3.5 hover:border-[#4ADE80]/60 min-h-[126px] sm:min-h-[172px]"
        >
          <div className="flex items-start justify-between gap-2">
            <img
              src="./src/assets/images/card_customers_icon_1795885077127.jpg"
              alt="عملائي والآجل"
              referrerPolicy="no-referrer"
              className="h-10 w-10 sm:h-14 sm:w-14 rounded-xl sm:rounded-2xl object-cover border border-[#4ADE80]/30 shadow-sm shrink-0"
            />
            <ChevronLeft className="h-4 w-4 sm:h-6 sm:w-6 text-[#86EFAC] shrink-0" />
          </div>
          <div>
            <h2 className="text-[14px] sm:text-xl font-extrabold text-[#ECFDF5] leading-snug truncate">
              عملائي والآجل
            </h2>
            <p className="hidden sm:block text-xs text-[#A7F3D0]/80 mt-0.5">
              متابعة الأرصدة، الدفعات، وتعديل الفواتير
            </p>
          </div>
          <div className="flex items-center justify-between gap-1 border-t border-emerald-400/15 pt-2 text-[11px] sm:text-xs font-bold">
            <span className="text-[#D1FAE5] whitespace-nowrap">
              <span className="font-num text-[#4ADE80]">{customers.length}</span> عميل
            </span>
            <span className="font-num font-extrabold text-rose-400 truncate">
              {formatMoney(stats.totalOutsideCredit)} ج.م
            </span>
          </div>
        </motion.button>

        {/* Card 3: Products */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          whileTap={{ scale: 0.97 }}
          onClick={onOpenProducts}
          className="glass-key rounded-2xl sm:rounded-3xl p-3 sm:p-5 text-right flex flex-col justify-between gap-2.5 sm:gap-3.5 hover:border-[#4ADE80]/60 min-h-[126px] sm:min-h-[172px]"
        >
          <div className="flex items-start justify-between gap-2">
            <img
              src="./src/assets/images/card_products_icon_1795885077269.jpg"
              alt="منتجاتي"
              referrerPolicy="no-referrer"
              className="h-10 w-10 sm:h-14 sm:w-14 rounded-xl sm:rounded-2xl object-cover border border-[#4ADE80]/30 shadow-sm shrink-0"
            />
            <ChevronLeft className="h-4 w-4 sm:h-6 sm:w-6 text-[#86EFAC] shrink-0" />
          </div>
          <div>
            <h2 className="text-[14px] sm:text-xl font-extrabold text-[#ECFDF5] leading-snug truncate">
              منتجاتي
            </h2>
            <p className="hidden sm:block text-xs text-[#A7F3D0]/80 mt-0.5">
              إدارة الأقسام، المخزن، والأسعار يدوياً
            </p>
          </div>
          <div className="flex items-center justify-between gap-1 border-t border-emerald-400/15 pt-2 text-[11px] sm:text-xs font-bold">
            <span className="text-[#D1FAE5] whitespace-nowrap">
              <span className="font-num text-[#4ADE80]">{products.length}</span> صنف
            </span>
            <span className="font-num text-[#A7F3D0]/80 truncate">
              {stats.totalStockUnits} وحدة
            </span>
          </div>
        </motion.button>

        {/* Card 4: My Sales */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.11 }}
          whileTap={{ scale: 0.97 }}
          onClick={onOpenMySales}
          className="glass-key rounded-2xl sm:rounded-3xl p-3 sm:p-5 text-right flex flex-col justify-between gap-2.5 sm:gap-3.5 hover:border-[#4ADE80]/60 min-h-[126px] sm:min-h-[172px]"
        >
          <div className="flex items-start justify-between gap-2">
            <img
              src="./src/assets/images/card_sales_icon_1795885077884.jpg"
              alt="مبيعاتي"
              referrerPolicy="no-referrer"
              className="h-10 w-10 sm:h-14 sm:w-14 rounded-xl sm:rounded-2xl object-cover border border-[#4ADE80]/30 shadow-sm shrink-0"
            />
            <ChevronLeft className="h-4 w-4 sm:h-6 sm:w-6 text-[#86EFAC] shrink-0" />
          </div>
          <div>
            <h2 className="text-[14px] sm:text-xl font-extrabold text-[#ECFDF5] leading-snug truncate">
              مبيعاتي
            </h2>
            <p className="hidden sm:block text-xs text-[#A7F3D0]/80 mt-0.5">
              ملخص اليوم والأسبوع والشهر والفواتير
            </p>
          </div>
          <div className="flex items-center justify-between gap-1 border-t border-emerald-400/15 pt-2 text-[11px] sm:text-xs font-bold">
            <span className="text-[#4ADE80] whitespace-nowrap">إحصائيات</span>
            <span className="font-num text-[#D1FAE5] whitespace-nowrap">{invoices.length} فاتورة</span>
          </div>
        </motion.button>
      </div>

      {/* Sleek Full-Width Subscriptions Card */}
      <motion.button
        type="button"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.14 }}
        whileTap={{ scale: 0.985 }}
        onClick={onOpenSubscription}
        className="w-full rounded-2xl sm:rounded-3xl bg-white text-[#050D09] border-2 border-black shadow-[0_5px_0_rgba(0,0,0,0.9),0_12px_24px_rgba(0,0,0,0.4)] active:translate-y-0.5 active:shadow-[0_2px_0_rgba(0,0,0,0.9)] transition-all px-4 py-3 sm:px-6 sm:py-4 flex items-center justify-between gap-3 text-right"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-xl sm:rounded-2xl bg-[#050D09] text-white shrink-0 shadow-sm">
            <Crown className="h-5 w-5 sm:h-6 sm:w-6 text-[#FACC15]" />
          </div>
          <div>
            <h3 className="text-sm sm:text-lg font-extrabold text-[#050D09] leading-tight">
              الاشتراكات
            </h3>
            <p className="text-[11px] sm:text-xs font-bold text-neutral-600 mt-0.5">
              تفعيل ومتابعة حسابك
            </p>
          </div>
        </div>
        <ChevronLeft className="h-5 w-5 sm:h-6 sm:w-6 text-[#050D09] shrink-0" />
      </motion.button>
    </div>
  );
};
