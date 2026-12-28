import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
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
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    if (categories.length === 1 && categories[0]) {
      init[categories[0].id] = true;
    }
    return init;
  });

  const maxKnownInvoiceNum = useMemo(
    () => invoices.reduce((m, i) => Math.max(m, i.invoiceNumber || 0), 1000),
    [invoices]
  );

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

  // Selected items keyed by product.id
  const [selectedMap, setSelectedMap] = useState<Record<string, SelectedSaleEntry>>({});
  // Inline expanded cards inside the category/product list (only expanded item shows inputs right inside its card)
  const [expandedProductIds, setExpandedProductIds] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');

  // Bottom-of-invoice Customer Section state
  const [customerSectionTab, setCustomerSectionTab] = useState<'existing' | 'new' | 'cash'>('existing');
  const [existingScrollOpen, setExistingScrollOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [savingCustomer, setSavingCustomer] = useState(false);

  // Fallback modal if user clicks "إتمام الفاتورة" without choosing any customer yet
  const [checkoutCustomerPrompt, setCheckoutCustomerPrompt] = useState(false);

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

  const categoryIdSet = useMemo(() => new Set(categories.map((c) => c.id)), [categories]);

  const uncategorizedProducts = useMemo(() => {
    const q = searchQuery.trim();
    return products.filter(
      (p) => !categoryIdSet.has(p.categoryId) && (!q || p.name.includes(q))
    );
  }, [products, categoryIdSet, searchQuery]);

  const directFilteredProducts = useMemo(() => {
    const q = searchQuery.trim();
    return products.filter((p) => !q || p.name.includes(q));
  }, [products, searchQuery]);

  const toggleCategory = (catId: string) => {
    setOpenCategories((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const handleProductCardTap = (product: Product) => {
    if (isPreviewMode) {
      onPromptRealSetup?.('تحديد أصناف وإنشاء فاتورة');
      return;
    }

    const alreadySelected = Boolean(selectedMap[product.id]);
    if (!alreadySelected) {
      setSelectedMap((prev) => ({
        ...prev,
        [product.id]: {
          product,
          unit: product.unit,
          qty: 1,
          qtyText: '1',
          customPrice: product.defaultPrice,
          priceText: String(product.defaultPrice),
        },
      }));
      // Open details directly inside this product card (collapsing any other open editor for cleanliness)
      setExpandedProductIds({ [product.id]: true });
    } else {
      setExpandedProductIds((prev) => ({
        ...prev,
        [product.id]: !prev[product.id],
      }));
    }
  };

  const confirmItemAndAddAnother = (productId: string) => {
    setExpandedProductIds((prev) => ({
      ...prev,
      [productId]: false,
    }));
  };

  const removeSelectedItem = (productId: string) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
    setExpandedProductIds((prev) => {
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

  const handleSaveNewCustomerInline = async (andCheckout: boolean) => {
    if (isPreviewMode) {
      onPromptRealSetup?.('إضافة عميل جديد');
      return;
    }
    const cleanName = newCustName.trim();
    if (!cleanName || savingCustomer) return;
    setSavingCustomer(true);
    try {
      const cust: Customer = {
        id: `cust-${Date.now()}`,
        name: cleanName,
        phone: newCustPhone.trim(),
        address: newCustAddress.trim(),
        notes: '',
        createdAt: new Date().toISOString(),
      };
      await saveCustomer(cust);
      await onDataChanged();
      onSelectCustomerId(cust.id);
      setCustomerSectionTab('existing');
      setExistingScrollOpen(false);
      setCheckoutCustomerPrompt(false);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustAddress('');
      if (andCheckout) {
        await buildDraftForCustomer(cust.id, cust.name, 0);
      } else {
        setToastMsg(`تم تسجيل وتحديد العميل «${cust.name}»`);
        setTimeout(() => setToastMsg(null), 2500);
      }
    } finally {
      setSavingCustomer(false);
    }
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

    if (customerSectionTab === 'new' && newCustName.trim()) {
      await handleSaveNewCustomerInline(true);
      return;
    }

    if (customerSectionTab === 'cash') {
      await buildDraftForCustomer(null, 'عميل نقدي مباشر', 0);
      return;
    }

    setCheckoutCustomerPrompt(true);
  };

  const q = searchQuery.trim();
  const todayLabel = formatDateAr(toLocalYyyyMmDd());

  const renderProductCard = (prod: Product) => {
    const entry = selectedMap[prod.id];
    const isChecked = Boolean(entry);
    const isExpanded = Boolean(isChecked && expandedProductIds[prod.id]);
    const lineTotal = entry ? Math.round((entry.qty || 0) * entry.customPrice * 100) / 100 : 0;

    return (
      <div
        key={prod.id}
        className={`rounded-[14px] border overflow-hidden transition ${
          isChecked
            ? 'border-[#1faa53]/55 bg-[#1faa53]/[0.08] shadow-sm'
            : 'border-[#111827]/14 bg-[#f9fafb]/65 hover:border-[#111827]/24'
        }`}
      >
        {/* Top Clickable Product Row */}
        <div
          onClick={() => handleProductCardTap(prod)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleProductCardTap(prod);
            }
          }}
          className="w-full p-2.5 sm:p-3 flex items-center justify-between gap-2 text-right cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`h-5 w-5 rounded-[6px] border flex items-center justify-center shrink-0 transition ${
                isChecked
                  ? 'border-[#1faa53] bg-[#1faa53] text-white'
                  : 'border-[#111827]/25 bg-white/85'
              }`}
            >
              {isChecked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-[#111827] cd-text-shadow-soft truncate">
                {prod.name}
              </p>
              {isChecked && entry ? (
                <p className="text-[10.5px] font-bold text-[#15803d] truncate">
                  {entry.unit === 'weight'
                    ? `${formatWeightAr(entry.qty)} × ${formatMoney(entry.customPrice)} ج.م`
                    : `${entry.qty || 0} ${UNIT_SHORT_LABELS[entry.unit]} × ${formatMoney(entry.customPrice)} ج.م`}
                </p>
              ) : (
                <p className="text-[10.5px] text-[#4b5563]">
                  متوفر: <span className="font-num font-bold text-[#111827]">{prod.stockQty}</span>{' '}
                  {UNIT_SHORT_LABELS[prod.unit]}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="text-left">
              <span className="font-num text-xs sm:text-sm font-bold text-[#111827] cd-text-shadow-soft">
                {isChecked ? `${formatMoney(lineTotal)} ج.م` : formatMoney(prod.defaultPrice)}
              </span>
              {!isChecked && (
                <span className="block text-[10px] text-[#4b5563]">
                  ج.م / {UNIT_SHORT_LABELS[prod.unit]}
                </span>
              )}
            </div>

            {isChecked && !isExpanded && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpandedProductIds({ [prod.id]: true });
                }}
                className="h-7 px-2 rounded-[8px] border border-[#111827]/20 bg-white/88 text-[10.5px] font-bold text-[#111827] inline-flex items-center gap-1"
              >
                <Edit3 className="h-3 w-3 text-[#1faa53]" />
                <span>تعديل</span>
              </button>
            )}

            {isChecked && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeSelectedItem(prod.id);
                }}
                className="flex h-7 w-7 items-center justify-center rounded-[8px] text-rose-700 hover:bg-rose-100/80"
                aria-label={`إزالة ${prod.name}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Inline Product Details Inside This Same Card */}
        <AnimatePresence initial={false}>
          {isExpanded && entry && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="overflow-hidden border-t border-[#111827]/12 bg-white/75"
            >
              <div className="p-3 space-y-2.5">
                {/* Unit Selector */}
                <div className="flex items-center gap-1.5">
                  {(['piece', 'weight', 'carton'] as UnitType[]).map((u) => {
                    const activeUnit = entry.unit === u;
                    return (
                      <button
                        key={u}
                        type="button"
                        onClick={() => updateSelectedUnit(prod.id, u)}
                        className={`flex-1 min-h-[34px] rounded-[8px] text-[11px] font-bold flex items-center justify-center gap-1 transition ${
                          activeUnit
                            ? 'bg-[#111827] text-white'
                            : 'bg-white/88 border border-[#111827]/18 text-[#111827]'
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
                        <label className="block text-[10.5px] font-bold text-[#4b5563] mb-1">
                          الوزن (كيلو.جرام — مثال 13.700)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={entry.qtyText}
                          onChange={(e) => updateSelectedWeightText(prod.id, e.target.value)}
                          placeholder="مثال: 13.700"
                          className="w-full h-10 rounded-[8px] border border-[#111827]/20 bg-white/90 px-2.5 text-center font-num text-sm font-bold text-[#111827] outline-none focus:border-[#1faa53]"
                        />
                      </div>
                      <div className="col-span-5">
                        <label className="block text-[10.5px] font-bold text-[#4b5563] mb-1 text-center">
                          سعر الكيلو
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={entry.priceText}
                          onChange={(e) => updateSelectedPriceText(prod.id, e.target.value)}
                          className="w-full h-10 rounded-[8px] border border-[#1faa53]/50 bg-white/90 px-2 text-center font-num text-sm font-bold text-[#15803d] outline-none focus:border-[#1faa53]"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[10.5px] text-[#374151] bg-[#f9fafb]/70 rounded-[8px] border border-[#111827]/12 px-2.5 py-1.5">
                      <span>{formatWeightAr(entry.qty)}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = entry.qtyText.includes('.')
                            ? entry.qtyText
                            : `${entry.qtyText || '0'}.`;
                          updateSelectedWeightText(prod.id, next);
                        }}
                        className="rounded-[6px] border border-[#111827]/18 bg-white px-2 py-0.5 text-[10px] font-bold text-[#111827]"
                      >
                        علامة (.)
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-12 gap-2 items-end">
                    <div className="col-span-7">
                      <label className="block text-[10.5px] font-bold text-[#4b5563] mb-1">
                        {entry.unit === 'carton' ? 'كم كرتونة؟' : 'كم قطعة؟'}
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateSelectedQty(prod.id, entry.qty - 1)}
                          className="h-10 w-10 flex items-center justify-center rounded-[8px] border border-[#111827]/20 bg-white/90 text-[#111827] shrink-0"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={entry.qtyText}
                          onChange={(e) => updateSelectedQtyText(prod.id, e.target.value)}
                          className="w-full h-10 rounded-[8px] border border-[#111827]/20 bg-white/90 text-center font-num text-sm font-bold text-[#111827] outline-none focus:border-[#1faa53]"
                        />
                        <button
                          type="button"
                          onClick={() => updateSelectedQty(prod.id, entry.qty + 1)}
                          className="h-10 w-10 flex items-center justify-center rounded-[8px] bg-[#1faa53] text-white shrink-0"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="col-span-5">
                      <label className="block text-[10.5px] font-bold text-[#4b5563] mb-1 text-center">
                        {entry.unit === 'carton' ? 'سعر الكرتونة' : 'سعر القطعة'}
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={entry.priceText}
                        onChange={(e) => updateSelectedPriceText(prod.id, e.target.value)}
                        className="w-full h-10 rounded-[8px] border border-[#1faa53]/50 bg-white/90 text-center font-num text-sm font-bold text-[#15803d] outline-none focus:border-[#1faa53]"
                      />
                    </div>
                  </div>
                )}

                {/* Line Total + "إضافة صنف آخر" Inside Card */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#111827]/10">
                  <div>
                    <span className="text-[10px] font-bold text-[#4b5563] block">إجمالي الصنف</span>
                    <span className="font-num text-sm font-bold text-[#111827] cd-text-shadow-soft">
                      {formatMoney(lineTotal)} ج.م
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => removeSelectedItem(prod.id)}
                      className="min-h-[36px] rounded-[8px] border border-rose-300 bg-rose-50 px-3 text-[11px] font-bold text-rose-700"
                    >
                      حذف
                    </button>
                    <button
                      type="button"
                      onClick={() => confirmItemAndAddAnother(prod.id)}
                      className="emerald-key min-h-[36px] rounded-[8px] px-3.5 text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>إضافة صنف آخر</span>
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  return (
    <div className="space-y-3 pb-8">
      {toastMsg && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[70] rounded-[12px] bg-[#111827] px-4 py-2 text-xs font-bold text-white shadow-xl">
          {toastMsg}
        </div>
      )}

      {/* Frosted White Glass Invoice Card */}
      <div className="mx-auto max-w-2xl glass-panel rounded-[20px] overflow-visible">
        {/* Invoice Header */}
        <div className="px-4 sm:px-6 pt-4 pb-3 flex items-start justify-between gap-3 border-b border-dashed border-[#111827]/15">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={`${import.meta.env.BASE_URL || '/'}${repMode ? 'rep-emblem-192.png' : 'cd-emblem-192.png'}`}
              alt="Cash Dash"
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded-xl object-contain shrink-0 border border-[#111827]/15 bg-white shadow-sm"
            />
            <div className="min-w-0">
              <p
                dir="ltr"
                className="font-editorial-display text-lg sm:text-xl tracking-wide text-[#111827] cd-text-shadow-soft leading-none text-right"
              >
                Cash Dash
              </p>
              <p className="text-xs font-bold text-[#4b5563] truncate mt-1">{tradeName}</p>
              {activeRep && (
                <p className="text-[11px] font-bold text-[#15803d] truncate mt-0.5">
                  المندوب: {activeRep.name}
                </p>
              )}
            </div>
          </div>

          <div className="text-left shrink-0">
            <p className="text-xs sm:text-sm font-bold text-[#15803d]">فاتورة مبيعات</p>
            <p className="font-num text-xs font-bold text-[#111827] cd-text-shadow-soft mt-0.5">
              #{previewInvNum}
            </p>
            <p className="text-[10.5px] font-normal text-[#4b5563] mt-0.5">{todayLabel}</p>
          </div>
        </div>

        {/* STEP 1: Quick Search + Category & Product Selection */}
        <div className="px-4 sm:px-6 py-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[14px] sm:text-base font-bold text-[#111827] cd-text-shadow-soft">
              إضافة أصناف الفاتورة
            </h3>
            {orderTotals.count > 0 && (
              <span className="font-num text-[11px] font-bold text-[#15803d]">
                المحدد: {orderTotals.count} صنف
              </span>
            )}
          </div>

          {/* Quick Search Bar */}
          <div className="relative">
            <Search className="h-4 w-4 absolute right-3 top-3 text-[#4b5563]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث سريع عن منتج..."
              className="w-full min-h-[42px] rounded-[12px] border border-[#111827]/18 bg-white/85 pr-9 pl-9 text-xs sm:text-sm font-semibold text-[#111827] placeholder:text-[#6b7280] outline-none focus:border-[#1faa53]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute left-2.5 top-2.5 h-6 w-6 flex items-center justify-center rounded-lg text-[#4b5563] hover:bg-[#111827]/[0.06]"
                aria-label="مسح البحث"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <p className="text-[11px] font-bold text-[#4b5563]">
            {categories.length > 0
              ? 'اختر القسم والمنتجات لإضافتها للفاتورة (تظهر تفاصيل الصنف داخل كارت المنتج مباشرة):'
              : 'اختر المنتجات لإضافتها للفاتورة (تظهر تفاصيل الصنف داخل كارت المنتج مباشرة):'}
          </p>

          {products.length === 0 ? (
            <div className="glass-inner-box border-dashed p-5 text-center space-y-1">
              <p className="text-xs font-bold text-[#111827]">لا توجد منتجات مضافة بعد</p>
              <p className="text-[11px] text-[#4b5563]">
                {repMode
                  ? 'لم يقم صاحب العمل بإضافة منتجات بعد.'
                  : 'أضف المنتجات (بأقسام أو بدون أقسام) من شاشة «منتجاتي» لتظهر هنا فوراً.'}
              </p>
            </div>
          ) : categories.length === 0 ? (
            <div className="space-y-2">
              {directFilteredProducts.length === 0 ? (
                <div className="glass-inner-box border-dashed p-4 text-center text-xs text-[#4b5563]">
                  لا توجد منتجات مطابقة للبحث.
                </div>
              ) : (
                directFilteredProducts.map((prod) => renderProductCard(prod))
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {categories.map((cat) => {
                const catProducts = products.filter(
                  (p) => p.categoryId === cat.id && (!q || p.name.includes(q))
                );
                if (q && catProducts.length === 0) return null;

                const isOpen = q ? true : Boolean(openCategories[cat.id]);
                const selectedCountInCat = catProducts.filter((p) =>
                  Boolean(selectedMap[p.id])
                ).length;

                return (
                  <div
                    key={cat.id}
                    className="glass-inner-box overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => toggleCategory(cat.id)}
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-right hover:bg-white/50 transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`h-5 w-5 rounded-[6px] border flex items-center justify-center shrink-0 transition ${
                            isOpen || selectedCountInCat > 0
                              ? 'border-[#1faa53] bg-[#1faa53] text-white'
                              : 'border-[#111827]/22 bg-white/80'
                          }`}
                        >
                          {(isOpen || selectedCountInCat > 0) && (
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-xs sm:text-sm font-bold text-[#111827] cd-text-shadow-soft truncate">
                            {cat.name}
                          </h4>
                          <p className="text-[10.5px] text-[#4b5563]">
                            <span className="font-num font-bold text-[#111827]">{catProducts.length}</span> منتج
                            {selectedCountInCat > 0 && (
                              <span className="text-[#15803d] font-bold">
                                {' · '}محدد <span className="font-num">{selectedCountInCat}</span>
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                      <ChevronDown
                        className={`h-4 w-4 text-[#4b5563] shrink-0 transition-transform duration-200 ${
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
                          className="overflow-hidden border-t border-[#111827]/10"
                        >
                          <div className="p-2 space-y-2 bg-white/40">
                            {catProducts.length === 0 ? (
                              <p className="py-2 text-center text-xs text-[#4b5563]">
                                لا توجد منتجات داخل هذا القسم بعد.
                              </p>
                            ) : (
                              catProducts.map((prod) => renderProductCard(prod))
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}

              {uncategorizedProducts.length > 0 && (
                <div className="glass-inner-box p-2 space-y-2">
                  <p className="px-1.5 text-[11px] font-bold text-[#4b5563]">
                    منتجات أخرى ({uncategorizedProducts.length})
                  </p>
                  {uncategorizedProducts.map((prod) => renderProductCard(prod))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Compact Basket Review Strip */}
        {selectedList.length > 0 && (
          <div className="px-4 sm:px-6 py-3.5 border-t border-dashed border-[#111827]/12 space-y-1.5">
            <div className="flex items-center justify-between text-[11.5px] font-medium text-[#6b7280] pb-1">
              <span>الأصناف المضافة في الفاتورة ({orderTotals.count})</span>
              <span>الإجمالي</span>
            </div>
            <div className="divide-y divide-[#111827]/10 border-t border-[#111827]/10">
              {selectedList.map((entry) => {
                const lineTotal =
                  Math.round((entry.qty || 0) * entry.customPrice * 100) / 100;
                return (
                  <div
                    key={entry.product.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-[#111827] truncate">
                        {entry.product.name}
                      </p>
                      <p className="text-[11px] font-normal text-[#6b7280] font-num tabular-nums mt-0.5">
                        {entry.unit === 'weight'
                          ? `${formatWeightAr(entry.qty)} × ${formatMoney(entry.customPrice)} ج.م`
                          : `${entry.qty || 0} ${UNIT_SHORT_LABELS[entry.unit]} × ${formatMoney(entry.customPrice)} ج.م`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-num tabular-nums font-bold text-[#15803d]">
                        {formatMoney(lineTotal)} ج.م
                      </span>
                      <button
                        type="button"
                        onClick={() => removeSelectedItem(entry.product.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-[8px] text-rose-700 hover:bg-rose-50 transition"
                        aria-label={`حذف ${entry.product.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 2: Customer Selection */}
        <div className="px-4 sm:px-6 py-4 border-t border-dashed border-[#111827]/15 space-y-3 relative">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[14px] sm:text-base font-bold text-[#111827] cd-text-shadow-soft">
              اسم العميل
            </h3>
            {selectedCustomer && (
              <button
                type="button"
                onClick={() => {
                  onSelectCustomerId(null);
                  setCustomerSectionTab('existing');
                  setExistingScrollOpen(true);
                }}
                className="text-[11px] font-bold text-[#15803d] hover:underline"
              >
                تغيير العميل
              </button>
            )}
          </div>

          {selectedCustomer ? (
            <div className="rounded-[14px] border border-[#1faa53]/40 bg-[#1faa53]/[0.09] p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-[#111827] cd-text-shadow-soft truncate">
                  باسم: {selectedCustomer.name}
                </p>
                <p className="text-[11px] text-[#374151] truncate">
                  {selectedCustomer.phone || selectedCustomer.address || 'عميل مسجل'}
                  {!repMode && (
                    <span>
                      {' · '}الحساب القديم:{' '}
                      <strong
                        className={`font-num ${
                          selectedCustomerOldBalance > 0 ? 'text-rose-700' : 'text-[#15803d]'
                        }`}
                      >
                        {formatMoney(selectedCustomerOldBalance)} ج.م
                      </strong>
                    </span>
                  )}
                </p>
              </div>
              <Check className="h-4 w-4 text-[#1faa53] shrink-0 stroke-[3]" />
            </div>
          ) : (
            <div className="space-y-2.5 relative">
              <AnimatePresence>
                {customerSectionTab === 'existing' && existingScrollOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    transition={{ duration: 0.16 }}
                    className="rounded-[14px] border border-[#111827]/18 bg-white/95 backdrop-blur-md shadow-xl overflow-hidden"
                  >
                    <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#f9fafb]/80 border-b border-[#111827]/10">
                      <span className="text-[11px] font-bold text-[#111827]">
                        اختر العميل من القائمة ({enrichedCustomerList.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setExistingScrollOpen(false)}
                        className="h-6 px-2 rounded-[6px] text-[10px] font-bold text-[#4b5563] hover:bg-[#111827]/[0.06] inline-flex items-center gap-1"
                      >
                        <span>إغلاق</span>
                        <X className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="p-2 border-b border-[#111827]/10">
                      <div className="relative">
                        <Search className="h-3.5 w-3.5 absolute right-3 top-2.5 text-[#4b5563]" />
                        <input
                          type="text"
                          value={customerSearch}
                          onChange={(e) => setCustomerSearch(e.target.value)}
                          placeholder="ابحث باسم العميل أو المحل..."
                          className="w-full min-h-[36px] rounded-[8px] border border-[#111827]/18 bg-white pr-8 pl-3 text-xs font-semibold text-[#111827] placeholder:text-[#6b7280] outline-none focus:border-[#1faa53]"
                        />
                      </div>
                    </div>

                    <div className="max-h-56 overflow-y-auto divide-y divide-[#111827]/10">
                      {enrichedCustomerList.length === 0 ? (
                        <div className="p-4 text-center space-y-2">
                          <p className="text-xs text-[#4b5563]">
                            لا يوجد عملاء مسجلون بعد.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setExistingScrollOpen(false);
                              setCustomerSectionTab('new');
                            }}
                            className="emerald-key inline-flex items-center gap-1 rounded-[8px] px-3 py-1.5 text-[11px] font-bold"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            <span>أضف عميلاً جديداً</span>
                          </button>
                        </div>
                      ) : (
                        enrichedCustomerList.map(({ customer, balance }) => (
                          <button
                            key={customer.id}
                            type="button"
                            onClick={() => {
                              if (isPreviewMode) {
                                onPromptRealSetup?.('اختيار عميل للفاتورة');
                                return;
                              }
                              onSelectCustomerId(customer.id);
                              setExistingScrollOpen(false);
                            }}
                            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-right hover:bg-[#1faa53]/[0.07] transition"
                          >
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-bold text-[#111827] truncate">
                                {customer.name}
                              </p>
                              <p className="text-[10.5px] text-[#4b5563] truncate">
                                {customer.phone || customer.address || 'عميل مسجل'}
                              </p>
                            </div>
                            {!repMode && (
                              <span
                                className={`font-num text-[11px] font-bold shrink-0 ${
                                  balance > 0 ? 'text-rose-700' : 'text-[#15803d]'
                                }`}
                              >
                                {formatMoney(balance)} ج.م
                              </span>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Inline New Customer Form */}
              {customerSectionTab === 'new' && (
                <div className="glass-inner-box p-3 space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-[#374151] mb-1">
                      اسم العميل أو المحل *
                    </label>
                    <input
                      type="text"
                      value={newCustName}
                      onChange={(e) => setNewCustName(e.target.value)}
                      placeholder="اكتب اسم العميل..."
                      className="w-full min-h-[40px] rounded-[8px] border border-[#111827]/18 bg-white/90 px-3 text-xs sm:text-sm font-semibold text-[#111827] outline-none focus:border-[#1faa53]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10.5px] font-bold text-[#4b5563] mb-1">
                        رقم الهاتف (اختياري)
                      </label>
                      <input
                        type="tel"
                        value={newCustPhone}
                        onChange={(e) => setNewCustPhone(e.target.value)}
                        placeholder="010..."
                        className="w-full min-h-[38px] rounded-[8px] border border-[#111827]/18 bg-white/90 px-3 text-xs font-num text-[#111827] outline-none focus:border-[#1faa53]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-bold text-[#4b5563] mb-1">
                        العنوان (اختياري)
                      </label>
                      <input
                        type="text"
                        value={newCustAddress}
                        onChange={(e) => setNewCustAddress(e.target.value)}
                        placeholder="العنوان أو المنطقة..."
                        className="w-full min-h-[38px] rounded-[8px] border border-[#111827]/18 bg-white/90 px-3 text-xs text-[#111827] outline-none focus:border-[#1faa53]"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!newCustName.trim() || savingCustomer}
                    onClick={() => handleSaveNewCustomerInline(false)}
                    className="emerald-key w-full min-h-[40px] rounded-[8px] text-xs font-bold disabled:opacity-40"
                  >
                    {savingCustomer ? 'جاري الحفظ...' : 'حفظ وتحديد العميل'}
                  </button>
                </div>
              )}

              {customerSectionTab === 'cash' && (
                <div className="rounded-[12px] border border-[#1faa53]/40 bg-[#1faa53]/[0.09] px-3 py-2.5 flex items-center justify-between text-xs font-bold text-[#111827]">
                  <span>باسم: عميل نقدي مباشر (بدون تسجيل عميل)</span>
                  <Check className="h-4 w-4 text-[#1faa53] shrink-0" />
                </div>
              )}

              {/* Primary Choice Buttons: من عملائي | عميل جديد */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCustomerSectionTab('existing');
                    setExistingScrollOpen((prev) =>
                      customerSectionTab === 'existing' ? !prev : true
                    );
                  }}
                  className={`min-h-[42px] rounded-[8px] px-3 text-xs font-bold flex items-center justify-center gap-1.5 border transition ${
                    customerSectionTab === 'existing'
                      ? 'bg-[#111827] text-white border-[#111827]'
                      : 'bg-white/88 text-[#111827] border-[#111827]/20 hover:bg-white'
                  }`}
                >
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  <span>من عملائي ({customers.length})</span>
                  <ChevronUp
                    className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                      customerSectionTab === 'existing' && existingScrollOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setExistingScrollOpen(false);
                    setCustomerSectionTab('new');
                  }}
                  className={`min-h-[42px] rounded-[8px] px-3 text-xs font-bold flex items-center justify-center gap-1.5 border transition ${
                    customerSectionTab === 'new'
                      ? 'bg-[#111827] text-white border-[#111827]'
                      : 'bg-white/88 text-[#111827] border-[#111827]/20 hover:bg-white'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5 shrink-0" />
                  <span>عميل جديد</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setExistingScrollOpen(false);
                  setCustomerSectionTab((prev) => (prev === 'cash' ? 'existing' : 'cash'));
                }}
                className={`w-full min-h-[38px] rounded-[8px] text-[11px] font-bold flex items-center justify-center gap-1.5 border transition ${
                  customerSectionTab === 'cash'
                    ? 'border-[#1faa53] bg-[#1faa53]/[0.1] text-[#15803d]'
                    : 'border-[#111827]/16 bg-white/75 text-[#374151] hover:bg-white'
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>عميل نقدي مباشر (بدون تسجيل اسم)</span>
              </button>
            </div>
          )}
        </div>

        {/* Bottom Invoice Summary & "إتمام الفاتورة" CTA */}
        <div className="px-4 sm:px-6 py-4 border-t border-dashed border-[#111827]/14 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <span className="block text-[11.5px] font-medium text-[#6b7280]">
                إجمالي الفاتورة ({orderTotals.count} صنف)
              </span>
              <span className="text-xs font-medium text-[#374151]">
                باسم:{' '}
                <strong className="font-bold text-[#111827]">
                  {selectedCustomer
                    ? selectedCustomer.name
                    : customerSectionTab === 'new' && newCustName.trim()
                      ? newCustName.trim()
                      : customerSectionTab === 'cash'
                        ? 'عميل نقدي مباشر'
                        : 'اختر العميل بالأعلى'}
                </strong>
              </span>
            </div>
            <span className="font-num text-xl sm:text-2xl font-bold text-[#111827] cd-text-shadow tabular-nums">
              {formatMoney(orderTotals.total)} ج.م
            </span>
          </div>

          <button
            type="button"
            disabled={orderTotals.count === 0}
            onClick={handleCompleteInvoice}
            className="emerald-key w-full min-h-[48px] rounded-[10px] font-bold text-[15px] flex items-center justify-center gap-2"
          >
            <FileText className="h-4 w-4 text-white" />
            <span>إتمام الفاتورة</span>
          </button>
        </div>
      </div>

      {/* Fallback Prompt ONLY if user tapped "إتمام الفاتورة" before selecting a customer */}
      {checkoutCustomerPrompt && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setCheckoutCustomerPrompt(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-4 sm:p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-3.5 text-[#111827]"
          >
            <div className="flex items-center justify-between border-b border-[#111827]/10 pb-2.5">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-[#111827] cd-text-shadow-soft">
                  الفاتورة باسم مين؟
                </h3>
                <p className="text-[11px] text-[#4b5563]">
                  اختر عميلاً أو أكمل كعميل نقدي مباشر
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutCustomerPrompt(false)}
                className="flex h-8 w-8 items-center justify-center rounded-[8px] hover:bg-[#111827]/[0.06]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  setCheckoutCustomerPrompt(false);
                  setCustomerSectionTab('existing');
                  setExistingScrollOpen(true);
                }}
                className="emerald-key w-full min-h-[44px] rounded-[8px] text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Users className="h-4 w-4" />
                <span>اختيار من عملائي ({customers.length})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCheckoutCustomerPrompt(false);
                  setCustomerSectionTab('new');
                  setExistingScrollOpen(false);
                }}
                className="white-key w-full min-h-[44px] rounded-[8px] text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <UserPlus className="h-4 w-4 text-[#1faa53]" />
                <span>إضافة عميل جديد</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  setCheckoutCustomerPrompt(false);
                  onSelectCustomerId(null);
                  setCustomerSectionTab('cash');
                  await buildDraftForCustomer(null, 'عميل نقدي مباشر', 0);
                }}
                className="glass-key w-full min-h-[42px] rounded-xl text-xs font-bold text-[#374151] flex items-center justify-center gap-1.5"
              >
                <UserCheck className="h-4 w-4 text-[#15803d]" />
                <span>عميل نقدي مباشر (بدون تسجيل اسم)</span>
              </button>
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
            setExpandedProductIds({});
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
