export function formatMoney(amount: number): string {
  const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(2);
}

export function formatDateAr(isoOrDate: string): string {
  try {
    const d = new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return isoOrDate;
    return d.toLocaleDateString('ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return isoOrDate;
  }
}

export function formatDateTimeAr(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('ar-EG', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

const ARABIC_DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
  '٫': '.',
  ',': '.',
};

export function normalizeNumericInput(raw: string): string {
  return raw
    .split('')
    .map((ch) => ARABIC_DIGIT_MAP[ch] ?? ch)
    .join('');
}

export function splitKgAndGrams(totalKg: number): { kg: number; grams: number } {
  const safe = Math.max(0, Math.round((totalKg + Number.EPSILON) * 1000));
  return {
    kg: Math.floor(safe / 1000),
    grams: safe % 1000,
  };
}

export function formatWeightAr(totalKg: number): string {
  const { kg, grams } = splitKgAndGrams(totalKg);
  if (kg > 0 && grams > 0) return `${kg} كيلو و ${grams} جرام`;
  if (kg > 0) return `${kg} كيلو`;
  if (grams > 0) return `${grams} جرام`;
  return '0 جرام';
}

function parseToLocalDate(value?: string | Date): Date | null {
  if (!value) return new Date();
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function toLocalYyyyMmDd(value?: string | Date): string {
  const d = parseToLocalDate(value);
  if (!d) return typeof value === 'string' ? value.slice(0, 10) : '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toLocalYyyyMm(value?: string | Date): string {
  const d = parseToLocalDate(value);
  if (!d) return typeof value === 'string' ? value.slice(0, 7) : '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function toLocalYyyy(value?: string | Date): string {
  const d = parseToLocalDate(value);
  if (!d) return typeof value === 'string' ? value.slice(0, 4) : '';
  return String(d.getFullYear());
}


