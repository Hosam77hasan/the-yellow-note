import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  ChevronDown,
  FileText,
  Minus,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  Category,
  Customer,
  Invoice,
  InvoiceItem,
  Payment,
  Product,
  ReturnRecord,
  UnitType,
} from '../types/ledger';
import { UNIT_SHORT_LABELS } from '../types/ledger';
import {
  formatDateAr,
  formatMoney,
  formatWeightAr,
  normalizeNumericInput,
  toLocalYyyyMmDd,
} from '../utils/formatters';
import {
  computeCustomerBalance,
  getNextInvoiceNumber,
  peekNextInvoiceNumber,
  saveCustomer,
  saveInvoiceWithStock,
} from '../db/ledgerDb';
import { InvoiceEditorModal } from './InvoiceEditorModal';

interface NewSaleTabProps {
  tradeName: string;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  returns: ReturnRecord[];
  selectedCustomerId: string | null;
  onSelectCustomerId: (id: string | null) => void;
  onDataChanged: () => Promise<void>;
  isPreviewMode?: boolean;
  onPromptRealSetup?: (actionLabel?: string) => void;
  repMode?: boolean;
  activeRep?: { id: string; name: string } | null;
}

interface SelectedSaleEntry {
  product: Product;
  unit: UnitType;
  qty: number;
  qtyText: string;
  customPrice: number;
  priceText: string;
}

interface CheckoutState {
  draft: Invoice;
  previousBalance: number;
}

export const NewSaleTab: React.FC<NewSaleTabProps> = ({
  tradeName,
  categories,
  products,
  customers,
  invoices,
  payments,
  returns,
  selectedCustomerId,
  onSelectCustomerId,
  onDataChanged,
  isPreviewMode = false,
  onPromptRealSetup,
  repMode = false,
  activeRep = null,
}) => {
  // Opened category sections
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    if (categories[0]) init[categories[0].id] = true;
    return init;
  });

  const maxKnownInvoiceNum = useMemo(
    () => invoices.reduce((m, i) => Math.max(m, i.invoiceNumber || 0), 1000),
    [invoices]
  );

  // Preview of next invoice number for the paper header
  const [previewInvNum, setPreviewInvNum] = useState<number>(() => maxKnownInvoiceNum + 1);

  useEffect(() => {
    if (isPreviewMode) {
      setPreviewInvNum(1003);
    } else {
      peekNextInvoiceNumber(maxKnownInvoiceNum)
        .then(setPreviewInvNum)
        .catch(() => setPreviewInvNum((prev) => Math.max(prev, maxKnownInvoiceNum + 1)));
    }
  }, [isPreviewMode, maxKnownInvoiceNum]);

  // Selected items on the paper invoice keyed by product.id
  const [selectedMap, setSelectedMap] = useState<Record<string, SelectedSaleEntry>>({});
  const [searchQuery, setSearchQuery] = useState('');

  // Customer Picker Modal when tapping "باسم:" on the paper OR when finishing without customer
  const [customerModalMode, setCustomerModalMode] = useState<'none' | 'pick' | 'checkout_assign'>('none');
  const [custModalTab, setCustModalTab] = useState<'existing' | 'new'>('existing');
  const [customerSearch, setCustomerSearch] = useState('');
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [showOptionalCustFields, setShowOptionalCustFields] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);

  // Invoice checkout modal
  const [checkoutState, setCheckoutState] = useState<CheckoutState | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const selectedCustomerOldBalance = useMemo(() => {
    if (!selectedCustomer) return 0;
    return computeCustomerBalance(selectedCustomer.id, invoices, payments, returns).remainingDebt;
  }, [selectedCustomer, invoices, payments, returns]);

  const enrichedCustomerList = useMemo(() => {
    const q = customerSearch.trim();
    return customers
      .filter((c) => !q || c.name.includes(q) || c.phone.includes(q))
      .map((c) => ({
        customer: c,
        balance: computeCustomerBalance(c.id, invoices, payments, returns).remainingDebt,
      }));
  }, [customers, customerSearch, invoices, payments, returns]);

  const selectedList = useMemo(() => Object.values(selectedMap), [selectedMap]);

  const orderTotals = useMemo(() => {
    const total = selectedList.reduce((s, e) => s + e.customPrice * e.qty, 0);
    return {
      count: selectedList.length,
      total: Math.round(total * 100) / 100,
    };
  }, [selectedList]);

  const toggleCategory = (catId: string) => {
    setOpenCategories((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const toggleProductCheck = (product: Product) => {
    if (isPreviewMode) {
      onPromptRealSetup?.('تحديد أصناف وإنشاء فاتورة');
      return;
    }
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[product.id]) {
        delete next[product.id];
      } else {
        next[product.id] = {
          product,
          unit: product.unit,
          qty: 1,
          qtyText: '1',
          customPrice: product.defaultPrice,
          priceText: String(product.defaultPrice),
        };
      }
      return next;
    });
  };

  const removeSelectedItem = (productId: string) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  const updateSelectedQty = (productId: string, nextQty: number) => {
    const clean = Math.max(1, Math.round(nextQty));
    setSelectedMap((prev) => {
      const cur = prev[productId];
      if (!cur) return prev;
      return {
        ...prev,
        [productId]: { ...cur, qty: clean, qtyText: String(clean) },
      };
    });
  };

  const updateSelectedQtyText = (productId: string, rawText: string) => {
    const normalized = normalizeNumericInput(rawText);
    setSelectedMap((prev) => {
      const cur = prev[productId];
      if (!cur) return prev;
      const parsed = parseFloat(normalized);
      const validQty = !Number.isNaN(parsed) && parsed > 0 ? Math.round(parsed * 1000) / 1000 : 0;
      return { ...prev, [productId]: { ...cur, qtyText: rawText, qty: validQty } };
    });
  };

  const updateSelectedWeightText = (productId: string, rawText: string) => {
    const normalized = normalizeNumericInput(rawText).replace(/[^0-9.]/g, '');
    const dotIdx = normalized.indexOf('.');
    const cleanText =
      dotIdx === -1
        ? normalized
        : normalized.slice(0, dotIdx + 1) + normalized.slice(dotIdx + 1).replace(/\./g, '');

    setSelectedMap((prev) => {
      const cur = prev[productId];
      if (!cur) return prev;
      const parsed = parseFloat(cleanText);
      const validQty = !Number.isNaN(parsed) && parsed > 0 ? Math.round(parsed * 1000) / 1000 : 0;
      return {
        ...prev,
        [productId]: {
          ...cur,
          qtyText: cleanText,
          qty: validQty,
        },
      };
    });
  };

  const updateSelectedUnit = (productId: string, unit: UnitType) => {
    setSelectedMap((prev) => {
      const cur = prev[productId];
      if (!cur) return prev;
      if (unit === 'weight') {
        const weightVal = cur.qty > 0 ? Math.round(cur.qty * 1000) / 1000 : 1;
        return {
          ...prev,
          [productId]: {
            ...cur,
            unit,
            qty: weightVal,
            qtyText: String(weightVal),
          },
        };
      }
      const rounded = Math.max(1, Math.round(cur.qty || 1));
      return {
        ...prev,
        [productId]: { ...cur, unit, qty: rounded, qtyText: String(rounded) },
      };
    });
  };

  const updateSelectedPriceText = (productId: string, rawText: string) => {
    const norm = normalizeNumericInput(rawText).replace(/[^0-9.]/g, '');
    const parsed = parseFloat(norm);
    const clean = !Number.isNaN(parsed) && parsed >= 0 ? parsed : 0;
    setSelectedMap((prev) => {
      const cur = prev[productId];
      if (!cur) return prev;
      return { ...prev, [productId]: { ...cur, priceText: norm, customPrice: clean } };
    });
  };

  const buildDraftForCustomer = async (
    custId: string | null,
    custName: string,
    previousBalance: number
  ) => {
    const validEntries = selectedList.filter((e) => e.qty > 0);
    if (validEntries.length === 0) return;

    const invoiceNumber = isPreviewMode
      ? 1003
      : await peekNextInvoiceNumber(maxKnownInvoiceNum).catch(() =>
          Math.max(previewInvNum, maxKnownInvoiceNum + 1)
        );
    setPreviewInvNum(invoiceNumber);
    const nowIso = new Date().toISOString();

    const items: InvoiceItem[] = validEntries.map((entry, idx) => {
      const disc = Math.max(
        0,
        Math.round((entry.product.defaultPrice - entry.customPrice) * 100) / 100
      );
      const lineTotal = Math.round(entry.customPrice * entry.qty * 100) / 100;
      return {
        id: `item-${Date.now()}-${idx}`,
        productId: entry.product.id,
        productName: entry.product.name,
        unit: entry.unit,
        qty: entry.qty,
        defaultPrice: entry.product.defaultPrice,
        finalPrice: entry.customPrice,
        discountAmount: disc,
        lineTotal,
      };
    });

    const subtotal = items.reduce((s, it) => s + it.defaultPrice * it.qty, 0);
    const totalAmount = items.reduce((s, it) => s + it.lineTotal, 0);
    const totalDiscount = Math.max(0, Math.round((subtotal - totalAmount) * 100) / 100);
    const roundedTotal = Math.round(totalAmount * 100) / 100;

    const draft: Invoice = {
      id: `inv-${Date.now()}`,
      invoiceNumber,
      customerId: custId,
      customerName: custName,
      repId: activeRep?.id || null,
      repName: activeRep?.name || null,
      items,
      subtotal: Math.round(subtotal * 100) / 100,
      totalDiscount,
      invoiceDiscount: 0,
      totalAmount: roundedTotal,
      paidAmount: roundedTotal,
      remainingAmount: 0,
      status: 'paid',
      notes: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setCheckoutState({ draft, previousBalance: repMode ? 0 : previousBalance });
  };

  const openCustomerModal = (mode: 'pick' | 'checkout_assign') => {
    setCustomerSearch('');
    setNewCustName('');
    setNewCustPhone('');
    setNewCustAddress('');
    setShowOptionalCustFields(false);
    setCustModalTab(customers.length > 0 && mode === 'pick' ? 'existing' : 'existing');
    setCustomerModalMode(mode);
  };

  const handleCompleteInvoice = async () => {
    if (isPreviewMode) {
      onPromptRealSetup?.('إتمام وإصدار الفاتورة');
      return;
    }
    const validEntries = selectedList.filter((e) => e.qty > 0);
    if (validEntries.length === 0) return;

    if (selectedCustomer) {
      await buildDraftForCustomer(
        selectedCustomer.id,
        selectedCustomer.name,
        selectedCustomerOldBalance
      );
      return;
    }

    openCustomerModal('checkout_assign');
  };

  const handleCreateCustomerFromModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreviewMode) {
      setCustomerModalMode('none');
      onPromptRealSetup?.('إضافة عميل جديد');
      return;
    }
    if (!newCustName.trim() || savingCustomer) return;
    setSavingCustomer(true);
    try {
      const cust: Customer = {
        id: `cust-${Date.now()}`,
        name: newCustName.trim(),
        phone: newCustPhone.trim(),
        address: newCustAddress.trim(),
        notes: '',
        createdAt: new Date().toISOString(),
      };
      await saveCustomer(cust);
      await onDataChanged();
      onSelectCustomerId(cust.id);
      const wasCheckout = customerModalMode === 'checkout_assign';
      setCustomerModalMode('none');
      setNewCustName('');
      setNewCustPhone('');
      setNewCustAddress('');
      if (wasCheckout) {
        await buildDraftForCustomer(cust.id, cust.name, 0);
      }
    } finally {
      setSavingCustomer(false);
    }
  };

  const q = searchQuery.trim();
  const todayLabel = formatDateAr(toLocalYyyyMmDd());

  return (
    <div className="space-y-3 pb-8">
      {toastMsg && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[70] rounded-xl bg-[#0B1610] px-4 py-2 text-xs font-extrabold text-white shadow-xl border border-[#6CC497]/40">
          {toastMsg}
        </div>
      )}

      {/* Tall Crisp White Paper Invoice Sheet */}
      <div className="mx-auto max-w-2xl bg-[#FAFAFA] text-[#111827] rounded-2xl sm:rounded-3xl shadow-2xl border border-neutral-200 overflow-hidden">
        {/* Top Green Accent Strip like Printed Stationery */}
        <div className="h-2 w-full bg-[#1E4D36]" />

        {/* Paper Invoice Header (Logo + Cash Dash + Trade Name + Date + Invoice #) */}
        <div className="px-4 sm:px-6 pt-4 pb-3 flex items-start justify-between gap-3 border-b-2 border-dashed border-neutral-300">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={repMode ? './rep-emblem-192.png' : './cd-emblem-192.png'}
              alt="Cash Dash"
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded-xl object-contain shrink-0"
            />
            <div className="min-w-0">
              <p dir="ltr" className="text-base sm:text-lg font-extrabold tracking-tight text-[#0B1610] leading-none text-right">
                Cash Dash
              </p>
              <p className="text-xs font-bold text-neutral-600 truncate mt-1">
                {tradeName}
              </p>
              {activeRep && (
                <p className="text-[11px] font-extrabold text-[#1E4D36] truncate mt-0.5">
                  المندوب: {activeRep.name}
                </p>
              )}
            </div>
          </div>

          <div className="text-left shrink-0">
            <p className="text-xs sm:text-sm font-extrabold text-[#1E4D36]">
              فاتورة مبيعات
            </p>
            <p className="font-num text-xs font-extrabold text-neutral-800 mt-0.5">
              #{previewInvNum}
            </p>
            <p className="text-[10px] font-semibold text-neutral-500 mt-0.5">
              {todayLabel}
            </p>
          </div>
        </div>

        {/* Paper Customer Field ("باسم:") */}
        <div className="px-4 sm:px-6 py-3 bg-white border-b border-neutral-200">
          <button
            type="button"
            onClick={() => openCustomerModal('pick')}
            className="w-full rounded-xl border border-neutral-300 hover:border-[#1E4D36] bg-neutral-50/70 px-3.5 py-2.5 text-right flex items-center justify-between gap-3 transition"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-extrabold text-neutral-500">باسم:</span>
                <span
                  className={`text-sm sm:text-base font-extrabold truncate ${
                    selectedCustomer ? 'text-[#0B1610]' : 'text-[#1E4D36]'
                  }`}
                >
                  {selectedCustomer
                    ? selectedCustomer.name
                    : 'اضغط لاختيار العميل (من عملائي / عميل جديد)'}
                </span>
              </div>
              {selectedCustomer && !repMode && (
                <p className="text-[11px] font-bold text-neutral-600 mt-0.5">
                  الحساب القديم:{' '}
                  <span
                    className={`font-num font-extrabold ${
                      selectedCustomerOldBalance > 0 ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {formatMoney(selectedCustomerOldBalance)} ج.م
                  </span>
                </p>
              )}
            </div>
            <span className="shrink-0 rounded-lg bg-[#1E4D36] text-white px-2.5 py-1 text-[11px] font-extrabold">
              {selectedCustomer ? 'تغيير' : 'تحديد'}
            </span>
          </button>
        </div>

        {/* Paper Invoice Selected Items Table */}
        <div className="px-4 sm:px-6 py-3.5 bg-white border-b-2 border-dashed border-neutral-300 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-neutral-500 border-b border-neutral-200 pb-1.5">
            <span>تفاصيل الأصناف في الفاتورة ({orderTotals.count})</span>
            <span>الإجمالي</span>
          </div>

          {selectedList.length === 0 ? (
            <div className="py-5 text-center text-xs font-semibold text-neutral-500">
              لم تتم إضافة أصناف بعد — اختر القسم والمنتجات بالأسفل لملء الفاتورة
            </div>
          ) : (
            <div className="space-y-2.5">
              {selectedList.map((entry) => {
                const prod = entry.product;
                const lineTotal = Math.round((entry.qty || 0) * entry.customPrice * 100) / 100;

                return (
                  <div
                    key={prod.id}
                    className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-extrabold text-[#0B1610] truncate">
                          {prod.name}
                        </p>
                        <p className="text-[11px] text-neutral-600">
                          {entry.unit === 'weight'
                            ? `${formatWeightAr(entry.qty)} × ${formatMoney(entry.customPrice)} ج.م`
                            : `${entry.qty || 0} ${UNIT_SHORT_LABELS[entry.unit]} × ${formatMoney(entry.customPrice)} ج.م`}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-num text-xs sm:text-sm font-extrabold text-[#1E4D36]">
                          {formatMoney(lineTotal)} ج.م
                        </span>
                        <button
                          type="button"
                          onClick={() => removeSelectedItem(prod.id)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50"
                          aria-label={`إزالة ${prod.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Unit Selector */}
                    <div className="flex items-center gap-1.5">
                      {(['piece', 'weight', 'carton'] as UnitType[]).map((u) => {
                        const activeUnit = entry.unit === u;
                        return (
                          <button
                            key={u}
                            type="button"
                            onClick={() => updateSelectedUnit(prod.id, u)}
                            className={`flex-1 min-h-[28px] rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1 transition ${
                              activeUnit
                                ? 'bg-[#0B1610] text-white'
                                : 'bg-white border border-neutral-300 text-neutral-700'
                            }`}
                          >
                            {activeUnit && <Check className="h-3 w-3 stroke-[3]" />}
                            <span>{u === 'weight' ? 'وزن (كجم)' : UNIT_SHORT_LABELS[u]}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Qty / Weight + Unit Price Inputs */}
                    {entry.unit === 'weight' ? (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-12 gap-2 items-end">
                          <div className="col-span-7">
                            <label className="block text-[10px] font-bold text-neutral-600 mb-1">
                              الوزن (كيلو.جرام — مثال 13.700)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={entry.qtyText}
                              onChange={(e) => updateSelectedWeightText(prod.id, e.target.value)}
                              placeholder="مثال: 13.700"
                              className="w-full h-9 rounded-lg border border-neutral-300 bg-white px-2.5 text-center font-num text-sm font-extrabold text-[#0B1610] outline-none focus:border-[#1E4D36]"
                            />
                          </div>
                          <div className="col-span-5">
                            <label className="block text-[10px] font-bold text-neutral-600 mb-1 text-center">
                              سعر الكيلو
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={entry.priceText}
                              onChange={(e) => updateSelectedPriceText(prod.id, e.target.value)}
                              className="w-full h-9 rounded-lg border border-[#1E4D36]/40 bg-white px-2 text-center font-num text-sm font-extrabold text-[#1E4D36] outline-none"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-neutral-600 bg-white rounded-lg border border-neutral-200 px-2 py-1">
                          <span>{formatWeightAr(entry.qty)}</span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = entry.qtyText.includes('.')
                                ? entry.qtyText
                                : `${entry.qtyText || '0'}.`;
                              updateSelectedWeightText(prod.id, next);
                            }}
                            className="rounded-md border border-neutral-300 bg-neutral-100 px-2 py-0.5 text-[10px] font-bold text-neutral-800"
                          >
                            علامة (.)
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-12 gap-2 items-end">
                        <div className="col-span-7">
                          <label className="block text-[10px] font-bold text-neutral-600 mb-1">
                            {entry.unit === 'carton' ? 'كم كرتونة؟' : 'كم قطعة؟'}
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => updateSelectedQty(prod.id, entry.qty - 1)}
                              className="h-9 w-9 flex items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-800 shrink-0"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={entry.qtyText}
                              onChange={(e) => updateSelectedQtyText(prod.id, e.target.value)}
                              className="w-full h-9 rounded-lg border border-neutral-300 bg-white text-center font-num text-sm font-extrabold text-[#0B1610] outline-none focus:border-[#1E4D36]"
                            />
                            <button
                              type="button"
                              onClick={() => updateSelectedQty(prod.id, entry.qty + 1)}
                              className="h-9 w-9 flex items-center justify-center rounded-lg bg-[#1E4D36] text-white shrink-0"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="col-span-5">
                          <label className="block text-[10px] font-bold text-neutral-600 mb-1 text-center">
                            {entry.unit === 'carton' ? 'سعر الكرتونة' : 'سعر القطعة'}
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={entry.priceText}
                            onChange={(e) => updateSelectedPriceText(prod.id, e.target.value)}
                            className="w-full h-9 rounded-lg border border-[#1E4D36]/40 bg-white text-center font-num text-sm font-extrabold text-[#1E4D36] outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Category & Product Selector Inside the Invoice Flow (No "قسم جديد" button) */}
        <div className="px-4 sm:px-6 py-4 space-y-3 bg-[#F4F5F4]">
          <div className="flex items-center justify-between">
            <h3 className="text-xs sm:text-sm font-extrabold text-[#0B1610]">
              اختر القسم والمنتجات لإضافتها للفاتورة
            </h3>
          </div>

          <div className="relative">
            <Search className="h-4 w-4 absolute right-3 top-3 text-neutral-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث سريع عن منتج..."
              className="w-full min-h-[40px] rounded-xl border border-neutral-300 bg-white pr-9 pl-3 text-xs sm:text-sm font-semibold text-[#0B1610] placeholder:text-neutral-400 outline-none focus:border-[#1E4D36]"
            />
          </div>

          {categories.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-300 bg-white p-5 text-center space-y-1">
              <p className="text-xs font-extrabold text-neutral-800">لا توجد أقسام أو منتجات بعد</p>
              <p className="text-[11px] text-neutral-500">
                {repMode
                  ? 'لم يقم صاحب العمل بإضافة أقسام أو منتجات بعد.'
                  : 'أضف الأقسام والمنتجات من شاشة «منتجاتي» لتظهر هنا أثناء إنشاء الفاتورة.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {categories.map((cat) => {
                const catProducts = products.filter(
                  (p) => p.categoryId === cat.id && (!q || p.name.includes(q))
                );
                if (q && catProducts.length === 0) return null;

                const isOpen = q ? true : Boolean(openCategories[cat.id]);
                const selectedCountInCat = catProducts.filter((p) => Boolean(selectedMap[p.id])).length;

                return (
                  <div
                    key={cat.id}
                    className="rounded-xl border border-neutral-200 bg-white overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => toggleCategory(cat.id)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-right hover:bg-neutral-50 transition"
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`h-5 w-5 rounded-md border flex items-center justify-center transition ${
                            isOpen || selectedCountInCat > 0
                              ? 'border-[#1E4D36] bg-[#1E4D36] text-white'
                              : 'border-neutral-300 bg-neutral-100'
                          }`}
                        >
                          {(isOpen || selectedCountInCat > 0) && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                        </div>
                        <div>
                          <h4 className="text-xs sm:text-sm font-extrabold text-[#0B1610]">
                            {cat.name}
                          </h4>
                          <p className="text-[10px] text-neutral-500">
                            <span className="font-num">{catProducts.length}</span> منتج
                            {selectedCountInCat > 0 && (
                              <span className="text-[#1E4D36] font-bold">
                                {' · '}محدد <span className="font-num">{selectedCountInCat}</span>
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                      <ChevronDown
                        className={`h-4 w-4 text-neutral-500 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          className="overflow-hidden border-t border-neutral-200"
                        >
                          <div className="p-2 space-y-1.5 bg-neutral-50/70">
                            {catProducts.length === 0 ? (
                              <p className="py-2 text-center text-xs text-neutral-500">
                                لا توجد منتجات داخل هذا القسم بعد.
                              </p>
                            ) : (
                              catProducts.map((prod) => {
                                const entry = selectedMap[prod.id];
                                const isChecked = Boolean(entry);

                                return (
                                  <button
                                    key={prod.id}
                                    type="button"
                                    onClick={() => toggleProductCheck(prod)}
                                    className={`w-full p-2.5 rounded-xl border flex items-center justify-between gap-2 text-right transition ${
                                      isChecked
                                        ? 'border-[#1E4D36] bg-[#E8F3EC]'
                                        : 'border-neutral-200 bg-white hover:border-neutral-300'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <div
                                        className={`h-5 w-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                                          isChecked
                                            ? 'border-[#1E4D36] bg-[#1E4D36] text-white'
                                            : 'border-neutral-300 bg-white'
                                        }`}
                                      >
                                        {isChecked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                                      </div>
                                      <div className="min-w-0">
                                        <p className="text-xs sm:text-sm font-extrabold text-[#0B1610] truncate">
                                          {prod.name}
                                        </p>
                                        <p className="text-[10px] text-neutral-500">
                                          متوفر: <span className="font-num font-bold">{prod.stockQty}</span>{' '}
                                          {UNIT_SHORT_LABELS[prod.unit]}
                                        </p>
                                      </div>
                                    </div>
                                    <div className="text-left shrink-0">
                                      <span className="font-num text-xs sm:text-sm font-extrabold text-[#1E4D36]">
                                        {formatMoney(isChecked ? entry.customPrice : prod.defaultPrice)}
                                      </span>
                                      <span className="block text-[10px] text-neutral-500">
                                        ج.م / {UNIT_SHORT_LABELS[isChecked ? entry.unit : prod.unit]}
                                      </span>
                                    </div>
                                  </button>
                                );
                              })
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Paper Invoice Summary & "إتمام الفاتورة" CTA */}
        <div className="px-4 sm:px-6 py-4 bg-white border-t-2 border-dashed border-neutral-300 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="block text-[11px] font-bold text-neutral-500">
                إجمالي الفاتورة ({orderTotals.count} صنف)
              </span>
              <span className="text-xs font-bold text-neutral-700">
                باسم: {selectedCustomer ? selectedCustomer.name : 'لم يُحدد بعد'}
              </span>
            </div>
            <span className="font-num text-xl sm:text-2xl font-extrabold text-[#0B1610]">
              {formatMoney(orderTotals.total)} ج.م
            </span>
          </div>

          <button
            type="button"
            disabled={orderTotals.count === 0}
            onClick={handleCompleteInvoice}
            className="w-full min-h-[48px] rounded-2xl bg-[#0B1610] hover:bg-[#16291F] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg transition disabled:opacity-40"
          >
            <FileText className="h-4 w-4 text-[#6CC497]" />
            <span>إتمام الفاتورة</span>
          </button>
        </div>
      </div>

      {/* Unified Customer Selection Modal (triggered from "باسم:" OR upon "إتمام الفاتورة") */}
      {customerModalMode !== 'none' && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setCustomerModalMode('none')}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel flex max-h-[92dvh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-3xl text-[#E8F0EC]"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#E8F0EC]">
                  {customerModalMode === 'checkout_assign'
                    ? 'الفاتورة باسم مين؟'
                    : 'تحديد العميل في الفاتورة'}
                </h3>
                <p className="text-[11px] text-[#8CA697]">
                  اختر عميلاً سابقاً من عملائك أو أضف عميلاً جديداً
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomerModalMode('none')}
                className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tabs: من عملائي (سابق) | عميل جديد */}
            <div className="p-3 border-b border-white/10 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCustModalTab('existing')}
                className={`min-h-[40px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                  custModalTab === 'existing'
                    ? 'emerald-key text-white'
                    : 'glass-key text-[#9BB3A4]'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>من عملائي ({customers.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setCustModalTab('new')}
                className={`min-h-[40px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                  custModalTab === 'new'
                    ? 'emerald-key text-white'
                    : 'glass-key text-[#9BB3A4]'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>عميل جديد</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-3">
              {custModalTab === 'existing' ? (
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search className="h-4 w-4 absolute right-3 top-2.5 text-[#8CA697]" />
                    <input
                      type="text"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="ابحث باسم المحل أو العميل..."
                      className="w-full min-h-[38px] rounded-xl border border-white/15 bg-[#0C1510] pr-9 pl-3 text-xs sm:text-sm text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                    />
                  </div>
                  <div className="divide-y divide-white/10 max-h-[45dvh] overflow-y-auto rounded-xl border border-white/10 bg-black/20">
                    {enrichedCustomerList.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[#8CA697]">
                        لا يوجد عملاء بعد — اضغط على «عميل جديد» لإضافة الاسم.
                      </p>
                    ) : (
                      enrichedCustomerList.map(({ customer, balance }) => (
                        <button
                          key={customer.id}
                          type="button"
                          onClick={async () => {
                            if (isPreviewMode) {
                              setCustomerModalMode('none');
                              onPromptRealSetup?.('اختيار عميل للفاتورة');
                              return;
                            }
                            onSelectCustomerId(customer.id);
                            const wasCheckout = customerModalMode === 'checkout_assign';
                            setCustomerModalMode('none');
                            if (wasCheckout) {
                              await buildDraftForCustomer(customer.id, customer.name, balance);
                            }
                          }}
                          className="w-full p-3 flex items-center justify-between gap-2.5 text-right hover:bg-white/5"
                        >
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-extrabold text-[#E8F0EC] truncate">
                              {customer.name}
                            </p>
                            <p className="text-[11px] text-[#8CA697] truncate">
                              {customer.phone || customer.address || 'عميل مسجل'}
                            </p>
                          </div>
                          {!repMode && (
                            <div className="text-left shrink-0">
                              <span className="block text-[10px] text-[#8CA697]">الحساب القديم</span>
                              <span
                                className={`font-num text-xs font-extrabold ${
                                  balance > 0 ? 'text-rose-300' : 'text-[#6CC497]'
                                }`}
                              >
                                {formatMoney(balance)} ج.م
                              </span>
                            </div>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <form onSubmit={handleCreateCustomerFromModal} className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
                      اسم العميل أو المحل *
                    </label>
                    <input
                      required
                      autoFocus
                      type="text"
                      value={newCustName}
                      onChange={(e) => setNewCustName(e.target.value)}
                      placeholder="اكتب اسم العميل..."
                      className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs sm:text-sm font-semibold text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowOptionalCustFields((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#6CC497] hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>
                      {showOptionalCustFields
                        ? 'إخفاء البيانات الإضافية'
                        : 'إضافة رقم الهاتف والعنوان (اختياري)'}
                    </span>
                  </button>

                  {showOptionalCustFields && (
                    <div className="space-y-2.5 rounded-xl border border-white/10 bg-black/20 p-3">
                      <div>
                        <label className="block text-[11px] font-bold text-[#9BB3A4] mb-1">
                          رقم الهاتف (اختياري)
                        </label>
                        <input
                          type="tel"
                          value={newCustPhone}
                          onChange={(e) => setNewCustPhone(e.target.value)}
                          placeholder="مثال: 010..."
                          className="w-full min-h-[38px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs sm:text-sm font-num text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#9BB3A4] mb-1">
                          العنوان (اختياري)
                        </label>
                        <input
                          type="text"
                          value={newCustAddress}
                          onChange={(e) => setNewCustAddress(e.target.value)}
                          placeholder="العنوان أو المنطقة..."
                          className="w-full min-h-[38px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs sm:text-sm text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={savingCustomer}
                    className="white-key w-full min-h-[44px] rounded-2xl text-xs sm:text-sm font-extrabold disabled:opacity-60"
                  >
                    {savingCustomer
                      ? 'جاري الحفظ...'
                      : customerModalMode === 'checkout_assign'
                        ? 'حفظ الاسم وإكمال الفاتورة'
                        : 'تحديد العميل في الفاتورة'}
                  </button>
                </form>
              )}

              <div className="pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={async () => {
                    if (isPreviewMode) {
                      setCustomerModalMode('none');
                      onPromptRealSetup?.('عميل نقدي مباشر');
                      return;
                    }
                    const wasCheckout = customerModalMode === 'checkout_assign';
                    onSelectCustomerId(null);
                    setCustomerModalMode('none');
                    if (wasCheckout) {
                      await buildDraftForCustomer(null, 'عميل نقدي مباشر', 0);
                    }
                  }}
                  className="glass-key w-full min-h-[40px] rounded-xl text-xs font-bold text-[#9BB3A4] hover:text-white flex items-center justify-center gap-1.5"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>عميل نقدي مباشر (بدون تسجيل عميل)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Invoice Checkout Modal */}
      {checkoutState && (
        <InvoiceEditorModal
          mode="checkout"
          tradeName={tradeName}
          initialInvoice={checkoutState.draft}
          customerPreviousBalance={checkoutState.previousBalance}
          categories={categories}
          products={products}
          customers={customers}
          isPreviewMode={isPreviewMode}
          repMode={repMode}
          onPromptRealSetup={onPromptRealSetup}
          onSave={async (finalInv) => {
            if (isPreviewMode) {
              setCheckoutState(null);
              onPromptRealSetup?.('حفظ وإصدار الفاتورة');
              return;
            }
            const realInvNumber = await getNextInvoiceNumber(maxKnownInvoiceNum);
            const invToSave: Invoice = { ...finalInv, invoiceNumber: realInvNumber };
            await saveInvoiceWithStock(invToSave, null);
            setPreviewInvNum(realInvNumber + 1);
            await onDataChanged();
            setSelectedMap({});
            onSelectCustomerId(null);
            setCheckoutState(null);
            setToastMsg(`تم حفظ الفاتورة #${realInvNumber}`);
            setTimeout(() => setToastMsg(null), 3000);
          }}
          onClose={() => setCheckoutState(null)}
        />
      )}
    </div>
  );
};
