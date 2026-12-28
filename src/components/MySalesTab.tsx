import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, FileText, Users } from 'lucide-react';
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
  computeCustomerBalance,
  deleteInvoiceWithStock,
  saveInvoiceWithStock,
} from '../db/ledgerDb';
import {
  formatDateAr,
  formatDateTimeAr,
  formatMoney,
  toLocalYyyy,
  toLocalYyyyMm,
  toLocalYyyyMmDd,
} from '../utils/formatters';
import { InvoiceEditorModal } from './InvoiceEditorModal';

interface MySalesTabProps {
  tradeName: string;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  returns: ReturnRecord[];
  salesReps?: SalesRep[];
  onDataChanged: () => Promise<void>;
  isPreviewMode?: boolean;
  onPromptRealSetup?: (actionLabel?: string) => void;
}

type SalesViewFilter = 'all' | 'today' | 'week' | 'month' | 'year' | 'credit' | 'new_customers';

export const MySalesTab: React.FC<MySalesTabProps> = ({
  tradeName,
  categories,
  products,
  customers,
  invoices,
  payments,
  returns,
  salesReps = [],
  onDataChanged,
  isPreviewMode = false,
  onPromptRealSetup,
}) => {
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [activeFilter, setActiveFilter] = useState<SalesViewFilter>('all');
  const [selectedRepFilter, setSelectedRepFilter] = useState<string>('all');
  const detailsRef = useRef<HTMLDivElement | null>(null);

  const summary = useMemo(() => {
    const now = new Date();
    const todayPrefix = toLocalYyyyMmDd(now);

    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(now.getDate() - 7);
    const weekThreshold = sevenDaysAgo.toISOString();

    const monthPrefix = toLocalYyyyMm(now);
    const yearPrefix = toLocalYyyy(now);

    const todayInvoices = invoices.filter((inv) => toLocalYyyyMmDd(inv.createdAt) === todayPrefix);
    const weekInvoices = invoices.filter((inv) => inv.createdAt >= weekThreshold);
    const monthInvoices = invoices.filter((inv) => toLocalYyyyMm(inv.createdAt) === monthPrefix);
    const yearInvoices = invoices.filter((inv) => toLocalYyyy(inv.createdAt) === yearPrefix);
    const creditInvoices = invoices.filter((inv) => inv.remainingAmount > 0);

    const sumInvoices = (list: Invoice[]) =>
      Math.round(list.reduce((s, inv) => s + inv.totalAmount, 0) * 100) / 100;

    const totalSales = sumInvoices(invoices);
    const todaySales = sumInvoices(todayInvoices);
    const weekSales = sumInvoices(weekInvoices);
    const monthSales = sumInvoices(monthInvoices);
    const yearSales = sumInvoices(yearInvoices);

    const newCustomersMonthList = customers.filter((c) => toLocalYyyyMm(c.createdAt) === monthPrefix);
    const newCustomersWeekCount = customers.filter((c) => c.createdAt >= weekThreshold).length;

    const creditCustomers = customers
      .map((c) => ({
        customer: c,
        ...computeCustomerBalance(c.id, invoices, payments, returns),
      }))
      .filter((x) => x.remainingDebt > 0)
      .sort((a, b) => b.remainingDebt - a.remainingDebt);

    const unlinkedDebt = invoices
      .filter((i) => !i.customerId && i.remainingAmount > 0)
      .reduce((s, i) => s + i.remainingAmount, 0);

    const totalOutsideCredit =
      Math.round(
        (creditCustomers.reduce((s, x) => s + x.remainingDebt, 0) + unlinkedDebt) * 100
      ) / 100;

    const totalReturnsAmount =
      Math.round(returns.reduce((s, r) => s + r.refundAmount, 0) * 100) / 100;

    return {
      totalSales,
      todaySales,
      todayInvoices,
      weekSales,
      weekInvoices,
      monthSales,
      monthInvoices,
      yearSales,
      yearInvoices,
      yearLabel: yearPrefix,
      creditInvoices,
      creditCustomers,
      totalCustomers: customers.length,
      newCustomersWeekCount,
      newCustomersMonthList,
      totalOutsideCredit,
      totalReturnsAmount,
    };
  }, [invoices, payments, returns, customers]);

  const selectFilter = (filter: SalesViewFilter) => {
    setActiveFilter(filter);
    setTimeout(() => {
      detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const filteredInvoices = useMemo(() => {
    let base: Invoice[];
    switch (activeFilter) {
      case 'today':
        base = summary.todayInvoices;
        break;
      case 'week':
        base = summary.weekInvoices;
        break;
      case 'month':
        base = summary.monthInvoices;
        break;
      case 'year':
        base = summary.yearInvoices;
        break;
      case 'credit':
        base = summary.creditInvoices;
        break;
      case 'all':
      default:
        base = invoices;
        break;
    }
    if (selectedRepFilter !== 'all') {
      base = base.filter((inv) => (inv.repId || '') === selectedRepFilter);
    }
    return base;
  }, [activeFilter, invoices, summary, selectedRepFilter]);

  const repOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of salesReps) map.set(r.id, r.name);
    for (const inv of invoices) {
      if (inv.repId && inv.repName && !map.has(inv.repId)) {
        map.set(inv.repId, inv.repName);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [salesReps, invoices]);

  const filterTitleMap: Record<SalesViewFilter, string> = {
    all: `كل عمليات البيع (${invoices.length})`,
    today: `مبيعات اليوم (${summary.todayInvoices.length})`,
    week: `مبيعات الأسبوع (${summary.weekInvoices.length})`,
    month: `مبيعات الشهر (${summary.monthInvoices.length})`,
    year: `مبيعات السنة ${summary.yearLabel} (${summary.yearInvoices.length})`,
    credit: `فواتير المديونية المستحقة (${summary.creditInvoices.length})`,
    new_customers: `العملاء الجدد هذا الشهر (${summary.newCustomersMonthList.length})`,
  };

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* Interactive Summary Cards (Tap any card to inspect its operations) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => selectFilter('today')}
          className={`rounded-2xl p-3 sm:p-3.5 text-right transition ${
            activeFilter === 'today'
              ? 'bg-white text-[#0B1610] ring-2 ring-[#111827]/25 shadow-md'
              : 'emerald-key text-white'
          }`}
        >
          <span
            className={`text-[11px] font-bold ${
              activeFilter === 'today' ? 'text-[#2C553E]' : 'text-[#374151]'
            }`}
          >
            مبيعات اليوم
          </span>
          <p className="font-num text-base sm:text-xl font-extrabold mt-0.5">
            {formatMoney(summary.todaySales)} ج.م
          </p>
          <p
            className={`text-[10px] font-semibold mt-0.5 ${
              activeFilter === 'today' ? 'text-[#2C553E]' : 'text-[#1f2937]'
            }`}
          >
            <span className="font-num">{summary.todayInvoices.length}</span> عملية · اضغط للعرض
          </p>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => selectFilter('week')}
          className={`rounded-2xl p-3 sm:p-3.5 text-right transition ${
            activeFilter === 'week'
              ? 'bg-white text-[#0B1610] ring-2 ring-[#111827]/25 shadow-md'
              : 'glass-panel text-[#111827] hover:border-[#111827]/20'
          }`}
        >
          <span
            className={`text-[11px] font-semibold ${
              activeFilter === 'week' ? 'text-[#2C553E]' : 'text-[#4b5563]'
            }`}
          >
            مبيعات الأسبوع
          </span>
          <p
            className={`font-num text-base sm:text-xl font-extrabold mt-0.5 ${
              activeFilter === 'week' ? 'text-[#0B1610]' : 'text-[#15803d]'
            }`}
          >
            {formatMoney(summary.weekSales)} ج.م
          </p>
          <p
            className={`text-[10px] mt-0.5 ${
              activeFilter === 'week' ? 'text-neutral-600 font-bold' : 'text-[#4b5563]'
            }`}
          >
            <span className="font-num font-bold">{summary.weekInvoices.length}</span> عملية بيع
          </p>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => selectFilter('month')}
          className={`rounded-2xl p-3 sm:p-3.5 text-right transition ${
            activeFilter === 'month'
              ? 'bg-white text-[#0B1610] ring-2 ring-[#111827]/25 shadow-md'
              : 'glass-panel text-[#111827] hover:border-[#111827]/20'
          }`}
        >
          <span
            className={`text-[11px] font-semibold ${
              activeFilter === 'month' ? 'text-[#2C553E]' : 'text-[#4b5563]'
            }`}
          >
            مبيعات الشهر
          </span>
          <p
            className={`font-num text-base sm:text-xl font-extrabold mt-0.5 ${
              activeFilter === 'month' ? 'text-[#0B1610]' : 'text-[#15803d]'
            }`}
          >
            {formatMoney(summary.monthSales)} ج.م
          </p>
          <p
            className={`text-[10px] mt-0.5 ${
              activeFilter === 'month' ? 'text-neutral-600 font-bold' : 'text-[#4b5563]'
            }`}
          >
            <span className="font-num font-bold">{summary.monthInvoices.length}</span> عملية بيع
          </p>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => selectFilter('year')}
          className={`rounded-2xl p-3 sm:p-3.5 text-right transition ${
            activeFilter === 'year'
              ? 'bg-white text-[#0B1610] ring-2 ring-[#111827]/25 shadow-md'
              : 'glass-panel text-[#111827] hover:border-[#111827]/20'
          }`}
        >
          <span
            className={`text-[11px] font-semibold ${
              activeFilter === 'year' ? 'text-[#2C553E]' : 'text-[#4b5563]'
            }`}
          >
            مبيعات السنة ({summary.yearLabel})
          </span>
          <p
            className={`font-num text-base sm:text-xl font-extrabold mt-0.5 ${
              activeFilter === 'year' ? 'text-[#0B1610]' : 'text-[#15803d]'
            }`}
          >
            {formatMoney(summary.yearSales)} ج.م
          </p>
          <p
            className={`text-[10px] mt-0.5 ${
              activeFilter === 'year' ? 'text-neutral-600 font-bold' : 'text-[#4b5563]'
            }`}
          >
            <span className="font-num font-bold">{summary.yearInvoices.length}</span> عملية بيع
          </p>
        </motion.button>
      </section>

      {/* Secondary Interactive Overview: Debt, Total Sales & New Customers */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => selectFilter('credit')}
          className={`rounded-2xl p-3 sm:p-3.5 text-right transition ${
            activeFilter === 'credit'
              ? 'bg-white text-[#0B1610] ring-2 ring-[#111827]/25 shadow-md'
              : 'glass-panel border-rose-300 text-[#111827] hover:border-rose-300'
          }`}
        >
          <span
            className={`text-[11px] font-bold ${
              activeFilter === 'credit' ? 'text-rose-700' : 'text-rose-700'
            }`}
          >
            المديونية اللي بره
          </span>
          <p
            className={`font-num text-base sm:text-xl font-extrabold mt-0.5 ${
              activeFilter === 'credit' ? 'text-rose-600' : 'text-rose-700'
            }`}
          >
            {formatMoney(summary.totalOutsideCredit)} ج.م
          </p>
          <p
            className={`text-[10px] mt-0.5 ${
              activeFilter === 'credit' ? 'text-neutral-600 font-bold' : 'text-[#4b5563]'
            }`}
          >
            <span className="font-num font-bold">{summary.creditCustomers.length}</span> عملاء عليهم مديونية
          </p>
        </motion.button>

        <button
          type="button"
          onClick={() => selectFilter('all')}
          className={`rounded-2xl p-3 sm:p-3.5 text-right flex items-center justify-between gap-2 transition ${
            activeFilter === 'all'
              ? 'bg-white text-[#0B1610] ring-2 ring-[#111827]/25 shadow-md'
              : 'glass-panel text-[#111827] hover:border-[#111827]/20'
          }`}
        >
          <div className="min-w-0">
            <span
              className={`text-[11px] font-semibold ${
                activeFilter === 'all' ? 'text-neutral-600' : 'text-[#4b5563]'
              }`}
            >
              إجمالي المبيعات الكلي
            </span>
            <p className="font-num text-sm sm:text-lg font-extrabold mt-0.5 truncate">
              {formatMoney(summary.totalSales)} ج.م
            </p>
            <p
              className={`text-[10px] mt-0.5 ${
                activeFilter === 'all' ? 'text-neutral-600' : 'text-[#4b5563]'
              }`}
            >
              مرتجع:{' '}
              <span className="font-num font-bold text-rose-700">
                {formatMoney(summary.totalReturnsAmount)}
              </span>{' '}
              ج.م
            </p>
          </div>
          <ChevronLeft className="h-4 w-4 shrink-0 opacity-65" />
        </button>

        <button
          type="button"
          onClick={() => selectFilter('new_customers')}
          className={`rounded-2xl p-3 sm:p-3.5 text-right flex items-center justify-between gap-2 transition ${
            activeFilter === 'new_customers'
              ? 'bg-white text-[#0B1610] ring-2 ring-[#111827]/25 shadow-md'
              : 'glass-panel text-[#111827] hover:border-[#111827]/20'
          }`}
        >
          <div className="min-w-0">
            <span
              className={`text-[11px] font-semibold ${
                activeFilter === 'new_customers' ? 'text-neutral-600' : 'text-[#4b5563]'
              }`}
            >
              العملاء والجدد
            </span>
            <p className="font-num text-sm sm:text-lg font-extrabold mt-0.5">
              {summary.totalCustomers} عميل
            </p>
            <p
              className={`text-[10px] mt-0.5 truncate ${
                activeFilter === 'new_customers' ? 'text-neutral-600' : 'text-[#4b5563]'
              }`}
            >
              جدد الشهر: <span className="font-num font-bold">{summary.newCustomersMonthList.length}</span> · الأسبوع:{' '}
              <span className="font-num font-bold">{summary.newCustomersWeekCount}</span>
            </p>
          </div>
          <ChevronLeft className="h-4 w-4 shrink-0 opacity-65" />
        </button>
      </section>

      {/* Dynamic Details Panel */}
      <div ref={detailsRef} className="glass-panel rounded-2xl overflow-hidden">
        <div className="border-b border-[#111827]/10 bg-[#f9fafb]/75 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs sm:text-sm font-extrabold text-[#111827]">
            {filterTitleMap[activeFilter]}
          </h3>
          <div className="flex items-center gap-2">
            {activeFilter !== 'new_customers' && repOptions.length > 0 && (
              <select
                value={selectedRepFilter}
                onChange={(e) => setSelectedRepFilter(e.target.value)}
                className="min-h-[30px] rounded-lg border border-[#111827]/14 bg-white/88 px-2 text-[11px] font-bold text-[#111827]"
              >
                <option value="all">كل المبيعات والمناديب</option>
                {repOptions.map((r) => (
                  <option key={r.id} value={r.id}>
                    مندوب: {r.name}
                  </option>
                ))}
              </select>
            )}
            {activeFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                className="rounded-lg bg-[#111827]/[0.06] hover:bg-[#111827]/10 px-2.5 py-1 text-[11px] font-bold text-[#111827]"
              >
                عرض كل العمليات
              </button>
            )}
          </div>
        </div>

        {activeFilter === 'new_customers' ? (
          summary.newCustomersMonthList.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#4b5563] space-y-2">
              <Users className="h-6 w-6 mx-auto opacity-50" />
              <p>لم يُضف عملاء جدد خلال هذا الشهر بعد.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#111827]/10 max-h-[420px] overflow-y-auto">
              {summary.newCustomersMonthList.map((cust) => {
                const bal = computeCustomerBalance(cust.id, invoices, payments, returns);
                return (
                  <div key={cust.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-[#111827] truncate">
                        {cust.name}
                      </p>
                      <p className="text-[11px] text-[#4b5563]">
                        انضم: {formatDateAr(cust.createdAt.slice(0, 10))} ·{' '}
                        <span className="font-num">{bal.invoiceCount}</span> فواتير
                      </p>
                    </div>
                    <span
                      className={`font-num text-xs font-extrabold shrink-0 ${
                        bal.remainingDebt > 0 ? 'text-rose-700' : 'text-[#15803d]'
                      }`}
                    >
                      {formatMoney(bal.remainingDebt)} ج.م
                    </span>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <>
            {activeFilter === 'credit' && summary.creditCustomers.length > 0 && (
              <div className="border-b border-[#111827]/10 bg-[#f9fafb]/55 px-3.5 py-2.5 space-y-1.5">
                <p className="text-[11px] font-bold text-rose-700">العملاء اللي عليهم مديونية:</p>
                <div className="flex flex-wrap gap-1.5">
                  {summary.creditCustomers.map(({ customer, remainingDebt }) => (
                    <span
                      key={customer.id}
                      className="rounded-lg bg-[#f9fafb]/65 border border-[#111827]/10 px-2 py-1 text-[11px] font-semibold text-[#111827]"
                    >
                      {customer.name}:{' '}
                      <strong className="font-num text-rose-700">
                        {formatMoney(remainingDebt)} ج.م
                      </strong>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {filteredInvoices.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#4b5563]">
                لا توجد عمليات بيع مطابقة لهذه الفترة.
              </div>
            ) : (
              <div className="divide-y divide-[#111827]/10 max-h-[460px] overflow-y-auto">
                {filteredInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    onClick={() => setEditingInvoice(inv)}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:bg-[#111827]/[0.04] cursor-pointer transition"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-xs sm:text-sm font-bold text-[#111827] truncate">
                          #{inv.invoiceNumber} — {inv.customerName}
                        </p>
                        {inv.repName && (
                          <span className="rounded-md bg-[#111827]/[0.06] border border-[#111827]/14 px-1.5 py-0.5 text-[10px] font-bold text-[#374151]">
                            المندوب: {inv.repName}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#4b5563]">
                        {formatDateTimeAr(inv.createdAt)} · {inv.items.length} أصناف ·{' '}
                        <span
                          className={
                            inv.status === 'paid'
                              ? 'text-[#15803d] font-bold'
                              : inv.status === 'partial'
                                ? 'text-amber-800 font-bold'
                                : 'text-rose-700 font-bold'
                          }
                        >
                          {inv.status === 'paid'
                            ? 'خالص'
                            : inv.status === 'partial'
                              ? 'جزئي'
                              : 'مديونية'}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-left">
                        <span className="font-num text-xs sm:text-sm font-extrabold text-[#111827] block">
                          {formatMoney(inv.totalAmount)} ج.م
                        </span>
                        {inv.remainingAmount > 0 && (
                          <span className="font-num text-[10px] text-rose-700 block">
                            باقي {formatMoney(inv.remainingAmount)}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingInvoice(inv);
                        }}
                        className="glass-key min-h-[34px] inline-flex items-center gap-1 rounded-xl px-2.5 text-[11px] font-bold text-[#111827]"
                      >
                        <FileText className="h-3.5 w-3.5 text-[#374151]" />
                        <span>تفاصيل</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {editingInvoice && (
        <InvoiceEditorModal
          mode={isPreviewMode ? 'view' : 'edit'}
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
          isPreviewMode={isPreviewMode}
          onPromptRealSetup={onPromptRealSetup}
          onSave={async (updated, prev) => {
            if (isPreviewMode) {
              setEditingInvoice(null);
              onPromptRealSetup?.('تعديل وحفظ الفاتورة');
              return;
            }
            await saveInvoiceWithStock(updated, prev);
            await onDataChanged();
            setEditingInvoice(null);
          }}
          onDelete={async (inv) => {
            if (isPreviewMode) {
              setEditingInvoice(null);
              onPromptRealSetup?.('حذف الفاتورة');
              return;
            }
            await deleteInvoiceWithStock(inv);
            await onDataChanged();
            setEditingInvoice(null);
          }}
          onClose={() => setEditingInvoice(null)}
        />
      )}
    </div>
  );
};
