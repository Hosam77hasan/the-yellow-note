import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Banknote,
  Calendar,
  ChevronLeft,
  FileText,
  Phone,
  Plus,
  Receipt,
  Search,
  Share2,
  Trash2,
  UserPlus,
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
  deleteCustomer,
  deleteInvoiceWithStock,
  saveCustomer,
  saveInvoiceWithStock,
} from '../db/ledgerDb';
import {
  formatDateAr,
  formatDateTimeAr,
  formatMoney,
  formatWeightAr,
  toLocalYyyy,
  toLocalYyyyMm,
  toLocalYyyyMmDd,
} from '../utils/formatters';
import { InvoiceEditorModal } from './InvoiceEditorModal';
import { ShareSheetModal } from './ShareSheetModal';

interface CustomersTabProps {
  tradeName: string;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  returns: ReturnRecord[];
  openAddTrigger?: number;
  onStartInvoiceForCustomer: (customerId: string) => void;
  onDataChanged: () => Promise<void>;
  isPreviewMode?: boolean;
  onPromptRealSetup?: (actionLabel?: string) => void;
}

export const CustomersTab: React.FC<CustomersTabProps> = ({
  tradeName,
  categories,
  products,
  customers,
  invoices,
  payments,
  returns,
  openAddTrigger = 0,
  onStartInvoiceForCustomer,
  onDataChanged,
  isPreviewMode = false,
  onPromptRealSetup,
}) => {
  const [subView, setSubView] = useState<'all' | 'credit'>('all');
  const [search, setSearch] = useState('');
  const [activeCustomerId, setActiveCustomerId] = useState<string | null>(null);
  const [modalTab, setModalTab] = useState<'orders' | 'payments'>('orders');
  const [orderDateFilter, setOrderDateFilter] = useState<
    'all' | 'today' | 'yesterday' | 'two_days_ago' | 'week' | 'month' | 'year' | 'custom'
  >('all');
  const [customOrderDate, setCustomOrderDate] = useState(() => toLocalYyyyMmDd());
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [deletingInvoice, setDeletingInvoice] = useState<Invoice | null>(null);
  const [deletingInvBusy, setDeletingInvBusy] = useState(false);
  const [shareTarget, setShareTarget] = useState<
    | { type: 'invoice'; invoice: Invoice; previousBalance: number; customerPhone?: string }
    | {
        type: 'statement';
        customer: Customer;
        invoices: Invoice[];
        payments: Payment[];
        returns: ReturnRecord[];
        remainingDebt: number;
      }
    | null
  >(null);

  // Add customer modal
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custNotes, setCustNotes] = useState('');

  // Delete customer confirmation modal
  const [deletingCustomer, setDeletingCustomer] = useState<Customer | null>(null);
  const [deletingCustBusy, setDeletingCustBusy] = useState(false);

  // Payment entry form inside statement
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(() => toLocalYyyyMmDd());
  const [payNote, setPayNote] = useState('');
  const [paySaving, setPaySaving] = useState(false);

  useEffect(() => {
    if (openAddTrigger > 0) {
      setShowAddCustomer(true);
    }
  }, [openAddTrigger]);

  const enrichedCustomers = useMemo(() => {
    return customers.map((c) => {
      const stats = computeCustomerBalance(c.id, invoices, payments, returns);
      return { customer: c, ...stats };
    });
  }, [customers, invoices, payments, returns]);

  const totalOutsideCredit = useMemo(() => {
    return (
      Math.round(
        enrichedCustomers.reduce((sum, item) => sum + item.remainingDebt, 0) * 100
      ) / 100
    );
  }, [enrichedCustomers]);

  const debtorsCount = useMemo(
    () => enrichedCustomers.filter((c) => c.remainingDebt > 0).length,
    [enrichedCustomers]
  );

  const visibleCustomers = useMemo(() => {
    const q = search.trim();
    let list = enrichedCustomers;
    if (subView === 'credit') {
      list = list
        .filter((c) => c.remainingDebt > 0)
        .sort((a, b) => b.remainingDebt - a.remainingDebt);
    }
    if (q) {
      list = list.filter(
        (c) => c.customer.name.includes(q) || c.customer.phone.includes(q)
      );
    }
    return list;
  }, [enrichedCustomers, subView, search]);

  const activeCustomerData = useMemo(() => {
    if (!activeCustomerId) return null;
    const found = enrichedCustomers.find((e) => e.customer.id === activeCustomerId);
    if (!found) return null;
    const custInvoices = invoices
      .filter((i) => i.customerId === activeCustomerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const custPayments = payments
      .filter((p) => p.customerId === activeCustomerId)
      .sort((a, b) => (b.createdAt || b.date).localeCompare(a.createdAt || a.date));
    const custReturns = returns.filter((r) => r.customerId === activeCustomerId);
    return {
      ...found,
      invoices: custInvoices,
      payments: custPayments,
      returns: custReturns,
    };
  }, [activeCustomerId, enrichedCustomers, invoices, payments, returns]);

  const filteredCustomerInvoices = useMemo(() => {
    if (!activeCustomerData) return [];
    const list = activeCustomerData.invoices;
    if (orderDateFilter === 'all') return list;

    const now = new Date();
    const dayStr = (daysBack: number) => {
      const d = new Date(now);
      d.setDate(now.getDate() - daysBack);
      return toLocalYyyyMmDd(d);
    };
    const weekAgo = new Date(now);
    weekAgo.setDate(now.getDate() - 7);
    const weekIso = weekAgo.toISOString();
    const monthPrefix = toLocalYyyyMm(now);
    const yearPrefix = toLocalYyyy(now);

    return list.filter((inv) => {
      const invLocalDay = toLocalYyyyMmDd(inv.createdAt);
      if (orderDateFilter === 'today') return invLocalDay === dayStr(0);
      if (orderDateFilter === 'yesterday') return invLocalDay === dayStr(1);
      if (orderDateFilter === 'two_days_ago') return invLocalDay === dayStr(2);
      if (orderDateFilter === 'week') return inv.createdAt >= weekIso;
      if (orderDateFilter === 'month') return toLocalYyyyMm(inv.createdAt) === monthPrefix;
      if (orderDateFilter === 'year') return toLocalYyyy(inv.createdAt) === yearPrefix;
      if (orderDateFilter === 'custom') return invLocalDay === customOrderDate;
      return true;
    });
  }, [activeCustomerData, orderDateFilter, customOrderDate]);

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custName.trim()) return;
    const newCust: Customer = {
      id: `cust-${Date.now()}`,
      name: custName.trim(),
      phone: custPhone.trim(),
      address: custAddress.trim(),
      notes: custNotes.trim(),
      createdAt: new Date().toISOString(),
    };
    await saveCustomer(newCust);
    await onDataChanged();
    setCustName('');
    setCustPhone('');
    setCustAddress('');
    setCustNotes('');
    setShowAddCustomer(false);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreviewMode) {
      onPromptRealSetup?.('تسجيل دفعة سداد');
      return;
    }
    if (!activeCustomerData) return;
    const amount = Number(payAmount);
    if (!amount || amount <= 0) return;
    setPaySaving(true);
    try {
      const payment: Payment = {
        id: `pay-${Date.now()}`,
        customerId: activeCustomerData.customer.id,
        customerName: activeCustomerData.customer.name,
        amount: Math.round(amount * 100) / 100,
        date: payDate || toLocalYyyyMmDd(),
        note: payNote.trim() || 'دفعة من الحساب',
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

  const requestDeleteCustomer = (cust: Customer) => {
    if (isPreviewMode) {
      onPromptRealSetup?.('حذف عميل');
      return;
    }
    setDeletingCustomer(cust);
  };

  const handleConfirmDeleteCustomer = async () => {
    if (!deletingCustomer || isPreviewMode) return;
    setDeletingCustBusy(true);
    try {
      const targetId = deletingCustomer.id;
      await deleteCustomer(targetId);
      if (activeCustomerId === targetId) {
        setActiveCustomerId(null);
      }
      setDeletingCustomer(null);
      await onDataChanged();
    } finally {
      setDeletingCustBusy(false);
    }
  };

  const requestDeleteInvoice = (inv: Invoice) => {
    if (isPreviewMode) {
      onPromptRealSetup?.('إلغاء وحذف الفاتورة');
      return;
    }
    setDeletingInvoice(inv);
  };

  const handleConfirmDeleteInvoice = async () => {
    if (!deletingInvoice || isPreviewMode) return;
    setDeletingInvBusy(true);
    try {
      await deleteInvoiceWithStock(deletingInvoice);
      setDeletingInvoice(null);
      await onDataChanged();
    } finally {
      setDeletingInvBusy(false);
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
      {/* Top KPI (Calm Olive) + Filter Card */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
        <div className="md:col-span-7 emerald-key rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold text-[#374151]">
              إجمالي عملائي المسجلين
            </p>
            <p className="font-num text-lg sm:text-2xl font-extrabold text-[#111827] mt-0.5">
              {customers.length} عميل
            </p>
            <p className="text-[11px] font-semibold text-[#1f2937] mt-0.5">
              {debtorsCount} عملاء عليهم مديونية · إجمالي المديونية:{' '}
              <span className="font-num font-bold">{formatMoney(totalOutsideCredit)}</span> ج.م
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              isPreviewMode
                ? onPromptRealSetup?.('إضافة عميل جديد')
                : setShowAddCustomer(true)
            }
            className="white-key min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>إضافة عميل</span>
          </button>
        </div>

        <div className="md:col-span-5 glass-panel rounded-2xl p-3 flex flex-col justify-between gap-2.5">
          <div className="flex items-center gap-1.5 rounded-xl bg-[#f3f4f6]/70 p-1 border border-[#111827]/10">
            <button
              type="button"
              onClick={() => setSubView('all')}
              className={`flex-1 min-h-[34px] rounded-lg text-[11px] font-extrabold transition ${
                subView === 'all'
                  ? 'bg-white text-[#0B1610]'
                  : 'text-[#374151] hover:bg-[#111827]/[0.04]'
              }`}
            >
              كل عملائي ({customers.length})
            </button>
            <button
              type="button"
              onClick={() => setSubView('credit')}
              className={`flex-1 min-h-[34px] rounded-lg text-[11px] font-extrabold transition ${
                subView === 'credit'
                  ? 'bg-white text-[#0B1610]'
                  : 'text-[#374151] hover:bg-[#111827]/[0.04]'
              }`}
            >
              عليهم مديونية ({debtorsCount})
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

      {/* Customers List */}
      {visibleCustomers.length === 0 ? (
        <div className="glass-panel rounded-2xl p-6 text-center text-xs text-[#4b5563]">
          {subView === 'credit'
            ? 'لا توجد مديونيات مستحقة على العملاء حالياً.'
            : 'لا يوجد عملاء مطابقون للبحث.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3">
          {visibleCustomers.map(
            ({ customer, totalPurchases, totalPaid, remainingDebt, invoiceCount }, idx) => (
              <motion.div
                key={customer.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.02, 0.2) }}
                className="glass-panel rounded-2xl p-3 sm:p-3.5 flex flex-col justify-between gap-2.5 hover:border-[#111827]/20 transition"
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
                      عليه حالياً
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

                <div className="flex items-center justify-between text-[11px] text-[#4b5563] border-t border-[#111827]/10 pt-2">
                  <span>
                    المشتريات:{' '}
                    <strong className="font-num text-[#111827]">
                      {formatMoney(totalPurchases)}
                    </strong>{' '}
                    · دفع:{' '}
                    <strong className="font-num text-[#15803d]">
                      {formatMoney(totalPaid)}
                    </strong>{' '}
                    · <span className="font-num">{invoiceCount}</span> فواتير
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setModalTab('orders');
                      setActiveCustomerId(customer.id);
                    }}
                    className="glass-key flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold text-[#111827]"
                  >
                    <span>الطلبات والحساب</span>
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
                    <span>عملية بيع</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => requestDeleteCustomer(customer)}
                    className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-rose-300 bg-rose-950/35 text-rose-700 hover:bg-rose-900/50 shrink-0"
                    aria-label={`حذف ${customer.name}`}
                    title="حذف العميل"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </motion.div>
            )
          )}
        </div>
      )}

      {/* Customer Orders & Account Statement Modal (z-[60], calm & scrollable) */}
      {activeCustomerData && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setActiveCustomerId(null)}
        >
          <div
            className="glass-panel flex max-h-[92dvh] w-full sm:max-w-2xl flex-col rounded-t-3xl sm:rounded-3xl text-[#111827] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex items-center justify-between border-b border-[#111827]/10 bg-[#121E17] px-4 py-3 rounded-t-3xl">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-[#111827] truncate">
                  {activeCustomerData.customer.name}
                </h3>
                <p className="text-[11px] text-[#4b5563]">
                  طلبات العميل بالتاريخ وإجمالي الفواتير والحساب
                </p>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setShareTarget({
                      type: 'statement',
                      customer: activeCustomerData.customer,
                      invoices: activeCustomerData.invoices,
                      payments: activeCustomerData.payments,
                      returns: activeCustomerData.returns,
                      remainingDebt: activeCustomerData.remainingDebt,
                    })
                  }
                  className="glass-key min-h-[34px] inline-flex items-center gap-1 rounded-xl px-2.5 text-[11px] font-extrabold text-[#15803d]"
                  title="مشاركة كشف الحساب PDF أو واتساب"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">مشاركة</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isPreviewMode) {
                      onPromptRealSetup?.('إنشاء عملية بيع للعميل');
                      return;
                    }
                    const id = activeCustomerData.customer.id;
                    setActiveCustomerId(null);
                    onStartInvoiceForCustomer(id);
                  }}
                  className="white-key min-h-[34px] rounded-xl px-3 text-[11px] font-extrabold"
                >
                  + بيع
                </button>
                <button
                  type="button"
                  onClick={() => requestDeleteCustomer(activeCustomerData.customer)}
                  className="flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-900/55"
                  aria-label="حذف التاجر"
                  title="حذف التاجر"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCustomerId(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-[#111827]/[0.06]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Calm Account Summary Bar + Clean Tab Switch */}
            <div className="shrink-0 px-4 pt-3 pb-2 border-b border-[#111827]/10 space-y-2.5 bg-[#0E1812]">
              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div className="rounded-xl border border-[#111827]/10 bg-[#f9fafb]/60 p-2">
                  <span className="block text-[9px] sm:text-[10px] text-[#4b5563]">المشتريات</span>
                  <p className="font-num text-xs sm:text-sm font-extrabold text-[#111827] mt-0.5">
                    {formatMoney(activeCustomerData.totalPurchases)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#111827]/10 bg-[#f9fafb]/60 p-2">
                  <span className="block text-[9px] sm:text-[10px] text-[#4b5563]">المدفوع</span>
                  <p className="font-num text-xs sm:text-sm font-extrabold text-[#15803d] mt-0.5">
                    {formatMoney(activeCustomerData.totalPaid)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#111827]/10 bg-[#f9fafb]/60 p-2">
                  <span className="block text-[9px] sm:text-[10px] text-[#4b5563]">المرتجع</span>
                  <p className="font-num text-xs sm:text-sm font-extrabold text-amber-800 mt-0.5">
                    {formatMoney(activeCustomerData.totalReturns)}
                  </p>
                </div>
                <div className="rounded-xl emerald-key p-2">
                  <span className="block text-[9px] sm:text-[10px] text-[#374151]">المديونية</span>
                  <p className="font-num text-xs sm:text-sm font-extrabold text-[#111827] mt-0.5">
                    {formatMoney(activeCustomerData.remainingDebt)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#f3f4f6]/70 p-1 border border-[#111827]/10">
                <button
                  type="button"
                  onClick={() => setModalTab('orders')}
                  className={`min-h-[34px] rounded-lg text-xs font-extrabold transition ${
                    modalTab === 'orders'
                      ? 'bg-white text-[#0B1610]'
                      : 'text-[#374151] hover:bg-[#111827]/[0.04]'
                  }`}
                >
                  سجل الطلبات ({activeCustomerData.invoices.length})
                </button>
                <button
                  type="button"
                  onClick={() => setModalTab('payments')}
                  className={`min-h-[34px] rounded-lg text-xs font-extrabold transition ${
                    modalTab === 'payments'
                      ? 'bg-white text-[#0B1610]'
                      : 'text-[#374151] hover:bg-[#111827]/[0.04]'
                  }`}
                >
                  المدفوعات والسداد ({activeCustomerData.payments.length})
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] space-y-3">
              {modalTab === 'orders' ? (
                /* Calm Scrollable Chronological Orders List with Date/Period Filter */
                <div className="space-y-3">
                  <div className="space-y-2 rounded-2xl border border-[#111827]/10 bg-[#f9fafb]/60 p-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'all', label: 'الكل' },
                          { id: 'today', label: 'اليوم' },
                          { id: 'yesterday', label: 'أمس' },
                          { id: 'two_days_ago', label: 'أول أمس' },
                          { id: 'week', label: 'الأسبوع' },
                          { id: 'month', label: 'الشهر' },
                          { id: 'year', label: 'السنة' },
                          { id: 'custom', label: 'تاريخ محدد' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setOrderDateFilter(opt.id)}
                          className={`min-h-[28px] rounded-lg px-2.5 text-[10px] sm:text-[11px] font-extrabold transition ${
                            orderDateFilter === opt.id
                              ? 'bg-[#6CC497] text-[#0B1610]'
                              : 'glass-key text-[#374151]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {orderDateFilter === 'custom' && (
                      <div className="flex items-center gap-2 pt-1">
                        <label className="text-[11px] font-bold text-[#4b5563] shrink-0">
                          تاريخ العملية:
                        </label>
                        <input
                          type="date"
                          value={customOrderDate}
                          onChange={(e) => setCustomOrderDate(e.target.value)}
                          className="flex-1 min-h-[34px] rounded-lg border border-[#111827]/14 bg-white/88 px-2.5 font-num text-xs font-bold text-[#111827]"
                        />
                      </div>
                    )}
                  </div>

                  {filteredCustomerInvoices.length === 0 ? (
                    <p className="text-xs text-[#4b5563] rounded-xl border border-dashed border-[#111827]/14 p-5 text-center">
                      لا توجد طلبات أو فواتير مطابقة لهذا التاريخ.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {filteredCustomerInvoices.map((inv) => (
                        <div
                          key={inv.id}
                          className="rounded-2xl border border-[#111827]/10 bg-[#f9fafb]/60 p-3.5 space-y-2.5"
                        >
                          {/* Order Date + Number + Status + Actions */}
                          <div className="flex items-start justify-between gap-2 border-b border-[#111827]/10 pb-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-[#111827]">
                                  <Receipt className="h-3.5 w-3.5 text-[#15803d]" />
                                  طلب #{inv.invoiceNumber}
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
                                    previousBalance: activeCustomerData.remainingDebt,
                                    customerPhone: activeCustomerData.customer.phone,
                                  })
                                }
                                className="glass-key h-[30px] w-[30px] inline-flex items-center justify-center rounded-lg text-[#15803d]"
                                title="مشاركة الفاتورة"
                                aria-label="مشاركة الفاتورة"
                              >
                                <Share2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingInvoice(inv)}
                                className="glass-key min-h-[30px] inline-flex items-center gap-1 rounded-lg px-2 text-[10px] font-bold text-[#111827]"
                              >
                                <FileText className="h-3 w-3" />
                                <span>تعديل</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => requestDeleteInvoice(inv)}
                                className="flex h-[30px] w-[30px] items-center justify-center rounded-lg border border-rose-300 bg-rose-950/35 text-rose-700 hover:bg-rose-900/50"
                                title="إلغاء / مسح الفاتورة"
                                aria-label="إلغاء / مسح الفاتورة"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                        {/* Calm Itemized Order Lines (Product, Qty/Weight, Unit Price, Line Total) */}
                        <div className="space-y-1.5">
                          {inv.items.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 text-xs py-0.5"
                            >
                              <div className="min-w-0">
                                <span className="font-bold text-[#111827]">
                                  {item.productName}
                                </span>
                                <span className="block text-[10px] text-[#4b5563]">
                                  {item.unit === 'weight'
                                    ? formatWeightAr(item.qty)
                                    : `${item.qty} ${UNIT_SHORT_LABELS[item.unit]}`}{' '}
                                  ×{' '}
                                  <span className="font-num">{formatMoney(item.finalPrice)}</span> ج.م
                                </span>
                              </div>
                              <span className="font-num text-xs font-extrabold text-[#111827] shrink-0">
                                {formatMoney(item.lineTotal)} ج.م
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* Calm Order Footer Totals */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#111827]/10 pt-2 text-[11px]">
                          <div className="flex items-center gap-3 flex-wrap">
                            <span className="text-[#4b5563]">
                              الإجمالي:{' '}
                              <strong className="font-num text-[#111827]">
                                {formatMoney(inv.totalAmount)} ج.م
                              </strong>
                            </span>
                            {(inv.totalDiscount || 0) > 0 && (
                              <span className="text-amber-800">
                                خصم:{' '}
                                <strong className="font-num">
                                  {formatMoney(inv.totalDiscount)}
                                </strong>
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-[#15803d]">
                              دفع:{' '}
                              <strong className="font-num">{formatMoney(inv.paidAmount)}</strong>
                            </span>
                            {inv.remainingAmount > 0 && (
                              <span className="text-rose-700 font-bold">
                                متبقي:{' '}
                                <strong className="font-num">
                                  {formatMoney(inv.remainingAmount)} ج.م
                                </strong>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* Payments & Debt Collection Tab */
                <div className="space-y-4">
                  <form
                    onSubmit={handleRecordPayment}
                    className="rounded-2xl border border-[#111827]/14 bg-[#f9fafb]/60 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs sm:text-sm font-extrabold flex items-center gap-1.5 text-[#111827]">
                        <Banknote className="h-4 w-4 text-[#15803d]" />
                        <span>تسجيل دفعة سداد</span>
                      </h4>
                      {activeCustomerData.remainingDebt > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            isPreviewMode
                              ? onPromptRealSetup?.('تسجيل دفعة سداد')
                              : setPayAmount(String(activeCustomerData.remainingDebt))
                          }
                          className="text-[11px] font-bold underline text-[#374151]"
                        >
                          سداد الكل ({formatMoney(activeCustomerData.remainingDebt)} ج.م)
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
                          placeholder="دفعة نقدية..."
                          className="w-full min-h-[38px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 text-xs text-[#111827]"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={paySaving}
                      className="white-key w-full min-h-[40px] rounded-xl text-xs font-extrabold"
                    >
                      {paySaving ? 'جاري التسجيل...' : 'حفظ الدفعة'}
                    </button>
                  </form>

                  <div className="space-y-2">
                    <h4 className="text-xs sm:text-sm font-extrabold">سجل المدفوعات</h4>
                    {activeCustomerData.payments.length === 0 ? (
                      <p className="text-xs text-[#4b5563] rounded-xl border border-dashed border-[#111827]/14 p-3.5 text-center">
                        لا توجد مدفوعات مسجلة لهذا العميل بعد.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#111827]/10 rounded-xl border border-[#111827]/10 bg-[#f9fafb]/60">
                        {activeCustomerData.payments.map((pay) => (
                          <div key={pay.id} className="p-3 flex items-center justify-between gap-2">
                            <div>
                              <p className="text-xs sm:text-sm font-bold">
                                دفع{' '}
                                <span className="font-num text-[#15803d]">
                                  {formatMoney(pay.amount)}
                                </span>{' '}
                                ج.م
                              </p>
                              <p className="text-[11px] text-[#4b5563] flex items-center gap-1.5 mt-0.5">
                                <Calendar className="h-3 w-3 text-[#15803d]" />
                                <span>{formatDateAr(pay.date)}</span>
                                <span>·</span>
                                <span>{pay.note}</span>
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Customer Modal */}
      {showAddCustomer && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setShowAddCustomer(false)}
        >
          <form
            onSubmit={handleAddCustomer}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-4 sm:p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-3.5 text-[#111827]"
          >
            <div className="flex items-center justify-between border-b border-[#111827]/10 pb-2.5">
              <h3 className="text-sm sm:text-base font-extrabold text-[#111827]">إضافة عميل جديد</h3>
              <button
                type="button"
                onClick={() => setShowAddCustomer(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-[#111827]/[0.06]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-bold mb-1 text-[#374151]">
                  اسم العميل أو المحل *
                </label>
                <input
                  required
                  type="text"
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-[#f3f4f6]/70 px-3 text-xs sm:text-sm font-semibold text-[#111827]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1 text-[#374151]">
                  رقم الهاتف
                </label>
                <input
                  type="tel"
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-[#f3f4f6]/70 px-3 font-num text-xs sm:text-sm text-[#111827]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1 text-[#374151]">
                  العنوان
                </label>
                <input
                  type="text"
                  value={custAddress}
                  onChange={(e) => setCustAddress(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-[#f3f4f6]/70 px-3 text-xs sm:text-sm text-[#111827]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1 text-[#374151]">
                  ملاحظات
                </label>
                <input
                  type="text"
                  value={custNotes}
                  onChange={(e) => setCustNotes(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-[#f3f4f6]/70 px-3 text-xs sm:text-sm text-[#111827]"
                />
              </div>
            </div>
            <button
              type="submit"
              className="white-key w-full min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold"
            >
              حفظ العميل
            </button>
          </form>
        </div>
      )}

      {/* Delete Customer Confirmation Modal */}
      {deletingCustomer && (
        <div
          className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => !deletingCustBusy && setDeletingCustomer(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-4 text-[#111827] border border-rose-300"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 border border-rose-300 text-rose-700">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm sm:text-base font-extrabold text-[#111827]">
                  هل تريد مسح التاجر «{deletingCustomer.name}» نهائياً؟
                </h3>
                <p className="text-xs text-[#4b5563] leading-relaxed">
                  سيتم مسح هذا التاجر من قائمة عملائك نهائياً، مع الاحتفاظ بفواتيره السابقة في سجل المبيعات.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={deletingCustBusy}
                onClick={handleConfirmDeleteCustomer}
                className="flex-1 min-h-[42px] rounded-xl bg-rose-500 hover:bg-rose-600 text-xs sm:text-sm font-extrabold text-white disabled:opacity-50"
              >
                {deletingCustBusy ? 'جاري المسح...' : 'نعم، امسح التاجر نهائياً'}
              </button>
              <button
                type="button"
                disabled={deletingCustBusy}
                onClick={() => setDeletingCustomer(null)}
                className="glass-key min-h-[42px] rounded-xl px-4 text-xs sm:text-sm font-bold text-[#111827]"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete / Cancel Invoice Confirmation Modal */}
      {deletingInvoice && (
        <div
          className="fixed inset-0 z-[76] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => !deletingInvBusy && setDeletingInvoice(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-4 text-[#111827] border border-rose-300"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 border border-rose-300 text-rose-700">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm sm:text-base font-extrabold text-[#111827]">
                  هل تريد إلغاء وحذف الفاتورة #{deletingInvoice.invoiceNumber} نهائياً؟
                </h3>
                <p className="text-xs text-[#4b5563] leading-relaxed">
                  سيتم إلغاء الفاتورة بقيمة{' '}
                  <strong className="font-num text-[#111827]">
                    {formatMoney(deletingInvoice.totalAmount)} ج.م
                  </strong>{' '}
                  وإرجاع كميات الأصناف للمخزن وتحديث حساب العميل تلقائياً.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={deletingInvBusy}
                onClick={handleConfirmDeleteInvoice}
                className="flex-1 min-h-[42px] rounded-xl bg-rose-500 hover:bg-rose-600 text-xs sm:text-sm font-extrabold text-white disabled:opacity-50"
              >
                {deletingInvBusy ? 'جاري الإلغاء...' : 'نعم، إلغاء الفاتورة'}
              </button>
              <button
                type="button"
                disabled={deletingInvBusy}
                onClick={() => setDeletingInvoice(null)}
                className="glass-key min-h-[42px] rounded-xl px-4 text-xs sm:text-sm font-bold text-[#111827]"
              >
                تراجع
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share Sheet Modal (PDF / WhatsApp / Telegram) */}
      {shareTarget && (
        <ShareSheetModal
          tradeName={tradeName}
          target={shareTarget}
          onClose={() => setShareTarget(null)}
        />
      )}

      {/* Edit / Delete Invoice Modal (z-[70] above Statement Modal) */}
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
