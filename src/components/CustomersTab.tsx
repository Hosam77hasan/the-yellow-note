import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Banknote,
  Calendar,
  ChevronLeft,
  FileText,
  Phone,
  Plus,
  Search,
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
import {
  addPaymentRecord,
  computeCustomerBalance,
  saveCustomer,
  saveInvoiceWithStock,
} from '../db/ledgerDb';
import { formatDateAr, formatDateTimeAr, formatMoney } from '../utils/formatters';
import { InvoiceEditorModal } from './InvoiceEditorModal';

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
}) => {
  const [subView, setSubView] = useState<'all' | 'credit'>('all');
  const [search, setSearch] = useState('');
  const [activeCustomerId, setActiveCustomerId] = useState<string | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);

  // Add customer modal
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custNotes, setCustNotes] = useState('');

  // Payment entry form inside statement
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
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
    const custInvoices = invoices.filter((i) => i.customerId === activeCustomerId);
    const custPayments = payments.filter((p) => p.customerId === activeCustomerId);
    const custReturns = returns.filter((r) => r.customerId === activeCustomerId);
    return {
      ...found,
      invoices: custInvoices,
      payments: custPayments,
      returns: custReturns,
    };
  }, [activeCustomerId, enrichedCustomers, invoices, payments, returns]);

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
        date: payDate || new Date().toISOString().slice(0, 10),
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

  return (
    <div className="space-y-4">
      {/* Top KPI (Luminous Emerald) + Filter Glass Card */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
        <div className="md:col-span-7 rounded-3xl bg-gradient-to-br from-[#22C55E] to-[#16A34A] text-[#04130B] p-5 flex items-center justify-between gap-4 shadow-xl border border-[#86EFAC]/50">
          <div>
            <p className="text-xs font-extrabold text-[#064E3B]">
              إجمالي الآجل بره (الفلوس اللي عند العملاء)
            </p>
            <p className="font-num text-2xl sm:text-3xl font-extrabold mt-1">
              {formatMoney(totalOutsideCredit)} ج.م
            </p>
            <p className="text-xs font-bold text-[#064E3B] mt-1">
              {debtorsCount} عملاء عليهم آجل · {customers.length} إجمالي عملائي
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddCustomer(true)}
            className="min-h-[46px] inline-flex items-center gap-1.5 rounded-2xl bg-[#04130B] px-4 py-2 text-xs font-extrabold text-[#4ADE80] hover:bg-black transition active:translate-y-1 shadow-md whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-4 w-4" />
            <span>إضافة عميل</span>
          </button>
        </div>

        <div className="md:col-span-5 glass-panel rounded-3xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center gap-1.5 rounded-2xl bg-black/40 p-1 border border-emerald-400/20">
            <button
              type="button"
              onClick={() => setSubView('all')}
              className={`flex-1 min-h-[40px] rounded-xl text-xs font-extrabold transition ${
                subView === 'all'
                  ? 'bg-[#22C55E] text-[#04130B]'
                  : 'text-[#D1FAE5] hover:bg-white/5'
              }`}
            >
              كل عملائي ({customers.length})
            </button>
            <button
              type="button"
              onClick={() => setSubView('credit')}
              className={`flex-1 min-h-[40px] rounded-xl text-xs font-extrabold transition ${
                subView === 'credit'
                  ? 'bg-[#22C55E] text-[#04130B]'
                  : 'text-[#D1FAE5] hover:bg-white/5'
              }`}
            >
              اللي عليهم آجل ({debtorsCount})
            </button>
          </div>
          <div className="relative">
            <Search className="h-4 w-4 absolute right-3 top-3 text-[#86EFAC]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث باسم العميل أو المحل..."
              className="w-full min-h-[40px] rounded-xl border border-emerald-400/25 bg-black/40 pr-9 pl-3 text-xs font-semibold text-[#ECFDF5] placeholder:text-emerald-100/40 outline-none focus:border-[#4ADE80]"
            />
          </div>
        </div>
      </div>

      {/* Customers List */}
      {visibleCustomers.length === 0 ? (
        <div className="glass-panel rounded-3xl p-8 text-center text-sm text-[#A7F3D0]/80">
          {subView === 'credit'
            ? 'لا توجد مديونيات آجلة مستحقة حالياً.'
            : 'لا يوجد عملاء مطابقون للبحث.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {visibleCustomers.map(
            ({ customer, totalPurchases, totalPaid, remainingDebt, invoiceCount }, idx) => (
              <motion.div
                key={customer.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.03, 0.25) }}
                className="glass-panel rounded-3xl p-4 flex flex-col justify-between gap-3 hover:border-[#4ADE80]/60 transition"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-base font-extrabold text-[#ECFDF5] truncate">
                      {customer.name}
                    </h3>
                    <p className="text-xs text-[#A7F3D0]/80 mt-0.5 flex items-center gap-2 flex-wrap">
                      {customer.phone && (
                        <span className="inline-flex items-center gap-1 font-num">
                          <Phone className="h-3 w-3 text-[#4ADE80]" />
                          {customer.phone}
                        </span>
                      )}
                      {customer.address && <span>· {customer.address}</span>}
                    </p>
                  </div>
                  <div className="text-left shrink-0">
                    <span className="block text-[11px] font-semibold text-[#A7F3D0]/75">
                      عليه حالياً
                    </span>
                    <span
                      className={`font-num text-lg font-extrabold ${
                        remainingDebt > 0 ? 'text-rose-400' : 'text-[#4ADE80]'
                      }`}
                    >
                      {formatMoney(remainingDebt)} ج.م
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-[#A7F3D0]/80 border-t border-emerald-400/15 pt-2.5">
                  <span>
                    المشتريات:{' '}
                    <strong className="font-num text-[#ECFDF5]">
                      {formatMoney(totalPurchases)}
                    </strong>{' '}
                    ج.م
                    {' · '}
                    دفع:{' '}
                    <strong className="font-num text-[#4ADE80]">
                      {formatMoney(totalPaid)}
                    </strong>{' '}
                    ج.م
                    {' · '}
                    <span className="font-num">{invoiceCount}</span> فواتير
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveCustomerId(customer.id)}
                    className="glass-key flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-2xl px-3 text-xs font-extrabold text-[#ECFDF5]"
                  >
                    <span>كشف الحساب والسداد</span>
                    <ChevronLeft className="h-4 w-4 text-[#4ADE80]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartInvoiceForCustomer(customer.id)}
                    className="emerald-key min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-2xl px-3.5 text-xs font-extrabold whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    <span>عملية بيع</span>
                  </button>
                </div>
              </motion.div>
            )
          )}
        </div>
      )}

      {/* Customer Account Statement Modal */}
      {activeCustomerData && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setActiveCustomerId(null)}
        >
          <div
            className="glass-panel flex max-h-[92vh] w-full sm:max-w-2xl flex-col rounded-t-3xl sm:rounded-3xl text-[#ECFDF5] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-emerald-400/20 bg-black/40 px-5 py-3.5 rounded-t-3xl">
              <div>
                <h3 className="text-lg font-extrabold text-[#4ADE80]">
                  {activeCustomerData.customer.name}
                </h3>
                <p className="text-xs text-[#A7F3D0]/80">
                  كشف الحساب، سجل المدفوعات، وتعديل أو إرجاع الفواتير
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const id = activeCustomerData.customer.id;
                    setActiveCustomerId(null);
                    onStartInvoiceForCustomer(id);
                  }}
                  className="emerald-key min-h-[38px] rounded-xl px-3 text-xs font-extrabold"
                >
                  + عملية بيع
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCustomerId(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Account Totals */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-2xl border border-emerald-400/20 bg-black/35 p-3">
                  <span className="text-[11px] font-semibold text-[#A7F3D0]/75">
                    إجمالي المشتريات
                  </span>
                  <p className="font-num text-base font-extrabold mt-0.5">
                    {formatMoney(activeCustomerData.totalPurchases)} ج.م
                  </p>
                </div>
                <div className="rounded-2xl border border-emerald-400/20 bg-black/35 p-3">
                  <span className="text-[11px] font-semibold text-[#A7F3D0]/75">
                    إجمالي المدفوع
                  </span>
                  <p className="font-num text-base font-extrabold text-[#4ADE80] mt-0.5">
                    {formatMoney(activeCustomerData.totalPaid)} ج.م
                  </p>
                </div>
                <div className="rounded-2xl border border-emerald-400/20 bg-black/35 p-3">
                  <span className="text-[11px] font-semibold text-[#A7F3D0]/75">
                    المرتجعات
                  </span>
                  <p className="font-num text-base font-extrabold text-amber-300 mt-0.5">
                    {formatMoney(activeCustomerData.totalReturns)} ج.م
                  </p>
                </div>
                <div className="rounded-2xl bg-gradient-to-br from-[#22C55E] to-[#16A34A] text-[#04130B] p-3">
                  <span className="text-[11px] font-extrabold text-[#064E3B]">
                    عليه حالياً
                  </span>
                  <p className="font-num text-base font-extrabold mt-0.5">
                    {formatMoney(activeCustomerData.remainingDebt)} ج.م
                  </p>
                </div>
              </div>

              {/* Record Payment Form */}
              <form
                onSubmit={handleRecordPayment}
                className="rounded-2xl border border-[#4ADE80]/35 bg-black/35 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-extrabold flex items-center gap-1.5 text-[#4ADE80]">
                    <Banknote className="h-4 w-4" />
                    <span>تسجيل دفعة سداد من العميل</span>
                  </h4>
                  {activeCustomerData.remainingDebt > 0 && (
                    <button
                      type="button"
                      onClick={() => setPayAmount(String(activeCustomerData.remainingDebt))}
                      className="text-xs font-bold underline text-[#86EFAC]"
                    >
                      سداد الكل ({formatMoney(activeCustomerData.remainingDebt)} ج.م)
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#A7F3D0]/80 mb-1">
                      المبلغ المدفوع (ج.م)
                    </label>
                    <input
                      required
                      type="number"
                      min="1"
                      step="0.5"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      placeholder="المبلغ"
                      className="w-full min-h-[42px] rounded-xl border border-emerald-400/25 bg-[#050D09] px-3 font-num text-sm font-extrabold text-[#4ADE80]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#A7F3D0]/80 mb-1">
                      التاريخ
                    </label>
                    <input
                      type="date"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-emerald-400/25 bg-[#050D09] px-3 font-num text-xs font-bold text-[#ECFDF5]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#A7F3D0]/80 mb-1">
                      ملاحظة
                    </label>
                    <input
                      type="text"
                      value={payNote}
                      onChange={(e) => setPayNote(e.target.value)}
                      placeholder="دفعة نقدية..."
                      className="w-full min-h-[42px] rounded-xl border border-emerald-400/25 bg-[#050D09] px-3 text-xs text-[#ECFDF5]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={paySaving}
                  className="emerald-key w-full min-h-[44px] rounded-2xl text-xs font-extrabold"
                >
                  {paySaving ? 'جاري التسجيل...' : 'حفظ الدفعة'}
                </button>
              </form>

              {/* Payment History */}
              <div className="space-y-2">
                <h4 className="text-sm font-extrabold">سجل المدفوعات بالتواريخ</h4>
                {activeCustomerData.payments.length === 0 ? (
                  <p className="text-xs text-[#A7F3D0]/70 rounded-2xl border border-dashed border-emerald-400/25 p-4 text-center">
                    لا توجد مدفوعات مسجلة لهذا العميل بعد.
                  </p>
                ) : (
                  <div className="divide-y divide-emerald-400/10 rounded-2xl border border-emerald-400/20 bg-black/35">
                    {activeCustomerData.payments.map((pay) => (
                      <div key={pay.id} className="p-3 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold">
                            دفع{' '}
                            <span className="font-num text-[#4ADE80]">
                              {formatMoney(pay.amount)}
                            </span>{' '}
                            ج.م
                          </p>
                          <p className="text-xs text-[#A7F3D0]/75 flex items-center gap-1.5 mt-0.5">
                            <Calendar className="h-3.5 w-3.5 text-[#4ADE80]" />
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

              {/* Customer Invoices (Edit / Return Items) */}
              <div className="space-y-2">
                <h4 className="text-sm font-extrabold">فواتير العميل (تعديل أو إرجاع صنف)</h4>
                {activeCustomerData.invoices.length === 0 ? (
                  <p className="text-xs text-[#A7F3D0]/70 rounded-2xl border border-dashed border-emerald-400/25 p-4 text-center">
                    لا توجد فواتير لهذا العميل بعد.
                  </p>
                ) : (
                  <div className="divide-y divide-emerald-400/10 rounded-2xl border border-emerald-400/20 bg-black/35">
                    {activeCustomerData.invoices.map((inv) => (
                      <div key={inv.id} className="p-3 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-extrabold">
                            فاتورة #{inv.invoiceNumber}
                          </p>
                          <p className="text-xs text-[#A7F3D0]/75">
                            {formatDateTimeAr(inv.createdAt)} · {inv.items.length} أصناف ·{' '}
                            <strong className="font-num text-[#4ADE80]">
                              {formatMoney(inv.totalAmount)} ج.م
                            </strong>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingInvoice(inv)}
                          className="emerald-key min-h-[38px] inline-flex items-center gap-1 rounded-xl px-3 text-xs font-extrabold whitespace-nowrap shrink-0"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>تعديل / إرجاع</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Customer Modal */}
      {showAddCustomer && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setShowAddCustomer(false)}
        >
          <form
            onSubmit={handleAddCustomer}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 space-y-4 text-[#ECFDF5]"
          >
            <div className="flex items-center justify-between border-b border-emerald-400/20 pb-3">
              <h3 className="text-base font-extrabold text-[#4ADE80]">إضافة عميل جديد</h3>
              <button
                type="button"
                onClick={() => setShowAddCustomer(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1">اسم العميل أو المحل *</label>
                <input
                  required
                  type="text"
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 text-sm font-semibold text-[#ECFDF5]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">رقم الهاتف</label>
                <input
                  type="tel"
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 font-num text-sm text-[#ECFDF5]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">العنوان</label>
                <input
                  type="text"
                  value={custAddress}
                  onChange={(e) => setCustAddress(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 text-sm text-[#ECFDF5]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">ملاحظات</label>
                <input
                  type="text"
                  value={custNotes}
                  onChange={(e) => setCustNotes(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 text-sm text-[#ECFDF5]"
                />
              </div>
            </div>
            <button
              type="submit"
              className="emerald-key w-full min-h-[48px] rounded-2xl text-sm font-extrabold"
            >
              حفظ العميل
            </button>
          </form>
        </div>
      )}

      {/* Edit Invoice Modal */}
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
