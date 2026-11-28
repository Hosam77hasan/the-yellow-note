import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Cloud, FileText } from 'lucide-react';
import type {
  Category,
  Customer,
  Invoice,
  Payment,
  Product,
  ReturnRecord,
} from '../types/ledger';
import { UNIT_SHORT_LABELS } from '../types/ledger';
import { computeCustomerBalance, saveInvoiceWithStock } from '../db/ledgerDb';
import { formatDateTimeAr, formatMoney } from '../utils/formatters';
import { InvoiceEditorModal } from './InvoiceEditorModal';

interface MySalesTabProps {
  tradeName: string;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  returns: ReturnRecord[];
  onOpenSettings: () => void;
  onDataChanged: () => Promise<void>;
}

export const MySalesTab: React.FC<MySalesTabProps> = ({
  tradeName,
  categories,
  products,
  customers,
  invoices,
  payments,
  returns,
  onOpenSettings,
  onDataChanged,
}) => {
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);

  const summary = useMemo(() => {
    const now = new Date();
    const todayPrefix = now.toISOString().slice(0, 10);

    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(now.getDate() - 7);
    const weekThreshold = sevenDaysAgo.toISOString();

    const monthPrefix = now.toISOString().slice(0, 7);

    const todayInvoices = invoices.filter((inv) => inv.createdAt.startsWith(todayPrefix));
    const weekInvoices = invoices.filter((inv) => inv.createdAt >= weekThreshold);
    const monthInvoices = invoices.filter((inv) => inv.createdAt.startsWith(monthPrefix));

    const sumInvoices = (list: Invoice[]) =>
      Math.round(list.reduce((s, inv) => s + inv.totalAmount, 0) * 100) / 100;

    const totalSales = sumInvoices(invoices);
    const todaySales = sumInvoices(todayInvoices);
    const weekSales = sumInvoices(weekInvoices);
    const monthSales = sumInvoices(monthInvoices);

    const newCustomersThisWeek = customers.filter((c) => c.createdAt >= weekThreshold).length;
    const newCustomersThisMonth = customers.filter((c) => c.createdAt.startsWith(monthPrefix)).length;

    const totalOutsideCredit =
      Math.round(
        customers.reduce((s, c) => {
          return s + computeCustomerBalance(c.id, invoices, payments, returns).remainingDebt;
        }, 0) * 100
      ) / 100;

    const totalStockUnits =
      Math.round(products.reduce((s, p) => s + p.stockQty, 0) * 1000) / 1000;

    const totalReturnsAmount =
      Math.round(returns.reduce((s, r) => s + r.refundAmount, 0) * 100) / 100;

    return {
      totalSales,
      todaySales,
      todayCount: todayInvoices.length,
      weekSales,
      weekCount: weekInvoices.length,
      monthSales,
      monthCount: monthInvoices.length,
      totalCustomers: customers.length,
      newCustomersThisWeek,
      newCustomersThisMonth,
      totalProducts: products.length,
      totalStockUnits,
      totalOutsideCredit,
      totalReturnsAmount,
    };
  }, [invoices, payments, returns, customers, products]);

  return (
    <div className="space-y-5">
      {/* Primary Totals (Emerald Glass & Luminous Tactile Cards) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl bg-gradient-to-br from-[#22C55E] to-[#16A34A] text-[#04130B] p-4 shadow-lg border border-[#86EFAC]/50"
        >
          <span className="text-xs font-extrabold text-[#064E3B]">مبيعات اليوم</span>
          <p className="font-num text-2xl font-extrabold mt-1">
            {formatMoney(summary.todaySales)} ج.م
          </p>
          <p className="text-xs font-bold text-[#064E3B] mt-1">
            <span className="font-num">{summary.todayCount}</span> عملية بيع اليوم
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.04 }}
          className="glass-panel rounded-3xl p-4"
        >
          <span className="text-xs font-semibold text-[#A7F3D0]/80">مبيعات هذا الأسبوع</span>
          <p className="font-num text-2xl font-extrabold text-[#4ADE80] mt-1">
            {formatMoney(summary.weekSales)} ج.م
          </p>
          <p className="text-xs text-[#A7F3D0]/75 mt-1">
            <span className="font-num font-bold text-[#ECFDF5]">{summary.weekCount}</span> عملية بيع
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          className="glass-panel rounded-3xl p-4"
        >
          <span className="text-xs font-semibold text-[#A7F3D0]/80">مبيعات هذا الشهر</span>
          <p className="font-num text-2xl font-extrabold text-[#4ADE80] mt-1">
            {formatMoney(summary.monthSales)} ج.م
          </p>
          <p className="text-xs text-[#A7F3D0]/75 mt-1">
            <span className="font-num font-bold text-[#ECFDF5]">{summary.monthCount}</span> عملية بيع
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12 }}
          className="glass-panel rounded-3xl border-rose-400/35 p-4"
        >
          <span className="text-xs font-bold text-rose-300">الآجل اللي بره</span>
          <p className="font-num text-2xl font-extrabold text-rose-400 mt-1">
            {formatMoney(summary.totalOutsideCredit)} ج.م
          </p>
          <p className="text-xs text-[#A7F3D0]/75 mt-1">عند العملاء خارج المخزن</p>
        </motion.div>
      </section>

      {/* Secondary Overview Cards: Total Sales, Customers, Products */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="glass-panel rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-xs text-[#A7F3D0]/80">إجمالي المبيعات الكلي</span>
            <p className="font-num text-xl font-extrabold text-[#ECFDF5] mt-0.5">
              {formatMoney(summary.totalSales)} ج.م
            </p>
            <p className="text-xs text-[#A7F3D0]/75 mt-0.5">
              المرتجعات:{' '}
              <span className="font-num text-rose-400">
                {formatMoney(summary.totalReturnsAmount)}
              </span>{' '}
              ج.م
            </p>
          </div>
          <span className="font-num text-xs font-extrabold text-[#4ADE80]">
            {invoices.length} فاتورة
          </span>
        </div>

        <div className="glass-panel rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-xs text-[#A7F3D0]/80">العملاء والجدد</span>
            <p className="font-num text-xl font-extrabold text-[#ECFDF5] mt-0.5">
              {summary.totalCustomers} عميل
            </p>
            <p className="text-xs text-[#A7F3D0]/75 mt-0.5">
              جدد هذا الشهر:{' '}
              <span className="font-num font-bold text-[#4ADE80]">
                {summary.newCustomersThisMonth}
              </span>{' '}
              · الأسبوع:{' '}
              <span className="font-num font-bold text-[#86EFAC]">
                {summary.newCustomersThisWeek}
              </span>
            </p>
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-xs text-[#A7F3D0]/80">المنتجات بالمخزن</span>
            <p className="font-num text-xl font-extrabold text-[#ECFDF5] mt-0.5">
              {summary.totalProducts} منتج
            </p>
            <p className="text-xs text-[#A7F3D0]/75 mt-0.5">
              إجمالي الكميات المتبقية:{' '}
              <span className="font-num font-bold text-[#4ADE80]">
                {summary.totalStockUnits}
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* Recent Sales / Editable Invoices & Stock Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <section className="lg:col-span-7 glass-panel rounded-3xl overflow-hidden">
          <div className="bg-gradient-to-r from-[#22C55E] to-[#16A34A] text-[#04130B] px-4 py-3 flex items-center justify-between">
            <h3 className="text-sm font-extrabold">عمليات البيع ({invoices.length})</h3>
            <span className="text-xs font-bold">تعديل فاتورة أو إرجاع صنف</span>
          </div>
          {invoices.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#A7F3D0]/75">
              لا توجد عمليات بيع مسجلة حتى الآن.
            </div>
          ) : (
            <div className="divide-y divide-emerald-400/10 max-h-[420px] overflow-y-auto">
              {invoices.map((inv) => (
                <div
                  key={inv.id}
                  className="p-3.5 flex items-center justify-between gap-3 hover:bg-white/5 transition"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-[#ECFDF5] truncate">
                      #{inv.invoiceNumber} — {inv.customerName}
                    </p>
                    <p className="text-xs text-[#A7F3D0]/75">
                      {formatDateTimeAr(inv.createdAt)} · {inv.items.length} أصناف ·{' '}
                      <span
                        className={
                          inv.status === 'paid'
                            ? 'text-[#4ADE80] font-bold'
                            : inv.status === 'partial'
                              ? 'text-amber-300 font-bold'
                              : 'text-rose-400 font-bold'
                        }
                      >
                        {inv.status === 'paid'
                          ? 'خالص'
                          : inv.status === 'partial'
                            ? 'دفع جزئي'
                            : 'آجل'}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-num text-sm font-extrabold text-[#4ADE80]">
                      {formatMoney(inv.totalAmount)} ج.م
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingInvoice(inv)}
                      className="glass-key min-h-[38px] inline-flex items-center gap-1 rounded-xl px-3 text-xs font-bold text-[#ECFDF5]"
                    >
                      <FileText className="h-3.5 w-3.5 text-[#4ADE80]" />
                      <span>تعديل</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 space-y-4">
          {/* Quick Inventory Snapshot */}
          <div className="glass-panel rounded-3xl overflow-hidden">
            <div className="border-b border-emerald-400/15 px-4 py-3 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#ECFDF5]">المنتجات المتوفرة عندي</h3>
              <span className="font-num text-xs font-bold text-[#4ADE80]">
                {products.length} صنف
              </span>
            </div>
            <div className="divide-y divide-emerald-400/10 max-h-64 overflow-y-auto">
              {products.map((p) => (
                <div key={p.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                  <span className="font-bold text-[#ECFDF5] truncate">{p.name}</span>
                  <span
                    className={`font-num font-extrabold shrink-0 ${
                      p.stockQty <= 5 ? 'text-rose-400' : 'text-[#4ADE80]'
                    }`}
                  >
                    {p.stockQty} {UNIT_SHORT_LABELS[p.unit]}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Cloud Sync / Settings Card */}
          <div className="glass-panel rounded-3xl p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-[#4ADE80]">
              حساب {tradeName} السحابي
            </h3>
            <p className="text-xs text-[#A7F3D0]/80 leading-relaxed">
              تُحفظ جميع مبيعاتك وفواتيرك وتعديلاتك تلقائياً في حسابك السحابي مع إمكانية تعديل الاسم والرقم السري من الإعدادات.
            </p>
            <button
              type="button"
              onClick={onOpenSettings}
              className="emerald-key w-full min-h-[44px] rounded-2xl text-xs font-extrabold inline-flex items-center justify-center gap-2"
            >
              <Cloud className="h-4 w-4" />
              <span>إعدادات الحساب والباسوورد</span>
            </button>
          </div>
        </section>
      </div>

      {editingInvoice && (
        <InvoiceEditorModal
          mode="edit"
          tradeName={tradeName}
          initialInvoice={editingInvoice}
          customerPreviousBalance={
            editingInvoice.customerId
              ? computeCustomerBalance(editingInvoice.customerId, invoices, payments, returns)
                  .remainingDebt
              : 0
          }
          categories={categories}
          products={products}
          customers={customers}
          onSave={async (updated, prev) => {
            await saveInvoiceWithStock(updated, prev);
            await onDataChanged();
            setEditingInvoice(null);
          }}
          onClose={() => setEditingInvoice(null)}
        />
      )}
    </div>
  );
};
