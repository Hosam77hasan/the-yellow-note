import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowDownLeft,
  Banknote,
  Calendar,
  ChevronLeft,
  FileText,
  Phone,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Share2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  Category,
  Customer,
  Invoice,
  Payment,
  Product,
  ReturnRecord,
} from '../types/ledger';
import { UNIT_SHORT_LABELS } from '../types/ledger';
import {
  addPaymentRecord,
  computeCustomerBalance,
  deleteInvoiceWithStock,
  saveInvoiceWithStock,
} from '../db/ledgerDb';
import {
  formatDateAr,
  formatDateTimeAr,
  formatMoney,
  formatWeightAr,
  toLocalYyyyMmDd,
} from '../utils/formatters';
import { InvoiceEditorModal } from './InvoiceEditorModal';
import { ShareSheetModal } from './ShareSheetModal';

interface DebtTabProps {
  tradeName: string;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  returns: ReturnRecord[];
  onStartInvoiceForCustomer: (customerId: string) => void;
  onDataChanged: () => Promise<void>;
  isPreviewMode?: boolean;
  onPromptRealSetup?: (actionLabel?: string) => void;
}

type TimelineEvent =
  | { kind: 'invoice'; dateMs: number; invoice: Invoice }
  | { kind: 'payment'; dateMs: number; payment: Payment }
  | { kind: 'return'; dateMs: number; ret: ReturnRecord };

export const DebtTab: React.FC<DebtTabProps> = ({
  tradeName,
  categories,
  products,
  customers,
  invoices,
  payments,
  returns,
  onStartInvoiceForCustomer,
  onDataChanged,
  isPreviewMode = false,
  onPromptRealSetup,
}) => {
  const [filterMode, setFilterMode] = useState<'debtors' | 'all'>('debtors');
  const [search, setSearch] = useState('');
  const [activeCustomerId, setActiveCustomerId] = useState<string | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [shareTarget, setShareTarget] = useState<
    React.ComponentProps<typeof ShareSheetModal>['target'] | null
  >(null);

  // Payment entry form inside full debt statement
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(() => toLocalYyyyMmDd());
  const [payNote, setPayNote] = useState('');
  const [paySaving, setPaySaving] = useState(false);

  const enrichedDebtors = useMemo(() => {
    return customers.map((c) => {
      const stats = computeCustomerBalance(c.id, invoices, payments, returns);
      const custInvoices = invoices.filter((i) => i.customerId === c.id);
      const totalDiscounts = Math.round(
        custInvoices.reduce((s, inv) => s + (inv.totalDiscount || 0), 0) * 100
      ) / 100;
      return {
        customer: c,
        ...stats,
        totalDiscounts,
      };
    });
  }, [customers, invoices, payments, returns]);

  // Any unlinked credit invoices (without saved customerId) that still have remaining balance
  const unlinkedCreditInvoices = useMemo(
    () => invoices.filter((i) => !i.customerId && i.remainingAmount > 0),
    [invoices]
  );

  const summary = useMemo(() => {
    const customersDebt = enrichedDebtors.reduce((s, e) => s + e.remainingDebt, 0);
    const unlinkedDebt = unlinkedCreditInvoices.reduce((s, i) => s + i.remainingAmount, 0);
    const totalDebt = Math.round((customersDebt + unlinkedDebt) * 100) / 100;
    const debtorsCount = enrichedDebtors.filter((e) => e.remainingDebt > 0).length;
    const totalDiscounts = Math.round(
      enrichedDebtors.reduce((s, e) => s + e.totalDiscounts, 0) * 100
    ) / 100;
    return {
      totalDebt,
      debtorsCount,
      totalDiscounts,
    };
  }, [enrichedDebtors, unlinkedCreditInvoices]);

  const visibleList = useMemo(() => {
    const q = search.trim();
    let list = enrichedDebtors;
    if (filterMode === 'debtors') {
      list = list.filter((e) => e.remainingDebt > 0);
    }
    list = [...list].sort((a, b) => b.remainingDebt - a.remainingDebt);
    if (q) {
      list = list.filter(
        (e) => e.customer.name.includes(q) || e.customer.phone.includes(q)
      );
    }
    return list;
  }, [enrichedDebtors, filterMode, search]);

  const activeLedger = useMemo(() => {
    if (!activeCustomerId) return null;
    const entry = enrichedDebtors.find((e) => e.customer.id === activeCustomerId);
    if (!entry) return null;

    const custInvoices = invoices.filter((i) => i.customerId === activeCustomerId);
    const custPayments = payments.filter((p) => p.customerId === activeCustomerId);
    const custReturns = returns.filter((r) => r.customerId === activeCustomerId);

    const timeline: TimelineEvent[] = [
      ...custInvoices.map((invoice) => ({
        kind: 'invoice' as const,
        dateMs: new Date(invoice.createdAt).getTime(),
        invoice,
      })),
      ...custPayments.map((payment) => ({
        kind: 'payment' as const,
        dateMs: new Date(payment.createdAt || payment.date).getTime(),
        payment,
      })),
      ...custReturns.map((ret) => ({
        kind: 'return' as const,
        dateMs: new Date(ret.createdAt).getTime(),
        ret,
      })),
    ].sort((a, b) => b.dateMs - a.dateMs);

    return {
      ...entry,
      invoices: custInvoices,
      payments: custPayments,
      returns: custReturns,
      timeline,
    };
  }, [activeCustomerId, enrichedDebtors, invoices, payments, returns]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreviewMode) {
      onPromptRealSetup?.('تسجيل دفعة سداد');
      return;
    }
    if (!activeLedger) return;
    const amount = Number(payAmount);
    if (!amount || amount <= 0) return;
    setPaySaving(true);
    try {
      const payment: Payment = {
        id: `pay-${Date.now()}`,
        customerId: activeLedger.customer.id,
        customerName: activeLedger.customer.name,
        amount: Math.round(amount * 100) / 100,
        date: payDate || toLocalYyyyMmDd(),
        note: payNote.trim() || 'دفعة من المديونية',
        createdAt: new Date().toISOString(),
      };
      await addPaymentRecord(payment);
      await onDataChanged();
      setPayAmount('');
      setPayNote('');
    } finally {
      setPaySaving(false);
    }
  };

  const guardPreviewInput = (
    e: React.FocusEvent<HTMLInputElement> | React.MouseEvent<HTMLInputElement>,
    label: string
  ) => {
    if (!isPreviewMode) return;
    e.currentTarget.blur();
    onPromptRealSetup?.(label);
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Top Hero Debt Summary + Filter Card */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
        <div className="md:col-span-7 emerald-key rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#374151]">
              إجمالي المديونية (الفلوس اللي بره عند العملاء)
            </p>
            <p className="font-num text-xl sm:text-2xl font-extrabold text-[#111827] mt-0.5">
              {formatMoney(summary.totalDebt)} ج.م
            </p>
            <p className="text-[11px] font-semibold text-[#1f2937] mt-0.5">
              <span className="font-num font-bold">{summary.debtorsCount}</span> عملاء عليهم مديونية
              {' · '}
              خصومات ممنوحة:{' '}
              <span className="font-num font-bold">{formatMoney(summary.totalDiscounts)}</span> ج.م
            </p>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#f9fafb]/60 border border-[#111827]/14 text-rose-700">
            <Wallet className="h-5 w-5" />
          </div>
        </div>

        <div className="md:col-span-5 glass-panel rounded-2xl p-3 flex flex-col justify-between gap-2.5">
          <div className="flex items-center gap-1.5 rounded-xl bg-[#f3f4f6]/70 p-1 border border-[#111827]/10">
            <button
              type="button"
              onClick={() => setFilterMode('debtors')}
              className={`flex-1 min-h-[34px] rounded-lg text-[11px] font-extrabold transition ${
                filterMode === 'debtors'
                  ? 'bg-white text-[#0B1610]'
                  : 'text-[#374151] hover:bg-[#111827]/[0.04]'
              }`}
            >
              عليهم مديونية ({summary.debtorsCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`flex-1 min-h-[34px] rounded-lg text-[11px] font-extrabold transition ${
                filterMode === 'all'
                  ? 'bg-white text-[#0B1610]'
                  : 'text-[#374151] hover:bg-[#111827]/[0.04]'
              }`}
            >
              كل العملاء ({customers.length})
            </button>
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 absolute right-3 top-3 text-[#4b5563]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث باسم العميل أو المحل..."
              className="w-full min-h-[38px] rounded-xl border border-[#111827]/14 bg-[#f3f4f6]/70 pr-8 pl-3 text-xs font-semibold text-[#111827] placeholder:text-[#6b7280] outline-none focus:border-[#1faa53]"
            />
          </div>
        </div>
      </div>

      {/* Unlinked Cash/Walk-in Credit Invoices (if any exist with remainingAmount > 0) */}
      {unlinkedCreditInvoices.length > 0 && (
        <div className="glass-panel rounded-2xl p-3.5 space-y-2 border border-rose-300">
          <h3 className="text-xs sm:text-sm font-extrabold text-rose-700">
            فواتير مديونية غير مرتبطة بحساب عميل مسجل ({unlinkedCreditInvoices.length})
          </h3>
          <div className="divide-y divide-[#111827]/10">
            {unlinkedCreditInvoices.map((inv) => (
              <div
                key={inv.id}
                onClick={() => setEditingInvoice(inv)}
                className="py-2 flex items-center justify-between gap-2 cursor-pointer hover:bg-[#111827]/[0.04] rounded-xl px-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[#111827] truncate">
                    #{inv.invoiceNumber} — {inv.customerName}
                  </p>
                  <p className="text-[11px] text-[#4b5563]">
                    {formatDateTimeAr(inv.createdAt)} · الإجمالي{' '}
                    <span className="font-num">{formatMoney(inv.totalAmount)}</span> ج.م · دفع{' '}
                    <span className="font-num text-[#15803d]">{formatMoney(inv.paidAmount)}</span>
                    {inv.repName ? ` · المندوب: ${inv.repName}` : ''}
                  </p>
                </div>
                <span className="font-num text-xs font-extrabold text-rose-700 shrink-0">
                  باقي {formatMoney(inv.remainingAmount)} ج.م
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Debtors Cards */}
      {visibleList.length === 0 ? (
        <div className="glass-panel rounded-2xl p-7 text-center text-xs text-[#4b5563]">
          {filterMode === 'debtors'
            ? 'لا توجد مديونيات مستحقة على أي عميل حالياً.'
            : 'لا يوجد عملاء مطابقون للبحث.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3">
          {visibleList.map(
            (
              {
                customer,
                totalPurchases,
                totalPaid,
                totalReturns,
                totalDiscounts,
                remainingDebt,
                invoiceCount,
              },
              idx
            ) => (
              <motion.div
                key={customer.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.02, 0.2) }}
                className={`glass-panel rounded-2xl p-3.5 flex flex-col justify-between gap-2.5 transition ${
                  remainingDebt > 0 ? 'border-rose-300 hover:border-rose-300' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-[#111827] truncate">
                      {customer.name}
                    </h3>
                    <p className="text-[11px] text-[#4b5563] mt-0.5 flex items-center gap-2 flex-wrap">
                      {customer.phone && (
                        <span className="inline-flex items-center gap-1 font-num">
                          <Phone className="h-3 w-3 text-[#15803d]" />
                          {customer.phone}
                        </span>
                      )}
                      {customer.address && <span>· {customer.address}</span>}
                    </p>
                  </div>
                  <div className="text-left shrink-0">
                    <span className="block text-[10px] font-semibold text-[#4b5563]">
                      المديونية المتبقية
                    </span>
                    <span
                      className={`font-num text-sm sm:text-base font-extrabold ${
                        remainingDebt > 0 ? 'text-rose-700' : 'text-[#15803d]'
                      }`}
                    >
                      {formatMoney(remainingDebt)} ج.م
                    </span>
                  </div>
                </div>

                {/* Compact Breakdown Line */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl bg-[#f9fafb]/60 border border-[#111827]/10 p-2 text-[10px] text-[#4b5563]">
                  <div>
                    <span className="block">المشتريات</span>
                    <strong className="font-num text-xs text-[#111827]">
                      {formatMoney(totalPurchases)}
                    </strong>
                  </div>
                  <div>
                    <span className="block">الخصومات</span>
                    <strong className="font-num text-xs text-amber-800">
                      {formatMoney(totalDiscounts)}
                    </strong>
                  </div>
                  <div>
                    <span className="block">تم دفع</span>
                    <strong className="font-num text-xs text-[#15803d]">
                      {formatMoney(totalPaid)}
                    </strong>
                  </div>
                  <div>
                    <span className="block">الفواتير / مرتجع</span>
                    <strong className="font-num text-xs text-[#111827]">
                      {invoiceCount} · {formatMoney(totalReturns)}
                    </strong>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveCustomerId(customer.id)}
                    className="glass-key flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold text-[#111827]"
                  >
                    <span>كشف المديونية الكامل والسداد</span>
                    <ChevronLeft className="h-3.5 w-3.5 text-[#374151]" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      isPreviewMode
                        ? onPromptRealSetup?.('إنشاء عملية بيع للعميل')
                        : onStartInvoiceForCustomer(customer.id)
                    }
                    className="white-key min-h-[38px] inline-flex items-center justify-center gap-1 rounded-xl px-3 text-xs font-extrabold whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>بيع</span>
                  </button>
                </div>
              </motion.div>
            )
          )}
        </div>
      )}

      {/* Full Chronological Debt Statement Modal */}
      {activeLedger && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setActiveCustomerId(null)}
        >
          <div
            className="glass-panel flex max-h-[92dvh] w-full sm:max-w-2xl flex-col rounded-t-3xl sm:rounded-3xl text-[#111827] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="shrink-0 flex items-center justify-between border-b border-[#111827]/10 bg-[#121E17] px-4 py-3 rounded-t-3xl">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-[#111827] truncate">
                  كشف مديونية: {activeLedger.customer.name}
                </h3>
                <p className="text-[11px] text-[#4b5563]">
                  سجل شامل بالتاريخ لكل الفواتير والخصومات والمدفوعات والمرتجعات
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setShareTarget({
                      type: 'statement',
                      customer: activeLedger.customer,
                      invoices: activeLedger.invoices,
                      payments: activeLedger.payments,
                      returns: activeLedger.returns,
                      remainingDebt: activeLedger.remainingDebt,
                    })
                  }
                  className="emerald-key min-h-[34px] inline-flex items-center gap-1 rounded-xl px-2.5 text-[11px] font-extrabold"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>مشاركة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCustomerId(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-[#111827]/[0.06] shrink-0"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] space-y-4">
              {/* Complete Account Totals */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div className="rounded-xl border border-[#111827]/10 bg-[#f9fafb]/60 p-2.5">
                  <span className="text-[10px] font-semibold text-[#4b5563]">المشتريات</span>
                  <p className="font-num text-xs sm:text-sm font-extrabold mt-0.5">
                    {formatMoney(activeLedger.totalPurchases)} ج.م
                  </p>
                </div>
                <div className="rounded-xl border border-[#111827]/10 bg-[#f9fafb]/60 p-2.5">
                  <span className="text-[10px] font-semibold text-[#4b5563]">الخصومات</span>
                  <p className="font-num text-xs sm:text-sm font-extrabold text-amber-800 mt-0.5">
                    {formatMoney(activeLedger.totalDiscounts)} ج.م
                  </p>
                </div>
                <div className="rounded-xl border border-[#111827]/10 bg-[#f9fafb]/60 p-2.5">
                  <span className="text-[10px] font-semibold text-[#4b5563]">تم دفع</span>
                  <p className="font-num text-xs sm:text-sm font-extrabold text-[#15803d] mt-0.5">
                    {formatMoney(activeLedger.totalPaid)} ج.م
                  </p>
                </div>
                <div className="rounded-xl border border-[#111827]/10 bg-[#f9fafb]/60 p-2.5">
                  <span className="text-[10px] font-semibold text-[#4b5563]">المرتجعات</span>
                  <p className="font-num text-xs sm:text-sm font-extrabold text-[#111827] mt-0.5">
                    {formatMoney(activeLedger.totalReturns)} ج.م
                  </p>
                </div>
                <div className="col-span-2 sm:col-span-1 rounded-xl border border-rose-300 bg-rose-950/35 p-2.5">
                  <span className="text-[10px] font-bold text-rose-800">المتبقي عليه</span>
                  <p className="font-num text-sm sm:text-base font-extrabold text-rose-700 mt-0.5">
                    {formatMoney(activeLedger.remainingDebt)} ج.م
                  </p>
                </div>
              </div>

              {/* Record Payment Form */}
              <form
                onSubmit={handleRecordPayment}
                className="rounded-2xl border border-[#111827]/14 bg-[#f9fafb]/60 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs sm:text-sm font-extrabold flex items-center gap-1.5 text-[#111827]">
                    <Banknote className="h-4 w-4 text-[#15803d]" />
                    <span>تسجيل دفعة سداد من المديونية</span>
                  </h4>
                  {activeLedger.remainingDebt > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        isPreviewMode
                          ? onPromptRealSetup?.('تسجيل دفعة سداد')
                          : setPayAmount(String(activeLedger.remainingDebt))
                      }
                      className="text-[11px] font-bold underline text-[#374151]"
                    >
                      سداد الكل ({formatMoney(activeLedger.remainingDebt)} ج.م)
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-[#4b5563] mb-1">
                      المبلغ المدفوع (ج.م)
                    </label>
                    <input
                      required
                      type="number"
                      min="1"
                      step="0.5"
                      readOnly={isPreviewMode}
                      value={payAmount}
                      onFocus={(e) => guardPreviewInput(e, 'تسجيل دفعة سداد')}
                      onClick={(e) => guardPreviewInput(e, 'تسجيل دفعة سداد')}
                      onChange={(e) => {
                        if (isPreviewMode) return;
                        setPayAmount(e.target.value);
                      }}
                      placeholder="المبلغ"
                      className="w-full min-h-[38px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 font-num text-xs font-extrabold text-[#111827]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-[#4b5563] mb-1">
                      التاريخ
                    </label>
                    <input
                      type="date"
                      readOnly={isPreviewMode}
                      value={payDate}
                      onFocus={(e) => guardPreviewInput(e, 'تسجيل دفعة سداد')}
                      onClick={(e) => guardPreviewInput(e, 'تسجيل دفعة سداد')}
                      onChange={(e) => {
                        if (isPreviewMode) return;
                        setPayDate(e.target.value);
                      }}
                      className="w-full min-h-[38px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 font-num text-xs font-bold text-[#111827]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-[#4b5563] mb-1">
                      ملاحظة
                    </label>
                    <input
                      type="text"
                      readOnly={isPreviewMode}
                      value={payNote}
                      onFocus={(e) => guardPreviewInput(e, 'تسجيل دفعة سداد')}
                      onClick={(e) => guardPreviewInput(e, 'تسجيل دفعة سداد')}
                      onChange={(e) => {
                        if (isPreviewMode) return;
                        setPayNote(e.target.value);
                      }}
                      placeholder="تحصيل نقدي..."
                      className="w-full min-h-[38px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 text-xs text-[#111827]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={paySaving}
                  className="white-key w-full min-h-[40px] rounded-xl text-xs font-extrabold"
                >
                  {paySaving ? 'جاري التسجيل...' : 'حفظ الدفعة وتحديث المديونية'}
                </button>
              </form>

              {/* Unified Full Timeline (Invoices + Payments + Returns by date) */}
              <div className="space-y-2.5">
                <h4 className="text-xs sm:text-sm font-extrabold text-[#111827]">
                  كشف الحركات الكامل بالتاريخ ({activeLedger.timeline.length})
                </h4>

                {activeLedger.timeline.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#111827]/14 p-5 text-center text-xs text-[#4b5563]">
                    لا توجد حركات مسجلة لهذا العميل حتى الآن.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {activeLedger.timeline.map((ev) => {
                      if (ev.kind === 'invoice') {
                        const inv = ev.invoice;
                        return (
                          <div
                            key={`inv-${inv.id}`}
                            className="rounded-2xl border border-[#111827]/10 bg-[#f9fafb]/60 p-3 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2 border-b border-[#111827]/10 pb-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-extrabold text-[#111827]">
                                    <Receipt className="h-3.5 w-3.5 text-[#15803d]" />
                                    فاتورة #{inv.invoiceNumber}
                                  </span>
                                  <span
                                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                                      inv.status === 'paid'
                                        ? 'bg-[#1faa53]/14 text-white'
                                        : inv.status === 'partial'
                                          ? 'bg-amber-500/20 text-amber-800'
                                          : 'bg-rose-500/20 text-rose-700'
                                    }`}
                                  >
                                    {inv.status === 'paid'
                                      ? 'خالص'
                                      : inv.status === 'partial'
                                        ? 'دفع جزئي'
                                        : 'مديونية'}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#4b5563] flex items-center gap-1.5 flex-wrap mt-0.5">
                                  <Calendar className="h-3 w-3 text-[#15803d]" />
                                  <span>{formatDateTimeAr(inv.createdAt)}</span>
                                  {inv.repName && (
                                    <span className="rounded bg-[#111827]/[0.06] px-1.5 py-0.5 text-[10px] font-bold text-[#374151]">
                                      المندوب: {inv.repName}
                                    </span>
                                  )}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShareTarget({
                                      type: 'invoice',
                                      invoice: inv,
                                      previousBalance: activeLedger.remainingDebt,
                                      customerPhone: activeLedger.customer.phone,
                                    })
                                  }
                                  className="glass-key min-h-[30px] inline-flex items-center gap-1 rounded-lg px-2 text-[10px] font-bold text-[#15803d]"
                                  title="مشاركة الفاتورة"
                                >
                                  <Share2 className="h-3 w-3" />
                                  <span>مشاركة</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingInvoice(inv)}
                                  className="glass-key min-h-[30px] inline-flex items-center gap-1 rounded-lg px-2.5 text-[10px] font-bold text-[#111827]"
                                >
                                  <FileText className="h-3 w-3" />
                                  <span>تفاصيل</span>
                                </button>
                              </div>
                            </div>

                            {/* Items summary */}
                            <div className="space-y-1 text-[11px]">
                              {inv.items.map((it) => (
                                <div
                                  key={it.id}
                                  className="flex items-center justify-between gap-2 text-[#374151]"
                                >
                                  <span className="truncate">
                                    • {it.productName} (
                                    {it.unit === 'weight'
                                      ? formatWeightAr(it.qty)
                                      : `${it.qty} ${UNIT_SHORT_LABELS[it.unit]}`}{' '}
                                    × {formatMoney(it.finalPrice)})
                                  </span>
                                  <span className="font-num font-bold text-[#111827] shrink-0">
                                    {formatMoney(it.lineTotal)} ج.م
                                  </span>
                                </div>
                              ))}
                            </div>

                            {/* Invoice Totals Breakdown */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-2 border-t border-[#111827]/10 text-[11px]">
                              <div>
                                <span className="text-[#4b5563]">الصافي: </span>
                                <strong className="font-num text-[#111827]">
                                  {formatMoney(inv.totalAmount)}
                                </strong>
                              </div>
                              <div>
                                <span className="text-[#4b5563]">الخصم: </span>
                                <strong className="font-num text-amber-800">
                                  {formatMoney(inv.totalDiscount || 0)}
                                </strong>
                              </div>
                              <div>
                                <span className="text-[#4b5563]">تم دفع: </span>
                                <strong className="font-num text-[#15803d]">
                                  {formatMoney(inv.paidAmount)}
                                </strong>
                              </div>
                              <div>
                                <span className="text-[#4b5563]">المتبقي: </span>
                                <strong
                                  className={`font-num ${
                                    inv.remainingAmount > 0 ? 'text-rose-700' : 'text-[#15803d]'
                                  }`}
                                >
                                  {formatMoney(inv.remainingAmount)}
                                </strong>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      if (ev.kind === 'payment') {
                        const pay = ev.payment;
                        return (
                          <div
                            key={`pay-${pay.id}`}
                            className="rounded-2xl border border-[#1faa53]/35 bg-[#1B422E]/25 p-3 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#1faa53]/15 text-white">
                                <ArrowDownLeft className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-extrabold text-[#111827]">
                                  دفعة سداد نقدي
                                </p>
                                <p className="text-[11px] text-[#374151] truncate">
                                  {formatDateAr(pay.date)} · {pay.note}
                                </p>
                              </div>
                            </div>
                            <span className="font-num text-sm font-extrabold text-[#15803d] shrink-0">
                              -{formatMoney(pay.amount)} ج.م
                            </span>
                          </div>
                        );
                      }

                      const ret = ev.ret;
                      return (
                        <div
                          key={`ret-${ret.id}`}
                          className="rounded-2xl border border-amber-300 bg-amber-50 p-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-800">
                              <RotateCcw className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-extrabold text-amber-800 truncate">
                                مرتجع: {ret.productName}
                              </p>
                              <p className="text-[11px] text-[#4b5563] truncate">
                                {formatDateTimeAr(ret.createdAt)} · الكمية:{' '}
                                {ret.unit === 'weight'
                                  ? formatWeightAr(ret.qty)
                                  : `${ret.qty} ${UNIT_SHORT_LABELS[ret.unit]}`}
                                {ret.reason ? ` · ${ret.reason}` : ''}
                              </p>
                            </div>
                          </div>
                          <span className="font-num text-sm font-extrabold text-amber-800 shrink-0">
                            -{formatMoney(ret.refundAmount)} ج.م
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Invoice Details / Edit / Delete Modal */}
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

      {shareTarget && (
        <ShareSheetModal
          tradeName={tradeName}
          target={shareTarget}
          onClose={() => setShareTarget(null)}
        />
      )}
    </div>
  );
};
