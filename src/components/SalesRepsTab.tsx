import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  BadgeCheck,
  Check,
  Copy,
  MessageCircle,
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
import type { Invoice, SalesRep } from '../types/ledger';
import {
  deleteSalesRep,
  getEffectiveMerchantClientKey,
  saveSalesRep,
} from '../db/ledgerDb';
import { formatDateAr, formatMoney, toLocalYyyyMmDd } from '../utils/formatters';
import { buildWhatsAppSendUrl } from '../utils/pushNotifications';

interface SalesRepsTabProps {
  tradeName: string;
  salesReps: SalesRep[];
  invoices: Invoice[];
  onDataChanged: () => Promise<void>;
  isPreviewMode?: boolean;
  onPromptRealSetup?: (actionLabel?: string) => void;
}

export const SalesRepsTab: React.FC<SalesRepsTabProps> = ({
  tradeName,
  salesReps,
  invoices,
  onDataChanged,
  isPreviewMode = false,
  onPromptRealSetup,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [repName, setRepName] = useState('');
  const [repPhone, setRepPhone] = useState('');
  const [repNotes, setRepNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [copiedRepId, setCopiedRepId] = useState<string | null>(null);
  const [busyRepId, setBusyRepId] = useState<string | null>(null);
  const [deletingRep, setDeletingRep] = useState<SalesRep | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const merchantKey = useMemo(() => getEffectiveMerchantClientKey(), []);

  const repStatsMap = useMemo(() => {
    const todayPrefix = toLocalYyyyMmDd();
    const map = new Map<string, { count: number; total: number; todayTotal: number }>();
    for (const inv of invoices) {
      if (!inv.repId) continue;
      const cur = map.get(inv.repId) || { count: 0, total: 0, todayTotal: 0 };
      cur.count += 1;
      cur.total = Math.round((cur.total + inv.totalAmount) * 100) / 100;
      if (toLocalYyyyMmDd(inv.createdAt) === todayPrefix) {
        cur.todayTotal = Math.round((cur.todayTotal + inv.totalAmount) * 100) / 100;
      }
      map.set(inv.repId, cur);
    }
    return map;
  }, [invoices]);

  const totalRepInvoices = useMemo(
    () => invoices.filter((i) => Boolean(i.repId)).length,
    [invoices]
  );

  const buildRepUrl = (rep: SalesRep): string => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://cashdash.app';
    const url = new URL(origin);
    url.searchParams.set('rep', '1');
    url.searchParams.set('mk', merchantKey);
    url.searchParams.set('rid', rep.id);
    url.searchParams.set('rn', rep.name);
    if (tradeName && !tradeName.includes('معاينة')) {
      url.searchParams.set('tn', tradeName);
    }
    return url.toString();
  };

  const buildRepShareText = (rep: SalesRep): string => {
    const link = buildRepUrl(rep);
    const storeLabel = tradeName && !tradeName.includes('معاينة') ? tradeName : 'المتجر';
    return [
      `مرحباً ${rep.name}،`,
      `هذا رابط تطبيق المندوب الخاص بك للعمل مع «${storeLabel}» عبر Cash Dash:`,
      link,
      '',
      'افتح الرابط ثم اضغط على «تثبيت التطبيق على الشاشة الرئيسية» ليظهر بالأيقونة البيضاء باسم Cash Dash واسمك.',
    ].join('\n');
  };

  const handleAddRep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreviewMode) {
      onPromptRealSetup?.('إضافة مندوب مبيعات');
      return;
    }
    const cleanName = repName.trim();
    if (!cleanName || saving) return;

    setSaving(true);
    try {
      const rep: SalesRep = {
        id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        phone: repPhone.trim(),
        notes: repNotes.trim(),
        active: true,
        createdAt: new Date().toISOString(),
      };
      await saveSalesRep(rep);
      await onDataChanged();
      setRepName('');
      setRepPhone('');
      setRepNotes('');
      setShowAddForm(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyLink = async (rep: SalesRep) => {
    if (isPreviewMode) {
      onPromptRealSetup?.('نسخ رابط المندوب');
      return;
    }
    const link = buildRepUrl(rep);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
      }
      setCopiedRepId(rep.id);
      setTimeout(() => setCopiedRepId((cur) => (cur === rep.id ? null : cur)), 2500);
    } catch {
      setCopiedRepId(rep.id);
      setTimeout(() => setCopiedRepId((cur) => (cur === rep.id ? null : cur)), 2500);
    }
  };

  const handleNativeShare = async (rep: SalesRep) => {
    if (isPreviewMode) {
      onPromptRealSetup?.('مشاركة رابط المندوب');
      return;
    }
    const link = buildRepUrl(rep);
    const text = buildRepShareText(rep);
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
    await handleCopyLink(rep);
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
      setDeletingRep(null);
      await onDataChanged();
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <div className="space-y-3 sm:space-y-4 pb-8">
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
              أضف المندوب وشارك معه رابط التطبيق المخصص بأيقونة بيضاء لإصدار الفواتير مباشرة من منتجاتك
            </p>
            <div className="flex items-center gap-3 mt-1.5 text-[11px] font-bold text-[#DCECE3]">
              <span>
                المناديب: <strong className="font-num text-white">{salesReps.length}</strong>
              </span>
              <span>·</span>
              <span>
                فواتير المناديب: <strong className="font-num text-white">{totalRepInvoices}</strong>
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
          className="white-key min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold whitespace-nowrap shrink-0"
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
              className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                className="w-full min-h-[40px] rounded-xl border border-white/15 bg-black/35 px-3 text-xs sm:text-sm font-semibold text-white outline-none focus:border-[#6CC497]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#B6C9BD] mb-1">
                رقم الواتساب / الهاتف (اختياري)
              </label>
              <input
                type="tel"
                value={repPhone}
                onChange={(e) => setRepPhone(e.target.value)}
                placeholder="مثال: 010..."
                className="w-full min-h-[40px] rounded-xl border border-white/15 bg-black/35 px-3 font-num text-xs sm:text-sm text-white outline-none focus:border-[#6CC497]"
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
              className="w-full min-h-[38px] rounded-xl border border-white/15 bg-black/35 px-3 text-xs text-white outline-none focus:border-[#6CC497]"
            />
          </div>

          <div className="rounded-xl bg-black/30 border border-white/10 p-2.5 text-[11px] text-[#9BB3A4] leading-relaxed">
            سيظهر للمندوب تطبيق <strong className="text-white">Cash Dash</strong> بالأيقونة البيضاء وباسمه، وتظهر له منتجاتك فقط لإنشاء الفواتير — مع منع تعديل الأسعار أو المخزن أو الاطلاع على حسابات العملاء السرية.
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
              أضف اسم كل مندوب ليحصل على رابط تثبيت خاص به (أيقونة بيضاء باسمه) يصدر منه الفواتير وتصلك مبيعاته لحظياً.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              isPreviewMode
                ? onPromptRealSetup?.('إضافة مندوب مبيعات')
                : setShowAddForm(true)
            }
            className="white-key min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-5 text-xs font-extrabold"
          >
            <Users className="h-4 w-4 text-[#1E4D36]" />
            <span>إضافة أول مندوب</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {salesReps.map((rep, idx) => {
            const st = repStatsMap.get(rep.id) || { count: 0, total: 0, todayTotal: 0 };
            const repLink = buildRepUrl(rep);
            const shareText = buildRepShareText(rep);
            const waUrl =
              buildWhatsAppSendUrl(rep.phone, shareText) ||
              `https://wa.me/?text=${encodeURIComponent(shareText)}`;
            const isCopied = copiedRepId === rep.id;
            const isBusy = busyRepId === rep.id;

            return (
              <motion.div
                key={rep.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.03, 0.2) }}
                className={`glass-panel rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between gap-3 ${
                  !rep.active ? 'opacity-75 border-amber-400/25' : ''
                }`}
              >
                {/* Header: White Rep Icon + Name + Active Badge */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-11 w-11 rounded-2xl bg-white p-1.5 shadow-sm shrink-0 flex items-center justify-center">
                      <img
                        src="./rep-emblem-192.png"
                        alt={`مندوب ${rep.name}`}
                        className="h-full w-full object-contain rounded-lg"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                          {rep.name}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                            rep.active
                              ? 'bg-[#255C40]/45 text-[#6CC497]'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          <BadgeCheck className="h-3 w-3" />
                          {rep.active ? 'نشط' : 'موقوف'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#8EA698] flex items-center gap-2 flex-wrap mt-0.5">
                        {rep.phone && (
                          <span className="inline-flex items-center gap-1 font-num">
                            <Phone className="h-3 w-3 text-[#6CC497]" />
                            {rep.phone}
                          </span>
                        )}
                        <span>أُضيف: {formatDateAr(rep.createdAt.slice(0, 10))}</span>
                      </p>
                      {rep.notes && (
                        <p className="text-[11px] text-[#B6C9BD] mt-0.5 truncate">{rep.notes}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleActive(rep)}
                      className="glass-key h-8 w-8 flex items-center justify-center rounded-xl text-[#DCE9E1]"
                      title={rep.active ? 'إيقاف المندوب مؤقتاً' : 'إعادة تفعيل المندوب'}
                      aria-label={rep.active ? 'إيقاف المندوب مؤقتاً' : 'إعادة تفعيل المندوب'}
                    >
                      {rep.active ? (
                        <PauseCircle className="h-4 w-4 text-amber-300" />
                      ) : (
                        <PlayCircle className="h-4 w-4 text-[#6CC497]" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        isPreviewMode
                          ? onPromptRealSetup?.('حذف المندوب')
                          : setDeletingRep(rep)
                      }
                      className="h-8 w-8 flex items-center justify-center rounded-xl border border-rose-400/25 bg-rose-950/35 text-rose-300 hover:bg-rose-900/50"
                      title="حذف المندوب"
                      aria-label={`حذف ${rep.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Rep Performance Strip */}
                <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-black/25 border border-white/10 p-2 text-center">
                  <div>
                    <span className="block text-[10px] text-[#8EA698]">فواتيره</span>
                    <strong className="font-num text-xs sm:text-sm font-extrabold text-white">
                      {st.count}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#8EA698]">مبيعات اليوم</span>
                    <strong className="font-num text-xs sm:text-sm font-extrabold text-[#6CC497]">
                      {formatMoney(st.todayTotal)}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#8EA698]">الإجمالي</span>
                    <strong className="font-num text-xs sm:text-sm font-extrabold text-white">
                      {formatMoney(st.total)}
                    </strong>
                  </div>
                </div>

                {/* Custom PWA App Preview & Link Actions */}
                <div className="space-y-2 rounded-xl border border-white/10 bg-[#0D1712] p-2.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] text-[#9BB3A4]">
                    <span className="font-bold text-[#DCE9E1] truncate">
                      تطبيق المندوب: مندوب {rep.name} · Cash Dash
                    </span>
                    <span className="shrink-0 rounded-md bg-white text-[#0B1610] px-1.5 py-0.5 font-extrabold text-[9px]">
                      أيقونة بيضاء
                    </span>
                  </div>

                  <p
                    dir="ltr"
                    className="rounded-lg bg-black/40 border border-white/10 px-2.5 py-1.5 font-num text-[10px] text-[#9AC5AE] truncate select-all"
                  >
                    {repLink}
                  </p>

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyLink(rep)}
                      className="glass-key min-h-[36px] inline-flex items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-bold text-white"
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#6CC497]" />
                          <span className="text-[#6CC497]">تم النسخ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-[#8AB89E]" />
                          <span>نسخ الرابط</span>
                        </>
                      )}
                    </button>

                    <a
                      href={isPreviewMode ? undefined : waUrl}
                      target={isPreviewMode ? undefined : '_blank'}
                      rel={isPreviewMode ? undefined : 'noopener noreferrer'}
                      onClick={(e) => {
                        if (isPreviewMode) {
                          e.preventDefault();
                          onPromptRealSetup?.('إرسال رابط المندوب عبر واتساب');
                        }
                      }}
                      className="emerald-key min-h-[36px] inline-flex items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-extrabold text-white"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>واتساب</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => handleNativeShare(rep)}
                      className="white-key min-h-[36px] inline-flex items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-extrabold"
                    >
                      <Share2 className="h-3.5 w-3.5 text-[#1E4D36]" />
                      <span>مشاركة</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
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
