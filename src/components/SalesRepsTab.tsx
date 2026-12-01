import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Calculator,
  Check,
  ChevronLeft,
  FileText,
  PauseCircle,
  Phone,
  PlayCircle,
  Plus,
  Share2,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  Category,
  Customer,
  Invoice,
  Payment,
  Product,
  ReturnRecord,
  SalesRep,
} from '../types/ledger';
import {
  computeCustomerBalance,
  deleteInvoiceWithStock,
  deleteSalesRep,
  getEffectiveMerchantClientKey,
  saveInvoiceWithStock,
  saveSalesRep,
} from '../db/ledgerDb';
import {
  formatDateAr,
  formatDateTimeAr,
  formatMoney,
  normalizeNumericInput,
  toLocalYyyyMm,
  toLocalYyyyMmDd,
} from '../utils/formatters';
import { InvoiceEditorModal } from './InvoiceEditorModal';

interface SalesRepsTabProps {
  tradeName: string;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  salesReps: SalesRep[];
  invoices: Invoice[];
  payments: Payment[];
  returns: ReturnRecord[];
  onDataChanged: () => Promise<void>;
  isPreviewMode?: boolean;
  onPromptRealSetup?: (actionLabel?: string) => void;
}

type RepPeriod = 'today' | 'week' | 'month' | 'all';
type DetailSubTab = 'invoices' | 'customers';
type CommissionBasis = 'total' | 'collected';

const PERIOD_LABELS: Record<RepPeriod, string> = {
  today: 'اليوم',
  week: 'الأسبوع',
  month: 'الشهر',
  all: 'الكل',
};

interface RepPeriodStats {
  invoices: Invoice[];
  count: number;
  totalSales: number;
  collectedAmount: number;
  remainingAmount: number;
}

function computeStatsForInvoices(list: Invoice[]): RepPeriodStats {
  const totalSales = Math.round(list.reduce((s, i) => s + i.totalAmount, 0) * 100) / 100;
  const collectedAmount = Math.round(list.reduce((s, i) => s + i.paidAmount, 0) * 100) / 100;
  const remainingAmount = Math.round(list.reduce((s, i) => s + i.remainingAmount, 0) * 100) / 100;
  return {
    invoices: list,
    count: list.length,
    totalSales,
    collectedAmount,
    remainingAmount,
  };
}

export const SalesRepsTab: React.FC<SalesRepsTabProps> = ({
  tradeName,
  categories,
  products,
  customers,
  salesReps,
  invoices,
  payments,
  returns,
  onDataChanged,
  isPreviewMode = false,
  onPromptRealSetup,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [repName, setRepName] = useState('');
  const [repPhone, setRepPhone] = useState('');
  const [repNotes, setRepNotes] = useState('');
  const [repCommissionInput, setRepCommissionInput] = useState('');
  const [saving, setSaving] = useState(false);

  const [cardPeriods, setCardPeriods] = useState<Record<string, RepPeriod>>({});
  const [copiedRepId, setCopiedRepId] = useState<string | null>(null);
  const [busyRepId, setBusyRepId] = useState<string | null>(null);
  const [deletingRep, setDeletingRep] = useState<SalesRep | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  // Detailed Rep Sheet Modal state
  const [detailRepId, setDetailRepId] = useState<string | null>(null);
  const [detailPeriod, setDetailPeriod] = useState<RepPeriod>('month');
  const [detailSubTab, setDetailSubTab] = useState<DetailSubTab>('invoices');
  const [commissionBasis, setCommissionBasis] = useState<CommissionBasis>('total');
  const [commissionDraft, setCommissionDraft] = useState<string>('0');
  const [showCommissionEditor, setShowCommissionEditor] = useState(false);
  const [savingCommission, setSavingCommission] = useState(false);
  const [commissionSavedId, setCommissionSavedId] = useState<string | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);

  const merchantKey = useMemo(() => getEffectiveMerchantClientKey(), []);

  const dateBoundaries = useMemo(() => {
    const now = new Date();
    const todayPrefix = toLocalYyyyMmDd(now);
    const weekAgo = new Date(now);
    weekAgo.setDate(now.getDate() - 6);
    const weekStartDate = toLocalYyyyMmDd(weekAgo);
    const monthPrefix = toLocalYyyyMm(now);
    return { todayPrefix, weekStartDate, monthPrefix };
  }, []);

  const filterByPeriod = (list: Invoice[], period: RepPeriod): Invoice[] => {
    if (period === 'all') return list;
    if (period === 'today') {
      return list.filter((inv) => toLocalYyyyMmDd(inv.createdAt) === dateBoundaries.todayPrefix);
    }
    if (period === 'week') {
      return list.filter((inv) => toLocalYyyyMmDd(inv.createdAt) >= dateBoundaries.weekStartDate);
    }
    return list.filter((inv) => toLocalYyyyMm(inv.createdAt) === dateBoundaries.monthPrefix);
  };

  const invoicesByRep = useMemo(() => {
    const map = new Map<string, Invoice[]>();
    for (const inv of invoices) {
      if (!inv.repId) continue;
      const arr = map.get(inv.repId) || [];
      arr.push(inv);
      map.set(inv.repId, arr);
    }
    return map;
  }, [invoices]);

  const totalRepInvoices = useMemo(
    () => invoices.filter((i) => Boolean(i.repId)).length,
    [invoices]
  );

  const totalRepSalesAll = useMemo(
    () =>
      Math.round(
        invoices.filter((i) => Boolean(i.repId)).reduce((s, i) => s + i.totalAmount, 0) * 100
      ) / 100,
    [invoices]
  );

  const detailRep = useMemo(
    () => salesReps.find((r) => r.id === detailRepId) || null,
    [salesReps, detailRepId]
  );

  const detailRepInvoices = useMemo(() => {
    if (!detailRep) return [];
    const raw = invoicesByRep.get(detailRep.id) || [];
    return filterByPeriod(raw, detailPeriod);
  }, [detailRep, detailPeriod, invoicesByRep, dateBoundaries]);

  const detailStats = useMemo(
    () => computeStatsForInvoices(detailRepInvoices),
    [detailRepInvoices]
  );

  const detailCustomerBreakdown = useMemo(() => {
    const custMap = new Map<string, Customer>();
    customers.forEach((c) => custMap.set(c.id, c));

    const grouped = new Map<
      string,
      {
        key: string;
        customerId: string | null;
        customerName: string;
        phone: string;
        invoiceCount: number;
        totalBought: number;
        paidAtSale: number;
        remainingOnInvoices: number;
        liveCustomerDebt: number | null;
      }
    >();

    for (const inv of detailRepInvoices) {
      const key = inv.customerId || `cash:${inv.customerName}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.invoiceCount += 1;
        existing.totalBought = Math.round((existing.totalBought + inv.totalAmount) * 100) / 100;
        existing.paidAtSale = Math.round((existing.paidAtSale + inv.paidAmount) * 100) / 100;
        existing.remainingOnInvoices =
          Math.round((existing.remainingOnInvoices + inv.remainingAmount) * 100) / 100;
      } else {
        const custObj = inv.customerId ? custMap.get(inv.customerId) : undefined;
        const liveBal = inv.customerId
          ? computeCustomerBalance(inv.customerId, invoices, payments, returns).remainingDebt
          : null;
        grouped.set(key, {
          key,
          customerId: inv.customerId,
          customerName: inv.customerName,
          phone: custObj?.phone || '',
          invoiceCount: 1,
          totalBought: Math.round(inv.totalAmount * 100) / 100,
          paidAtSale: Math.round(inv.paidAmount * 100) / 100,
          remainingOnInvoices: Math.round(inv.remainingAmount * 100) / 100,
          liveCustomerDebt: liveBal,
        });
      }
    }

    return Array.from(grouped.values()).sort(
      (a, b) => b.remainingOnInvoices - a.remainingOnInvoices || b.totalBought - a.totalBought
    );
  }, [detailRepInvoices, customers, invoices, payments, returns]);

  const parsedCommissionRate = useMemo(() => {
    const norm = normalizeNumericInput(commissionDraft).replace(/[^0-9.]/g, '');
    const num = parseFloat(norm);
    if (Number.isNaN(num) || num < 0) return 0;
    return Math.min(100, Math.round(num * 100) / 100);
  }, [commissionDraft]);

  const commissionBaseAmount =
    commissionBasis === 'collected' ? detailStats.collectedAmount : detailStats.totalSales;

  const calculatedCommission = useMemo(
    () => Math.round(((commissionBaseAmount * parsedCommissionRate) / 100) * 100) / 100,
    [commissionBaseAmount, parsedCommissionRate]
  );

  const openRepDetails = (rep: SalesRep, period: RepPeriod, subTab: DetailSubTab = 'invoices') => {
    const rate = rep.commissionRate ?? 0;
    setDetailRepId(rep.id);
    setDetailPeriod(period);
    setDetailSubTab(subTab);
    setCommissionDraft(rate > 0 ? String(rate) : '');
    setShowCommissionEditor(rate > 0);
    setCommissionSavedId(null);
  };

  const buildRepUrl = (rep: SalesRep): string => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://cashdash.app';
    const isGhPagesHost =
      typeof window !== 'undefined' && window.location.hostname.includes('github.io');

    let targetPath = '/rep';
    if (isGhPagesHost) {
      let basePath =
        typeof window !== 'undefined' && window.location.pathname
          ? window.location.pathname
          : '/';
      basePath = basePath.replace(/\/index\.html$/i, '/').replace(/\/rep\/?$/i, '/');
      if (!basePath.endsWith('/')) {
        basePath = `${basePath}/`;
      }
      targetPath = basePath;
    }

    const url = new URL(targetPath, origin);
    url.searchParams.set('rep', '1');
    url.searchParams.set('mk', merchantKey);
    url.searchParams.set('rid', rep.id);
    url.searchParams.set('rn', rep.name);
    if (tradeName && !tradeName.includes('معاينة')) {
      url.searchParams.set('tn', tradeName);
    }
    return url.toString();
  };

  const buildRepShareMessage = (rep: SalesRep): string => {
    const storeLabel = tradeName && !tradeName.includes('معاينة') ? tradeName : 'المتجر';
    return `مرحباً ${rep.name}، هذا رابط تطبيق المندوب الخاص بك للعمل مع «${storeLabel}» عبر Cash Dash — افتح الرابط ثم اضغط «تثبيت التطبيق على الشاشة الرئيسية»:`;
  };

  const handleAddRep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreviewMode) {
      onPromptRealSetup?.('إضافة مندوب مبيعات');
      return;
    }
    const cleanName = repName.trim();
    if (!cleanName || saving) return;

    const rateNum = parseFloat(normalizeNumericInput(repCommissionInput).replace(/[^0-9.]/g, ''));
    const validRate = !Number.isNaN(rateNum) ? Math.min(100, Math.max(0, rateNum)) : 0;

    setSaving(true);
    try {
      const rep: SalesRep = {
        id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        phone: repPhone.trim(),
        notes: repNotes.trim(),
        active: true,
        commissionRate: validRate,
        createdAt: new Date().toISOString(),
      };
      await saveSalesRep(rep);
      await onDataChanged();
      setRepName('');
      setRepPhone('');
      setRepNotes('');
      setRepCommissionInput('');
      setShowAddForm(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCommissionRate = async () => {
    if (!detailRep || isPreviewMode) {
      onPromptRealSetup?.('حفظ نسبة عمولة المندوب');
      return;
    }
    setSavingCommission(true);
    try {
      await saveSalesRep({ ...detailRep, commissionRate: parsedCommissionRate });
      await onDataChanged();
      setCommissionSavedId(detailRep.id);
      setTimeout(() => setCommissionSavedId((c) => (c === detailRep.id ? null : c)), 2500);
    } finally {
      setSavingCommission(false);
    }
  };

  const fallbackCopyLink = async (rep: SalesRep, link: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
      } else {
        const input = document.createElement('input');
        input.value = link;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
    } catch {
      // Ignore clipboard restriction
    }
    setCopiedRepId(rep.id);
    setTimeout(() => setCopiedRepId((cur) => (cur === rep.id ? null : cur)), 2500);
  };

  const handleShareRepLink = async (rep: SalesRep) => {
    if (isPreviewMode) {
      onPromptRealSetup?.('مشاركة رابط المندوب');
      return;
    }
    const link = buildRepUrl(rep);
    const text = buildRepShareMessage(rep);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Cash Dash · ${rep.name}`,
          text,
          url: link,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    await fallbackCopyLink(rep, link);
  };

  const handleToggleActive = async (rep: SalesRep) => {
    if (isPreviewMode) {
      onPromptRealSetup?.('تغيير حالة المندوب');
      return;
    }
    setBusyRepId(rep.id);
    try {
      await saveSalesRep({ ...rep, active: !rep.active });
      await onDataChanged();
    } finally {
      setBusyRepId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingRep || isPreviewMode) return;
    setDeletingBusy(true);
    try {
      await deleteSalesRep(deletingRep.id);
      if (detailRepId === deletingRep.id) setDetailRepId(null);
      setDeletingRep(null);
      await onDataChanged();
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <div className="space-y-3.5 sm:space-y-4 pb-8">
      {/* Top Hero Card */}
      <div className="emerald-key rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-12 w-12 rounded-2xl bg-white p-1.5 shadow-md shrink-0 flex items-center justify-center">
            <img
              src="./rep-emblem-192.png"
              alt="شعار المندوب"
              className="h-full w-full object-contain rounded-lg"
            />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
              مناديب البيع والتوزيع
            </h2>
            <p className="text-[11px] sm:text-xs text-[#CBE4D6] mt-0.5 leading-relaxed">
              تظهر فواتير كل مندوب ومحصّلاته والمتبقي عند عملائه وعمولته — وتُضاف كل عملياته وعملائه لحسابك فوراً.
            </p>
            <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 mt-1.5 text-[11px] font-bold text-[#DCECE3]">
              <span>
                المناديب: <strong className="font-num text-white">{salesReps.length}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                الفواتير: <strong className="font-num text-white">{totalRepInvoices}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                إجمالي مبيعاتهم:{' '}
                <strong className="font-num text-white">{formatMoney(totalRepSalesAll)} ج.م</strong>
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            isPreviewMode
              ? onPromptRealSetup?.('إضافة مندوب مبيعات')
              : setShowAddForm((v) => !v)
          }
          className="white-key min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold whitespace-nowrap shrink-0"
        >
          <UserPlus className="h-4 w-4 text-[#1E4D36]" />
          <span>{showAddForm ? 'إغلاق النموذج' : 'إضافة مندوب جديد'}</span>
        </button>
      </div>

      {/* Add Rep Form */}
      {showAddForm && (
        <motion.form
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          onSubmit={handleAddRep}
          className="glass-panel rounded-2xl p-4 space-y-3 border border-[#6CC497]/30"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <h3 className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-1.5">
              <Plus className="h-4 w-4 text-[#6CC497]" />
              <span>بيانات المندوب الجديد</span>
            </h3>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-white/10"
              aria-label="إغلاق"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
                اسم المندوب *
              </label>
              <input
                required
                autoFocus
                type="text"
                value={repName}
                onChange={(e) => setRepName(e.target.value)}
                placeholder="مثال: أحمد محمد"
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black/35 px-3 text-xs sm:text-sm font-semibold text-white outline-none focus:border-[#6CC497]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
                رقم الهاتف (اختياري)
              </label>
              <input
                type="tel"
                value={repPhone}
                onChange={(e) => setRepPhone(e.target.value)}
                placeholder="مثال: 010..."
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black/35 px-3 font-num text-xs sm:text-sm text-white outline-none focus:border-[#6CC497]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
                نسبة العمولة % (اختياري)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={repCommissionInput}
                onChange={(e) => setRepCommissionInput(e.target.value)}
                placeholder="مثال: 5"
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black/35 px-3 font-num text-xs sm:text-sm text-white outline-none focus:border-[#6CC497]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
              ملاحظات أو خط السير (اختياري)
            </label>
            <input
              type="text"
              value={repNotes}
              onChange={(e) => setRepNotes(e.target.value)}
              placeholder="مثال: خط شرق القاهرة / المندوب الميداني"
              className="w-full min-h-[40px] rounded-xl border border-white/15 bg-black/35 px-3 text-xs text-white outline-none focus:border-[#6CC497]"
            />
          </div>

          <div className="rounded-xl bg-black/30 border border-white/10 p-2.5 text-[11px] text-[#9BB3A4] leading-relaxed">
            سيظهر للمندوب تطبيق <strong className="text-white">Cash Dash</strong> بالأيقونة البيضاء وباسمه، وتُضاف فواتيره وعملائه الجدد تلقائياً داخل حسابك.
          </div>

          <button
            type="submit"
            disabled={saving || !repName.trim()}
            className="white-key w-full min-h-[44px] rounded-xl text-xs sm:text-sm font-extrabold disabled:opacity-50"
          >
            {saving ? 'جاري إضافة المندوب...' : 'حفظ المندوب وتجهيز رابط التطبيق'}
          </button>
        </motion.form>
      )}

      {/* Sales Reps List */}
      {salesReps.length === 0 ? (
        <div className="glass-panel rounded-2xl p-7 text-center space-y-3">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-white p-2 shadow-md flex items-center justify-center">
            <img
              src="./rep-emblem-192.png"
              alt="تطبيق المندوب"
              className="h-full w-full object-contain rounded-lg"
            />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-sm font-extrabold text-white">لم تقم بإضافة مناديب بيع بعد</h3>
            <p className="text-xs text-[#9BB3A4] leading-relaxed">
              أضف اسم كل مندوب ليحصل على رابط تثبيت خاص به (أيقونة بيضاء باسمه) يصدر منه الفواتير وتصلك مبيعاته وعملاؤه لحظياً.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              isPreviewMode
                ? onPromptRealSetup?.('إضافة مندوب مبيعات')
                : setShowAddForm(true)
            }
            className="white-key min-h-[44px] inline-flex items-center gap-1.5 rounded-xl px-5 text-xs font-extrabold"
          >
            <Users className="h-4 w-4 text-[#1E4D36]" />
            <span>إضافة أول مندوب</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {salesReps.map((rep, idx) => {
            const rawRepInvoices = invoicesByRep.get(rep.id) || [];
            const activePeriod: RepPeriod = cardPeriods[rep.id] || 'all';
            const periodFiltered = filterByPeriod(rawRepInvoices, activePeriod);
            const st = computeStatsForInvoices(periodFiltered);
            const repLink = buildRepUrl(rep);
            const isCopied = copiedRepId === rep.id;
            const isBusy = busyRepId === rep.id;
            const repCommissionRate = rep.commissionRate ?? 0;
            const estimatedCommission =
              Math.round(((st.totalSales * repCommissionRate) / 100) * 100) / 100;

            return (
              <motion.div
                key={rep.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.03, 0.2) }}
                className={`glass-panel rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between gap-3 ${
                  !rep.active ? 'opacity-80 border-amber-400/35' : ''
                }`}
              >
                {/* Header: White Rep Icon + Name + Clean Status + Explicit "إيقاف مؤقت" & Delete */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-11 w-11 rounded-2xl bg-white p-1.5 shadow-sm shrink-0 flex items-center justify-center">
                      <img
                        src="./rep-emblem-192.png"
                        alt={`مندوب ${rep.name}`}
                        className="h-full w-full object-contain rounded-lg"
                      />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                        {rep.name}
                      </h3>
                      <p className="text-[11px] font-bold mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span className={rep.active ? 'text-[#6CC497]' : 'text-amber-300'}>
                          {rep.active ? 'نشط' : 'موقوف مؤقتاً'}
                        </span>
                        <span className="text-[#6F887A]" aria-hidden="true">·</span>
                        {rep.phone && (
                          <>
                            <span className="inline-flex items-center gap-1 font-num text-[#B6C9BD]">
                              <Phone className="h-3 w-3 text-[#6CC497]" />
                              {rep.phone}
                            </span>
                            <span className="text-[#6F887A]" aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="text-[#8EA698]">
                          أُضيف {formatDateAr(rep.createdAt.slice(0, 10))}
                        </span>
                      </p>
                      {rep.notes && (
                        <p className="text-[11px] text-[#9BB3A4] mt-0.5 truncate">{rep.notes}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleActive(rep)}
                      className={`min-h-[36px] inline-flex items-center gap-1 rounded-xl px-2.5 text-[11px] font-extrabold whitespace-nowrap border transition ${
                        rep.active
                          ? 'border-amber-400/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                          : 'border-[#6CC497]/40 bg-[#255C40]/40 text-[#86EFAC] hover:bg-[#255C40]/60'
                      }`}
                    >
                      {rep.active ? (
                        <>
                          <PauseCircle className="h-3.5 w-3.5" />
                          <span>إيقاف مؤقت</span>
                        </>
                      ) : (
                        <>
                          <PlayCircle className="h-3.5 w-3.5" />
                          <span>تفعيل</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        isPreviewMode
                          ? onPromptRealSetup?.('حذف المندوب')
                          : setDeletingRep(rep)
                      }
                      className="h-9 w-9 flex items-center justify-center rounded-xl border border-rose-400/25 bg-rose-950/35 text-rose-300 hover:bg-rose-900/50"
                      title="حذف المندوب"
                      aria-label={`حذف ${rep.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Timeframe Switcher (اليوم | الأسبوع | الشهر | الكل) */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 rounded-xl bg-black/35 p-1 border border-white/10">
                    {(['today', 'week', 'month', 'all'] as RepPeriod[]).map((period) => (
                      <button
                        key={period}
                        type="button"
                        onClick={() =>
                          setCardPeriods((prev) => ({ ...prev, [rep.id]: period }))
                        }
                        className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-extrabold whitespace-nowrap transition ${
                          activePeriod === period
                            ? 'bg-white text-[#0B1610] shadow-sm'
                            : 'text-[#9BB3A4] hover:text-white'
                        }`}
                      >
                        {PERIOD_LABELS[period]}
                      </button>
                    ))}
                  </div>

                  {repCommissionRate > 0 && (
                    <span className="font-num text-[11px] font-extrabold text-[#EAB308] whitespace-nowrap">
                      عمولة {repCommissionRate}%: {formatMoney(estimatedCommission)} ج.م
                    </span>
                  )}
                </div>

                {/* 4 Clickable Detailed Metric Cells (Invoices, Sales, Collected, Remaining) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => openRepDetails(rep, activePeriod, 'invoices')}
                    className="rounded-xl bg-black/30 hover:bg-black/45 border border-white/10 p-2.5 text-right transition min-h-[64px]"
                  >
                    <span className="block text-[10px] font-bold text-[#8EA698]">فواتيره</span>
                    <strong className="font-num text-sm font-extrabold text-white tabular-nums mt-0.5 block">
                      {st.count} فاتورة
                    </strong>
                    <span className="text-[9.5px] font-bold text-[#6CC497] mt-0.5 block">
                      اضغط للعرض
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openRepDetails(rep, activePeriod, 'invoices')}
                    className="rounded-xl bg-black/30 hover:bg-black/45 border border-white/10 p-2.5 text-right transition min-h-[64px]"
                  >
                    <span className="block text-[10px] font-bold text-[#8EA698]">
                      إجمالي المبيعات
                    </span>
                    <strong className="font-num text-sm font-extrabold text-[#6CC497] tabular-nums mt-0.5 block truncate">
                      {formatMoney(st.totalSales)} ج.م
                    </strong>
                  </button>

                  <button
                    type="button"
                    onClick={() => openRepDetails(rep, activePeriod, 'customers')}
                    className="rounded-xl bg-black/30 hover:bg-black/45 border border-white/10 p-2.5 text-right transition min-h-[64px]"
                  >
                    <span className="block text-[10px] font-bold text-[#8EA698]">
                      تحصيل المندوب
                    </span>
                    <strong className="font-num text-sm font-extrabold text-white tabular-nums mt-0.5 block truncate">
                      {formatMoney(st.collectedAmount)} ج.م
                    </strong>
                  </button>

                  <button
                    type="button"
                    onClick={() => openRepDetails(rep, activePeriod, 'customers')}
                    className="rounded-xl bg-black/30 hover:bg-black/45 border border-white/10 p-2.5 text-right transition min-h-[64px]"
                  >
                    <span className="block text-[10px] font-bold text-[#8EA698]">
                      المديونية
                    </span>
                    <strong
                      className={`font-num text-sm font-extrabold tabular-nums mt-0.5 block truncate ${
                        st.remainingAmount > 0 ? 'text-rose-300' : 'text-[#8EA698]'
                      }`}
                    >
                      {formatMoney(st.remainingAmount)} ج.م
                    </strong>
                  </button>
                </div>

                {/* Details & Commission Trigger */}
                <button
                  type="button"
                  onClick={() => openRepDetails(rep, activePeriod, 'invoices')}
                  className="emerald-key w-full min-h-[42px] rounded-xl px-3.5 flex items-center justify-between text-xs font-extrabold"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Calculator className="h-4 w-4 text-[#A7F3D0]" />
                    <span>تفاصيل المندوب والفواتير</span>
                  </span>
                  <ChevronLeft className="h-4 w-4 text-white shrink-0" />
                </button>

                {/* Rep App Link & Share Button (Resend anytime if deleted on rep phone) */}
                <div className="space-y-2 rounded-xl border border-white/10 bg-[#0D1712] p-2.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] text-[#9BB3A4]">
                    <span className="font-bold text-[#DCE9E1] truncate">
                      رابط تطبيق المندوب (يُعاد إرساله لو تم مسحه من هاتفه)
                    </span>
                  </div>

                  <p
                    dir="ltr"
                    className="rounded-lg bg-black/40 border border-white/10 px-2.5 py-1.5 font-num text-[10px] text-[#9AC5AE] truncate select-all"
                  >
                    {repLink}
                  </p>

                  <button
                    type="button"
                    onClick={() => handleShareRepLink(rep)}
                    className="white-key w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold"
                  >
                    {isCopied ? (
                      <>
                        <Check className="h-4 w-4 text-[#1E6B45]" />
                        <span className="text-[#1E6B45]">تم نسخ رابط المندوب لمشاركته</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="h-4 w-4 text-[#1E4D36]" />
                        <span>مشاركة الرابط</span>
                      </>
                    )}
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Comprehensive Rep Details & Commission Modal */}
      {detailRep && (
        <div
          className="fixed inset-0 z-[72] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setDetailRepId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel flex max-h-[94dvh] w-full sm:max-w-3xl flex-col rounded-t-3xl sm:rounded-3xl text-[#E8F0EC] overflow-hidden"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5 bg-[#0E1913]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-10 w-10 rounded-xl bg-white p-1 shrink-0 flex items-center justify-center">
                  <img
                    src="./rep-emblem-192.png"
                    alt={detailRep.name}
                    className="h-full w-full object-contain rounded-lg"
                  />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                    تفاصيل المندوب
                  </h3>
                  <p className="text-[11px] font-bold text-[#8EA698] truncate">
                    {detailRep.name} · {detailRep.active ? 'نشط' : 'موقوف مؤقتاً'}
                    {detailRep.phone ? ` · ${detailRep.phone}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailRepId(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/10 shrink-0"
                aria-label="إغلاق التفاصيل"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] space-y-4">
              {/* Period Filter Bar */}
              <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-black/35 p-1 border border-white/10">
                {(['today', 'week', 'month', 'all'] as RepPeriod[]).map((period) => (
                  <button
                    key={period}
                    type="button"
                    onClick={() => setDetailPeriod(period)}
                    className={`min-h-[38px] rounded-lg text-xs font-extrabold whitespace-nowrap transition ${
                      detailPeriod === period
                        ? 'bg-white text-[#0B1610] shadow-sm'
                        : 'text-[#B6C9BD] hover:text-white'
                    }`}
                  >
                    {PERIOD_LABELS[period]}
                  </button>
                ))}
              </div>

              {/* 4 Financial Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                  <span className="block text-[10px] font-bold text-[#8EA698]">عدد الفواتير</span>
                  <strong className="font-num text-base sm:text-lg font-extrabold text-white tabular-nums mt-0.5 block">
                    {detailStats.count} فاتورة
                  </strong>
                </div>

                <div className="rounded-xl border border-[#6CC497]/30 bg-[#1B3A29]/45 p-3">
                  <span className="block text-[10px] font-bold text-[#CBE4D6]">إجمالي المبيعات</span>
                  <strong className="font-num text-base sm:text-lg font-extrabold text-[#6CC497] tabular-nums mt-0.5 block">
                    {formatMoney(detailStats.totalSales)} ج.م
                  </strong>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                  <span className="block text-[10px] font-bold text-[#8EA698]">تحصيل المندوب</span>
                  <strong className="font-num text-base sm:text-lg font-extrabold text-white tabular-nums mt-0.5 block">
                    {formatMoney(detailStats.collectedAmount)} ج.م
                  </strong>
                </div>

                <div className="rounded-xl border border-rose-400/25 bg-rose-950/20 p-3">
                  <span className="block text-[10px] font-bold text-rose-200">المديونية</span>
                  <strong className="font-num text-base sm:text-lg font-extrabold text-rose-300 tabular-nums mt-0.5 block">
                    {formatMoney(detailStats.remainingAmount)} ج.م
                  </strong>
                </div>
              </div>

              {/* Compact Commission Card */}
              <div className="rounded-2xl border border-[#EAB308]/30 bg-[#121D16] p-3 sm:p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EAB308]/15 text-[#EAB308]">
                      <Calculator className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs sm:text-sm font-extrabold text-white truncate">
                        احسب نسبة مندوبك بسهولة
                      </h4>
                      {parsedCommissionRate > 0 ? (
                        <p className="text-[11px] font-bold text-[#EAB308] font-num tabular-nums truncate">
                          العمولة المستحقة ({parsedCommissionRate}%): {formatMoney(calculatedCommission)} ج.م
                        </p>
                      ) : (
                        <p className="text-[10.5px] text-[#9BB3A4] truncate">
                          أضف نسبة العمولة على المبيعات أو التحصيل
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowCommissionEditor((v) => !v)}
                    className={`min-h-[36px] rounded-xl px-3 text-xs font-extrabold whitespace-nowrap shrink-0 transition ${
                      showCommissionEditor
                        ? 'glass-key text-[#DCE9E1]'
                        : 'white-key text-[#0B1610]'
                    }`}
                  >
                    {showCommissionEditor
                      ? 'إخفاء'
                      : parsedCommissionRate > 0
                        ? 'تعديل النسبة'
                        : 'أضف نسبة'}
                  </button>
                </div>

                {showCommissionEditor && (
                  <div className="space-y-2.5 border-t border-white/10 pt-2.5">
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-black/40 p-1 border border-white/10">
                      <button
                        type="button"
                        onClick={() => setCommissionBasis('total')}
                        className={`min-h-[34px] rounded-lg px-2 text-[11px] font-extrabold whitespace-nowrap transition ${
                          commissionBasis === 'total'
                            ? 'bg-white text-[#0B1610]'
                            : 'text-[#9BB3A4] hover:text-white'
                        }`}
                      >
                        من إجمالي المبيعات
                      </button>
                      <button
                        type="button"
                        onClick={() => setCommissionBasis('collected')}
                        className={`min-h-[34px] rounded-lg px-2 text-[11px] font-extrabold whitespace-nowrap transition ${
                          commissionBasis === 'collected'
                            ? 'bg-white text-[#0B1610]'
                            : 'text-[#9BB3A4] hover:text-white'
                        }`}
                      >
                        من التحصيل
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={commissionDraft}
                          onChange={(e) => setCommissionDraft(e.target.value)}
                          placeholder="أدخل النسبة % مثلاً 5"
                          className="w-full min-h-[40px] rounded-xl border border-white/20 bg-black/45 px-3 font-num text-xs sm:text-sm font-extrabold text-white outline-none focus:border-[#EAB308]"
                        />
                        <span className="absolute left-3 top-3 font-num text-xs font-bold text-[#8EA698]">
                          %
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={savingCommission}
                        onClick={handleSaveCommissionRate}
                        className="white-key min-h-[40px] rounded-xl px-4 text-xs font-extrabold whitespace-nowrap disabled:opacity-50"
                      >
                        {commissionSavedId === detailRep.id
                          ? 'تم الحفظ ✓'
                          : savingCommission
                            ? 'جاري الحفظ...'
                            : 'حفظ النسبة'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-[11px]">
                      <span className="text-[#B6C9BD] font-num tabular-nums">
                        {formatMoney(commissionBaseAmount)} ج.م × {parsedCommissionRate}%
                      </span>
                      <span className="font-num font-extrabold text-[#EAB308] tabular-nums">
                        العمولة: {formatMoney(calculatedCommission)} ج.م
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Sub-tabs: Invoices vs Customers Breakdown */}
              <div className="grid grid-cols-2 gap-2 border-b border-white/10 pb-3">
                <button
                  type="button"
                  onClick={() => setDetailSubTab('invoices')}
                  className={`min-h-[40px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                    detailSubTab === 'invoices'
                      ? 'emerald-key text-white'
                      : 'glass-key text-[#9BB3A4]'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>فواتير المندوب ({detailRepInvoices.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDetailSubTab('customers')}
                  className={`min-h-[40px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                    detailSubTab === 'customers'
                      ? 'emerald-key text-white'
                      : 'glass-key text-[#9BB3A4]'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>العملاء والمديونية ({detailCustomerBreakdown.length})</span>
                </button>
              </div>

              {/* Tab Content */}
              {detailSubTab === 'invoices' ? (
                detailRepInvoices.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/15 p-6 text-center text-xs text-[#8EA698]">
                    لا توجد فواتير صادرة لهذا المندوب خلال «{PERIOD_LABELS[detailPeriod]}».
                  </div>
                ) : (
                  <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-black/25 overflow-hidden">
                    {detailRepInvoices.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => setEditingInvoice(inv)}
                        className="w-full p-3 flex items-center justify-between gap-2 text-right hover:bg-white/5 transition"
                      >
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-extrabold text-white truncate">
                            #{inv.invoiceNumber} — {inv.customerName}
                          </p>
                          <p className="text-[11px] text-[#8EA698] mt-0.5">
                            {formatDateTimeAr(inv.createdAt)} · {inv.items.length} أصناف
                          </p>
                        </div>

                        <div className="text-left shrink-0 space-y-0.5">
                          <p className="font-num text-xs sm:text-sm font-extrabold text-[#6CC497] tabular-nums">
                            {formatMoney(inv.totalAmount)} ج.م
                          </p>
                          <p className="font-num text-[10px] font-bold tabular-nums">
                            <span className="text-[#B6C9BD]">
                              مدفوع {formatMoney(inv.paidAmount)}
                            </span>
                            {inv.remainingAmount > 0 && (
                              <span className="text-rose-300 mr-1.5">
                                · متبقي {formatMoney(inv.remainingAmount)}
                              </span>
                            )}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )
              ) : detailCustomerBreakdown.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 p-6 text-center text-xs text-[#8EA698]">
                  لم يبع المندوب لأي عملاء خلال «{PERIOD_LABELS[detailPeriod]}».
                </div>
              ) : (
                <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-black/25 overflow-hidden">
                  {detailCustomerBreakdown.map((cust) => (
                    <div
                      key={cust.key}
                      className="p-3 flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-extrabold text-white truncate">
                          {cust.customerName}
                        </p>
                        <p className="text-[11px] text-[#8EA698] mt-0.5">
                          <span className="font-num">{cust.invoiceCount}</span> فاتورة
                          {cust.phone ? ` · ${cust.phone}` : ''}
                          {cust.liveCustomerDebt !== null && (
                            <span className="text-[#B6C9BD]">
                              {' · '}رصيد العميل الكلي:{' '}
                              <strong className="font-num text-white">
                                {formatMoney(cust.liveCustomerDebt)} ج.م
                              </strong>
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="text-left shrink-0 space-y-0.5">
                        <p className="font-num text-xs font-extrabold text-[#6CC497] tabular-nums">
                          مشتريات: {formatMoney(cust.totalBought)} ج.م
                        </p>
                        <p className="font-num text-[10px] font-bold tabular-nums">
                          <span className="text-[#B6C9BD]">
                            تحصيل {formatMoney(cust.paidAtSale)}
                          </span>
                          {cust.remainingOnInvoices > 0 && (
                            <span className="text-rose-300 mr-1.5">
                              · مديونية {formatMoney(cust.remainingOnInvoices)}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Inspect / Edit Specific Rep Invoice */}
      {editingInvoice && (
        <InvoiceEditorModal
          mode="view"
          tradeName={tradeName}
          initialInvoice={editingInvoice}
          categories={categories}
          products={products}
          customers={customers}
          isPreviewMode={isPreviewMode}
          onPromptRealSetup={onPromptRealSetup}
          onSave={async (updated) => {
            if (isPreviewMode) return;
            await saveInvoiceWithStock(updated, editingInvoice);
            await onDataChanged();
            setEditingInvoice(null);
          }}
          onDelete={async () => {
            if (isPreviewMode) return;
            await deleteInvoiceWithStock(editingInvoice);
            await onDataChanged();
            setEditingInvoice(null);
          }}
          onClose={() => setEditingInvoice(null)}
        />
      )}

      {/* Confirm Delete Modal */}
      {deletingRep && (
        <div
          className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => !deletingBusy && setDeletingRep(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-4 text-[#E8F0EC]"
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-extrabold text-rose-300">
                حذف المندوب «{deletingRep.name}»؟
              </h3>
              <p className="text-xs text-[#B6C9BD] leading-relaxed">
                عند حذف المندوب سيتم إيقاف صلاحية تطبيق المندوب على جهازه فوراً ولن يتمكن من إنشاء فواتير جديدة، بينما ستبقى فواتيره السابقة محفوظة في «مبيعاتي» باسمه.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={handleConfirmDelete}
                className="flex-1 min-h-[42px] rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-extrabold disabled:opacity-50"
              >
                {deletingBusy ? 'جاري الحذف...' : 'نعم، احذف المندوب'}
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingRep(null)}
                className="glass-key min-h-[42px] rounded-xl px-4 text-xs font-bold text-white"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
