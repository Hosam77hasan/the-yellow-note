import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Edit3,
  FolderPlus,
  Package,
  PackagePlus,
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
}

export const ProductsTab: React.FC<ProductsTabProps> = ({
  categories,
  products,
  customers,
  returns,
  openAddTrigger = 0,
  onDataChanged,
}) => {
  const [subView, setSubView] = useState<'catalog' | 'warehouse' | 'returns'>('catalog');
  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [search, setSearch] = useState('');

  // Section modal
  const [showCatModal, setShowCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  // Manual Product modal (No photos / No camera)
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

  const openNewProductModal = () => {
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
    if (!prodName.trim() || !prodCatId) return;
    setSavingProd(true);
    try {
      const nowIso = new Date().toISOString();
      const product: Product = {
        id: editingProduct ? editingProduct.id : `prod-${Date.now()}`,
        categoryId: prodCatId,
        name: prodName.trim(),
        defaultPrice: Math.max(0, parseFloat(normalizeNumericInput(prodPrice)) || 0),
        unit: prodUnit,
        stockQty: Math.max(0, Math.round((parseFloat(normalizeNumericInput(prodStock)) || 0) * 1000) / 1000),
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

  const handleQuickRestock = async (prod: Product, delta: number) => {
    const updated: Product = {
      ...prod,
      stockQty: Math.max(0, Math.round((prod.stockQty + delta) * 1000) / 1000),
      updatedAt: new Date().toISOString(),
    };
    await saveProduct(updated);
    await onDataChanged();
  };

  const openNewReturnModal = () => {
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
    const qty = Math.max(0.001, Math.round((parseFloat(normalizeNumericInput(retQty)) || 0) * 1000) / 1000);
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
    <div className="space-y-4">
      {/* Sub-navigation + Actions */}
      <div className="glass-panel rounded-3xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 rounded-2xl bg-black/40 p-1 border border-emerald-400/20">
          <button
            type="button"
            onClick={() => setSubView('catalog')}
            className={`min-h-[40px] flex-1 md:flex-none rounded-xl px-4 text-xs font-extrabold transition whitespace-nowrap ${
              subView === 'catalog'
                ? 'bg-[#22C55E] text-[#04130B]'
                : 'text-[#D1FAE5] hover:bg-white/5'
            }`}
          >
            منتجاتي ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('warehouse')}
            className={`min-h-[40px] flex-1 md:flex-none rounded-xl px-4 text-xs font-extrabold transition whitespace-nowrap ${
              subView === 'warehouse'
                ? 'bg-[#22C55E] text-[#04130B]'
                : 'text-[#D1FAE5] hover:bg-white/5'
            }`}
          >
            المخزن
          </button>
          <button
            type="button"
            onClick={() => setSubView('returns')}
            className={`min-h-[40px] flex-1 md:flex-none rounded-xl px-4 text-xs font-extrabold transition whitespace-nowrap ${
              subView === 'returns'
                ? 'bg-[#22C55E] text-[#04130B]'
                : 'text-[#D1FAE5] hover:bg-white/5'
            }`}
          >
            المرتجعات ({returns.length})
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowCatModal(true)}
            className="glass-key min-h-[42px] inline-flex items-center gap-1.5 rounded-2xl px-3.5 text-xs font-extrabold text-[#ECFDF5]"
          >
            <FolderPlus className="h-4 w-4 text-[#4ADE80]" />
            <span>الأقسام ({categories.length})</span>
          </button>
          <button
            type="button"
            onClick={openNewProductModal}
            className="emerald-key min-h-[42px] inline-flex items-center gap-1.5 rounded-2xl px-4 text-xs font-extrabold"
          >
            <PackagePlus className="h-4 w-4" />
            <span>إضافة منتج يدوياً</span>
          </button>
        </div>
      </div>

      {/* Category Filter + Search */}
      {subView !== 'returns' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCatId('all')}
              className={`min-h-[38px] rounded-xl px-3.5 text-xs font-bold whitespace-nowrap shrink-0 transition ${
                selectedCatId === 'all'
                  ? 'bg-[#22C55E] text-[#04130B]'
                  : 'glass-key text-[#ECFDF5]'
              }`}
            >
              كل الأقسام
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCatId(cat.id)}
                className={`min-h-[38px] rounded-xl px-3.5 text-xs font-bold whitespace-nowrap shrink-0 transition ${
                  selectedCatId === cat.id
                    ? 'bg-[#22C55E] text-[#04130B]'
                    : 'glass-key text-[#ECFDF5]'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
          <div className="relative sm:w-64">
            <Search className="h-4 w-4 absolute right-3 top-3 text-[#86EFAC]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث باسم المنتج..."
              className="w-full min-h-[40px] rounded-xl border border-emerald-400/25 bg-black/40 pr-9 pl-3 text-xs font-semibold text-[#ECFDF5] placeholder:text-emerald-100/40 outline-none focus:border-[#4ADE80]"
            />
          </div>
        </div>
      )}

      {/* Manual Products Catalog View */}
      {subView === 'catalog' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredProducts.map((prod, idx) => (
            <motion.div
              key={prod.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(idx * 0.02, 0.2) }}
              className="glass-panel rounded-3xl p-4 flex flex-col justify-between gap-3 hover:border-[#4ADE80]/55 transition"
            >
              <div className="flex items-start gap-3">
                <div className="h-12 w-12 rounded-2xl bg-[#22C55E]/15 border border-[#4ADE80]/30 flex items-center justify-center text-[#4ADE80] shrink-0">
                  <Package className="h-6 w-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-semibold text-[#A7F3D0]/80">
                    {categoryMap.get(prod.categoryId) || 'عام'} · {UNIT_LABELS[prod.unit]}
                  </p>
                  <h3 className="text-base font-extrabold text-[#ECFDF5] truncate">
                    {prod.name}
                  </h3>
                  <p className="text-xs text-[#A7F3D0]/85 mt-0.5">
                    السعر الافتراضي:{' '}
                    <strong className="font-num text-[#4ADE80]">
                      {formatMoney(prod.defaultPrice)}
                    </strong>{' '}
                    ج.م
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-emerald-400/15 pt-2.5 text-xs">
                <span className="font-semibold text-[#A7F3D0]/80">
                  بالمخزن:{' '}
                  <strong
                    className={`font-num text-sm ${
                      prod.stockQty <= 5 ? 'text-rose-400' : 'text-[#4ADE80]'
                    }`}
                  >
                    {prod.stockQty}
                  </strong>{' '}
                  {UNIT_SHORT_LABELS[prod.unit]}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditProductModal(prod)}
                    className="emerald-key min-h-[36px] inline-flex items-center gap-1 rounded-xl px-3 text-xs font-extrabold"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>تعديل</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteProduct(prod.id);
                      await onDataChanged();
                    }}
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-rose-400 hover:bg-rose-950/50"
                    aria-label="حذف المنتج"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Warehouse View */}
      {subView === 'warehouse' && (
        <div className="glass-panel rounded-3xl overflow-hidden">
          <div className="bg-gradient-to-r from-[#22C55E] to-[#16A34A] text-[#04130B] px-4 py-3 flex items-center justify-between">
            <h3 className="text-sm font-extrabold">المخزن والكميات المتبقية</h3>
            <span className="text-xs font-bold">يتحدث تلقائياً مع كل بيع أو مرتجع</span>
          </div>
          <div className="divide-y divide-emerald-400/10">
            {filteredProducts.map((prod) => (
              <div
                key={prod.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="font-extrabold text-sm text-[#ECFDF5]">{prod.name}</p>
                  <p className="text-xs text-[#A7F3D0]/80">
                    {categoryMap.get(prod.categoryId) || 'عام'} · السعر:{' '}
                    <span className="font-num font-bold text-[#4ADE80]">
                      {formatMoney(prod.defaultPrice)}
                    </span>{' '}
                    ج.م
                  </p>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-3">
                  <div className="text-right">
                    <span className="block text-[10px] text-[#A7F3D0]/70">المتبقي بالمخزن</span>
                    <span
                      className={`font-num text-base font-extrabold ${
                        prod.stockQty <= 5 ? 'text-rose-400' : 'text-[#4ADE80]'
                      }`}
                    >
                      {prod.stockQty} {UNIT_SHORT_LABELS[prod.unit]}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleQuickRestock(prod, 5)}
                      className="glass-key min-h-[38px] rounded-xl px-3 text-xs font-num font-extrabold text-[#4ADE80]"
                    >
                      +5
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickRestock(prod, 10)}
                      className="glass-key min-h-[38px] rounded-xl px-3 text-xs font-num font-extrabold text-[#4ADE80]"
                    >
                      +10
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Returns View */}
      {subView === 'returns' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold text-[#ECFDF5]">المرتجعات</h3>
            <button
              type="button"
              onClick={openNewReturnModal}
              className="emerald-key min-h-[42px] inline-flex items-center gap-1.5 rounded-2xl px-4 text-xs font-extrabold"
            >
              <RotateCcw className="h-4 w-4" />
              <span>تسجيل مرتجع</span>
            </button>
          </div>

          {returns.length === 0 ? (
            <div className="glass-panel rounded-3xl p-8 text-center text-sm text-[#A7F3D0]/75">
              لا توجد مرتجعات مسجلة حتى الآن.
            </div>
          ) : (
            <div className="glass-panel divide-y divide-emerald-400/10 rounded-3xl overflow-hidden">
              {returns.map((ret) => (
                <div key={ret.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-extrabold text-[#ECFDF5]">{ret.productName}</p>
                    <p className="text-xs text-[#A7F3D0]/75">
                      {ret.customerName} · {formatDateTimeAr(ret.createdAt)} · {ret.reason}
                    </p>
                  </div>
                  <div className="text-left shrink-0">
                    <p className="font-num text-sm font-extrabold text-rose-400">
                      {formatMoney(ret.refundAmount)} ج.م
                    </p>
                    <p className="font-num text-xs text-[#4ADE80] font-bold">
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
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setShowCatModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 space-y-4 text-[#ECFDF5]"
          >
            <div className="flex items-center justify-between border-b border-emerald-400/20 pb-3">
              <h3 className="text-base font-extrabold text-[#4ADE80]">الأقسام</h3>
              <button
                type="button"
                onClick={() => setShowCatModal(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAddCategory} className="flex items-center gap-2">
              <input
                required
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="اسم القسم الجديد..."
                className="flex-1 min-h-[44px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 text-sm font-semibold text-[#ECFDF5]"
              />
              <button
                type="submit"
                className="emerald-key min-h-[44px] rounded-xl px-4 text-xs font-extrabold"
              >
                إضافة
              </button>
            </form>
            <div className="divide-y divide-emerald-400/10 max-h-56 overflow-y-auto">
              {categories.map((cat) => (
                <div key={cat.id} className="py-2.5 flex items-center justify-between">
                  <span className="text-sm font-bold">{cat.name}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteCategory(cat.id);
                      await onDataChanged();
                    }}
                    className="text-xs font-bold text-rose-400 hover:underline"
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
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setShowProductModal(false)}
        >
          <form
            onSubmit={handleSaveProduct}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel flex max-h-[92vh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-3xl text-[#ECFDF5] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-emerald-400/20 bg-black/40 px-5 py-3.5 rounded-t-3xl">
              <h3 className="text-base font-extrabold text-[#4ADE80]">
                {editingProduct ? `تعديل: ${editingProduct.name}` : 'إضافة منتج جديد يدوياً'}
              </h3>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-bold mb-1">اسم المنتج *</label>
                <input
                  required
                  type="text"
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="مثال: صفيحة جبنة بيضاء 2 كجم"
                  className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 text-sm font-bold text-[#ECFDF5]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">القسم *</label>
                  <select
                    value={prodCatId}
                    onChange={(e) => setProdCatId(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-[#050D09] px-3 text-sm font-bold text-[#ECFDF5]"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">وحدة البيع *</label>
                  <select
                    value={prodUnit}
                    onChange={(e) => setProdUnit(e.target.value as UnitType)}
                    className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-[#050D09] px-3 text-sm font-bold text-[#ECFDF5]"
                  >
                    <option value="piece">قطعة</option>
                    <option value="weight">كجم (وزن)</option>
                    <option value="carton">كرتونة</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">السعر الافتراضي (ج.م) *</label>
                  <input
                    required
                    type="text"
                    inputMode="decimal"
                    value={prodPrice}
                    onChange={(e) => setProdPrice(normalizeNumericInput(e.target.value).replace(/[^0-9.]/g, ''))}
                    className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 font-num text-sm font-extrabold text-[#4ADE80]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">الكمية المتوفرة بالمخزن</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={prodStock}
                    onChange={(e) => setProdStock(normalizeNumericInput(e.target.value).replace(/[^0-9.]/g, ''))}
                    className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 font-num text-sm font-extrabold text-[#ECFDF5]"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-emerald-400/20 bg-black/40 p-4">
              <button
                type="submit"
                disabled={savingProd}
                className="emerald-key w-full min-h-[48px] rounded-2xl text-sm font-extrabold"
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
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setShowReturnModal(false)}
        >
          <form
            onSubmit={handleSaveReturn}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 space-y-4 text-[#ECFDF5]"
          >
            <div className="flex items-center justify-between border-b border-emerald-400/20 pb-3">
              <h3 className="text-base font-extrabold text-[#4ADE80]">تسجيل مرتجع للمخزن</h3>
              <button
                type="button"
                onClick={() => setShowReturnModal(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1">المنتج *</label>
                <select
                  value={retProductId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setRetProductId(id);
                    const p = products.find((x) => x.id === id);
                    if (p) setRetPrice(String(p.defaultPrice));
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-[#050D09] px-3 text-sm font-bold text-[#ECFDF5]"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({UNIT_SHORT_LABELS[p.unit]})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">
                  العميل (اختياري — لخصم القيمة من حسابه)
                </label>
                <select
                  value={retCustomerId}
                  onChange={(e) => setRetCustomerId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-[#050D09] px-3 text-sm font-bold text-[#ECFDF5]"
                >
                  <option value="">مرتجع مباشر للمخزن</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold mb-1">الكمية المرتجعة</label>
                  <input
                    required
                    type="number"
                    min="0.05"
                    step="0.05"
                    value={retQty}
                    onChange={(e) => setRetQty(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 font-num text-sm font-extrabold text-[#ECFDF5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">سعر الوحدة (ج.م)</label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.5"
                    value={retPrice}
                    onChange={(e) => setRetPrice(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 font-num text-sm font-extrabold text-[#4ADE80]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">سبب المرتجع</label>
                <input
                  type="text"
                  value={retReason}
                  onChange={(e) => setRetReason(e.target.value)}
                  placeholder="مثال: رجع كوز لانشون أو صفيحة جبنة"
                  className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 text-sm text-[#ECFDF5]"
                />
              </div>
            </div>
            <button
              type="submit"
              className="emerald-key w-full min-h-[48px] rounded-2xl text-sm font-extrabold"
            >
              تأكيد المرتجع وإرجاعه للمخزن
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
