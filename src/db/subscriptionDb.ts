import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  submitExternalSubscriptionRequest,
  syncLicenseDeviceIdForClientKey,
  type PaymentMethodCode,
} from './licenseApi';

export type SubscriptionPlanType = 'semi_annual' | 'annual';

export const SUBSCRIPTION_PLANS: Record<
  SubscriptionPlanType,
  {
    title: string;
    label: string;
    promoTag: string;
    months: number;
    amount: number;
    badge: string;
  }
> = {
  semi_annual: {
    title: 'نصف سنوي (6 شهور)',
    label: 'اشتراك 6 شهور (نصف سنوي)',
    promoTag: 'خصم خاص لفترة محدودة',
    months: 6,
    amount: 300,
    badge: '300 ج.م',
  },
  annual: {
    title: 'سنوي (سنة كاملة)',
    label: 'اشتراك سنة كاملة (سنوي)',
    promoTag: 'انتهز الفرصة',
    months: 12,
    amount: 600,
    badge: '600 ج.م',
  },
};

export const PRIMARY_ADMIN_EMAIL = 'elhosam77@gmail.com';
export const DEFAULT_PAYMENT_CONFIG: PaymentConfigRecord = {
  instapayNumber: '01111915613',
  vodafoneCashNumber: '01111915613',
  accountTitle: 'Cash Dash',
  adminWhatsappNumber: '01111915613',
  whatsappUrl: '',
  tiktokUrl: 'https://www.tiktok.com/@emperor.software',
  facebookUrl: 'https://www.facebook.com/share/1EzzjwTSZ4/',
  websiteUrl: 'https://hosam77hasan.github.io/emperor77/',
};

const CLIENT_KEY_STORAGE = 'korassa_safra_client_key_v1';
const PENDING_REQ_STORAGE = 'korassa_safra_pending_req_v1';

// SHA-256 digest of default admin passcode (used only as static/offline fallback)
const FALLBACK_PASSCODE_SHA256 =
  '12597c37edc073c0a37fa61fb03bfd3b830ed1e9264714b942b8263a481c827c';

export interface PaymentConfigRecord {
  instapayNumber: string;
  vodafoneCashNumber: string;
  accountTitle: string;
  adminWhatsappNumber: string;
  whatsappUrl: string;
  tiktokUrl: string;
  facebookUrl: string;
  websiteUrl: string;
}

export interface AdminRecord {
  email: string;
  phone: string;
  displayName: string;
  active: boolean;
  addedBy: string;
}

export interface SubscriptionRequestRecord {
  id: string;
  clientKey: string;
  tradeName: string;
  customerPhone: string;
  planType: SubscriptionPlanType;
  amount: number;
  receiptProof: string;
  status: 'pending' | 'active' | 'rejected' | 'canceled';
  adminNote: string;
  startDate: string;
  endDate: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UserSubscriptionRecord {
  clientKey: string;
  tradeName: string;
  planType: SubscriptionPlanType;
  amount: number;
  status: 'active' | 'rejected' | 'canceled' | 'expired';
  startDate: string;
  endDate: string;
  lastRequestId: string;
  adminNote: string;
}

export function isValidClientKeyFormat(key: string): boolean {
  return /^[a-zA-Z0-9_-]{24,64}$/.test(key);
}

export function getOrCreateClientKey(): string {
  try {
    const existing = localStorage.getItem(CLIENT_KEY_STORAGE);
    if (existing && isValidClientKeyFormat(existing)) {
      return existing;
    }
    const bytes = new Uint8Array(20);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const key = `ck_${hex}`;
    localStorage.setItem(CLIENT_KEY_STORAGE, key);
    return key;
  } catch {
    return `ck_${Date.now()}_${Math.random().toString(36).slice(2, 16)}_${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function replaceClientKey(newClientKey: string): void {
  if (!isValidClientKeyFormat(newClientKey)) {
    throw new Error('معرّف الحساب غير صالح.');
  }
  try {
    localStorage.setItem(CLIENT_KEY_STORAGE, newClientKey);
    localStorage.removeItem(PENDING_REQ_STORAGE);
    syncLicenseDeviceIdForClientKey(newClientKey);
  } catch {
    // Ignore storage error
  }
}

export interface LocalPendingSubscriptionInfo {
  requestId: string;
  orderId?: string;
  deviceId?: string;
  planType: SubscriptionPlanType;
  paymentMethod?: PaymentMethodCode;
  tradeName: string;
  customerPhone: string;
  submittedAt: string;
}

export function saveLocalPendingInfo(info: LocalPendingSubscriptionInfo | null): void {
  try {
    if (!info) {
      localStorage.removeItem(PENDING_REQ_STORAGE);
    } else {
      localStorage.setItem(PENDING_REQ_STORAGE, JSON.stringify(info));
    }
  } catch {
    // Ignore storage error
  }
}

export function loadLocalPendingInfo(): LocalPendingSubscriptionInfo | null {
  try {
    const raw = localStorage.getItem(PENDING_REQ_STORAGE);
    if (!raw) return null;
    return JSON.parse(raw) as LocalPendingSubscriptionInfo;
  } catch {
    return null;
  }
}

export async function verifyAdminPasscode(
  passcode: string
): Promise<{ ok: boolean; token: string | null }> {
  const clean = passcode.trim();
  if (!clean) return { ok: false, token: null };

  try {
    const res = await fetch('./api/admin/verify-passcode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: clean }),
    });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; token?: string };
      return { ok: Boolean(data.ok), token: data.token || null };
    }
    if (res.status === 401) {
      return { ok: false, token: null };
    }
  } catch {
    // Static hosting / offline fallback below
  }

  try {
    const encoded = new TextEncoder().encode(clean);
    const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
    const hashHex = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return { ok: hashHex === FALLBACK_PASSCODE_SHA256, token: null };
  } catch {
    return { ok: false, token: null };
  }
}

export function addMonthsToDateStr(baseDateStr: string, months: number): string {
  const parts = baseDateStr.split('-').map(Number);
  const d =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
      : new Date();
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function todayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Compresses receipt screenshot image strictly under ~340KB so it fits inside Firestore as a data URL without Storage billing.
 */
export function compressReceiptImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة صورة الإيصال.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ملف الصورة غير صالح.'));
      img.onload = () => {
        const maxWidth = 640;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذر معالجة الصورة.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        let quality = 0.72;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 320000 && quality > 0.25) {
          quality -= 0.12;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > 345000) {
          reject(new Error('حجم الصورة كبير جداً. اختر صورة أصغر.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export async function fetchPaymentConfig(): Promise<PaymentConfigRecord> {
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'paymentInfo'));
    if (!snap.exists()) return DEFAULT_PAYMENT_CONFIG;
    const data = snap.data() as Partial<PaymentConfigRecord>;
    return {
      instapayNumber: data.instapayNumber || DEFAULT_PAYMENT_CONFIG.instapayNumber,
      vodafoneCashNumber: data.vodafoneCashNumber || DEFAULT_PAYMENT_CONFIG.vodafoneCashNumber,
      accountTitle: data.accountTitle || DEFAULT_PAYMENT_CONFIG.accountTitle,
      adminWhatsappNumber: data.adminWhatsappNumber || data.vodafoneCashNumber || DEFAULT_PAYMENT_CONFIG.adminWhatsappNumber,
      whatsappUrl: data.whatsappUrl || DEFAULT_PAYMENT_CONFIG.whatsappUrl,
      tiktokUrl: data.tiktokUrl || DEFAULT_PAYMENT_CONFIG.tiktokUrl,
      facebookUrl: data.facebookUrl || DEFAULT_PAYMENT_CONFIG.facebookUrl,
      websiteUrl: data.websiteUrl || DEFAULT_PAYMENT_CONFIG.websiteUrl,
    };
  } catch {
    return DEFAULT_PAYMENT_CONFIG;
  }
}

export async function adminSavePaymentConfig(config: PaymentConfigRecord): Promise<void> {
  const path = 'appConfig/paymentInfo';
  try {
    await setDoc(doc(db, 'appConfig', 'paymentInfo'), {
      instapayNumber: config.instapayNumber.trim().slice(0, 30),
      vodafoneCashNumber: config.vodafoneCashNumber.trim().slice(0, 30),
      accountTitle: config.accountTitle.trim().slice(0, 100) || 'Cash Dash',
      adminWhatsappNumber: (config.adminWhatsappNumber || config.vodafoneCashNumber).trim().slice(0, 30),
      whatsappUrl: (config.whatsappUrl || '').trim().slice(0, 300),
      tiktokUrl: (config.tiktokUrl || '').trim().slice(0, 300),
      facebookUrl: (config.facebookUrl || '').trim().slice(0, 300),
      websiteUrl: (config.websiteUrl || '').trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function checkIsCurrentUserAdmin(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.email || !user.emailVerified) return false;
  const normalized = user.email.toLowerCase().trim();
  if (normalized === PRIMARY_ADMIN_EMAIL) return true;
  try {
    const snap = await getDoc(doc(db, 'adminEmails', normalized));
    return snap.exists() && Boolean(snap.data()?.active);
  } catch {
    return false;
  }
}

export async function fetchMySubscriptionByClientKey(): Promise<UserSubscriptionRecord | null> {
  const clientKey = getOrCreateClientKey();
  const path = `subscriptions/${clientKey}`;
  try {
    const snap = await getDoc(doc(db, 'subscriptions', clientKey));
    if (!snap.exists()) return null;
    return snap.data() as UserSubscriptionRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeMySubscription(
  onUpdate: (sub: UserSubscriptionRecord | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const clientKey = getOrCreateClientKey();
  const path = `subscriptions/${clientKey}`;
  return onSnapshot(
    doc(db, 'subscriptions', clientKey),
    (snap) => {
      onUpdate(snap.exists() ? (snap.data() as UserSubscriptionRecord) : null);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribePendingRequestStatus(
  requestId: string,
  onMissingOrResolved: (status: string | null) => void
): Unsubscribe {
  const statusRef = doc(db, 'subscriptionStatuses', requestId);
  let active = true;

  // Verify against server immediately so deleted/legacy missing requests clear right away
  getDocFromServer(statusRef)
    .then((snap) => {
      if (!active) return;
      if (!snap.exists()) {
        saveLocalPendingInfo(null);
        onMissingOrResolved(null);
      } else {
        const st = (snap.data()?.status as string | undefined) || null;
        if (st && st !== 'pending') {
          saveLocalPendingInfo(null);
          onMissingOrResolved(st);
        }
      }
    })
    .catch(() => {
      // Offline safe — do not clear while network is unreachable
    });

  const unsub = onSnapshot(
    statusRef,
    (snap) => {
      if (!active) return;
      if (!snap.metadata.fromCache && !snap.exists()) {
        saveLocalPendingInfo(null);
        onMissingOrResolved(null);
        return;
      }
      if (snap.exists()) {
        const st = (snap.data()?.status as string | undefined) || null;
        if (st && st !== 'pending') {
          saveLocalPendingInfo(null);
          onMissingOrResolved(st);
        }
      }
    },
    () => {
      // Offline / network error safe
    }
  );

  return () => {
    active = false;
    unsub();
  };
}

/**
 * Customer submits payment receipt with name + phone WITHOUT Google Sign-In.
 * Sends directly to external license server (Telegram bot) and mirrors non-blockingly to Firestore.
 */
export async function submitSubscriptionRequest(params: {
  tradeName: string;
  customerPhone: string;
  planType: SubscriptionPlanType;
  paymentMethod?: PaymentMethodCode;
  receiptProof: string;
}): Promise<string> {
  const clientKey = getOrCreateClientKey();
  const plan = SUBSCRIPTION_PLANS[params.planType];
  const paymentMethod: PaymentMethodCode = params.paymentMethod || 'vodafone_cash';
  const cleanName = params.tradeName.trim().slice(0, 120) || 'تاجر Cash Dash';
  const cleanPhone = params.customerPhone.trim().slice(0, 30);

  // 1. Primary authoritative submission to Railway License Server & Telegram Bot
  const { orderId, deviceId } = await submitExternalSubscriptionRequest({
    tradeName: cleanName,
    customerPhone: cleanPhone,
    planType: params.planType,
    paymentMethod,
    receiptDataUrl: params.receiptProof,
  });

  const reqId =
    /^[a-zA-Z0-9_-]{4,120}$/.test(orderId)
      ? orderId
      : `subreq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  saveLocalPendingInfo({
    requestId: reqId,
    orderId,
    deviceId,
    planType: params.planType,
    paymentMethod,
    tradeName: cleanName,
    customerPhone: cleanPhone,
    submittedAt: todayDateStr(),
  });

  // 2. Non-blocking Firestore mirror for admin customers & subscription history
  try {
    const payload = {
      id: reqId,
      clientKey,
      tradeName: cleanName,
      customerPhone: cleanPhone,
      planType: params.planType,
      amount: plan.amount,
      receiptProof: params.receiptProof,
      status: 'pending' as const,
      adminNote: '',
      startDate: '',
      endDate: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'subscriptionRequests', reqId), payload);
    batch.set(doc(db, 'subscriptionStatuses', reqId), {
      id: reqId,
      clientKey,
      status: 'pending' as const,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch {
    // Non-blocking: Railway server already registered the request & notified Telegram
  }

  return orderId || reqId;
}

export function subscribeAdminRequests(
  onUpdate: (reqs: SubscriptionRequestRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'subscriptionRequests';
  return onSnapshot(
    collection(db, path),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as SubscriptionRequestRecord);
      list.sort((a, b) => {
        const ta = a.createdAt?.toMillis?.() || 0;
        const tb = b.createdAt?.toMillis?.() || 0;
        return tb - ta;
      });
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function adminFetchAllRequests(): Promise<SubscriptionRequestRecord[]> {
  const path = 'subscriptionRequests';
  try {
    const snap = await getDocs(collection(db, path));
    const list = snap.docs.map((d) => d.data() as SubscriptionRequestRecord);
    return list.sort((a, b) => {
      const ta = a.createdAt?.toMillis?.() || 0;
      const tb = b.createdAt?.toMillis?.() || 0;
      return tb - ta;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminFetchAllSubscriptions(): Promise<UserSubscriptionRecord[]> {
  const path = 'subscriptions';
  try {
    const snap = await getDocs(collection(db, path));
    return snap.docs.map((d) => d.data() as UserSubscriptionRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface MerchantSummaryRecord {
  clientKey: string;
  tradeName: string;
  workStarted: boolean;
  createdAt: string;
}

export async function adminFetchMerchantDirectory(): Promise<MerchantSummaryRecord[]> {
  const path = 'merchants';
  try {
    const snap = await getDocs(collection(db, path));
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        clientKey: String(data.clientKey || d.id),
        tradeName: String(data.tradeName || '').trim(),
        workStarted: Boolean(data.workStarted),
        createdAt: String(data.createdAt || ''),
      };
    });
  } catch {
    return [];
  }
}

export async function adminSyncExternalLicenseToFirestore(params: {
  clientKey: string;
  tradeName: string;
  planType: SubscriptionPlanType;
  amount: number;
  status: UserSubscriptionRecord['status'];
  startDate: string;
  endDate: string;
  lastRequestId?: string;
  adminNote?: string;
  syncRequestId?: string;
}): Promise<void> {
  const safeReqId =
    (params.lastRequestId && /^[a-zA-Z0-9_-]{1,128}$/.test(params.lastRequestId)
      ? params.lastRequestId
      : `tg_${params.clientKey.slice(0, 16)}`).slice(0, 128);
  const subRef = doc(db, 'subscriptions', params.clientKey);
  const today = todayDateStr();
  const safeStart =
    /^\d{4}-\d{2}-\d{2}$/.test(params.startDate) ? params.startDate : today;
  const safeEnd =
    /^\d{4}-\d{2}-\d{2}$/.test(params.endDate) ? params.endDate : today;

  try {
    const batch = writeBatch(db);
    batch.set(subRef, {
      clientKey: params.clientKey,
      tradeName: (params.tradeName || 'تاجر Cash Dash').trim().slice(0, 120),
      planType: params.planType === 'annual' ? 'annual' : 'semi_annual',
      amount: params.planType === 'annual' ? 600 : 300,
      status: params.status,
      startDate: safeStart,
      endDate: safeEnd,
      lastRequestId: safeReqId,
      adminNote: (params.adminNote || 'مزامنة من بوت التليجرام').slice(0, 300),
      updatedAt: serverTimestamp(),
    });

    if (params.syncRequestId && /^[a-zA-Z0-9_-]{1,128}$/.test(params.syncRequestId)) {
      const reqStatus =
        params.status === 'active'
          ? 'active'
          : params.status === 'rejected'
            ? 'rejected'
            : 'canceled';
      batch.update(doc(db, 'subscriptionRequests', params.syncRequestId), {
        status: reqStatus,
        startDate: safeStart,
        endDate: safeEnd,
        adminNote: (params.adminNote || 'مزامنة من بوت التليجرام').slice(0, 300),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch {
    // Best-effort mirror sync; non-fatal in Admin dashboard
  }
}

function sendCustomerPushAlert(params: {
  adminToken?: string | null;
  clientKey: string;
  status: 'active' | 'rejected' | 'canceled';
  startDate: string;
  endDate: string;
  adminNote: string;
}) {
  if (!params.adminToken) return;
  try {
    fetch('./api/push/notify-customer', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.adminToken}`,
      },
      body: JSON.stringify({
        clientKey: params.clientKey,
        status: params.status,
        startDate: params.startDate,
        endDate: params.endDate,
        adminNote: params.adminNote,
      }),
    }).catch(() => {});
  } catch {
    // Non-blocking
  }
}

export async function adminActivateSubscription(params: {
  request: SubscriptionRequestRecord;
  monthsOverride?: number;
  startDateOverride?: string;
  adminNote?: string;
  adminToken?: string | null;
}): Promise<{ startDate: string; endDate: string }> {
  const { request, monthsOverride, startDateOverride, adminNote, adminToken } = params;
  const plan = SUBSCRIPTION_PLANS[request.planType];
  const months = monthsOverride || plan.months;

  const subRef = doc(db, 'subscriptions', request.clientKey);
  let startDate = startDateOverride || todayDateStr();
  try {
    const existingSub = await getDoc(subRef);
    if (!startDateOverride && existingSub.exists()) {
      const existingData = existingSub.data() as UserSubscriptionRecord;
      if (existingData.status === 'active' && existingData.endDate >= todayDateStr()) {
        startDate = existingData.startDate;
        const extendedEnd = addMonthsToDateStr(existingData.endDate, months);
        await commitActivation(
          request,
          startDate,
          extendedEnd,
          adminNote || 'تم تجديد الاشتراك بنجاح',
          adminToken
        );
        return { startDate, endDate: extendedEnd };
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `subscriptions/${request.clientKey}`);
  }

  const endDate = addMonthsToDateStr(startDate, months);
  await commitActivation(
    request,
    startDate,
    endDate,
    adminNote || 'تم تفعيل الاشتراك بنجاح',
    adminToken
  );
  return { startDate, endDate };
}

async function commitActivation(
  request: SubscriptionRequestRecord,
  startDate: string,
  endDate: string,
  adminNote: string,
  adminToken?: string | null
): Promise<void> {
  const statusRef = doc(db, 'subscriptionStatuses', request.id);
  const statusSnap = await getDoc(statusRef).catch(() => null);

  const batch = writeBatch(db);
  const reqRef = doc(db, 'subscriptionRequests', request.id);
  const subRef = doc(db, 'subscriptions', request.clientKey);

  batch.update(reqRef, {
    status: 'active',
    adminNote: adminNote.slice(0, 300),
    startDate,
    endDate,
    updatedAt: serverTimestamp(),
  });

  if (statusSnap?.exists()) {
    batch.update(statusRef, {
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(subRef, {
    clientKey: request.clientKey,
    tradeName: request.tradeName,
    planType: request.planType,
    amount: request.amount,
    status: 'active',
    startDate,
    endDate,
    lastRequestId: request.id,
    adminNote: adminNote.slice(0, 300),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `subscriptions/${request.clientKey}`);
  }

  sendCustomerPushAlert({
    adminToken,
    clientKey: request.clientKey,
    status: 'active',
    startDate,
    endDate,
    adminNote,
  });
}

export async function adminCancelSubscriptionFromRequest(params: {
  request: SubscriptionRequestRecord;
  reason?: string;
  adminToken?: string | null;
}): Promise<void> {
  const { request, reason, adminToken } = params;
  const cleanNote = (reason || 'تم إلغاء الاشتراك من لوحة الإدارة').trim().slice(0, 300);
  const statusRef = doc(db, 'subscriptionStatuses', request.id);
  const statusSnap = await getDoc(statusRef).catch(() => null);

  const batch = writeBatch(db);
  const reqRef = doc(db, 'subscriptionRequests', request.id);
  const subRef = doc(db, 'subscriptions', request.clientKey);
  const today = todayDateStr();

  batch.update(reqRef, {
    status: 'canceled',
    adminNote: cleanNote,
    updatedAt: serverTimestamp(),
  });

  if (statusSnap?.exists()) {
    batch.update(statusRef, {
      status: 'canceled',
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(subRef, {
    clientKey: request.clientKey,
    tradeName: request.tradeName,
    planType: request.planType,
    amount: request.amount,
    status: 'canceled',
    startDate: request.startDate || today,
    endDate: request.endDate || today,
    lastRequestId: request.id,
    adminNote: cleanNote,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `subscriptions/${request.clientKey}`);
  }

  sendCustomerPushAlert({
    adminToken,
    clientKey: request.clientKey,
    status: 'canceled',
    startDate: request.startDate || today,
    endDate: request.endDate || today,
    adminNote: cleanNote,
  });
}

export async function adminCancelOrToggleSubscriptionRecord(params: {
  sub: UserSubscriptionRecord;
  nextStatus: 'active' | 'canceled';
  monthsToAdd?: number;
  adminNote?: string;
  adminToken?: string | null;
}): Promise<void> {
  const { sub, nextStatus, monthsToAdd, adminNote, adminToken } = params;
  const today = todayDateStr();
  let startDate = sub.startDate || today;
  let endDate = sub.endDate || today;

  if (nextStatus === 'active') {
    const months = monthsToAdd || SUBSCRIPTION_PLANS[sub.planType]?.months || 6;
    if (sub.status === 'active' && sub.endDate >= today) {
      endDate = addMonthsToDateStr(sub.endDate, months);
    } else {
      startDate = today;
      endDate = addMonthsToDateStr(today, months);
    }
  }

  const note = (
    adminNote ||
    (nextStatus === 'active' ? 'تم تفعيل الاشتراك بنجاح' : 'تم إلغاء الاشتراك من الإدارة')
  ).slice(0, 300);

  const subRef = doc(db, 'subscriptions', sub.clientKey);
  try {
    await setDoc(subRef, {
      clientKey: sub.clientKey,
      tradeName: sub.tradeName,
      planType: sub.planType,
      amount: sub.amount,
      status: nextStatus,
      startDate,
      endDate,
      lastRequestId: sub.lastRequestId,
      adminNote: note,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `subscriptions/${sub.clientKey}`);
  }

  sendCustomerPushAlert({
    adminToken,
    clientKey: sub.clientKey,
    status: nextStatus,
    startDate,
    endDate,
    adminNote: note,
  });
}

export async function adminRejectSubscription(
  request: SubscriptionRequestRecord,
  reason: string,
  adminToken?: string | null
): Promise<void> {
  const cleanNote = (reason || 'صورة التحويل غير مطابقة — يرجى إعادة الإرسال').trim().slice(0, 300);
  const statusRef = doc(db, 'subscriptionStatuses', request.id);
  const statusSnap = await getDoc(statusRef).catch(() => null);
  const subRef = doc(db, 'subscriptions', request.clientKey);
  const existingSubSnap = await getDoc(subRef).catch(() => null);

  const batch = writeBatch(db);
  const reqRef = doc(db, 'subscriptionRequests', request.id);
  const today = todayDateStr();

  batch.update(reqRef, {
    status: 'rejected',
    adminNote: cleanNote,
    updatedAt: serverTimestamp(),
  });

  if (statusSnap?.exists()) {
    batch.update(statusRef, {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    });
  }

  // Only update subscriptions/{clientKey} if there is no active subscription
  const existingSub = existingSubSnap?.exists()
    ? (existingSubSnap.data() as UserSubscriptionRecord)
    : null;
  if (!existingSub || existingSub.status !== 'active') {
    batch.set(subRef, {
      clientKey: request.clientKey,
      tradeName: request.tradeName,
      planType: request.planType,
      amount: request.amount,
      status: 'rejected',
      startDate: request.startDate || today,
      endDate: request.endDate || today,
      lastRequestId: request.id,
      adminNote: cleanNote,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `subscriptionRequests/${request.id}`);
  }

  sendCustomerPushAlert({
    adminToken,
    clientKey: request.clientKey,
    status: 'rejected',
    startDate: request.startDate || today,
    endDate: request.endDate || today,
    adminNote: cleanNote,
  });
}

export async function adminDeleteRequestCard(
  request: SubscriptionRequestRecord | string
): Promise<void> {
  const requestId = typeof request === 'string' ? request : request.id;
  const path = `subscriptionRequests/${requestId}`;

  const batch = writeBatch(db);
  batch.delete(doc(db, 'subscriptionRequests', requestId));
  batch.delete(doc(db, 'subscriptionStatuses', requestId));

  if (typeof request !== 'string') {
    const subRef = doc(db, 'subscriptions', request.clientKey);
    const subSnap = await getDoc(subRef).catch(() => null);
    if (subSnap?.exists()) {
      const subData = subSnap.data() as UserSubscriptionRecord;
      // If the user doesn't have an active subscription and this card caused a rejected/canceled state, clear it cleanly
      if (
        subData.status !== 'active' &&
        (subData.lastRequestId === requestId || request.status !== 'active')
      ) {
        batch.delete(subRef);
      }
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminDeleteSubscriptionRecord(clientKey: string): Promise<void> {
  const path = `subscriptions/${clientKey}`;
  try {
    await deleteDoc(doc(db, 'subscriptions', clientKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminFetchAdmins(): Promise<AdminRecord[]> {
  const path = 'adminEmails';
  try {
    const snap = await getDocs(collection(db, path));
    return snap.docs.map((d) => d.data() as AdminRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminAddCoAdmin(params: {
  email: string;
  phone: string;
  displayName: string;
}): Promise<void> {
  const cleanEmail = params.email.toLowerCase().trim().slice(0, 160);
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('يرجى إدخال بريد إلكتروني صحيح.');
  }
  const path = `adminEmails/${cleanEmail}`;
  const currentEmail = auth.currentUser?.email?.toLowerCase() || PRIMARY_ADMIN_EMAIL;
  try {
    await setDoc(doc(db, 'adminEmails', cleanEmail), {
      email: cleanEmail,
      phone: params.phone.trim().slice(0, 30),
      displayName: params.displayName.trim().slice(0, 100) || 'مشرف مساعد',
      active: true,
      addedBy: currentEmail,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminRemoveCoAdmin(email: string): Promise<void> {
  const cleanEmail = email.toLowerCase().trim();
  if (cleanEmail === PRIMARY_ADMIN_EMAIL) return;
  const path = `adminEmails/${cleanEmail}`;
  try {
    await deleteDoc(doc(db, 'adminEmails', cleanEmail));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
