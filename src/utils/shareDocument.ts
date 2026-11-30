import type { Customer, Invoice, Payment, ReturnRecord } from '../types/ledger';
import { UNIT_SHORT_LABELS } from '../types/ledger';
import {
  formatDateAr,
  formatDateTimeAr,
  formatMoney,
  formatWeightAr,
  toLocalYyyy,
  toLocalYyyyMm,
  toLocalYyyyMmDd,
} from './formatters';
import { buildWhatsAppSendUrl } from './pushNotifications';

export type StatementPeriod = 'day' | 'week' | 'month' | 'year' | 'all';

export const STATEMENT_PERIOD_LABELS: Record<StatementPeriod, string> = {
  day: 'اليوم',
  week: 'آخر أسبوع',
  month: 'هذا الشهر',
  year: 'هذه السنة',
  all: 'كشف كامل',
};

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Wraps a rendered JPEG canvas into a valid PDF 1.4 binary document.
 * Using native browser canvas text shaping preserves 100% accurate connected Arabic RTL glyphs.
 */
function buildPdfFromJpegCanvas(canvas: HTMLCanvasElement): Blob {
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const base64 = dataUrl.split(',')[1] || '';
  const imgBytes = base64ToUint8Array(base64);

  const pageWidth = 595; // A4 width in points
  const pageHeight = Math.max(420, Math.round((canvas.height / canvas.width) * pageWidth));
  const imgW = canvas.width;
  const imgH = canvas.height;

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteCount = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    byteCount += b.length;
  };

  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteCount += b.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  // 1: Catalog
  offsets.push(byteCount);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  offsets.push(byteCount);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // 3: Page
  offsets.push(byteCount);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  // 4: Image XObject
  offsets.push(byteCount);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\nstream\n`
  );
  pushBytes(imgBytes);
  pushStr('\nendstream\nendobj\n');

  // 5: Page Content Stream
  const contentStr = `q\n${pageWidth} 0 0 ${pageHeight} 0 0 cm\n/Im0 Do\nQ\n`;
  const contentLen = encoder.encode(contentStr).length;
  offsets.push(byteCount);
  pushStr(`5 0 obj\n<< /Length ${contentLen} >>\nstream\n${contentStr}endstream\nendobj\n`);

  // Cross-reference table
  const xrefPos = byteCount;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i += 1) {
    const off = String(offsets[i]).padStart(10, '0');
    pushStr(`${off} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);

  const merged = new Uint8Array(byteCount);
  let cursor = 0;
  for (const c of chunks) {
    merged.set(c, cursor);
    cursor += c.length;
  }
  return new Blob([merged], { type: 'application/pdf' });
}

interface DocumentRow {
  left: string;
  right: string;
  sub?: string;
  highlight?: 'green' | 'red' | 'amber' | 'dark';
}

function renderPaperDocumentCanvas(params: {
  brandTitle: string;
  tradeName: string;
  docTitle: string;
  metaLines: string[];
  rows: DocumentRow[];
  summaryLines: Array<{ label: string; value: string; accent?: 'green' | 'red' | 'bold' }>;
  footerNote?: string;
}): HTMLCanvasElement {
  const width = 1040;
  const padX = 56;
  const headerH = 190 + params.metaLines.length * 38;
  const rowH = 66;
  const rowsH = Math.max(80, params.rows.length * rowH + 30);
  const summaryH = params.summaryLines.length * 48 + 60;
  const footerH = 90;
  const totalHeight = headerH + rowsH + summaryH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Crisp White Paper Background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, totalHeight);

  // Subtle top accent stripe
  ctx.fillStyle = '#1E4D36';
  ctx.fillRect(0, 0, width, 12);

  // Header Brand & Title
  let y = 64;
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0B1610';
  ctx.font = '800 38px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText(params.brandTitle, padX, y);

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#1E4D36';
  ctx.font = '800 36px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText(params.docTitle, width - padX, y);

  y += 42;
  ctx.fillStyle = '#4B5563';
  ctx.font = '700 24px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText(params.tradeName, width - padX, y);

  // Divider
  y += 28;
  ctx.strokeStyle = '#D1D5DB';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Meta Lines
  y += 42;
  ctx.font = '700 24px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillStyle = '#111827';
  for (const line of params.metaLines) {
    ctx.textAlign = 'right';
    ctx.fillText(line, width - padX, y);
    y += 38;
  }

  // Divider before items
  y += 12;
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  y += 40;
  for (let i = 0; i < params.rows.length; i += 1) {
    const r = params.rows[i];
    if (i % 2 === 1) {
      ctx.fillStyle = '#F9FAFB';
      ctx.fillRect(padX - 8, y - 30, width - (padX - 8) * 2, rowH - 4);
    }

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#111827';
    ctx.font = '700 24px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(r.right, width - padX, y);

    if (r.sub) {
      ctx.fillStyle = '#6B7280';
      ctx.font = '600 19px Cairo, Tahoma, Arial, sans-serif';
      ctx.fillText(r.sub, width - padX, y + 25);
    }

    ctx.direction = 'rtl';
    ctx.textAlign = 'left';
    ctx.fillStyle =
      r.highlight === 'green'
        ? '#15803D'
        : r.highlight === 'red'
          ? '#B91C1C'
          : r.highlight === 'amber'
            ? '#B45309'
            : '#0B1610';
    ctx.font = '800 24px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(r.left, padX, y + 6);

    y += rowH;
  }

  // Divider before summary
  y += 14;
  ctx.strokeStyle = '#D1D5DB';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();
  ctx.setLineDash([]);

  y += 48;
  for (const s of params.summaryLines) {
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = s.accent === 'bold' ? '#0B1610' : '#374151';
    ctx.font = s.accent === 'bold' ? '800 28px Cairo, Tahoma, Arial, sans-serif' : '700 24px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(s.label, width - padX, y);

    ctx.textAlign = 'left';
    ctx.fillStyle =
      s.accent === 'green'
        ? '#15803D'
        : s.accent === 'red'
          ? '#B91C1C'
          : '#0B1610';
    ctx.font = '800 26px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(s.value, padX, y);
    y += 48;
  }

  // Footer
  y += 22;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#6B7280';
  ctx.font = '600 20px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText(
    params.footerNote || 'تم الإنشاء بواسطة تطبيق Cash Dash',
    width / 2,
    y
  );

  return canvas;
}

function triggerPdfDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function deliverDocument(params: {
  blob: Blob;
  fileName: string;
  title: string;
  textSummary: string;
  method: 'share' | 'download' | 'whatsapp';
  customerPhone?: string;
}): Promise<{ outcome: 'shared' | 'downloaded' | 'whatsapp'; waUrl?: string }> {
  if (params.method === 'whatsapp') {
    const waUrl =
      buildWhatsAppSendUrl(params.customerPhone || '', params.textSummary) ||
      `https://wa.me/?text=${encodeURIComponent(params.textSummary)}`;
    return { outcome: 'whatsapp', waUrl };
  }

  if (params.method === 'download') {
    triggerPdfDownload(params.blob, params.fileName);
    return { outcome: 'downloaded' };
  }

  // Native Share (PDF File if supported by mobile OS -> opens WhatsApp / Telegram / etc.)
  try {
    const pdfFile = new File([params.blob], params.fileName, { type: 'application/pdf' });
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      (!navigator.canShare || navigator.canShare({ files: [pdfFile] }))
    ) {
      await navigator.share({
        title: params.title,
        text: params.textSummary,
        files: [pdfFile],
      });
      return { outcome: 'shared' };
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      return { outcome: 'shared' };
    }
  }

  // Fallback on desktop/unsupported browser: download PDF + copy summary text
  triggerPdfDownload(params.blob, params.fileName);
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(params.textSummary);
    }
  } catch {
    // Ignore clipboard error
  }
  return { outcome: 'downloaded' };
}

export async function shareInvoiceDocument(params: {
  invoice: Invoice;
  tradeName: string;
  previousBalance?: number;
  customerPhone?: string;
  method: 'share' | 'download' | 'whatsapp';
}) {
  const { invoice, tradeName, previousBalance = 0, customerPhone, method } = params;
  const dateText = formatDateTimeAr(invoice.createdAt);

  const linesText = invoice.items
    .map((it) => {
      const qtyLabel =
        it.unit === 'weight'
          ? formatWeightAr(it.qty)
          : `${it.qty} ${UNIT_SHORT_LABELS[it.unit]}`;
      return `• ${it.productName} (${qtyLabel} × ${formatMoney(it.finalPrice)}) = ${formatMoney(it.lineTotal)} ج.م`;
    })
    .join('\n');

  const textSummary = [
    `📄 فاتورة مبيعات #${invoice.invoiceNumber} — ${tradeName}`,
    `👤 باسم: ${invoice.customerName}`,
    invoice.repName ? `🏷️ المندوب: ${invoice.repName}` : '',
    `📅 التاريخ: ${dateText}`,
    `----------------`,
    linesText,
    `----------------`,
    invoice.totalDiscount > 0 ? `الخصم: ${formatMoney(invoice.totalDiscount)} ج.م` : '',
    `إجمالي الفاتورة: ${formatMoney(invoice.totalAmount)} ج.م`,
    `المدفوع: ${formatMoney(invoice.paidAmount)} ج.م`,
    `المتبقي من الفاتورة: ${formatMoney(invoice.remainingAmount)} ج.م`,
    previousBalance > 0 ? `إجمالي الحساب المتبقي: ${formatMoney(previousBalance)} ج.م` : '',
    `— Cash Dash`,
  ]
    .filter(Boolean)
    .join('\n');

  if (method === 'whatsapp') {
    return deliverDocument({
      blob: new Blob(),
      fileName: `CashDash-Invoice-${invoice.invoiceNumber}.pdf`,
      title: `فاتورة #${invoice.invoiceNumber}`,
      textSummary,
      method,
      customerPhone,
    });
  }

  const canvas = renderPaperDocumentCanvas({
    brandTitle: 'Cash Dash',
    tradeName,
    docTitle: `فاتورة مبيعات #${invoice.invoiceNumber}`,
    metaLines: [
      `باسم: ${invoice.customerName}`,
      ...(invoice.repName ? [`المندوب: ${invoice.repName}`] : []),
      `التاريخ: ${dateText}`,
    ],
    rows: invoice.items.map((it) => ({
      right: it.productName,
      sub: `${
        it.unit === 'weight'
          ? formatWeightAr(it.qty)
          : `${it.qty} ${UNIT_SHORT_LABELS[it.unit]}`
      } × ${formatMoney(it.finalPrice)} ج.م`,
      left: `${formatMoney(it.lineTotal)} ج.م`,
    })),
    summaryLines: [
      ...(invoice.totalDiscount > 0
        ? [{ label: 'الخصم', value: `${formatMoney(invoice.totalDiscount)} ج.م` }]
        : []),
      { label: 'صافي الفاتورة', value: `${formatMoney(invoice.totalAmount)} ج.م`, accent: 'bold' as const },
      { label: 'المدفوع', value: `${formatMoney(invoice.paidAmount)} ج.م`, accent: 'green' as const },
      {
        label: 'المتبقي (مديونية)',
        value: `${formatMoney(invoice.remainingAmount)} ج.م`,
        accent: invoice.remainingAmount > 0 ? ('red' as const) : ('green' as const),
      },
      ...(previousBalance > 0
        ? [{ label: 'إجمالي الرصيد الكلي على الحساب', value: `${formatMoney(previousBalance)} ج.م`, accent: 'red' as const }]
        : []),
    ],
  });

  const pdfBlob = buildPdfFromJpegCanvas(canvas);
  return deliverDocument({
    blob: pdfBlob,
    fileName: `CashDash-Invoice-${invoice.invoiceNumber}.pdf`,
    title: `فاتورة #${invoice.invoiceNumber} — ${invoice.customerName}`,
    textSummary,
    method,
    customerPhone,
  });
}

export function filterByPeriod<T extends { createdAt?: string; date?: string }>(
  items: T[],
  period: StatementPeriod
): T[] {
  if (period === 'all') return items;
  const now = new Date();
  const todayPrefix = toLocalYyyyMmDd(now);
  const monthPrefix = toLocalYyyyMm(now);
  const yearPrefix = toLocalYyyy(now);
  const weekAgo = new Date(now);
  weekAgo.setDate(now.getDate() - 7);
  const weekIso = weekAgo.toISOString();

  return items.filter((item) => {
    const raw = item.createdAt || item.date || '';
    if (!raw) return false;
    if (period === 'day') return toLocalYyyyMmDd(raw) === todayPrefix;
    if (period === 'week') return raw >= weekIso;
    if (period === 'month') return toLocalYyyyMm(raw) === monthPrefix;
    if (period === 'year') return toLocalYyyy(raw) === yearPrefix;
    return true;
  });
}

export async function shareCustomerStatementDocument(params: {
  customer: Customer;
  invoices: Invoice[];
  payments: Payment[];
  returns: ReturnRecord[];
  tradeName: string;
  period: StatementPeriod;
  remainingDebt: number;
  method: 'share' | 'download' | 'whatsapp';
}) {
  const { customer, invoices, payments, returns, tradeName, period, remainingDebt, method } = params;

  const pInvoices = filterByPeriod(invoices, period).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  const pPayments = filterByPeriod(payments, period).sort((a, b) =>
    (b.createdAt || b.date).localeCompare(a.createdAt || a.date)
  );
  const pReturns = filterByPeriod(returns, period);

  const periodPurchases = Math.round(pInvoices.reduce((s, i) => s + i.totalAmount, 0) * 100) / 100;
  const periodDiscounts = Math.round(pInvoices.reduce((s, i) => s + (i.totalDiscount || 0), 0) * 100) / 100;
  const periodPaid = Math.round(pPayments.reduce((s, p) => s + p.amount, 0) * 100) / 100;
  const periodReturns = Math.round(pReturns.reduce((s, r) => s + r.refundAmount, 0) * 100) / 100;

  const rows: DocumentRow[] = [
    ...pInvoices.map((inv) => ({
      right: `فاتورة #${inv.invoiceNumber} (${inv.items.length} أصناف)`,
      sub: `${formatDateTimeAr(inv.createdAt)} · خصم ${formatMoney(inv.totalDiscount || 0)} · دفع ${formatMoney(inv.paidAmount)}`,
      left: `${formatMoney(inv.totalAmount)} ج.م`,
      highlight: inv.remainingAmount > 0 ? ('red' as const) : ('dark' as const),
    })),
    ...pPayments.map((pay) => ({
      right: `دفعة سداد نقدي`,
      sub: `${formatDateAr(pay.date)} · ${pay.note}`,
      left: `-${formatMoney(pay.amount)} ج.م`,
      highlight: 'green' as const,
    })),
    ...pReturns.map((ret) => ({
      right: `مرتجع: ${ret.productName}`,
      sub: `${formatDateTimeAr(ret.createdAt)}`,
      left: `-${formatMoney(ret.refundAmount)} ج.م`,
      highlight: 'amber' as const,
    })),
  ];

  const textSummary = [
    `📋 كشف حساب العميل (${STATEMENT_PERIOD_LABELS[period]}) — ${tradeName}`,
    `👤 العميل: ${customer.name}`,
    `📅 تاريخ الكشف: ${formatDateTimeAr(new Date().toISOString())}`,
    `----------------`,
    `إجمالي المشتريات (${STATEMENT_PERIOD_LABELS[period]}): ${formatMoney(periodPurchases)} ج.م`,
    periodDiscounts > 0 ? `الخصومات: ${formatMoney(periodDiscounts)} ج.م` : '',
    `إجمالي المدفوع (${STATEMENT_PERIOD_LABELS[period]}): ${formatMoney(periodPaid)} ج.م`,
    periodReturns > 0 ? `المرتجعات: ${formatMoney(periodReturns)} ج.م` : '',
    `----------------`,
    `💰 المتبقي الحالي (المديونية): ${formatMoney(remainingDebt)} ج.م`,
    `عدد الفواتير في الفترة: ${pInvoices.length} · عدد الدفعات: ${pPayments.length}`,
    `— Cash Dash`,
  ]
    .filter(Boolean)
    .join('\n');

  if (method === 'whatsapp') {
    return deliverDocument({
      blob: new Blob(),
      fileName: `CashDash-Statement-${customer.name}.pdf`,
      title: `كشف حساب ${customer.name}`,
      textSummary,
      method,
      customerPhone: customer.phone,
    });
  }

  const canvas = renderPaperDocumentCanvas({
    brandTitle: 'Cash Dash',
    tradeName,
    docTitle: `كشف حساب — ${STATEMENT_PERIOD_LABELS[period]}`,
    metaLines: [
      `العميل: ${customer.name}`,
      ...(customer.phone ? [`الهاتف: ${customer.phone}`] : []),
      `تاريخ الإصدار: ${formatDateTimeAr(new Date().toISOString())}`,
    ],
    rows:
      rows.length > 0
        ? rows
        : [
            {
              right: 'لا توجد حركات مسجلة في هذه الفترة',
              left: '0 ج.م',
            },
          ],
    summaryLines: [
      { label: `مشتريات (${STATEMENT_PERIOD_LABELS[period]})`, value: `${formatMoney(periodPurchases)} ج.م` },
      ...(periodDiscounts > 0
        ? [{ label: 'إجمالي الخصومات', value: `${formatMoney(periodDiscounts)} ج.م` }]
        : []),
      { label: `المدفوع (${STATEMENT_PERIOD_LABELS[period]})`, value: `${formatMoney(periodPaid)} ج.م`, accent: 'green' as const },
      ...(periodReturns > 0
        ? [{ label: 'المرتجعات', value: `${formatMoney(periodReturns)} ج.م` }]
        : []),
      {
        label: 'إجمالي المديونية المتبقية الآن',
        value: `${formatMoney(remainingDebt)} ج.م`,
        accent: remainingDebt > 0 ? ('red' as const) : ('green' as const),
      },
    ],
  });

  const pdfBlob = buildPdfFromJpegCanvas(canvas);
  return deliverDocument({
    blob: pdfBlob,
    fileName: `CashDash-Statement-${customer.id}.pdf`,
    title: `كشف حساب ${customer.name}`,
    textSummary,
    method,
    customerPhone: customer.phone,
  });
}
