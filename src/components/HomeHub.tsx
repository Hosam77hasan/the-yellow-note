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

    const debtorsCount = customers.filter(
      (c) => computeCustomerBalance(c.id, invoices, payments, returns).remainingDebt > 0
    ).length;

    const totalStockUnits = products.reduce((s, p) => s + p.stockQty, 0);

    return {
      todayCount: todayInvoices.length,
      todaySales,
      totalOutsideCredit,
      debtorsCount,
      totalStockUnits: Math.round(totalStockUnits * 1000) / 1000,
    };
  }, [products, customers, invoices, payments, returns]);

  return (
    <div className="space-y-4">
      {/* Top Card: Today's Sales ONLY */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-panel rounded-3xl p-4 sm:px-5 flex items-center justify-between gap-3"
      >
        <span className="text-sm sm:text-base font-extrabold text-[#A7F3D0]">مبيعات اليوم</span>
        <span className="font-num text-xl sm:text-2xl font-extrabold text-[#4ADE80]">
          {formatMoney(stats.todaySales)} ج.م
        </span>
      </motion.div>

      {/* 4 Tactile Keyboard-Press Cards with Real 3D Glossy Icons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {/* Card 1: Luminous Emerald Key - New Sale */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.03 }}
          whileTap={{ scale: 0.98 }}
          onClick={onStartNewSale}
          className="emerald-key rounded-3xl p-4 sm:p-5 text-right flex flex-col justify-between gap-3.5"
        >
          <div className="flex items-start justify-between gap-3">
            <img
              src="./src/assets/images/card_sale_icon_1795885076199.jpg"
              alt="عملية بيع جديدة"
              referrerPolicy="no-referrer"
              className="h-14 w-14 rounded-2xl object-cover border border-black/20 shadow-md shrink-0"
            />
            <ChevronLeft className="h-6 w-6 text-[#04130B]/70" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-[#04130B]">عملية بيع جديدة</h2>
            <p className="text-xs font-bold text-[#064E3B] mt-0.5">
              اختر العميل وحدد المنتجات بضغطة واحدة وأصدر الفاتورة فوراً
            </p>
          </div>
          <div className="flex items-center justify-between border-t border-black/15 pt-2.5 text-xs font-extrabold text-[#04130B]">
            <span>ابدأ الآن</span>
            <span className="font-num">{stats.todayCount} عمليات اليوم</span>
          </div>
        </motion.button>

        {/* Card 2: Dark Glass Key - My Customers */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          whileTap={{ scale: 0.98 }}
          onClick={onOpenCustomers}
          className="glass-key rounded-3xl p-4 sm:p-5 text-right flex flex-col justify-between gap-3.5 hover:border-[#4ADE80]/60"
        >
          <div className="flex items-start justify-between gap-3">
            <img
              src="./src/assets/images/card_customers_icon_1795885077127.jpg"
              alt="عملائي والآجل"
              referrerPolicy="no-referrer"
              className="h-14 w-14 rounded-2xl object-cover border border-[#4ADE80]/30 shadow-md shrink-0"
            />
            <ChevronLeft className="h-6 w-6 text-[#86EFAC]" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-[#ECFDF5]">عملائي والآجل</h2>
            <p className="text-xs text-[#A7F3D0]/80 mt-0.5">
              كل عميل عليه كام، سجل الدفعات، وتعديل أو إرجاع الفواتير
            </p>
          </div>
          <div className="flex items-center justify-between border-t border-emerald-400/15 pt-2.5 text-xs font-bold">
            <span className="text-[#D1FAE5]">
              <span className="font-num text-[#4ADE80]">{customers.length}</span> عميل ·{' '}
              <span className="font-num">{stats.debtorsCount}</span> آجل
            </span>
            <span className="font-num font-extrabold text-rose-400">
              {formatMoney(stats.totalOutsideCredit)} ج.م بره
            </span>
          </div>
        </motion.button>

        {/* Card 3: Dark Glass Key - My Products */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.13 }}
          whileTap={{ scale: 0.98 }}
          onClick={onOpenProducts}
          className="glass-key rounded-3xl p-4 sm:p-5 text-right flex flex-col justify-between gap-3.5 hover:border-[#4ADE80]/60"
        >
          <div className="flex items-start justify-between gap-3">
            <img
              src="./src/assets/images/card_products_icon_1795885077269.jpg"
              alt="منتجاتي"
              referrerPolicy="no-referrer"
              className="h-14 w-14 rounded-2xl object-cover border border-[#4ADE80]/30 shadow-md shrink-0"
            />
            <ChevronLeft className="h-6 w-6 text-[#86EFAC]" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-[#ECFDF5]">منتجاتي</h2>
            <p className="text-xs text-[#A7F3D0]/80 mt-0.5">
              إدارة الأقسام والمنتجات يدوياً، المخزن، والمرتجعات
            </p>
          </div>
          <div className="flex items-center justify-between border-t border-emerald-400/15 pt-2.5 text-xs font-bold">
            <span className="text-[#D1FAE5]">
              <span className="font-num text-[#4ADE80]">{products.length}</span> صنف
            </span>
            <span className="font-num text-[#A7F3D0]/80">
              المخزن: {stats.totalStockUnits} وحدة
            </span>
          </div>
        </motion.button>

        {/* Card 4: Dark Glass Key - My Sales */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.18 }}
          whileTap={{ scale: 0.98 }}
          onClick={onOpenMySales}
          className="glass-key rounded-3xl p-4 sm:p-5 text-right flex flex-col justify-between gap-3.5 hover:border-[#4ADE80]/60"
        >
          <div className="flex items-start justify-between gap-3">
            <img
              src="./src/assets/images/card_sales_icon_1795885077884.jpg"
              alt="مبيعاتي"
              referrerPolicy="no-referrer"
              className="h-14 w-14 rounded-2xl object-cover border border-[#4ADE80]/30 shadow-md shrink-0"
            />
            <ChevronLeft className="h-6 w-6 text-[#86EFAC]" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-[#ECFDF5]">مبيعاتي</h2>
            <p className="text-xs text-[#A7F3D0]/80 mt-0.5">
              ملخص اليوم والأسبوع والشهر، العملاء الجدد، والآجل بره
            </p>
          </div>
          <div className="flex items-center justify-between border-t border-emerald-400/15 pt-2.5 text-xs font-bold">
            <span className="text-[#4ADE80]">إحصائيات شاملة</span>
            <span className="font-num text-[#D1FAE5]">{invoices.length} فاتورة</span>
          </div>
        </motion.button>
      </div>

      {/* Distinctive White-in-Black Subscriptions Card */}
      <motion.button
        type="button"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.22 }}
        whileTap={{ scale: 0.985 }}
        onClick={onOpenSubscription}
        className="w-full rounded-3xl bg-white text-[#050D09] border-2 border-black shadow-[0_6px_0_rgba(0,0,0,0.85),0_14px_28px_rgba(0,0,0,0.45)] active:translate-y-0.5 active:shadow-[0_3px_0_rgba(0,0,0,0.85)] transition-all p-4 sm:px-6 flex items-center justify-between gap-3 text-right"
      >
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#050D09] text-white shrink-0 shadow-sm">
            <Crown className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-lg font-extrabold text-[#050D09] leading-tight">الاشتراكات</h3>
            <p className="text-xs font-bold text-neutral-600 mt-0.5">
              باقات 6 شهور وسنة — تفعيل ومتابعة حسابك
            </p>
          </div>
        </div>
        <ChevronLeft className="h-6 w-6 text-[#050D09] shrink-0" />
      </motion.button>
    </div>
  );
};
