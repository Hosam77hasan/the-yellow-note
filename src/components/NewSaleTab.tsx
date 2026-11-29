import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  ChevronDown,
  FileText,
  FolderPlus,
  Minus,
  Plus,
  Search,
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
  formatMoney,
  formatWeightAr,
  normalizeNumericInput,
} from '../utils/formatters';
import {
  computeCustomerBalance,
  getNextInvoiceNumber,
  saveCategory,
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
}

interface SelectedSaleEntry {
  product: Product;
  unit: UnitType;
  qty: number;
  qtyText: string;
  customPrice: number;
  priceText: string;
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
}) => {
  // Opened category sections (toggle checkboxes)
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    if (categories[0]) init[categories[0].id] = true;
    return init;
  });

  // Fast Tap-Tap-Tap selections keyed by product.id
  const [selectedMap, setSelectedMap] = useState<Record<string, SelectedSaleEntry>>({});
  const [searchQuery, setSearchQuery] = useState('');

  // Customer modals
  const [showCustomerListModal, setShowCustomerListModal] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [showNewCustomerModal, setShowNewCustomerModal] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');

  // Quick Add Section inside sale
  const [showNewCatModal, setShowNewCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  // Invoice checkout modal
  const [checkoutDraft, setCheckoutDraft] = useState<Invoice | null>(null);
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

  const handleCompleteInvoice = async () => {
    const validEntries = selectedList.filter((e) => e.qty > 0);
    if (validEntries.length === 0) return;
    const invoiceNumber = isPreviewMode ? 1003 : await getNextInvoiceNumber();
    const nowIso = new Date().toISOString();

    const items: InvoiceItem[] = validEntries.map((entry, idx) => {
      const disc = Math.max(0, Math.round((entry.product.defaultPrice - entry.customPrice) * 100) / 100);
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
      customerId: selectedCustomer ? selectedCustomer.id : null,
      customerName: selectedCustomer ? selectedCustomer.name : 'عميل نقدي مباشر',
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
    setCheckoutDraft(draft);
  };

  const handleCreateQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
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
    setNewCustName('');
    setNewCustPhone('');
    setNewCustAddress('');
    setShowNewCustomerModal(false);
  };

  const handleAddQuickCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const cat: Category = {
      id: `cat-${Date.now()}`,
      name: newCatName.trim(),
      sortOrder: categories.length + 1,
      createdAt: new Date().toISOString(),
    };
    await saveCategory(cat);
    await onDataChanged();
    setOpenCategories((prev) => ({ ...prev, [cat.id]: true }));
    setNewCatName('');
    setShowNewCatModal(false);
  };

  const q = searchQuery.trim();

  return (
    <div className="space-y-3 pb-24">
      {toastMsg && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[70] rounded-xl bg-[#F4F6F5] px-3.5 py-2 text-xs font-extrabold text-[#0B1610] shadow-xl border border-white/80">
          {toastMsg}
        </div>
      )}

      {/* Customer Selector Glass Card */}
      <section className="glass-panel rounded-2xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-[#8CA697]">العميل في الفاتورة</span>
            <h2 className="text-sm sm:text-base font-extrabold text-[#E8F0EC] truncate">
              {selectedCustomer ? selectedCustomer.name : 'عميل نقدي مباشر (بدون حساب)'}
            </h2>
            {selectedCustomer && (
              <p className="text-[11px] font-bold mt-0.5 text-[#9BB3A4]">
                الحساب القديم:{' '}
                <span className={`font-num ${selectedCustomerOldBalance > 0 ? 'text-rose-300' : 'text-[#6CC497]'}`}>
                  {formatMoney(selectedCustomerOldBalance)} ج.م
                </span>
              </p>
            )}
          </div>
          {selectedCustomer && (
            <button
              type="button"
              onClick={() => {
                if (isPreviewMode) {
                  onPromptRealSetup?.('تعديل عميل الفاتورة');
                  return;
                }
                onSelectCustomerId(null);
              }}
              className="text-[11px] font-bold text-[#9BB3A4] hover:text-white underline shrink-0"
            >
              تحويل لنقدي
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setShowCustomerListModal(true)}
            className="emerald-key min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-extrabold"
          >
            <Users className="h-3.5 w-3.5 shrink-0" />
            <span>من عملائي ({customers.length})</span>
          </button>
          <button
            type="button"
            onClick={() =>
              isPreviewMode
                ? onPromptRealSetup?.('إضافة عميل جديد')
                : setShowNewCustomerModal(true)
            }
            className="glass-key min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-extrabold text-[#E8F0EC]"
          >
            <UserPlus className="h-3.5 w-3.5 text-[#6CC497] shrink-0" />
            <span>عميل جديد</span>
          </button>
        </div>
      </section>

      {/* Search + Quick Add Section */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="h-4 w-4 absolute right-3 top-3 text-[#8CA697]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث سريع عن منتج..."
            className="w-full min-h-[40px] rounded-xl border border-white/15 bg-[#0C1510] pr-9 pl-3 text-xs sm:text-sm font-semibold text-[#E8F0EC] placeholder:text-[#748C7E] outline-none focus:border-[#6CC497]"
          />
        </div>
        <button
          type="button"
          onClick={() =>
            isPreviewMode
              ? onPromptRealSetup?.('إضافة قسم جديد')
              : setShowNewCatModal(true)
          }
          className="glass-key min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3 text-xs font-extrabold text-[#E8F0EC] whitespace-nowrap shrink-0"
        >
          <FolderPlus className="h-3.5 w-3.5 text-[#6CC497]" />
          <span>قسم جديد</span>
        </button>
      </div>

      {/* Expandable Checkbox Sections & Tap-Tap-Tap Product Checkboxes */}
      <div className="space-y-2.5">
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
              className="glass-panel rounded-2xl overflow-hidden transition-colors"
            >
              {/* Section Checkbox / Toggle Row */}
              <button
                type="button"
                onClick={() => toggleCategory(cat.id)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-right hover:bg-white/5 transition"
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={`h-5 w-5 rounded-md border flex items-center justify-center transition ${
                      isOpen || selectedCountInCat > 0
                        ? 'border-[#6CC497] bg-[#255C40] text-white'
                        : 'border-white/25 bg-black/30'
                    }`}
                  >
                    {(isOpen || selectedCountInCat > 0) && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-[#E8F0EC]">{cat.name}</h3>
                    <p className="text-[11px] text-[#8CA697]">
                      <span className="font-num">{catProducts.length}</span> منتج
                      {selectedCountInCat > 0 && (
                        <>
                          {' · '}
                          <span className="text-[#6CC497] font-bold">
                            محدد <span className="font-num">{selectedCountInCat}</span>
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`h-4 w-4 text-[#8CA697] transition-transform duration-200 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {/* Products Inside Section */}
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden border-t border-white/10"
                  >
                    <div className="p-2.5 space-y-2">
                      {catProducts.length === 0 ? (
                        <p className="py-2.5 text-center text-xs text-[#8CA697]">
                          لا توجد منتجات داخل هذا القسم بعد.
                        </p>
                      ) : (
                        catProducts.map((prod) => {
                          const entry = selectedMap[prod.id];
                          const isChecked = Boolean(entry);

                          return (
                            <motion.div
                              layout
                              key={prod.id}
                              className={`rounded-xl transition-all ${
                                isChecked
                                  ? 'border border-[#6CC497]/75 bg-[#255C40]/25'
                                  : 'glass-key'
                              }`}
                            >
                              {/* Tap Header (Checkbox + Name + Price) */}
                              <button
                                type="button"
                                onClick={() => toggleProductCheck(prod)}
                                className="w-full p-2.5 sm:p-3 flex items-center justify-between gap-2.5 text-right"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div
                                    className={`h-5 w-5 rounded-md border flex items-center justify-center shrink-0 transition-all ${
                                      isChecked
                                        ? 'border-[#6CC497] bg-[#255C40] text-white'
                                        : 'border-white/25 bg-black/30'
                                    }`}
                                  >
                                    {isChecked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-[13px] sm:text-sm font-extrabold text-[#E8F0EC] truncate">
                                      {prod.name}
                                    </p>
                                    <p className="text-[11px] text-[#8CA697]">
                                      متوفر: <span className="font-num font-bold">{prod.stockQty}</span> {UNIT_SHORT_LABELS[prod.unit]}
                                    </p>
                                  </div>
                                </div>

                                <div className="text-left shrink-0">
                                  <span className="font-num text-sm font-extrabold text-[#6CC497]">
                                    {formatMoney(isChecked ? entry.customPrice : prod.defaultPrice)}
                                  </span>
                                  <span className="block text-[10px] text-[#8CA697]">
                                    ج.م / {UNIT_SHORT_LABELS[isChecked ? entry.unit : prod.unit]}
                                  </span>
                                </div>
                              </button>

                              {/* Inline Tactile Controls When Checked */}
                              {isChecked && entry && (
                                <div className="px-2.5 pb-2.5 pt-2 border-t border-white/10 space-y-2.5">
                                  {/* Unit Selector Checkboxes (قطعة / وزن / كرتونة) */}
                                  <div className="flex items-center gap-1.5">
                                    {(['piece', 'weight', 'carton'] as UnitType[]).map((u) => {
                                      const activeUnit = entry.unit === u;
                                      return (
                                        <button
                                          key={u}
                                          type="button"
                                          onClick={() => updateSelectedUnit(prod.id, u)}
                                          className={`flex-1 min-h-[30px] rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1 transition ${
                                            activeUnit
                                              ? 'bg-[#F4F6F5] text-[#0B1610]'
                                              : 'bg-black/35 border border-white/15 text-[#B6C9BD]'
                                          }`}
                                        >
                                          {activeUnit && <Check className="h-3 w-3 stroke-[3]" />}
                                          <span>{u === 'weight' ? 'وزن (كجم)' : UNIT_SHORT_LABELS[u]}</span>
                                        </button>
                                      );
                                    })}
                                  </div>

                                  {/* Unit-specific Manual Input */}
                                  {entry.unit === 'weight' ? (
                                    <div className="space-y-1.5">
                                      <div className="grid grid-cols-12 gap-2 items-end">
                                        <div className="col-span-7">
                                          <label className="block text-[10px] font-bold text-[#8CA697] mb-1">
                                            الوزن (كيلو.جرام — مثال 13.700)
                                          </label>
                                          <input
                                            type="text"
                                            inputMode="decimal"
                                            value={entry.qtyText}
                                            onChange={(e) =>
                                              updateSelectedWeightText(prod.id, e.target.value)
                                            }
                                            placeholder="مثال: 13.700"
                                            className="w-full h-9 rounded-lg border border-white/20 bg-[#08100B] px-2.5 text-center font-num text-sm font-extrabold text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                                          />
                                        </div>

                                        <div className="col-span-5">
                                          <label className="block text-[10px] font-bold text-[#8CA697] mb-1 text-center">
                                            سعر الكيلو
                                          </label>
                                          <input
                                            type="text"
                                            inputMode="decimal"
                                            value={entry.priceText}
                                            onChange={(e) =>
                                              updateSelectedPriceText(prod.id, e.target.value)
                                            }
                                            className="w-full h-9 rounded-lg border border-[#6CC497]/40 bg-[#08100B] px-2 text-center font-num text-sm font-extrabold text-[#6CC497] outline-none"
                                          />
                                        </div>
                                      </div>

                                      <div className="flex items-center justify-between text-[10px] text-[#9BB3A4] bg-black/25 rounded-lg px-2 py-1">
                                        <span>{formatWeightAr(entry.qty)}</span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const next = entry.qtyText.includes('.')
                                              ? entry.qtyText
                                              : `${entry.qtyText || '0'}.`;
                                            updateSelectedWeightText(prod.id, next);
                                          }}
                                          className="rounded-md border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-[#B6C9BD] hover:bg-white/10"
                                        >
                                          علامة (.)
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-12 gap-2 items-end">
                                      <div className="col-span-7">
                                        <label className="block text-[10px] font-bold text-[#8CA697] mb-1">
                                          {entry.unit === 'carton' ? 'كم كرتونة؟' : 'كم قطعة؟'}
                                        </label>
                                        <div className="flex items-center gap-1">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateSelectedQty(prod.id, entry.qty - 1)
                                            }
                                            className="glass-key h-9 w-9 flex items-center justify-center rounded-lg text-[#E8F0EC] shrink-0"
                                          >
                                            <Minus className="h-3.5 w-3.5" />
                                          </button>
                                          <input
                                            type="text"
                                            inputMode="numeric"
                                            value={entry.qtyText}
                                            onChange={(e) =>
                                              updateSelectedQtyText(prod.id, e.target.value)
                                            }
                                            className="w-full h-9 rounded-lg border border-white/20 bg-[#08100B] text-center font-num text-sm font-extrabold text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                                          />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateSelectedQty(prod.id, entry.qty + 1)
                                            }
                                            className="emerald-key h-9 w-9 flex items-center justify-center rounded-lg shrink-0"
                                          >
                                            <Plus className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                      </div>

                                      <div className="col-span-5">
                                        <label className="block text-[10px] font-bold text-[#8CA697] mb-1 text-center">
                                          {entry.unit === 'carton' ? 'سعر الكرتونة' : 'سعر القطعة'}
                                        </label>
                                        <input
                                          type="text"
                                          inputMode="decimal"
                                          value={entry.priceText}
                                          onChange={(e) =>
                                            updateSelectedPriceText(prod.id, e.target.value)
                                          }
                                          className="w-full h-9 rounded-lg border border-[#6CC497]/40 bg-[#08100B] text-center font-num text-sm font-extrabold text-[#6CC497] outline-none"
                                        />
                                      </div>
                                    </div>
                                  )}

                                  <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/10">
                                    <span className="text-[#9BB3A4]">
                                      {entry.unit === 'weight'
                                        ? `${formatWeightAr(entry.qty)} × ${formatMoney(entry.customPrice)} ج.م`
                                        : `${entry.qty || 0} ${UNIT_SHORT_LABELS[entry.unit]} × ${formatMoney(entry.customPrice)} ج.م`}
                                    </span>
                                    <span className="font-num font-extrabold text-xs text-[#6CC497]">
                                      = {formatMoney((entry.qty || 0) * entry.customPrice)} ج.م
                                    </span>
                                  </div>
                                </div>
                              )}
                            </motion.div>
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

      {/* Sticky Crisp White "اكتمال الفاتورة" CTA */}
      {orderTotals.count > 0 && (
        <motion.div
          initial={{ y: 16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className="fixed bottom-[calc(14px+env(safe-area-inset-bottom,0px))] md:bottom-4 inset-x-3 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 md:w-full md:max-w-lg z-30"
        >
          <button
            type="button"
            onClick={handleCompleteInvoice}
            className="white-key w-full min-h-[46px] rounded-2xl px-4 py-2.5 flex items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#1A422E]" />
              <span className="text-xs sm:text-sm font-extrabold">
                اكتمال الفاتورة ({orderTotals.count})
              </span>
            </div>
            <span className="font-num text-sm sm:text-base font-extrabold text-[#0B1610]">
              {formatMoney(orderTotals.total)} ج.م
            </span>
          </button>
        </motion.div>
      )}

      {/* Existing Customers Picker Modal */}
      {showCustomerListModal && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setShowCustomerListModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel flex max-h-[90dvh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-3xl text-[#E8F0EC]"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <h3 className="text-sm sm:text-base font-extrabold text-[#E8F0EC]">اختر من عملائك</h3>
              <button
                type="button"
                onClick={() => setShowCustomerListModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-3 border-b border-white/10">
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
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-white/10 p-2 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
              {enrichedCustomerList.map(({ customer, balance }) => (
                <button
                  key={customer.id}
                  type="button"
                  onClick={() => {
                    if (isPreviewMode) {
                      setShowCustomerListModal(false);
                      onPromptRealSetup?.('اختيار عميل للفاتورة');
                      return;
                    }
                    onSelectCustomerId(customer.id);
                    setShowCustomerListModal(false);
                  }}
                  className="w-full p-3 flex items-center justify-between gap-2.5 text-right rounded-xl hover:bg-white/5"
                >
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-extrabold text-[#E8F0EC] truncate">{customer.name}</p>
                    <p className="text-[11px] text-[#8CA697] truncate">
                      {customer.phone || customer.address || 'عميل مسجل'}
                    </p>
                  </div>
                  <div className="text-left shrink-0">
                    <span className="block text-[10px] text-[#8CA697]">الحساب القديم</span>
                    <span
                      className={`font-num text-xs sm:text-sm font-extrabold ${
                        balance > 0 ? 'text-rose-300' : 'text-[#6CC497]'
                      }`}
                    >
                      {formatMoney(balance)} ج.م
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* New Customer Modal */}
      {showNewCustomerModal && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setShowNewCustomerModal(false)}
        >
          <form
            onSubmit={handleCreateQuickCustomer}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full sm:max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-3 text-[#E8F0EC]"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h3 className="text-sm sm:text-base font-extrabold text-[#E8F0EC]">إضافة عميل جديد</h3>
              <button
                type="button"
                onClick={() => setShowNewCustomerModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">اسم العميل أو المحل *</label>
                <input
                  required
                  type="text"
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs sm:text-sm font-semibold text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">رقم الهاتف</label>
                <input
                  type="tel"
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs sm:text-sm font-num text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">العنوان</label>
                <input
                  type="text"
                  value={newCustAddress}
                  onChange={(e) => setNewCustAddress(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs sm:text-sm text-[#E8F0EC] outline-none focus:border-[#6CC497]"
                />
              </div>
            </div>
            <button
              type="submit"
              className="white-key w-full min-h-[44px] rounded-2xl text-xs sm:text-sm font-extrabold"
            >
              حفظ العميل وبدء الفاتورة
            </button>
          </form>
        </div>
      )}

      {/* Quick Add Section Modal */}
      {showNewCatModal && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setShowNewCatModal(false)}
        >
          <form
            onSubmit={handleAddQuickCategory}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full sm:max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-3 text-[#E8F0EC]"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h3 className="text-sm sm:text-base font-extrabold text-[#E8F0EC]">إضافة قسم جديد</h3>
              <button
                type="button"
                onClick={() => setShowNewCatModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              required
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="اسم القسم..."
              className="w-full min-h-[40px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs sm:text-sm font-bold text-[#E8F0EC] outline-none focus:border-[#6CC497]"
            />
            <button
              type="submit"
              className="white-key w-full min-h-[42px] rounded-2xl text-xs sm:text-sm font-extrabold"
            >
              إضافة القسم
            </button>
          </form>
        </div>
      )}

      {/* Invoice Checkout Modal */}
      {checkoutDraft && (
        <InvoiceEditorModal
          mode="checkout"
          tradeName={tradeName}
          initialInvoice={checkoutDraft}
          customerPreviousBalance={selectedCustomerOldBalance}
          categories={categories}
          products={products}
          customers={customers}
          onSave={async (finalInv) => {
            if (isPreviewMode) {
              setCheckoutDraft(null);
              onPromptRealSetup?.('حفظ وإصدار الفاتورة');
              return;
            }
            await saveInvoiceWithStock(finalInv, null);
            await onDataChanged();
            setSelectedMap({});
            setCheckoutDraft(null);
            setToastMsg(`تم حفظ الفاتورة #${finalInv.invoiceNumber}`);
            setTimeout(() => setToastMsg(null), 3000);
          }}
          onClose={() => setCheckoutDraft(null)}
        />
      )}
    </div>
  );
};
