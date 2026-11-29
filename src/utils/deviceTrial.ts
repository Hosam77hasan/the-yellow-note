import { doc, getDoc, serverTimestamp, setDoc, type Timestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { getOrCreateClientKey, type UserSubscriptionRecord } from '../db/subscriptionDb';

const TRIAL_ANCHOR_KEY = 'cd_device_trial_anchor_v1';
const TRIAL_COOKIE_NAME = 'cd_trial_id';
const IDB_NAME = 'cashdash_meta_db';
const IDB_STORE = 'kv';
const CACHE_NAME = 'cd-trial-meta';
const CACHE_URL = '/cd-trial-anchor.json';
const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const FREE_TRIAL_DAYS = 7;

export interface DeviceTrialAnchor {
  deviceHash: string;
  firstSeenMs: number;
}

export type AccessPhase =
  | 'sub_active'
  | 'sub_expiring'
  | 'sub_expired'
  | 'sub_canceled'
  | 'trial_active'
  | 'trial_last_day'
  | 'trial_expired';

export interface AccessState {
  phase: AccessPhase;
  isLocked: boolean;
  daysRemaining: number;
  showWarningBanner: boolean;
  bannerText: string;
  ctaText: string;
  badgeText: string;
}

function getCanvasAndWebglSignature(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    let canvasSig = '';
    if (ctx) {
      ctx.textBaseline = 'top';
      ctx.font = '14px Arial';
      ctx.fillStyle = '#2D5435';
      ctx.fillRect(10, 5, 80, 22);
      ctx.fillStyle = '#E8F0EC';
      ctx.fillText('CashDash-Device-7d', 14, 10);
      canvasSig = canvas.toDataURL().slice(-80);
    }

    let glSig = '';
    const glCanvas = document.createElement('canvas');
    const gl =
      (glCanvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (glCanvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        glSig = `${gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || ''}|${gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || ''}`;
      }
    }
    return `${canvasSig}|${glSig}`;
  } catch {
    return '';
  }
}

export async function computeDeviceHash(): Promise<string> {
  const nav = typeof navigator !== 'undefined' ? navigator : ({} as Navigator);
  const scr = typeof screen !== 'undefined' ? screen : ({} as Screen);
  const tz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return '';
    }
  })();

  const rawSignals = [
    nav.platform || '',
    String(scr.width || 0),
    String(scr.height || 0),
    String(scr.colorDepth || 0),
    String(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1),
    tz,
    String(nav.hardwareConcurrency || 0),
    String((nav as unknown as { deviceMemory?: number }).deviceMemory || 0),
    String(nav.maxTouchPoints || 0),
    Array.isArray(nav.languages) ? nav.languages.join(',') : nav.language || '',
    getCanvasAndWebglSignature(),
  ].join('::');

  try {
    const encoded = new TextEncoder().encode(rawSignals);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    return `dev_${hex.slice(0, 36)}`;
  } catch {
    // Non-crypto fallback if subtle is unavailable
    let h = 2166136261;
    for (let i = 0; i < rawSignals.length; i += 1) {
      h ^= rawSignals.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const base = Math.abs(h).toString(16).padStart(8, '0');
    return `dev_${base}${'a1b2c3d4e5f60718293a4b5c6d7e'.slice(0, 28)}`;
  }
}

function readCookieAnchor(): DeviceTrialAnchor | null {
  try {
    const match = document.cookie
      .split('; ')
      .find((row) => row.startsWith(`${TRIAL_COOKIE_NAME}=`));
    if (!match) return null;
    const decoded = decodeURIComponent(match.split('=')[1] || '');
    const parsed = JSON.parse(decoded) as Partial<DeviceTrialAnchor>;
    if (
      typeof parsed.deviceHash === 'string' &&
      /^[a-zA-Z0-9_-]{24,64}$/.test(parsed.deviceHash) &&
      typeof parsed.firstSeenMs === 'number' &&
      parsed.firstSeenMs > 0
    ) {
      return { deviceHash: parsed.deviceHash, firstSeenMs: parsed.firstSeenMs };
    }
    return null;
  } catch {
    return null;
  }
}

function writeCookieAnchor(anchor: DeviceTrialAnchor): void {
  try {
    const maxAge = 60 * 60 * 24 * 365 * 2;
    const val = encodeURIComponent(JSON.stringify(anchor));
    document.cookie = `${TRIAL_COOKIE_NAME}=${val}; max-age=${maxAge}; path=/; SameSite=Lax`;
  } catch {
    // Ignore
  }
}

function readLocalAnchor(): DeviceTrialAnchor | null {
  try {
    const raw = localStorage.getItem(TRIAL_ANCHOR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DeviceTrialAnchor>;
    if (
      typeof parsed.deviceHash === 'string' &&
      /^[a-zA-Z0-9_-]{24,64}$/.test(parsed.deviceHash) &&
      typeof parsed.firstSeenMs === 'number' &&
      parsed.firstSeenMs > 0
    ) {
      return { deviceHash: parsed.deviceHash, firstSeenMs: parsed.firstSeenMs };
    }
    return null;
  } catch {
    return null;
  }
}

function writeLocalAnchor(anchor: DeviceTrialAnchor): void {
  try {
    localStorage.setItem(TRIAL_ANCHOR_KEY, JSON.stringify(anchor));
  } catch {
    // Ignore
  }
}

function readIndexedDbAnchor(): Promise<DeviceTrialAnchor | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const dbInst = req.result;
        if (!dbInst.objectStoreNames.contains(IDB_STORE)) {
          dbInst.createObjectStore(IDB_STORE);
        }
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        try {
          const dbInst = req.result;
          const tx = dbInst.transaction(IDB_STORE, 'readonly');
          const store = tx.objectStore(IDB_STORE);
          const getReq = store.get(TRIAL_ANCHOR_KEY);
          getReq.onerror = () => resolve(null);
          getReq.onsuccess = () => {
            const val = getReq.result as Partial<DeviceTrialAnchor> | undefined;
            if (
              val &&
              typeof val.deviceHash === 'string' &&
              typeof val.firstSeenMs === 'number' &&
              val.firstSeenMs > 0
            ) {
              resolve({ deviceHash: val.deviceHash, firstSeenMs: val.firstSeenMs });
            } else {
              resolve(null);
            }
          };
        } catch {
          resolve(null);
        }
      };
    } catch {
      resolve(null);
    }
  });
}

function writeIndexedDbAnchor(anchor: DeviceTrialAnchor): Promise<void> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve();
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const dbInst = req.result;
        if (!dbInst.objectStoreNames.contains(IDB_STORE)) {
          dbInst.createObjectStore(IDB_STORE);
        }
      };
      req.onerror = () => resolve();
      req.onsuccess = () => {
        try {
          const dbInst = req.result;
          const tx = dbInst.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put(anchor, TRIAL_ANCHOR_KEY);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      };
    } catch {
      resolve();
    }
  });
}

async function readCacheStorageAnchor(): Promise<DeviceTrialAnchor | null> {
  try {
    if (typeof caches === 'undefined') return null;
    const cache = await caches.open(CACHE_NAME);
    const resp = await cache.match(CACHE_URL);
    if (!resp) return null;
    const parsed = (await resp.json()) as Partial<DeviceTrialAnchor>;
    if (
      typeof parsed.deviceHash === 'string' &&
      typeof parsed.firstSeenMs === 'number' &&
      parsed.firstSeenMs > 0
    ) {
      return { deviceHash: parsed.deviceHash, firstSeenMs: parsed.firstSeenMs };
    }
    return null;
  } catch {
    return null;
  }
}

async function writeCacheStorageAnchor(anchor: DeviceTrialAnchor): Promise<void> {
  try {
    if (typeof caches === 'undefined') return;
    const cache = await caches.open(CACHE_NAME);
    await cache.put(
      CACHE_URL,
      new Response(JSON.stringify(anchor), {
        headers: { 'Content-Type': 'application/json' },
      })
    );
  } catch {
    // Ignore
  }
}

async function persistAnchorEverywhere(anchor: DeviceTrialAnchor): Promise<void> {
  writeLocalAnchor(anchor);
  writeCookieAnchor(anchor);
  await Promise.all([writeIndexedDbAnchor(anchor), writeCacheStorageAnchor(anchor)]);
}

/**
 * Resolves the authoritative 7-day trial start timestamp for this physical device.
 * Uses multi-storage local persistence + immutable server-timestamped Firestore anchor
 * so clearing storage or changing system clock cannot extend the 7-day window.
 */
export async function resolveDeviceTrialAnchor(): Promise<DeviceTrialAnchor> {
  const computedHash = await computeDeviceHash();
  const [idbAnchor, cacheAnchor] = await Promise.all([
    readIndexedDbAnchor(),
    readCacheStorageAnchor(),
  ]);
  const localAnchor = readLocalAnchor();
  const cookieAnchor = readCookieAnchor();

  const existingLocal = [localAnchor, cookieAnchor, idbAnchor, cacheAnchor].filter(
    (x): x is DeviceTrialAnchor => Boolean(x)
  );

  // Pick the earliest recorded timestamp across surviving local stores
  let deviceHash = computedHash;
  let earliestMs = existingLocal.length
    ? Math.min(...existingLocal.map((a) => a.firstSeenMs))
    : Date.now();

  if (existingLocal[0]?.deviceHash) {
    deviceHash = existingLocal[0].deviceHash;
  }

  // Always check Firestore using both computedHash and stored deviceHash
  const hashesToCheck = Array.from(new Set([computedHash, deviceHash]));
  const clientKey = getOrCreateClientKey();

  for (const hash of hashesToCheck) {
    try {
      const ref = doc(db, 'deviceTrials', hash);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data() as { createdAt?: Timestamp | null; deviceHash?: string };
        const serverMs = data.createdAt?.toMillis?.();
        if (serverMs && serverMs > 0) {
          earliestMs = Math.min(earliestMs, serverMs);
          deviceHash = data.deviceHash || hash;
        }
      }
    } catch {
      // Offline-safe fallback to local anchor
    }
  }

  // Ensure immutable write-once anchor exists in Firestore on computedHash
  try {
    const primaryRef = doc(db, 'deviceTrials', computedHash);
    const primarySnap = await getDoc(primaryRef);
    if (!primarySnap.exists()) {
      await setDoc(primaryRef, {
        deviceHash: computedHash,
        clientKey,
        trialDays: FREE_TRIAL_DAYS,
        createdAt: serverTimestamp(),
      });
      const confirmSnap = await getDoc(primaryRef);
      const createdMs = (confirmSnap.data() as { createdAt?: Timestamp } | undefined)?.createdAt?.toMillis?.();
      if (createdMs && createdMs > 0) {
        earliestMs = Math.min(earliestMs, createdMs);
      }
    }
  } catch {
    // Offline-safe
  }

  const resolved: DeviceTrialAnchor = {
    deviceHash,
    firstSeenMs: earliestMs,
  };
  await persistAnchorEverywhere(resolved);
  return resolved;
}

function parseYyyyMmDdUtcMs(dateStr: string): number | null {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
}

function todayUtcMidnightMs(): number {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

export function formatDaysArabic(days: number): string {
  if (days <= 0) return 'منتهي';
  if (days === 1) return 'يوم واحد';
  if (days === 2) return 'يومين';
  if (days <= 10) return `${days} أيام`;
  return `${days} يوماً`;
}

export function computeAccessState(
  trialFirstSeenMs: number | null,
  sub: UserSubscriptionRecord | null
): AccessState {
  // 1. Check Paid Subscription First
  if (sub && sub.status === 'active') {
    const endMs = parseYyyyMmDdUtcMs(sub.endDate);
    const todayMs = todayUtcMidnightMs();
    const diffDays =
      endMs !== null ? Math.round((endMs - todayMs) / MS_PER_DAY) : 0;

    if (diffDays <= 0) {
      return {
        phase: 'sub_expired',
        isLocked: true,
        daysRemaining: 0,
        showWarningBanner: true,
        bannerText: 'انتهى اشتراكك — فعّل الآن للمتابعة',
        ctaText: 'فعّل الآن',
        badgeText: 'انتهى الاشتراك · فعّل الآن',
      };
    }

    if (diffDays <= 3) {
      const countdownMsg =
        diffDays === 1
          ? 'متبقي يوم واحد على الانتهاء — فعّل الآن'
          : diffDays === 2
            ? 'متبقي يومين على الانتهاء — اشترك الآن'
            : 'متبقي 3 أيام على الانتهاء — جدد الآن';
      return {
        phase: 'sub_expiring',
        isLocked: false,
        daysRemaining: diffDays,
        showWarningBanner: true,
        bannerText: countdownMsg,
        ctaText: diffDays === 1 ? 'فعّل الآن' : 'تجديد الآن',
        badgeText: countdownMsg,
      };
    }

    return {
      phase: 'sub_active',
      isLocked: false,
      daysRemaining: diffDays,
      showWarningBanner: false,
      bannerText: '',
      ctaText: 'الاشتراك ساري',
      badgeText: `ساري حتى ${sub.endDate} · متبقي ${formatDaysArabic(diffDays)}`,
    };
  }

  if (sub && sub.status === 'canceled') {
    return {
      phase: 'sub_canceled',
      isLocked: true,
      daysRemaining: 0,
      showWarningBanner: true,
      bannerText: 'تم إلغاء الاشتراك — اشترك الآن للمتابعة',
      ctaText: 'اشترك الآن',
      badgeText: 'اشتراك ملغي · اشترك الآن',
    };
  }

  // 2. Evaluate Device-Bound 7-Day Free Trial
  const anchorMs = trialFirstSeenMs ?? Date.now();
  const trialEndMs = anchorMs + FREE_TRIAL_DAYS * MS_PER_DAY;
  const remainingMs = trialEndMs - Date.now();
  const daysRemaining =
    remainingMs <= 0 ? 0 : Math.min(FREE_TRIAL_DAYS, Math.ceil(remainingMs / MS_PER_DAY));

  if (daysRemaining <= 0) {
    return {
      phase: 'trial_expired',
      isLocked: true,
      daysRemaining: 0,
      showWarningBanner: true,
      bannerText: 'انتهت الفترة المجانية (7 أيام) — اشترك الآن للمتابعة',
      ctaText: 'اشترك الآن',
      badgeText: 'انتهت الفترة المجانية · اشترك الآن',
    };
  }

  if (daysRemaining === 1) {
    return {
      phase: 'trial_last_day',
      isLocked: false,
      daysRemaining: 1,
      showWarningBanner: true,
      bannerText: 'آخر يوم في الفترة المجانية — اشترك الآن',
      ctaText: 'اشترك الآن',
      badgeText: 'آخر يوم مجاني · اشترك الآن',
    };
  }

  return {
    phase: 'trial_active',
    isLocked: false,
    daysRemaining,
    showWarningBanner: false,
    bannerText: '',
    ctaText: 'اشترك الآن',
    badgeText: `فترة مجانية · متبقي ${formatDaysArabic(daysRemaining)}`,
  };
}
