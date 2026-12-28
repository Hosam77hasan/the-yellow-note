import React, { useMemo, useState } from 'react';
import {
  Check,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Share2,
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
} from '../utils/formatters';
import { ShareSheetModal } from './ShareSheetModal';

interface InvoiceEditorModalProps {
  mode: 'checkout' | 'edit' | 'view';
  tradeName: string;
  initialInvoice: Invoice;
  customerPreviousBalance?: number;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  isPreviewMode?: boolean;
  repMode?: boolean;
  onPromptRealSetup?: (actionLabel?: string) => void;
  onSave: (updatedInvoice: Invoice, previousInvoice?: Invoice | null) => Promise<void>;
  onDelete?: (invoice: Invoice) => Promise<void>;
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
  isPreviewMode = false,
  repMode = false,
  onPromptRealSetup,
  onSave,
  onDelete,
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
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [weightDrafts, setWeightDrafts] = useState<Record<string, string>>({});
  const [showShareModal, setShowShareModal] = useState(false);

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
    if (isPreviewMode) {
      onPromptRealSetup?.('حفظ وتعديل الفاتورة');
      return;
    }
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

  const handleConfirmDelete = async () => {
    if (isPreviewMode) {
      onPromptRealSetup?.('حذف الفاتورة');
      return;
    }
    if (!onDelete) return;
    setDeleting(true);
    try {
      await onDelete(initialInvoice);
      onClose();
    } finally {
      setDeleting(false);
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

  const isReadOnly = mode === 'view' || isPreviewMode;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="glass-panel flex max-h-[92dvh] w-full sm:max-w-2xl flex-col rounded-t-3xl sm:rounded-3xl text-[#111827] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Branded Trade Name Invoice Header */}
        <div className="shrink-0 flex items-center justify-between border-b border-[#111827]/10 bg-[#121E17] px-4 py-3 rounded-t-3xl">
          <div>
            <p className="text-[11px] font-bold text-[#374151]">{tradeName}</p>
            <h2 className="text-sm sm:text-base font-extrabold text-[#111827]">
              {mode === 'edit'
                ? `تعديل أو مرتجع فاتورة #${initialInvoice.invoiceNumber}`
                : `فاتورة رقم #${initialInvoice.invoiceNumber}`}
            </h2>
            <p className="text-[10px] text-[#4b5563]">
              {formatDateTimeAr(initialInvoice.createdAt)} · {items.length} أصناف
              {initialInvoice.repName ? ` · المندوب: ${initialInvoice.repName}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowShareModal(true)}
              className="glass-key min-h-[34px] inline-flex items-center gap-1 rounded-xl px-2.5 text-[11px] font-extrabold text-[#15803d] whitespace-nowrap"
              title="مشاركة الفاتورة"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">مشاركة</span>
            </button>
            {mode === 'view' && !repMode && (
              <button
                type="button"
                onClick={() => {
                  if (isPreviewMode) {
                    onPromptRealSetup?.('تعديل أو إرجاع الفاتورة');
                    return;
                  }
                  setMode('edit');
                }}
                className="white-key min-h-[34px] rounded-xl px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-extrabold whitespace-nowrap"
              >
                تعديل / إرجاع
              </button>
            )}
            {onDelete && mode !== 'checkout' && (
              <button
                type="button"
                onClick={() => {
                  if (isPreviewMode) {
                    onPromptRealSetup?.('حذف الفاتورة');
                    return;
                  }
                  setConfirmDelete((v) => !v);
                }}
                className="flex h-9 items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-2.5 text-[11px] font-extrabold text-rose-800 hover:bg-rose-900/50 whitespace-nowrap"
                aria-label="حذف الفاتورة"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">حذف</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-[#111827]/[0.06]"
              aria-label="إغلاق"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Inline Delete Confirmation Banner */}
        {confirmDelete && onDelete && !isPreviewMode && (
          <div className="shrink-0 border-b border-rose-300 bg-rose-100 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <p className="text-xs font-bold text-rose-800 leading-relaxed">
              هل أنت متأكد من حذف الفاتورة #{initialInvoice.invoiceNumber} نهائياً؟ سيتم إرجاع كميات الأصناف للمخزن وحساب العميل.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="min-h-[34px] rounded-xl bg-rose-500 px-3 text-xs font-extrabold text-white hover:bg-rose-600 disabled:opacity-50"
              >
                {deleting ? 'جاري الحذف...' : 'نعم، احذف الفاتورة'}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(false)}
                className="glass-key min-h-[34px] rounded-xl px-3 text-xs font-bold text-[#111827]"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-[#111827]/10 bg-[#f9fafb]/60 p-3">
            <div className="flex-1">
              <span className="text-[10px] font-semibold text-[#4b5563]">العميل</span>
              {isReadOnly ? (
                <p className="text-sm font-extrabold">{customerName}</p>
              ) : (
                <select
                  value={customerId || ''}
                  onChange={(e) => handleCustomerChange(e.target.value)}
                  className="mt-1 block w-full min-h-[38px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 text-xs sm:text-sm font-bold text-[#111827]"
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
              <span className="text-[10px] font-semibold text-[#4b5563]">حالة الفاتورة</span>
              <p
                className={`text-xs sm:text-sm font-extrabold ${
                  totals.status === 'paid'
                    ? 'text-[#15803d]'
                    : totals.status === 'partial'
                      ? 'text-amber-800'
                      : 'text-rose-700'
                }`}
              >
                {totals.status === 'paid'
                  ? 'خالص نقداً'
                  : totals.status === 'partial'
                    ? 'دفع جزئي + مديونية'
                    : 'مديونية بالكامل'}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs sm:text-sm font-extrabold">أصناف الفاتورة ({items.length})</h3>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => setShowAddProduct((v) => !v)}
                  className="white-key min-h-[34px] inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-extrabold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>إضافة صنف</span>
                </button>
              )}
            </div>

            {mode === 'edit' && (
              <div className="rounded-xl border border-[#111827]/10 bg-[#f9fafb]/65 px-3 py-2 text-[11px] text-[#374151] flex items-center gap-2">
                <RotateCcw className="h-3.5 w-3.5 shrink-0 text-[#15803d]" />
                <span>
                  يمكنك حذف أي صنف أو تعديل كميته وسعره لتحديث المخزن وحساب العميل فوراً.
                </span>
              </div>
            )}

            {showAddProduct && !isReadOnly && (
              <div className="rounded-2xl border border-[#111827]/14 bg-[#f9fafb]/65 p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="h-3.5 w-3.5 absolute right-3 top-3 text-[#4b5563]" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="ابحث باسم المنتج..."
                      className="w-full min-h-[38px] rounded-xl border border-[#111827]/14 bg-white/88 pr-8 pl-3 text-xs text-[#111827]"
                    />
                  </div>
                  <select
                    value={selectedCatId}
                    onChange={(e) => setSelectedCatId(e.target.value)}
                    className="min-h-[38px] rounded-xl border border-[#111827]/14 bg-white/88 px-2.5 text-xs font-bold text-[#111827]"
                  >
                    <option value="all">كل الأقسام</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="max-h-40 overflow-y-auto divide-y divide-[#111827]/10">
                  {filteredAddProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addProductToInvoice(p)}
                      className="w-full flex items-center justify-between py-2 px-2 text-right hover:bg-[#111827]/[0.04] rounded-xl"
                    >
                      <span className="text-xs font-bold">{p.name}</span>
                      <span className="font-num text-[11px] font-bold text-[#15803d]">
                        {formatMoney(p.defaultPrice)} ج.م / {UNIT_SHORT_LABELS[p.unit]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#111827]/14 p-5 text-center text-xs text-[#4b5563]">
                لا توجد أصناف في الفاتورة حالياً.
              </div>
            ) : (
              <div className="divide-y divide-[#111827]/10 border-y border-[#111827]/10">
                {items.map((item) => (
                  <div key={item.id} className="py-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-xs sm:text-sm text-[#111827]">{item.productName}</p>
                        <p className="text-[11px] font-normal text-[#6b7280] font-num tabular-nums">
                          {item.unit === 'weight' ? (
                            <span>{formatWeightAr(item.qty)}</span>
                          ) : (
                            <>
                              <span>{item.qty}</span> {UNIT_SHORT_LABELS[item.unit]}
                            </>
                          )}{' '}
                          × <span>{formatMoney(item.finalPrice)}</span> ج.م
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-num tabular-nums text-xs sm:text-sm font-bold text-[#15803d]">
                          {formatMoney(item.lineTotal)} ج.م
                        </span>
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-700 hover:bg-rose-50"
                            aria-label="حذف الصنف"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {!isReadOnly && (
                      <div className="grid grid-cols-2 gap-2 pt-0.5">
                        {item.unit === 'weight' ? (
                          <div>
                            <label className="block text-[10px] font-semibold text-[#4b5563] mb-1">
                              الوزن (كيلو.جرام)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              readOnly={isPreviewMode}
                              value={weightDrafts[item.id] ?? String(item.qty)}
                              placeholder="مثال: 13.700"
                              onFocus={(e) => guardPreviewInput(e, 'تعديل وزن الصنف')}
                              onClick={(e) => guardPreviewInput(e, 'تعديل وزن الصنف')}
                              onChange={(e) => {
                                if (isPreviewMode) return;
                                const normalized = normalizeNumericInput(e.target.value).replace(/[^0-9.]/g, '');
                                const dotIdx = normalized.indexOf('.');
                                const clean =
                                  dotIdx === -1
                                    ? normalized
                                    : normalized.slice(0, dotIdx + 1) +
                                      normalized.slice(dotIdx + 1).replace(/\./g, '');
                                setWeightDrafts((prev) => ({ ...prev, [item.id]: clean }));
                                const parsed = parseFloat(clean);
                                if (!Number.isNaN(parsed) && parsed > 0) {
                                  updateItemQty(item.id, parsed);
                                }
                              }}
                              className="w-full h-9 rounded-xl border border-[#111827]/14 bg-white/88 px-2 text-center font-num text-xs font-bold text-[#111827] outline-none focus:border-[#1faa53]"
                            />
                          </div>
                        ) : (
                          <div>
                            <label className="block text-[10px] font-semibold text-[#4b5563] mb-1">
                              الكمية ({UNIT_SHORT_LABELS[item.unit]})
                            </label>
                            <div className="flex items-center rounded-xl border border-[#111827]/14 bg-white/88">
                              <button
                                type="button"
                                onClick={() => updateItemQty(item.id, Math.max(1, item.qty - 1))}
                                className="h-9 w-8 flex items-center justify-center hover:bg-[#111827]/[0.06]"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <input
                                type="text"
                                inputMode="numeric"
                                readOnly={isPreviewMode}
                                value={item.qty}
                                onFocus={(e) => guardPreviewInput(e, 'تعديل كمية الصنف')}
                                onClick={(e) => guardPreviewInput(e, 'تعديل كمية الصنف')}
                                onChange={(e) => {
                                  if (isPreviewMode) return;
                                  updateItemQty(
                                    item.id,
                                    parseFloat(normalizeNumericInput(e.target.value)) || 0
                                  );
                                }}
                                className="w-full bg-transparent text-center font-num text-xs font-bold outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => updateItemQty(item.id, item.qty + 1)}
                                className="h-9 w-8 flex items-center justify-center hover:bg-[#111827]/[0.06]"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        )}

                        <div>
                          <label className="block text-[10px] font-semibold text-[#4b5563] mb-1">
                            سعر الصنف (ج.م)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            readOnly={isPreviewMode}
                            value={item.finalPrice}
                            onFocus={(e) => guardPreviewInput(e, 'تعديل سعر الصنف')}
                            onClick={(e) => guardPreviewInput(e, 'تعديل سعر الصنف')}
                            onChange={(e) => {
                              if (isPreviewMode) return;
                              updateItemFinalPrice(item.id, Number(e.target.value) || 0);
                            }}
                            className="w-full h-9 rounded-xl border border-[#111827]/14 bg-white/88 px-2 text-center font-num text-xs font-bold text-[#15803d]"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Totals + Invoice-Level Discount + Old/New Balance (Calm Matte Olive Card) */}
          <div className="rounded-2xl emerald-key p-3.5 space-y-2.5">
            {!isReadOnly && (
              <div className="flex items-center justify-between gap-3">
                <label className="text-[11px] font-bold text-[#1f2937]">
                  خصم إضافي على الفاتورة (ج.م):
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  readOnly={isPreviewMode}
                  value={invoiceDiscountInput}
                  onFocus={(e) => guardPreviewInput(e, 'إضافة خصم على الفاتورة')}
                  onClick={(e) => guardPreviewInput(e, 'إضافة خصم على الفاتورة')}
                  onChange={(e) => {
                    if (isPreviewMode) return;
                    setInvoiceDiscountInput(e.target.value);
                  }}
                  className="w-24 h-8 rounded-xl bg-white/88 border border-[#111827]/14 text-center font-num text-xs font-bold text-[#111827]"
                />
              </div>
            )}

            <div className="flex items-center justify-between border-t border-[#111827]/14 pt-2 text-sm sm:text-base font-extrabold">
              <span>صافي الفاتورة ({tradeName})</span>
              <span className="font-num">{formatMoney(totals.totalAmount)} ج.م</span>
            </div>

            {!isReadOnly ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold">المدفوع الآن (ج.م):</label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPaidAmountInput(String(totals.totalAmount))}
                      className="min-h-[30px] rounded-lg bg-white text-[#0B1610] px-2.5 text-[11px] font-extrabold"
                    >
                      كامل المبلغ
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaidAmountInput('0')}
                      className="min-h-[30px] rounded-lg border border-[#111827]/22 px-2.5 text-[11px] font-bold text-[#111827]"
                    >
                      مديونية بالكامل
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  min="0"
                  max={totals.totalAmount}
                  step="1"
                  readOnly={isPreviewMode}
                  value={paidAmountInput}
                  onFocus={(e) => guardPreviewInput(e, 'تعديل المبلغ المدفوع')}
                  onClick={(e) => guardPreviewInput(e, 'تعديل المبلغ المدفوع')}
                  onChange={(e) => {
                    if (isPreviewMode) return;
                    setPaidAmountInput(e.target.value);
                  }}
                  className="w-full min-h-[42px] rounded-xl bg-white/88 border border-[#111827]/18 px-3 text-center font-num text-base font-extrabold text-[#111827]"
                />

                <div className="rounded-xl bg-[#f9fafb]/60 p-2.5 space-y-1 text-[11px] font-semibold">
                  <div className="flex items-center justify-between">
                    <span>المتبقي من الفاتورة الحالية:</span>
                    <span className="font-num text-xs font-extrabold">
                      {formatMoney(totals.remainingAmount)} ج.م
                    </span>
                  </div>
                  {customerId && !repMode && (
                    <>
                      <div className="flex items-center justify-between text-[#374151]">
                        <span>الحساب القديم على العميل:</span>
                        <span className="font-num">{formatMoney(customerPreviousBalance)} ج.م</span>
                      </div>
                      <div className="flex items-center justify-between border-t border-[#111827]/14 pt-1 text-xs font-extrabold">
                        <span>إجمالي اللي عليه بعد الفاتورة:</span>
                        <span className="font-num text-sm">{formatMoney(totalAfterInvoice)} ج.م</span>
                      </div>
                    </>
                  )}
                </div>

                <input
                  type="text"
                  readOnly={isPreviewMode}
                  value={notes}
                  onFocus={(e) => guardPreviewInput(e, 'كتابة ملاحظات الفاتورة')}
                  onClick={(e) => guardPreviewInput(e, 'كتابة ملاحظات الفاتورة')}
                  onChange={(e) => {
                    if (isPreviewMode) return;
                    setNotes(e.target.value);
                  }}
                  placeholder="ملاحظات على الفاتورة (اختياري)..."
                  className="w-full min-h-[38px] rounded-xl bg-white/85 border border-[#111827]/14 px-3 text-xs text-[#111827] placeholder:text-[#6b7280]"
                />
              </div>
            ) : (
              <div className="border-t border-[#111827]/14 pt-2 space-y-1 text-xs font-bold">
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
          <div className="shrink-0 border-t border-[#111827]/10 bg-[#121E17] p-3.5 pb-[calc(0.9rem+env(safe-area-inset-bottom,0px))] flex items-center gap-2">
            {onDelete && mode === 'edit' && (
              <button
                type="button"
                disabled={saving || deleting}
                onClick={() => setConfirmDelete(true)}
                className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-950/45 px-3.5 text-xs font-extrabold text-rose-800 hover:bg-rose-900/55 shrink-0"
              >
                <Trash2 className="h-4 w-4" />
                <span>حذف الفاتورة</span>
              </button>
            )}
            <button
              type="button"
              disabled={saving || deleting || (mode === 'checkout' && items.length === 0)}
              onClick={handleSubmit}
              className="white-key flex-1 min-h-[44px] flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold disabled:opacity-40"
            >
              <Check className="h-4 w-4" />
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
        {showShareModal && (
          <ShareSheetModal
            tradeName={tradeName}
            target={{
              type: 'invoice',
              invoice: {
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
                notes,
              },
              previousBalance: customerPreviousBalance,
              customerPhone: customers.find((c) => c.id === customerId)?.phone,
            }}
            onClose={() => setShowShareModal(false)}
          />
        )}
      </div>
    </div>
  );
};
