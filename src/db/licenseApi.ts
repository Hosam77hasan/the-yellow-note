import type { SubscriptionPlanType, UserSubscriptionRecord } from './subscriptionDb';

export const LICENSE_SERVER_BASE = 'https://raseed-production-62fdff19.up.railway.app';
export const LICENSE_APP_ID = 'cashdash';
export const LICENSE_DEVICE_STORAGE = 'cd_license_device_id_v1';
export const LICENSE_CACHE_STORAGE = 'cd_license_status_cache_v1';
export const LICENSE_UPDATED_EVENT = 'cd-license-updated';

export type PaymentMethodCode = 'vodafone_cash' | 'instapay';
export type ExternalLicenseState =
  | 'none'
  | 'pending'
  | 'active'
  | 'revoked'
  | 'rejected'
  | 'expired';

export interface ExternalLicenseCheckResult {
  ok: boolean;
  state: ExternalLicenseState;
  deviceId: string;
  orderId: string;
  exp: string;
  planCode: string;
  reason: string;
  record: UserSubscriptionRecord | null;
}

export interface ExternalOrderStatusResult {
  ok: boolean;
  state: ExternalLicenseState;
  orderId: string;
  exp: string;
  reason: string;
}

const DEVICE_ID_REGEX = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const CLIENT_KEY_STORAGE = 'korassa_safra_client_key_v1';
const PENDING_REQ_STORAGE = 'korassa_safra_pending_req_v1';

const PLAN_AMOUNT_BY_CODE: Record<'1m' | '3m' | '6m' | '12m', number> = {
  '1m': 50,
  '3m': 150,
  '6m': 300,
  '12m': 600,
};

const PLAN_MONTHS_BY_CODE: Record<'1m' | '3m' | '6m' | '12m', number> = {
  '1m': 1,
  '3m': 3,
  '6m': 6,
  '12m': 12,
};

function todayYyyyMmDd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addMonthsYyyyMmDd(baseDateStr: string, months: number): string {
  const parts = baseDateStr.split('-').map(Number);
  const d =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
      : new Date();
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

function fnvChunk4(seedText: string, init: number): string {
  let hash = init >>> 0;
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash.toString(16).toUpperCase().padStart(8, '0').slice(-4);
}

export function deriveLicenseDeviceId(seed: string): string {
  const clean = seed.trim() || `${Date.now()}_${Math.random()}`;
  const c1 = fnvChunk4(`${clean}#1`, 0x811c9dc5);
  const c2 = fnvChunk4(`${clean}#2`, 0x9e3779b9);
  const c3 = fnvChunk4(`${clean}#3`, 0x85ebca6b);
  const c4 = fnvChunk4(`${clean}#4`, 0xc2b2ae35);
  return `${c1}-${c2}-${c3}-${c4}`;
}

export function getOrCreateLicenseDeviceId(): string {
  try {
    const existing = localStorage.getItem(LICENSE_DEVICE_STORAGE)?.trim().toUpperCase() || '';
    if (DEVICE_ID_REGEX.test(existing)) {
      return existing;
    }
    const clientKey = localStorage.getItem(CLIENT_KEY_STORAGE)?.trim() || '';
    const seed =
      clientKey ||
      `${Date.now()}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
    const deviceId = deriveLicenseDeviceId(seed);
    localStorage.setItem(LICENSE_DEVICE_STORAGE, deviceId);
    return deviceId;
  } catch {
    return deriveLicenseDeviceId(`${Date.now()}`);
  }
}

export function syncLicenseDeviceIdForClientKey(clientKey: string): string {
  const deviceId = deriveLicenseDeviceId(clientKey);
  try {
    localStorage.setItem(LICENSE_DEVICE_STORAGE, deviceId);
    localStorage.removeItem(LICENSE_CACHE_STORAGE);
    window.dispatchEvent(new CustomEvent(LICENSE_UPDATED_EVENT));
  } catch {
    // Ignore storage error
  }
  return deviceId;
}

export function mapPlanTypeToServerCode(planType: SubscriptionPlanType): '6m' | '12m' {
  return planType === 'annual' ? '12m' : '6m';
}

export function mapServerCodeToPlanType(code: unknown): SubscriptionPlanType {
  const clean = String(code || '').trim().toLowerCase();
  if (clean === '12m' || clean === 'annual' || clean === '1y') return 'annual';
  return 'semi_annual';
}

export function normalizeExpiryDate(rawExp: unknown, fallbackMonths = 6): string {
  if (typeof rawExp === 'number' && Number.isFinite(rawExp) && rawExp > 0) {
    const ms = rawExp < 1e12 ? rawExp * 1000 : rawExp;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  if (typeof rawExp === 'string') {
    const clean = rawExp.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(clean)) {
      return clean.slice(0, 10);
    }
    if (/^\d{9,14}$/.test(clean)) {
      const num = Number(clean);
      const ms = num < 1e12 ? num * 1000 : num;
      const d = new Date(ms);
      if (!Number.isNaN(d.getTime())) {
        return d.toISOString().slice(0, 10);
      }
    }
    const parsed = Date.parse(clean);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString().slice(0, 10);
    }
  }
  return addMonthsYyyyMmDd(todayYyyyMmDd(), fallbackMonths);
}

function normalizeServerState(raw: unknown): ExternalLicenseState {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'active' || s === 'approved' || s === 'valid') return 'active';
  if (s === 'revoked' || s === 'canceled' || s === 'cancelled') return 'revoked';
  if (s === 'rejected' || s === 'declined') return 'rejected';
  if (s === 'expired') return 'expired';
  if (s === 'pending') return 'pending';
  return 'none';
}

export function loadCachedLicenseRecord(): UserSubscriptionRecord | null {
  try {
    const raw = localStorage.getItem(LICENSE_CACHE_STORAGE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserSubscriptionRecord>;
    if (!parsed || typeof parsed.status !== 'string') return null;
    if (!['active', 'canceled', 'expired', 'rejected'].includes(parsed.status)) return null;
    return {
      clientKey: parsed.clientKey || '',
      tradeName: parsed.tradeName || 'تاجر Cash Dash',
      planType: parsed.planType === 'annual' ? 'annual' : 'semi_annual',
      amount: typeof parsed.amount === 'number' ? parsed.amount : 300,
      status: parsed.status as UserSubscriptionRecord['status'],
      startDate: parsed.startDate || todayYyyyMmDd(),
      endDate: parsed.endDate || todayYyyyMmDd(),
      lastRequestId: parsed.lastRequestId || '',
      adminNote: parsed.adminNote || '',
    };
  } catch {
    return null;
  }
}

export function saveCachedLicenseRecord(
  record: UserSubscriptionRecord | null,
  meta?: { state?: ExternalLicenseState; reason?: string; orderId?: string }
): void {
  try {
    if (!record) {
      localStorage.removeItem(LICENSE_CACHE_STORAGE);
    } else {
      localStorage.setItem(LICENSE_CACHE_STORAGE, JSON.stringify(record));
    }
    window.dispatchEvent(new CustomEvent(LICENSE_UPDATED_EVENT, { detail: meta || {} }));
  } catch {
    // Ignore storage error
  }
}

function clearPendingLocalStorage(): void {
  try {
    localStorage.removeItem(PENDING_REQ_STORAGE);
  } catch {
    // Ignore
  }
}

function resolveProxyUrl(relativeApiPath: string): string {
  const cleanRel = relativeApiPath.replace(/^\.?\//, '');
  const base = (import.meta.env.BASE_URL || '/').trim();
  if (base === './' || base === '.') {
    return `./${cleanRel}`;
  }
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${cleanRel}`;
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function formatLicenseNetworkError(err: unknown): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'لا يوجد اتصال بالإنترنت حالياً. تأكد من الاتصال ثم أعد المحاولة.';
  }
  const msg = err instanceof Error ? err.message : '';
  const name = err instanceof Error ? err.name : '';
  if (name === 'AbortError' || /timeout|aborted/i.test(msg)) {
    return 'استغرق الاتصال بسيرفر التراخيص وقتاً طويلاً، يرجى المحاولة مرة أخرى.';
  }
  if (
    !msg ||
    /failed to fetch|load failed|networkerror|network request failed|cors/i.test(msg)
  ) {
    return 'تعذر الاتصال بسيرفر التراخيص حالياً (تحقق من الإنترنت أو افتح التطبيق من رابط السيرفر وتأكد من تفعيل CORS في سيرفر رصيد).';
  }
  return msg;
}

async function fetchProxyWithFallback(
  proxyPath: string,
  directPath: string,
  init: RequestInit,
  timeoutMs = 20_000
): Promise<{ res: Response; data: Record<string, unknown> }> {
  const resolvedProxy = resolveProxyUrl(proxyPath);
  let proxyStatus = 0;
  let proxyWasHtmlOrRedirect = false;
  let proxyNetworkFailed = false;

  try {
    const res = await fetchWithTimeout(
      resolvedProxy,
      { ...init, credentials: 'same-origin' },
      timeoutMs
    );
    proxyStatus = res.status;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (res.status !== 404 && ct.includes('application/json')) {
      const data = (await res.json()) as Record<string, unknown>;
      return { res, data };
    }
    if (res.redirected || res.type === 'opaqueredirect' || ct.includes('text/html')) {
      proxyWasHtmlOrRedirect = true;
    }
  } catch {
    proxyNetworkFailed = true;
  }

  try {
    const directRes = await fetchWithTimeout(
      `${LICENSE_SERVER_BASE}${directPath}`,
      { ...init, credentials: 'omit' },
      timeoutMs
    );
    const directData = (await directRes.json().catch(() => ({}))) as Record<string, unknown>;
    return { res: directRes, data: directData };
  } catch (directErr) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('لا يوجد اتصال بالإنترنت حالياً. تأكد من الاتصال ثم أعد المحاولة.');
    }
    if (proxyStatus === 401 || proxyStatus === 403 || proxyStatus === 302 || proxyWasHtmlOrRedirect) {
      throw new Error(
        'انتهت جلسة التطبيق مع السيرفر؛ افتح التطبيق من المتصفح أو حدّث الصفحة ثم أعد إرسال الطلب.'
      );
    }
    if (proxyStatus === 404) {
      throw new Error(
        'تعذر إرسال الطلب مباشرة من هذه النسخة لأن سيرفر التراخيص (Railway) لا يدعم CORS حالياً؛ افتح التطبيق من رابط السيرفر أو فعّل CORS في سيرفر رصيد.'
      );
    }
    if (proxyNetworkFailed) {
      throw new Error(formatLicenseNetworkError(directErr));
    }
    throw new Error(formatLicenseNetworkError(directErr));
  }
}

export async function submitExternalSubscriptionRequest(params: {
  tradeName: string;
  customerPhone: string;
  planType: SubscriptionPlanType;
  paymentMethod: PaymentMethodCode;
  receiptDataUrl: string;
}): Promise<{ orderId: string; deviceId: string }> {
  const deviceId = getOrCreateLicenseDeviceId();
  const planCode = mapPlanTypeToServerCode(params.planType);
  const amount = PLAN_AMOUNT_BY_CODE[planCode];
  const methodLabel = params.paymentMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش';

  const payload = {
    device: deviceId,
    merchantName: params.tradeName.trim().slice(0, 120) || 'تاجر Cash Dash',
    phone: params.customerPhone.trim().slice(0, 30),
    plan: planCode,
    currency: 'EGP',
    method: params.paymentMethod,
    methodLabel,
    amount,
    amountLabel: `${amount} ج.م`,
    receiptDataUrl: params.receiptDataUrl.trim().replace(/\s+/g, ''),
  };

  const { res, data } = await fetchProxyWithFallback(
    'api/license/subscription-request',
    `/api/apps/${LICENSE_APP_ID}/subscription-request`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    35_000
  );

  if (!res.ok || data.ok === false) {
    const errMsg =
      typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : 'تعذر إرسال طلب الاشتراك إلى السيرفر، يرجى المحاولة مرة أخرى.';
    throw new Error(errMsg);
  }

  const orderObj =
    data.order && typeof data.order === 'object' ? (data.order as Record<string, unknown>) : null;
  const orderId = String(
    data.orderId ?? data.requestId ?? data.id ?? orderObj?.id ?? `ord_${Date.now()}`
  );

  return { orderId, deviceId };
}

export async function checkExternalLicenseByDevice(
  explicitDeviceId?: string
): Promise<ExternalLicenseCheckResult> {
  const deviceId = explicitDeviceId || getOrCreateLicenseDeviceId();

  const { res, data } = await fetchProxyWithFallback(
    'api/license/check',
    `/api/apps/${LICENSE_APP_ID}/check`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device: deviceId }),
    },
    18_000
  );

  if (!res.ok || data.ok === false) {
    return {
      ok: false,
      state: 'none',
      deviceId,
      orderId: '',
      exp: '',
      planCode: '',
      reason: typeof data.error === 'string' ? data.error : '',
      record: loadCachedLicenseRecord(),
    };
  }

  const orderObj =
    data.order && typeof data.order === 'object' ? (data.order as Record<string, unknown>) : null;
  const state = normalizeServerState(data.state ?? data.status ?? orderObj?.status);
  const planCode = String(data.plan ?? orderObj?.plan ?? data.planType ?? '6m').toLowerCase();
  const mappedPlanType = mapServerCodeToPlanType(planCode);
  const fallbackMonths =
    PLAN_MONTHS_BY_CODE[planCode as keyof typeof PLAN_MONTHS_BY_CODE] || 6;
  const amount =
    typeof data.amount === 'number'
      ? data.amount
      : typeof orderObj?.amount === 'number'
        ? orderObj.amount
        : mappedPlanType === 'annual'
          ? 600
          : 300;
  const orderId = String(data.orderId ?? orderObj?.id ?? orderObj?.orderId ?? '');
  const tradeName = String(
    data.merchantName ?? orderObj?.merchantName ?? data.tradeName ?? 'تاجر Cash Dash'
  );
  const reason = String(data.reason ?? data.message ?? data.adminNote ?? orderObj?.reason ?? '');
  const rawExp = data.exp ?? orderObj?.exp ?? data.endDate ?? data.expiresAt ?? orderObj?.endDate;
  const startDate = normalizeExpiryDate(
    data.startDate ?? data.activatedAt ?? orderObj?.startDate ?? orderObj?.createdAt ?? todayYyyyMmDd(),
    0
  );

  if (state === 'active') {
    const exp = normalizeExpiryDate(rawExp, fallbackMonths);
    const record: UserSubscriptionRecord = {
      clientKey: deviceId,
      tradeName,
      planType: mappedPlanType,
      amount,
      status: 'active',
      startDate,
      endDate: exp,
      lastRequestId: orderId,
      adminNote: reason || 'تم تفعيل الاشتراك بنجاح',
    };
    clearPendingLocalStorage();
    saveCachedLicenseRecord(record, { state: 'active', orderId });
    return { ok: true, state, deviceId, orderId, exp, planCode, reason, record };
  }

  if (state === 'revoked') {
    const record: UserSubscriptionRecord = {
      clientKey: deviceId,
      tradeName,
      planType: mappedPlanType,
      amount,
      status: 'canceled',
      startDate,
      endDate: normalizeExpiryDate(rawExp, 0),
      lastRequestId: orderId,
      adminNote: reason || 'تم إلغاء الاشتراك من الإدارة.',
    };
    clearPendingLocalStorage();
    saveCachedLicenseRecord(record, { state: 'revoked', reason, orderId });
    return {
      ok: true,
      state,
      deviceId,
      orderId,
      exp: record.endDate,
      planCode,
      reason,
      record,
    };
  }

  if (state === 'expired') {
    const exp = normalizeExpiryDate(rawExp, 0);
    const record: UserSubscriptionRecord = {
      clientKey: deviceId,
      tradeName,
      planType: mappedPlanType,
      amount,
      status: 'expired',
      startDate,
      endDate: exp,
      lastRequestId: orderId,
      adminNote: reason || 'انتهت مدة الاشتراك.',
    };
    clearPendingLocalStorage();
    saveCachedLicenseRecord(record, { state: 'expired', reason, orderId });
    return { ok: true, state, deviceId, orderId, exp, planCode, reason, record };
  }

  if (state === 'rejected') {
    clearPendingLocalStorage();
    saveCachedLicenseRecord(null, { state: 'rejected', reason, orderId });
    return { ok: true, state, deviceId, orderId, exp: '', planCode, reason, record: null };
  }

  if (state === 'pending') {
    return {
      ok: true,
      state,
      deviceId,
      orderId,
      exp: '',
      planCode,
      reason,
      record: loadCachedLicenseRecord(),
    };
  }

  // state === 'none'
  if (loadCachedLicenseRecord()) {
    saveCachedLicenseRecord(null, { state: 'none' });
  }
  return { ok: true, state: 'none', deviceId, orderId: '', exp: '', planCode: '', reason: '', record: null };
}

export async function fetchExternalLicenseSnapshot(explicitDeviceId: string): Promise<{
  ok: boolean;
  state: ExternalLicenseState;
  deviceId: string;
  orderId: string;
  startDate: string;
  exp: string;
  planType: SubscriptionPlanType;
  amount: number;
  tradeName: string;
  reason: string;
}> {
  const deviceId = explicitDeviceId.trim().toUpperCase();
  if (!DEVICE_ID_REGEX.test(deviceId)) {
    return {
      ok: false,
      state: 'none',
      deviceId,
      orderId: '',
      startDate: '',
      exp: '',
      planType: 'semi_annual',
      amount: 300,
      tradeName: '',
      reason: '',
    };
  }

  try {
    const { res, data } = await fetchProxyWithFallback(
      'api/license/check',
      `/api/apps/${LICENSE_APP_ID}/check`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device: deviceId }),
      },
      18_000
    );

    if (!res.ok || data.ok === false) {
      return {
        ok: false,
        state: 'none',
        deviceId,
        orderId: '',
        startDate: '',
        exp: '',
        planType: 'semi_annual',
        amount: 300,
        tradeName: '',
        reason: '',
      };
    }

    const orderObj =
      data.order && typeof data.order === 'object' ? (data.order as Record<string, unknown>) : null;
    const state = normalizeServerState(data.state ?? data.status ?? orderObj?.status);
    const planCode = String(data.plan ?? orderObj?.plan ?? data.planType ?? '6m').toLowerCase();
    const planType = mapServerCodeToPlanType(planCode);
    const fallbackMonths =
      PLAN_MONTHS_BY_CODE[planCode as keyof typeof PLAN_MONTHS_BY_CODE] || 6;
    const amount =
      typeof data.amount === 'number'
        ? data.amount
        : typeof orderObj?.amount === 'number'
          ? orderObj.amount
          : planType === 'annual'
            ? 600
            : 300;
    const orderId = String(data.orderId ?? orderObj?.id ?? orderObj?.orderId ?? '');
    const tradeName = String(
      data.merchantName ?? orderObj?.merchantName ?? data.tradeName ?? ''
    ).trim();
    const reason = String(data.reason ?? data.message ?? data.adminNote ?? orderObj?.reason ?? '');
    const rawExp = data.exp ?? orderObj?.exp ?? data.endDate ?? data.expiresAt ?? orderObj?.endDate;
    const rawStart =
      data.startDate ?? data.activatedAt ?? orderObj?.startDate ?? orderObj?.createdAt;
    const startDate = rawStart ? normalizeExpiryDate(rawStart, 0) : todayYyyyMmDd();
    const exp =
      state === 'active'
        ? normalizeExpiryDate(rawExp, fallbackMonths)
        : rawExp
          ? normalizeExpiryDate(rawExp, 0)
          : '';

    return {
      ok: true,
      state,
      deviceId,
      orderId,
      startDate,
      exp,
      planType,
      amount,
      tradeName,
      reason,
    };
  } catch {
    return {
      ok: false,
      state: 'none',
      deviceId,
      orderId: '',
      startDate: '',
      exp: '',
      planType: 'semi_annual',
      amount: 300,
      tradeName: '',
      reason: '',
    };
  }
}

export async function checkExternalOrderStatus(
  orderId: string
): Promise<ExternalOrderStatusResult> {
  const cleanId = orderId.trim();
  if (!cleanId) {
    return { ok: false, state: 'none', orderId: '', exp: '', reason: '' };
  }

  const { res, data } = await fetchProxyWithFallback(
    `api/license/status/${encodeURIComponent(cleanId)}`,
    `/api/apps/${LICENSE_APP_ID}/status/${encodeURIComponent(cleanId)}`,
    { method: 'GET' },
    18_000
  );

  if (!res.ok || data.ok === false) {
    return {
      ok: false,
      state: 'none',
      orderId: cleanId,
      exp: '',
      reason: typeof data.error === 'string' ? data.error : '',
    };
  }

  const state = normalizeServerState(data.status ?? data.state);
  const reason = String(data.reason ?? data.message ?? data.adminNote ?? '');
  const rawExp = data.exp ?? data.endDate ?? data.expiresAt;

  if (state === 'active' || state === 'revoked' || state === 'expired') {
    const checkRes = await checkExternalLicenseByDevice();
    return {
      ok: true,
      state: checkRes.state !== 'none' ? checkRes.state : state,
      orderId: cleanId,
      exp: checkRes.exp || (rawExp ? normalizeExpiryDate(rawExp) : ''),
      reason: checkRes.reason || reason,
    };
  }

  if (state === 'rejected') {
    clearPendingLocalStorage();
    saveCachedLicenseRecord(null, { state: 'rejected', reason, orderId: cleanId });
  }

  return {
    ok: true,
    state,
    orderId: cleanId,
    exp: rawExp ? normalizeExpiryDate(rawExp) : '',
    reason,
  };
}

export function mergeSubscriptionRecords(
  externalSub: UserSubscriptionRecord | null,
  firestoreSub: UserSubscriptionRecord | null
): UserSubscriptionRecord | null {
  if (externalSub) {
    if (externalSub.status === 'canceled') return externalSub;
    if (externalSub.status === 'active') return externalSub;
    if (externalSub.status === 'expired') {
      if (firestoreSub && firestoreSub.status === 'active') {
        return firestoreSub;
      }
      return externalSub;
    }
  }
  return firestoreSub;
}
