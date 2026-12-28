import React, { useMemo, useState } from 'react';
import { Download, FileText, Share2, X } from 'lucide-react';
import type { Customer, Invoice, Payment, ReturnRecord } from '../types/ledger';
import {
  STATEMENT_PERIOD_LABELS,
  shareCustomerStatementDocument,
  shareInvoiceDocument,
  type StatementPeriod,
} from '../utils/shareDocument';
import { formatMoney } from '../utils/formatters';

interface ShareSheetModalProps {
  tradeName: string;
  target:
    | {
        type: 'invoice';
        invoice: Invoice;
        previousBalance?: number;
        customerPhone?: string;
      }
    | {
        type: 'statement';
        customer: Customer;
        invoices: Invoice[];
        payments: Payment[];
        returns: ReturnRecord[];
        remainingDebt: number;
      };
  onClose: () => void;
}

export const ShareSheetModal: React.FC<ShareSheetModalProps> = ({
  tradeName,
  target,
  onClose,
}) => {
  const [period, setPeriod] = useState<StatementPeriod>('month');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [waPreviewUrl, setWaPreviewUrl] = useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    if (target.type === 'invoice') {
      shareInvoiceDocument({
        invoice: target.invoice,
        tradeName,
        previousBalance: target.previousBalance,
        customerPhone: target.customerPhone,
        method: 'whatsapp',
      }).then((res) => {
        if (active && res.waUrl) setWaPreviewUrl(res.waUrl);
      });
    } else {
      shareCustomerStatementDocument({
        customer: target.customer,
        invoices: target.invoices,
        payments: target.payments,
        returns: target.returns,
        tradeName,
        period,
        remainingDebt: target.remainingDebt,
        method: 'whatsapp',
      }).then((res) => {
        if (active && res.waUrl) setWaPreviewUrl(res.waUrl);
      });
    }
    return () => {
      active = false;
    };
  }, [target, tradeName, period]);

  const titleText = useMemo(() => {
    if (target.type === 'invoice') {
      return `مشاركة فاتورة #${target.invoice.invoiceNumber} — ${target.invoice.customerName}`;
    }
    return `مشاركة كشف حساب — ${target.customer.name}`;
  }, [target]);

  const handleAction = async (method: 'share' | 'download') => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res =
        target.type === 'invoice'
          ? await shareInvoiceDocument({
              invoice: target.invoice,
              tradeName,
              previousBalance: target.previousBalance,
              customerPhone: target.customerPhone,
              method,
            })
          : await shareCustomerStatementDocument({
              customer: target.customer,
              invoices: target.invoices,
              payments: target.payments,
              returns: target.returns,
              tradeName,
              period,
              remainingDebt: target.remainingDebt,
              method,
            });

      if (res.outcome === 'downloaded') {
        setStatusMsg('تم تحميل ملف PDF بنجاح — يمكنك إرساله عبر واتساب أو تليجرام.');
      } else if (res.outcome === 'shared') {
        setStatusMsg('تمت المشاركة بنجاح.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-4 sm:p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-4 text-[#111827] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#111827]/10 pb-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-[#111827] truncate">
              {titleText}
            </h3>
            <p className="text-[11px] text-[#4b5563]">
              {target.type === 'invoice'
                ? `الإجمالي: ${formatMoney(target.invoice.totalAmount)} ج.م`
                : `المديونية الحالية: ${formatMoney(target.remainingDebt)} ج.م`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-[#111827]/[0.06] shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Period Selector for Customer Statement */}
        {target.type === 'statement' && (
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold text-[#4b5563]">
              اختر فترة كشف الحساب للمشاركة:
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {(['day', 'week', 'month', 'year', 'all'] as StatementPeriod[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`min-h-[34px] rounded-lg text-[11px] font-extrabold transition ${
                    period === p
                      ? 'bg-white text-[#0B1610]'
                      : 'glass-key text-[#374151]'
                  }`}
                >
                  {p === 'day'
                    ? 'يوم'
                    : p === 'week'
                      ? 'أسبوع'
                      : p === 'month'
                        ? 'شهر'
                        : p === 'year'
                          ? 'سنة'
                          : 'الكل'}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-[#15803d] font-semibold">
              سيتم تجهيز الكشف لفترة: {STATEMENT_PERIOD_LABELS[period]}
            </p>
          </div>
        )}

        {statusMsg && (
          <div className="rounded-xl border border-[#1faa53]/35 bg-[#1faa53]/12 p-2.5 text-xs font-bold text-[#166534]">
            {statusMsg}
          </div>
        )}

        <div className="space-y-2.5">
          {/* Primary WhatsApp / Share Action (#1faa53 flat button, NO text-shadow) */}
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction('share')}
            className="emerald-key w-full min-h-[46px] rounded-[8px] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Share2 className="h-4 w-4" />
            <span>{busy ? 'جاري التجهيز...' : 'مشاركة PDF (واتساب / تليجرام)'}</span>
          </button>

          {/* Direct WhatsApp Text Summary */}
          {waPreviewUrl && (
            <a
              href={waPreviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[46px] rounded-[8px] bg-[#1faa53] hover:brightness-95 text-white text-sm font-bold flex items-center justify-center gap-2 transition"
            >
              <FileText className="h-4 w-4" />
              <span>إرسال التفاصيل على واتساب مباشرة</span>
            </a>
          )}

          {/* Download PDF */}
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction('download')}
            className="white-key w-full min-h-[44px] rounded-[8px] text-xs font-bold text-[#111827] flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Download className="h-4 w-4 text-[#1faa53]" />
            <span>تحميل ملف PDF على الجهاز</span>
          </button>
        </div>
      </div>
    </div>
  );
};
