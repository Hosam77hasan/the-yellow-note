import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Edit3,
  FolderPlus,
  Minus,
  PackagePlus,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Category,
  Customer,
  Product,
  ReturnRecord,
  UnitType,
} from '../types/ledger';
import { UNIT_LABELS, UNIT_SHORT_LABELS } from '../types/ledger';
import {
  addReturnAndRestock,
  deleteCategory,
  deleteProduct,
  saveCategory,
  saveProduct,
} from '../db/ledgerDb';
import { formatDateTimeAr, formatMoney, normalizeNumericInput } from '../utils/formatters';

interface ProductsTabProps {
  categories: Category[];
  products: Product[];
  customers: Customer[];
  returns: ReturnRecord[];
  openAddTrigger?: number;
  onDataChanged: () => Promise<void>;
  isPreviewMode?: boolean;
  onPromptRealSetup?: (actionLabel?: string) => void;
}

export const ProductsTab: React.FC<ProductsTabProps> = ({
  categories,
  products,
  customers,
  returns,
  openAddTrigger = 0,
  onDataChanged,
  isPreviewMode = false,
  onPromptRealSetup,
}) => {
  const [subView, setSubView] = useState<'catalog' | 'warehouse' | 'returns'>('catalog');
  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [search, setSearch] = useState('');

  // Section modal
  const [showCatModal, setShowCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  // Manual Product modal
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [prodName, setProdName] = useState('');
  const [prodCatId, setProdCatId] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodUnit, setProdUnit] = useState<UnitType>('piece');
  const [prodStock, setProdStock] = useState('');
  const [savingProd, setSavingProd] = useState(false);

  // Return modal
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [retProductId, setRetProductId] = useState('');
  const [retCustomerId, setRetCustomerId] = useState('');
  const [retQty, setRetQty] = useState('1');
  const [retPrice, setRetPrice] = useState('');
  const [retReason, setRetReason] = useState('');

  // Flexible warehouse stock adjustment modal
  const [stockAdjustProd, setStockAdjustProd] = useState<Product | null>(null);
  const [stockAdjustOp, setStockAdjustOp] = useState<'add' | 'sub'>('add');
  const [stockAdjustInput, setStockAdjustInput] = useState('');
  const [savingStockAdjust, setSavingStockAdjust] = useState(false);

  const openNewProductModal = () => {
    if (isPreviewMode) {
      onPromptRealSetup?.('إضافة منتج جديد');
      return;
    }
    setEditingProduct(null);
    setProdName('');
    setProdCatId(categories[0]?.id || '');
    setProdPrice('');
    setProdUnit('piece');
    setProdStock('10');
    setShowProductModal(true);
  };

  useEffect(() => {
    if (openAddTrigger > 0) {
      openNewProductModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openAddTrigger]);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCatId !== 'all' && p.categoryId !== selectedCatId) return false;
      if (search.trim() && !p.name.includes(search.trim())) return false;
      return true;
    });
  }, [products, selectedCatId, search]);

  const openEditProductModal = (prod: Product) => {
    if (isPreviewMode) {
      onPromptRealSetup?.('تعديل بيانات المنتج');
      return;
    }
    setEditingProduct(prod);
    setProdName(prod.name);
    setProdCatId(prod.categoryId);
    setProdPrice(String(prod.defaultPrice));
    setProdUnit(prod.unit);
    setProdStock(String(prod.stockQty));
    setShowProductModal(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim()) return;
    setSavingProd(true);
    try {
      const nowIso = new Date().toISOString();
      let targetCatId = prodCatId || categories[0]?.id || '';
      if (!targetCatId) {
        const defaultCat: Category = {
          id: 'cat-general',
          name: 'عام',
          sortOrder: 1,
          createdAt: nowIso,
        };
        await saveCategory(defaultCat);
        targetCatId = defaultCat.id;
      }

      const prodId = editingProduct ? editingProduct.id : `prod-${Date.now()}`;
      const product: Product = {
        id: prodId,
        categoryId: targetCatId,
        name: prodName.trim(),
        defaultPrice: Math.max(0, parseFloat(normalizeNumericInput(prodPrice)) || 0),
        unit: prodUnit,
        stockQty: Math.max(
          0,
          Math.round((parseFloat(normalizeNumericInput(prodStock)) || 0) * 1000) / 1000
        ),
        createdAt: editingProduct ? editingProduct.createdAt : nowIso,
        updatedAt: nowIso,
      };
      await saveProduct(product);
      await onDataChanged();
      setShowProductModal(false);
    } finally {
      setSavingProd(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreviewMode) {
      setShowCatModal(false);
      onPromptRealSetup?.('إضافة قسم جديد');
      return;
    }
    if (!newCatName.trim()) return;
    const cat: Category = {
      id: `cat-${Date.now()}`,
      name: newCatName.trim(),
      sortOrder: categories.length + 1,
      createdAt: new Date().toISOString(),
    };
    await saveCategory(cat);
    await onDataChanged();
    setNewCatName('');
    setShowCatModal(false);
  };

  const openStockAdjustModal = (prod: Product, op: 'add' | 'sub' = 'add') => {
    if (isPreviewMode) {
      onPromptRealSetup?.('تعديل كمية المخزن');
      return;
    }
    setStockAdjustProd(prod);
    setStockAdjustOp(op);
    setStockAdjustInput('');
  };

  const parsedStockAdjustDelta = useMemo(() => {
    const clean = normalizeNumericInput(stockAdjustInput).replace(/[^0-9.]/g, '');
    const num = parseFloat(clean);
    if (Number.isNaN(num) || num <= 0) return 0;
    return Math.round(num * 1000) / 1000;
  }, [stockAdjustInput]);

  const previewAdjustedStock = useMemo(() => {
    if (!stockAdjustProd) return 0;
    const raw =
      stockAdjustOp === 'add'
        ? stockAdjustProd.stockQty + parsedStockAdjustDelta
        : stockAdjustProd.stockQty - parsedStockAdjustDelta;
    return Math.max(0, Math.round(raw * 1000) / 1000);
  }, [stockAdjustProd, stockAdjustOp, parsedStockAdjustDelta]);

  const handleConfirmStockAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockAdjustProd || parsedStockAdjustDelta <= 0 || savingStockAdjust) return;
    setSavingStockAdjust(true);
    try {
      const updated: Product = {
        ...stockAdjustProd,
        stockQty: previewAdjustedStock,
        updatedAt: new Date().toISOString(),
      };
      await saveProduct(updated);
      await onDataChanged();
      setStockAdjustProd(null);
      setStockAdjustInput('');
    } finally {
      setSavingStockAdjust(false);
    }
  };

  const openNewReturnModal = () => {
    if (isPreviewMode) {
      onPromptRealSetup?.('تسجيل مرتجع للمخزن');
      return;
    }
    const firstProd = products[0];
    setRetProductId(firstProd?.id || '');
    setRetPrice(firstProd ? String(firstProd.defaultPrice) : '0');
    setRetCustomerId('');
    setRetQty('1');
    setRetReason('');
    setShowReturnModal(true);
  };

  const handleSaveReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find((p) => p.id === retProductId);
    if (!prod) return;
    const qty = Math.max(
      0.001,
      Math.round((parseFloat(normalizeNumericInput(retQty)) || 0) * 1000) / 1000
    );
    const unitPrice = Math.max(0, parseFloat(normalizeNumericInput(retPrice)) || 0);
    const cust = customers.find((c) => c.id === retCustomerId) || null;
    const record: ReturnRecord = {
      id: `ret-${Date.now()}`,
      customerId: cust ? cust.id : null,
      customerName: cust ? cust.name : 'مرتجع مباشر للمخزن',
      productId: prod.id,
      productName: prod.name,
      unit: prod.unit,
      qty,
      unitPrice,
      refundAmount: Math.round(qty * unitPrice * 100) / 100,
      reason: retReason.trim() || 'مرتجع بضاعة',
      createdAt: new Date().toISOString(),
    };
    await addReturnAndRestock(record);
    await onDataChanged();
    setShowReturnModal(false);
  };

  return (
    <div className="space-y-3.5">
      {/* Sub-navigation + Actions */}
      <div className="glass-panel rounded-2xl p-2.5 sm:p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1 rounded-xl bg-[#f3f4f6]/70 p-1 border border-[#111827]/10">
          <button
            type="button"
            onClick={() => setSubView('catalog')}
            className={`min-h-[36px] flex-1 lg:flex-none rounded-lg px-3 text-xs font-extrabold transition ${
              subView === 'catalog'
                ? 'bg-[#111827] text-white border border-[#111827]'
                : 'text-[#4b5563] hover:text-[#111827]'
            }`}
          >
            الأصناف ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('warehouse')}
            className={`min-h-[36px] flex-1 lg:flex-none rounded-lg px-3 text-xs font-extrabold transition ${
              subView === 'warehouse'
                ? 'bg-[#111827] text-white border border-[#111827]'
                : 'text-[#4b5563] hover:text-[#111827]'
            }`}
          >
            المخزن
          </button>
          <button
            type="button"
            onClick={() => setSubView('returns')}
            className={`min-h-[36px] flex-1 lg:flex-none rounded-lg px-3 text-xs font-extrabold transition ${
              subView === 'returns'
                ? 'bg-[#111827] text-white border border-[#111827]'
                : 'text-[#4b5563] hover:text-[#111827]'
            }`}
          >
            المرتجعات ({returns.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCatModal(true)}
            className="glass-key min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3 text-xs font-extrabold text-[#111827]"
          >
            <FolderPlus className="h-3.5 w-3.5 text-[#15803d]" />
            <span>الأقسام ({categories.length})</span>
          </button>
          <button
            type="button"
            onClick={openNewProductModal}
            className="white-key flex-1 sm:flex-none min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold"
          >
            <PackagePlus className="h-3.5 w-3.5" />
            <span>إضافة منتج</span>
          </button>
        </div>
      </div>

      {/* Category Filter + Search */}
      {subView !== 'returns' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCatId('all')}
              className={`min-h-[34px] rounded-xl px-3 text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition ${
                selectedCatId === 'all'
                  ? 'bg-[#111827] text-white border border-[#111827]'
                  : 'glass-key text-[#374151]'
              }`}
            >
              كل الأقسام
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCatId(cat.id)}
                className={`min-h-[34px] rounded-xl px-3 text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition ${
                  selectedCatId === cat.id
                    ? 'bg-[#111827] text-white border border-[#111827]'
                    : 'glass-key text-[#374151]'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          <div className="relative sm:w-64 shrink-0">
            <Search className="h-4 w-4 absolute right-3 top-2.5 text-[#4b5563]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث باسم المنتج..."
              className="w-full min-h-[38px] rounded-xl border border-[#111827]/14 bg-white/88 pr-9 pl-3 text-xs font-semibold text-[#111827] placeholder:text-[#6b7280] outline-none focus:border-[#1faa53]"
            />
          </div>
        </div>
      )}

      {/* Products Catalog View */}
      {subView === 'catalog' && filteredProducts.length === 0 ? (
        <div className="glass-panel rounded-2xl p-6 text-center space-y-2.5">
          <p className="text-xs sm:text-sm font-bold text-[#4b5563]">
            {products.length === 0
              ? 'لا توجد منتجات مضافة بعد — اضغط «إضافة منتج» للبدء بإدخال أصنافك.'
              : 'لا توجد منتجات مطابقة للبحث.'}
          </p>
          {products.length === 0 && (
            <button
              type="button"
              onClick={openNewProductModal}
              className="white-key min-h-[40px] rounded-xl px-4 text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <PackagePlus className="h-4 w-4" />
              <span>إضافة أول منتج الآن</span>
            </button>
          )}
        </div>
      ) : subView === 'catalog' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
          {filteredProducts.map((prod, idx) => (
            <motion.div
              key={prod.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(idx * 0.02, 0.2) }}
              className="glass-panel rounded-2xl p-3 flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="font-extrabold text-sm text-[#111827] truncate">{prod.name}</h4>
                  <p className="text-[11px] font-semibold text-[#4b5563]">
                    {categoryMap.get(prod.categoryId) || 'عام'} · {UNIT_LABELS[prod.unit]}
                  </p>
                </div>
                <span className="font-num text-sm font-extrabold text-[#15803d] whitespace-nowrap shrink-0 tabular-nums">
                  {formatMoney(prod.defaultPrice)} <span className="text-[10px]">ج.م</span>
                </span>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#111827]/10">
                <span
                  className={`font-num text-xs font-extrabold tabular-nums ${
                    prod.stockQty <= 5 ? 'text-rose-700' : 'text-[#374151]'
                  }`}
                >
                  المخزن: {prod.stockQty} {UNIT_SHORT_LABELS[prod.unit]}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditProductModal(prod)}
                    className="emerald-key min-h-[34px] inline-flex items-center gap-1 rounded-lg px-2.5 text-[11px] font-extrabold"
                  >
                    <Edit3 className="h-3 w-3" />
                    <span>تعديل</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (isPreviewMode) {
                        onPromptRealSetup?.('حذف منتج');
                        return;
                      }
                      await deleteProduct(prod.id);
                      await onDataChanged();
                    }}
                    aria-label={`حذف ${prod.name}`}
                    className="min-h-[34px] w-[34px] inline-flex items-center justify-center rounded-lg border border-rose-300 bg-rose-50 text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Warehouse View */}
      {subView === 'warehouse' && (
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="bg-[#f9fafb]/75 border-b border-[#111827]/10 text-[#111827] px-3.5 py-2.5 flex items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-extrabold">المخزن والكميات المتبقية</h3>
            <span className="text-[11px] font-bold text-[#4b5563]">
              يتحدث تلقائياً مع كل بيع أو مرتجع
            </span>
          </div>
          {filteredProducts.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#4b5563]">
              لا توجد منتجات مطابقة للعرض في المخزن حالياً.
            </div>
          ) : (
            <div className="divide-y divide-[#111827]/10">
              {filteredProducts.map((prod) => (
                <div
                  key={prod.id}
                  className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="font-extrabold text-xs sm:text-sm text-[#111827] truncate">
                      {prod.name}
                    </p>
                    <p className="text-[11px] text-[#4b5563]">
                      {categoryMap.get(prod.categoryId) || 'عام'} · {UNIT_LABELS[prod.unit]} · السعر:{' '}
                      <span className="font-num font-bold text-[#15803d]">
                        {formatMoney(prod.defaultPrice)}
                      </span>{' '}
                      ج.م
                    </p>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-2.5">
                    <div className="text-right">
                      <span className="block text-[10px] text-[#4b5563]">المتبقي بالمخزن</span>
                      <span
                        className={`font-num text-sm font-extrabold tabular-nums ${
                          prod.stockQty <= 5 ? 'text-rose-700' : 'text-[#15803d]'
                        }`}
                      >
                        {prod.stockQty} {UNIT_SHORT_LABELS[prod.unit]}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openStockAdjustModal(prod, 'add')}
                        className="glass-key min-h-[36px] inline-flex items-center gap-1 rounded-xl px-2.5 text-[11px] font-extrabold text-[#15803d] whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>إضافة / خصم</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditProductModal(prod)}
                        className="emerald-key min-h-[36px] inline-flex items-center gap-1 rounded-xl px-2.5 text-[11px] font-extrabold whitespace-nowrap"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>تعديل</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Returns View */}
      {subView === 'returns' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm sm:text-base font-extrabold text-[#111827]">المرتجعات</h3>
            <button
              type="button"
              onClick={openNewReturnModal}
              className="white-key min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>تسجيل مرتجع</span>
            </button>
          </div>

          {returns.length === 0 ? (
            <div className="glass-panel rounded-2xl p-6 text-center text-xs sm:text-sm text-[#4b5563]">
              لا توجد مرتجعات مسجلة حتى الآن.
            </div>
          ) : (
            <div className="glass-panel divide-y divide-[#111827]/10 rounded-2xl overflow-hidden">
              {returns.map((ret) => (
                <div key={ret.id} className="p-3 flex items-center justify-between gap-2.5">
                  <div>
                    <p className="text-xs sm:text-sm font-extrabold text-[#111827]">
                      {ret.productName}
                    </p>
                    <p className="text-[11px] text-[#4b5563]">
                      {ret.customerName} · {formatDateTimeAr(ret.createdAt)} · {ret.reason}
                    </p>
                  </div>
                  <div className="text-left shrink-0">
                    <p className="font-num text-xs sm:text-sm font-extrabold text-rose-700">
                      {formatMoney(ret.refundAmount)} ج.م
                    </p>
                    <p className="font-num text-[11px] text-[#15803d] font-bold">
                      +{ret.qty} {UNIT_SHORT_LABELS[ret.unit]} للمخزن
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add Section Modal */}
      {showCatModal && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setShowCatModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full sm:max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-3.5 text-[#111827]"
          >
            <div className="flex items-center justify-between border-b border-[#111827]/10 pb-2.5">
              <h3 className="text-sm sm:text-base font-extrabold text-[#111827]">الأقسام</h3>
              <button
                type="button"
                onClick={() => setShowCatModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-[#111827]/[0.06]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddCategory} className="flex items-center gap-2">
              <input
                required
                type="text"
                readOnly={isPreviewMode}
                value={newCatName}
                onFocus={(e) => {
                  if (isPreviewMode) {
                    e.currentTarget.blur();
                    setShowCatModal(false);
                    onPromptRealSetup?.('إضافة قسم جديد');
                  }
                }}
                onClick={(e) => {
                  if (isPreviewMode) {
                    e.currentTarget.blur();
                    setShowCatModal(false);
                    onPromptRealSetup?.('إضافة قسم جديد');
                  }
                }}
                onChange={(e) => {
                  if (isPreviewMode) return;
                  setNewCatName(e.target.value);
                }}
                placeholder="اسم القسم الجديد..."
                className="flex-1 min-h-[40px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 text-xs sm:text-sm font-semibold text-[#111827] outline-none focus:border-[#1faa53]"
              />
              <button
                type="submit"
                className="white-key min-h-[40px] rounded-xl px-4 text-xs font-extrabold"
              >
                إضافة
              </button>
            </form>
            <div className="divide-y divide-[#111827]/10 max-h-56 overflow-y-auto">
              {categories.map((cat) => (
                <div key={cat.id} className="py-2 flex items-center justify-between">
                  <span className="text-xs sm:text-sm font-bold">{cat.name}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (isPreviewMode) {
                        setShowCatModal(false);
                        onPromptRealSetup?.('حذف قسم');
                        return;
                      }
                      await deleteCategory(cat.id);
                      await onDataChanged();
                    }}
                    className="text-xs font-bold text-rose-700 hover:underline"
                  >
                    حذف
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Manual Add / Edit Product Modal */}
      {showProductModal && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setShowProductModal(false)}
        >
          <form
            onSubmit={handleSaveProduct}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel flex max-h-[92dvh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-3xl text-[#111827] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#111827]/10 bg-[#f3f4f6]/70 px-4 py-3 rounded-t-3xl">
              <h3 className="text-sm sm:text-base font-extrabold text-[#111827]">
                {editingProduct ? `تعديل: ${editingProduct.name}` : 'إضافة منتج جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-[#111827]/[0.06]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-[#374151] mb-1">
                  اسم المنتج *
                </label>
                <input
                  required
                  type="text"
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="مثال: اسم الصنف أو المنتج"
                  className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 text-xs sm:text-sm font-bold text-[#111827] outline-none focus:border-[#1faa53]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#374151] mb-1">القسم *</label>
                  <select
                    value={prodCatId}
                    onChange={(e) => setProdCatId(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 text-xs sm:text-sm font-bold text-[#111827] outline-none focus:border-[#1faa53]"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#374151] mb-1">
                    وحدة البيع *
                  </label>
                  <select
                    value={prodUnit}
                    onChange={(e) => setProdUnit(e.target.value as UnitType)}
                    className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 text-xs sm:text-sm font-bold text-[#111827] outline-none focus:border-[#1faa53]"
                  >
                    <option value="piece">قطعة</option>
                    <option value="weight">كجم (وزن)</option>
                    <option value="carton">كرتونة</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#374151] mb-1">
                    السعر الافتراضي (ج.م) *
                  </label>
                  <input
                    required
                    type="text"
                    inputMode="decimal"
                    value={prodPrice}
                    onChange={(e) =>
                      setProdPrice(normalizeNumericInput(e.target.value).replace(/[^0-9.]/g, ''))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 font-num text-sm font-extrabold text-[#15803d] outline-none focus:border-[#1faa53]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#374151] mb-1">
                    الكمية المتوفرة بالمخزن
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={prodStock}
                    onChange={(e) =>
                      setProdStock(normalizeNumericInput(e.target.value).replace(/[^0-9.]/g, ''))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 font-num text-sm font-extrabold text-[#111827] outline-none focus:border-[#1faa53]"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-[#111827]/10 bg-[#f3f4f6]/70 p-3.5 pb-[calc(0.9rem+env(safe-area-inset-bottom,0px))]">
              <button
                type="submit"
                disabled={savingProd}
                className="white-key w-full min-h-[44px] rounded-2xl text-xs sm:text-sm font-extrabold"
              >
                {savingProd ? 'جاري الحفظ...' : 'حفظ المنتج'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Record Return Modal */}
      {showReturnModal && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setShowReturnModal(false)}
        >
          <form
            onSubmit={handleSaveReturn}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full sm:max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-3.5 text-[#111827]"
          >
            <div className="flex items-center justify-between border-b border-[#111827]/10 pb-2.5">
              <h3 className="text-sm sm:text-base font-extrabold text-[#111827]">
                تسجيل مرتجع للمخزن
              </h3>
              <button
                type="button"
                onClick={() => setShowReturnModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-[#111827]/[0.06]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-bold text-[#374151] mb-1">المنتج *</label>
                <select
                  value={retProductId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setRetProductId(id);
                    const p = products.find((x) => x.id === id);
                    if (p) setRetPrice(String(p.defaultPrice));
                  }}
                  className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 text-xs sm:text-sm font-bold text-[#111827] outline-none"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({UNIT_SHORT_LABELS[p.unit]})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#374151] mb-1">
                  العميل (اختياري — لخصم القيمة من حسابه)
                </label>
                <select
                  value={retCustomerId}
                  onChange={(e) => setRetCustomerId(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 text-xs sm:text-sm font-bold text-[#111827] outline-none"
                >
                  <option value="">مرتجع مباشر للمخزن</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-[#374151] mb-1">
                    الكمية المرتجعة
                  </label>
                  <input
                    required
                    type="number"
                    min="0.05"
                    step="0.05"
                    value={retQty}
                    onChange={(e) => setRetQty(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 font-num text-sm font-extrabold text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#374151] mb-1">
                    سعر الوحدة (ج.م)
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.5"
                    value={retPrice}
                    onChange={(e) => setRetPrice(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 font-num text-sm font-extrabold text-[#15803d]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#374151] mb-1">
                  سبب المرتجع
                </label>
                <input
                  type="text"
                  value={retReason}
                  onChange={(e) => setRetReason(e.target.value)}
                  placeholder="مثال: مقاس مختلف أو مرتجع عميل"
                  className="w-full min-h-[40px] rounded-xl border border-[#111827]/14 bg-white/88 px-3 text-xs sm:text-sm text-[#111827]"
                />
              </div>
            </div>
            <button
              type="submit"
              className="white-key w-full min-h-[44px] rounded-2xl text-xs sm:text-sm font-extrabold"
            >
              تأكيد المرتجع وإرجاعه للمخزن
            </button>
          </form>
        </div>
      )}

      {/* Flexible Warehouse Stock Adjustment Modal */}
      {stockAdjustProd && (
        <div
          className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => !savingStockAdjust && setStockAdjustProd(null)}
        >
          <form
            onSubmit={handleConfirmStockAdjust}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-3.5 text-[#111827]"
          >
            <div className="flex items-center justify-between border-b border-[#111827]/10 pb-2.5">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-[#111827] truncate">
                  تعديل رصيد المخزن
                </h3>
                <p className="text-[11px] font-bold text-[#4b5563] truncate">
                  {stockAdjustProd.name} · الحالي:{' '}
                  <span className="font-num text-[#15803d]">
                    {stockAdjustProd.stockQty} {UNIT_SHORT_LABELS[stockAdjustProd.unit]}
                  </span>
                </p>
              </div>
              <button
                type="button"
                disabled={savingStockAdjust}
                onClick={() => setStockAdjustProd(null)}
                className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-[#111827]/[0.06] shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#f3f4f6]/75 p-1 border border-[#111827]/10">
              <button
                type="button"
                onClick={() => setStockAdjustOp('add')}
                className={`min-h-[38px] rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                  stockAdjustOp === 'add'
                    ? 'bg-[#111827] text-white border border-[#111827]'
                    : 'text-[#4b5563] hover:text-[#111827]'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>إضافة للمخزن (+)</span>
              </button>
              <button
                type="button"
                onClick={() => setStockAdjustOp('sub')}
                className={`min-h-[38px] rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                  stockAdjustOp === 'sub'
                    ? 'bg-rose-600 text-rose-800 border border-rose-300'
                    : 'text-[#4b5563] hover:text-[#111827]'
                }`}
              >
                <Minus className="h-3.5 w-3.5" />
                <span>خصم من المخزن (-)</span>
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#374151] mb-1">
                الكمية المطلوب {stockAdjustOp === 'add' ? 'إضافتها' : 'خصمها'} (
                {UNIT_LABELS[stockAdjustProd.unit]})
              </label>
              <input
                required
                autoFocus
                type="text"
                inputMode="decimal"
                value={stockAdjustInput}
                onChange={(e) =>
                  setStockAdjustInput(
                    normalizeNumericInput(e.target.value).replace(/[^0-9.]/g, '')
                  )
                }
                placeholder={
                  stockAdjustProd.unit === 'weight' ? 'مثال: 23 أو 12.5' : 'مثال: 20'
                }
                className="w-full min-h-[44px] rounded-xl border border-[#111827]/18 bg-white/88 px-3 font-num text-base font-extrabold text-[#111827] outline-none focus:border-[#1faa53]"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl bg-[#f3f4f6]/70 border border-[#111827]/10 px-3 py-2.5 text-xs">
              <span className="text-[#4b5563] font-bold">الرصيد الجديد بالمخزن:</span>
              <strong
                className={`font-num text-sm font-extrabold tabular-nums ${
                  previewAdjustedStock <= 5 ? 'text-rose-700' : 'text-[#15803d]'
                }`}
              >
                {previewAdjustedStock} {UNIT_SHORT_LABELS[stockAdjustProd.unit]}
              </strong>
            </div>

            <button
              type="submit"
              disabled={savingStockAdjust || parsedStockAdjustDelta <= 0}
              className="white-key w-full min-h-[44px] rounded-2xl text-xs sm:text-sm font-extrabold disabled:opacity-45"
            >
              {savingStockAdjust ? 'جاري التحديث...' : 'حفظ الكمية الجديدة'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
