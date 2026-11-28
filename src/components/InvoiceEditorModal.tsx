import React, { useMemo, useState } from 'react';
import {
  Check,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Category, Customer, Invoice, InvoiceItem, InvoiceStatus, Product } from '../types/ledger';
import { UNIT_SHORT_LABELS } from '../types/ledger';
import {
  formatDateTimeAr,
  formatMoney,
  formatWeightAr,
  normalizeNumericInput,
  splitKgAndGrams,
} from '../utils/formatters';

interface InvoiceEditorModalProps {
  mode: 'checkout' | 'edit' | 'view';
  tradeName: string;
  initialInvoice: Invoice;
  customerPreviousBalance?: number;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  onSave: (updatedInvoice: Invoice, previousInvoice?: Invoice | null) => Promise<void>;
  onClose: () => void;
}

export const InvoiceEditorModal: React.FC<InvoiceEditorModalProps> = ({
  mode: initialMode,
  tradeName,
  initialInvoice,
  customerPreviousBalance = 0,
  categories,
  products,
  customers,
  onSave,
  onClose,
}) => {
  const [mode, setMode] = useState<'checkout' | 'edit' | 'view'>(initialMode);
  const [customerId, setCustomerId] = useState<string | null>(initialInvoice.customerId);
  const [customerName, setCustomerName] = useState<string>(initialInvoice.customerName);
  const [items, setItems] = useState<InvoiceItem[]>(initialInvoice.items);
  const [invoiceDiscountInput, setInvoiceDiscountInput] = useState<string>(
    String(initialInvoice.invoiceDiscount || 0)
  );
  const [paidAmountInput, setPaidAmountInput] = useState<string>(String(initialInvoice.paidAmount));
  const [notes, setNotes] = useState<string>(initialInvoice.notes || '');
  const [saving, setSaving] = useState(false);
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const totals = useMemo(() => {
    const subtotal = items.reduce((sum, item) => sum + item.defaultPrice * item.qty, 0);
    const itemsNet = items.reduce((sum, item) => sum + item.finalPrice * item.qty, 0);
    const extraInvDiscount = Math.max(0, Number(invoiceDiscountInput) || 0);
    const roundedTotal = Math.max(0, Math.round((itemsNet - extraInvDiscount) * 100) / 100);
    const totalDiscount = Math.max(0, Math.round((subtotal - roundedTotal) * 100) / 100);
    const paidNum = Math.max(0, Math.min(roundedTotal, Number(paidAmountInput) || 0));
    const remaining = Math.max(0, Math.round((roundedTotal - paidNum) * 100) / 100);
    let status: InvoiceStatus = 'credit';
    if (remaining <= 0 && roundedTotal > 0) status = 'paid';
    else if (paidNum > 0) status = 'partial';

    return {
      subtotal: Math.round(subtotal * 100) / 100,
      invoiceDiscount: extraInvDiscount,
      totalDiscount,
      totalAmount: roundedTotal,
      paidAmount: paidNum,
      remainingAmount: remaining,
      status,
    };
  }, [items, invoiceDiscountInput, paidAmountInput]);

  const totalAfterInvoice = useMemo(() => {
    if (!customerId) return totals.remainingAmount;
    if (mode === 'edit') {
      const deltaRemaining = totals.remainingAmount - initialInvoice.remainingAmount;
      return Math.max(0, Math.round((customerPreviousBalance + deltaRemaining) * 100) / 100);
    }
    return Math.max(0, Math.round((customerPreviousBalance + totals.remainingAmount) * 100) / 100);
  }, [customerId, customerPreviousBalance, totals.remainingAmount, mode, initialInvoice.remainingAmount]);

  const filteredAddProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCatId !== 'all' && p.categoryId !== selectedCatId) return false;
      if (searchTerm.trim() && !p.name.includes(searchTerm.trim())) return false;
      return true;
    });
  }, [products, selectedCatId, searchTerm]);

  const updateItemQty = (itemId: string, nextQty: number) => {
    if (nextQty <= 0) return;
    const cleanQty = Math.round(nextQty * 1000) / 1000;
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              qty: cleanQty,
              lineTotal: Math.round(it.finalPrice * cleanQty * 100) / 100,
            }
          : it
      )
    );
  };

  const updateItemFinalPrice = (itemId: string, nextPrice: number) => {
    const cleanPrice = Math.max(0, nextPrice);
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              finalPrice: cleanPrice,
              discountAmount: Math.max(0, Math.round((it.defaultPrice - cleanPrice) * 100) / 100),
              lineTotal: Math.round(cleanPrice * it.qty * 100) / 100,
            }
          : it
      )
    );
  };

  const removeItem = (itemId: string) => {
    setItems((prev) => prev.filter((it) => it.id !== itemId));
  };

  const addProductToInvoice = (prod: Product) => {
    setItems((prev) => {
      const existing = prev.find((it) => it.productId === prod.id);
      if (existing) {
        const nextQty = existing.qty + 1;
        return prev.map((it) =>
          it.id === existing.id
            ? {
                ...it,
                qty: nextQty,
                lineTotal: Math.round(it.finalPrice * nextQty * 100) / 100,
              }
            : it
        );
      }
      const newItem: InvoiceItem = {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: prod.id,
        productName: prod.name,
        unit: prod.unit,
        qty: 1,
        defaultPrice: prod.defaultPrice,
        finalPrice: prod.defaultPrice,
        discountAmount: 0,
        lineTotal: prod.defaultPrice,
      };
      return [...prev, newItem];
    });
    setShowAddProduct(false);
  };

  const handleCustomerChange = (id: string) => {
    if (!id) {
      setCustomerId(null);
      setCustomerName('عميل نقدي مباشر');
      return;
    }
    const found = customers.find((c) => c.id === id);
    if (found) {
      setCustomerId(found.id);
      setCustomerName(found.name);
    }
  };

  const handleSubmit = async () => {
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const finalInvoice: Invoice = {
        ...initialInvoice,
        customerId,
        customerName,
        items,
        subtotal: totals.subtotal,
        totalDiscount: totals.totalDiscount,
        invoiceDiscount: totals.invoiceDiscount,
        totalAmount: totals.totalAmount,
        paidAmount: totals.paidAmount,
        remainingAmount: totals.remainingAmount,
        status: totals.status,
        notes: notes.trim(),
        updatedAt: nowIso,
      };
      await onSave(finalInvoice, mode === 'edit' ? initialInvoice : null);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const isReadOnly = mode === 'view';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="glass-panel flex max-h-[94vh] w-full sm:max-w-2xl flex-col rounded-t-3xl sm:rounded-3xl text-[#ECFDF5] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Branded Trade Name Invoice Header */}
        <div className="flex items-center justify-between border-b border-emerald-400/20 bg-black/40 px-5 py-4 rounded-t-3xl sm:rounded-t-3xl">
          <div>
            <p className="text-xs font-extrabold text-[#4ADE80]">{tradeName}</p>
            <h2 className="text-lg font-extrabold text-[#ECFDF5]">
              {mode === 'edit'
                ? `تعديل أو مرتجع فاتورة #${initialInvoice.invoiceNumber}`
                : `فاتورة رقم #${initialInvoice.invoiceNumber}`}
            </h2>
            <p className="text-[11px] text-[#A7F3D0]/80">
              {formatDateTimeAr(initialInvoice.createdAt)} · {items.length} أصناف
            </p>
          </div>
          <div className="flex items-center gap-2">
            {mode === 'view' && (
              <button
                type="button"
                onClick={() => setMode('edit')}
                className="emerald-key min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-extrabold"
              >
                تعديل / إرجاع
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/10"
              aria-label="إغلاق"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-emerald-400/20 bg-black/35 p-3.5">
            <div className="flex-1">
              <span className="text-[11px] font-semibold text-[#A7F3D0]/80">العميل</span>
              {isReadOnly ? (
                <p className="text-base font-extrabold">{customerName}</p>
              ) : (
                <select
                  value={customerId || ''}
                  onChange={(e) => handleCustomerChange(e.target.value)}
                  className="mt-1 block w-full min-h-[40px] rounded-xl border border-emerald-400/25 bg-[#050D09] px-3 text-sm font-bold text-[#ECFDF5]"
                >
                  <option value="">عميل نقدي مباشر</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="text-left sm:text-end">
              <span className="text-[11px] font-semibold text-[#A7F3D0]/80">حالة الفاتورة</span>
              <p
                className={`text-sm font-extrabold ${
                  totals.status === 'paid'
                    ? 'text-[#4ADE80]'
                    : totals.status === 'partial'
                      ? 'text-amber-300'
                      : 'text-rose-400'
                }`}
              >
                {totals.status === 'paid'
                  ? 'خالص نقداً'
                  : totals.status === 'partial'
                    ? 'دفع جزئي + آجل'
                    : 'آجل بالكامل'}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold">أصناف الفاتورة ({items.length})</h3>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => setShowAddProduct((v) => !v)}
                  className="emerald-key min-h-[36px] inline-flex items-center gap-1 rounded-xl px-3 py-1 text-xs font-extrabold"
                >
                  <Plus className="h-4 w-4" />
                  <span>إضافة صنف</span>
                </button>
              )}
            </div>

            {mode === 'edit' && (
              <div className="rounded-xl border border-[#4ADE80]/30 bg-[#22C55E]/10 px-3 py-2 text-xs text-[#86EFAC] flex items-center gap-2">
                <RotateCcw className="h-4 w-4 shrink-0" />
                <span>
                  يمكنك حذف أي صنف أو تقليل كميته لإرجاعه للمخزن وتعديله في حساب العميل فوراً.
                </span>
              </div>
            )}

            {showAddProduct && !isReadOnly && (
              <div className="rounded-2xl border border-emerald-400/25 bg-black/40 p-3 space-y-2.5">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="h-4 w-4 absolute right-3 top-3 text-[#86EFAC]" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="ابحث باسم المنتج..."
                      className="w-full min-h-[40px] rounded-xl border border-emerald-400/25 bg-[#050D09] pr-9 pl-3 text-sm text-[#ECFDF5]"
                    />
                  </div>
                  <select
                    value={selectedCatId}
                    onChange={(e) => setSelectedCatId(e.target.value)}
                    className="min-h-[40px] rounded-xl border border-emerald-400/25 bg-[#050D09] px-2.5 text-xs font-bold text-[#ECFDF5]"
                  >
                    <option value="all">كل الأقسام</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="max-h-44 overflow-y-auto divide-y divide-emerald-400/10">
                  {filteredAddProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addProductToInvoice(p)}
                      className="w-full flex items-center justify-between py-2.5 px-2 text-right hover:bg-white/5 rounded-xl"
                    >
                      <span className="text-sm font-bold">{p.name}</span>
                      <span className="font-num text-xs font-bold text-[#4ADE80]">
                        {formatMoney(p.defaultPrice)} ج.م / {UNIT_SHORT_LABELS[p.unit]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {items.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-emerald-400/25 p-6 text-center text-sm text-[#A7F3D0]/70">
                لا توجد أصناف في الفاتورة حالياً.
              </div>
            ) : (
              <div className="divide-y divide-emerald-400/10 rounded-2xl border border-emerald-400/20 bg-black/35">
                {items.map((item) => (
                  <div key={item.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-extrabold text-sm">{item.productName}</p>
                        <p className="text-xs text-[#A7F3D0]/75">
                          {item.unit === 'weight' ? (
                            <span>{formatWeightAr(item.qty)}</span>
                          ) : (
                            <>
                              <span className="font-num">{item.qty}</span> {UNIT_SHORT_LABELS[item.unit]}
                            </>
                          )}{' '}
                          × <span className="font-num">{formatMoney(item.finalPrice)}</span> ج.م
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-num text-base font-extrabold text-[#4ADE80]">
                          {formatMoney(item.lineTotal)} ج.م
                        </span>
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-400 hover:bg-rose-950/50"
                            aria-label="حذف الصنف"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {!isReadOnly && (
                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        {item.unit === 'weight' ? (
                          <div className="grid grid-cols-2 gap-1.5">
                            <div>
                              <label className="block text-[11px] font-semibold text-[#A7F3D0]/80 mb-1">
                                كيلو
                              </label>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={splitKgAndGrams(item.qty).kg}
                                onChange={(e) => {
                                  const kg = Math.max(
                                    0,
                                    parseFloat(normalizeNumericInput(e.target.value)) || 0
                                  );
                                  const g = splitKgAndGrams(item.qty).grams;
                                  updateItemQty(item.id, kg + g / 1000);
                                }}
                                className="w-full h-9 rounded-xl border border-emerald-400/25 bg-[#050D09] text-center font-num text-sm font-bold outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-[#FACC15]/90 mb-1">
                                جرام
                              </label>
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={3}
                                value={splitKgAndGrams(item.qty).grams}
                                onChange={(e) => {
                                  const g = Math.min(
                                    999,
                                    Math.max(0, parseInt(normalizeNumericInput(e.target.value).replace(/\D/g, ''), 10) || 0)
                                  );
                                  const kg = splitKgAndGrams(item.qty).kg;
                                  updateItemQty(item.id, Math.max(0.001, kg + g / 1000));
                                }}
                                className="w-full h-9 rounded-xl border border-[#FACC15]/35 bg-[#050D09] text-center font-num text-sm font-bold text-[#FACC15] outline-none"
                              />
                            </div>
                          </div>
                        ) : (
                          <div>
                            <label className="block text-[11px] font-semibold text-[#A7F3D0]/80 mb-1">
                              الكمية ({UNIT_SHORT_LABELS[item.unit]})
                            </label>
                            <div className="flex items-center rounded-xl border border-emerald-400/25 bg-[#050D09]">
                              <button
                                type="button"
                                onClick={() => updateItemQty(item.id, Math.max(1, item.qty - 1))}
                                className="h-9 w-9 flex items-center justify-center hover:bg-white/10"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={item.qty}
                                onChange={(e) =>
                                  updateItemQty(
                                    item.id,
                                    parseFloat(normalizeNumericInput(e.target.value)) || 0
                                  )
                                }
                                className="w-full bg-transparent text-center font-num text-sm font-bold outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => updateItemQty(item.id, item.qty + 1)}
                                className="h-9 w-9 flex items-center justify-center hover:bg-white/10"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        )}

                        <div>
                          <label className="block text-[11px] font-semibold text-[#A7F3D0]/80 mb-1">
                            سعر الصنف (ج.م)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={item.finalPrice}
                            onChange={(e) => updateItemFinalPrice(item.id, Number(e.target.value) || 0)}
                            className="w-full h-9 rounded-xl border border-emerald-400/30 bg-[#050D09] px-2 text-center font-num text-sm font-bold text-[#4ADE80]"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Totals + Invoice-Level Discount + Old/New Balance */}
          <div className="rounded-3xl bg-gradient-to-br from-[#22C55E] to-[#16A34A] text-[#04130B] p-4 space-y-3 shadow-xl">
            {!isReadOnly && (
              <div className="flex items-center justify-between gap-3">
                <label className="text-xs font-extrabold">خصم إضافي على إجمالي الفاتورة (ج.م):</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={invoiceDiscountInput}
                  onChange={(e) => setInvoiceDiscountInput(e.target.value)}
                  className="w-28 h-9 rounded-xl bg-[#04130B] text-center font-num text-sm font-extrabold text-[#4ADE80]"
                />
              </div>
            )}

            <div className="flex items-center justify-between border-t border-black/15 pt-2 text-lg font-extrabold">
              <span>صافي الفاتورة ({tradeName})</span>
              <span className="font-num">{formatMoney(totals.totalAmount)} ج.م</span>
            </div>

            {!isReadOnly ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-sm font-extrabold">المدفوع الآن (ج.م):</label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPaidAmountInput(String(totals.totalAmount))}
                      className="min-h-[34px] rounded-xl bg-[#04130B] px-2.5 text-xs font-bold text-[#4ADE80]"
                    >
                      كامل المبلغ
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaidAmountInput('0')}
                      className="min-h-[34px] rounded-xl border border-[#04130B] px-2.5 text-xs font-extrabold"
                    >
                      آجل بالكامل
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  min="0"
                  max={totals.totalAmount}
                  step="1"
                  value={paidAmountInput}
                  onChange={(e) => setPaidAmountInput(e.target.value)}
                  className="w-full min-h-[48px] rounded-2xl bg-[#04130B] px-3 text-center font-num text-xl font-extrabold text-[#4ADE80]"
                />

                <div className="rounded-2xl bg-black/15 p-3 space-y-1.5 text-xs font-bold">
                  <div className="flex items-center justify-between">
                    <span>المتبقي من الفاتورة الحالية (الجديد):</span>
                    <span className="font-num text-sm font-extrabold">
                      {formatMoney(totals.remainingAmount)} ج.م
                    </span>
                  </div>
                  {customerId && (
                    <>
                      <div className="flex items-center justify-between">
                        <span>الحساب القديم على العميل:</span>
                        <span className="font-num">{formatMoney(customerPreviousBalance)} ج.م</span>
                      </div>
                      <div className="flex items-center justify-between border-t border-black/15 pt-1.5 text-sm font-extrabold">
                        <span>إجمالي اللي عليه بعد الفاتورة:</span>
                        <span className="font-num text-base">{formatMoney(totalAfterInvoice)} ج.م</span>
                      </div>
                    </>
                  )}
                </div>

                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="ملاحظات على الفاتورة (اختياري)..."
                  className="w-full min-h-[42px] rounded-xl bg-white/85 px-3 text-sm font-semibold text-[#04130B] placeholder:text-[#064E3B]/70"
                />
              </div>
            ) : (
              <div className="border-t border-black/15 pt-2 space-y-1 text-sm font-bold">
                <div className="flex items-center justify-between">
                  <span>المدفوع</span>
                  <span className="font-num">{formatMoney(totals.paidAmount)} ج.م</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>المتبقي</span>
                  <span className="font-num">{formatMoney(totals.remainingAmount)} ج.م</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {!isReadOnly && (
          <div className="border-t border-emerald-400/20 bg-black/40 p-4">
            <button
              type="button"
              disabled={saving || (mode === 'checkout' && items.length === 0)}
              onClick={handleSubmit}
              className="emerald-key w-full min-h-[48px] flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-extrabold disabled:opacity-40"
            >
              <Check className="h-5 w-5" />
              <span>
                {saving
                  ? 'جاري الحفظ...'
                  : mode === 'edit'
                    ? 'حفظ التعديلات وتحديث المخزن والحساب'
                    : 'اعتماد وحفظ الفاتورة'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
