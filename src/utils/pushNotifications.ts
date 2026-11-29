export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray.buffer;
}

export async function showInstantNotification(title: string, body: string): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: './cd-emblem-192.png',
          badge: './cd-emblem-192.png',
          dir: 'rtl',
          lang: 'ar',
          requireInteraction: true,
        });
        return;
      }
    }
    new Notification(title, { body, icon: './cd-emblem-192.png', dir: 'rtl', lang: 'ar' });
  } catch {
    // Ignore browser restriction errors
  }
}

async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing?.active) {
      return existing;
    }

    if (!existing) {
      try {
        await navigator.serviceWorker.register('./sw.js', { scope: './' });
      } catch {
        // In dev mode VitePWA registers dev-sw.js automatically via registerSW
      }
    }

    const readyReg = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000)),
    ]);

    return readyReg || (await navigator.serviceWorker.getRegistration()) || null;
  } catch {
    return null;
  }
}

export async function registerDevicePush(params: {
  role: 'admin' | 'customer';
  clientKey?: string;
  adminToken?: string | null;
}): Promise<{ ok: boolean; backgroundActive: boolean; message: string }> {
  if (!('Notification' in window)) {
    return {
      ok: false,
      backgroundActive: false,
      message: 'هذا المتصفح لا يدعم الإشعارات.',
    };
  }

  if (isIosDevice() && !isRunningStandalone()) {
    return {
      ok: false,
      backgroundActive: false,
      message: 'على آيفون، أضف التطبيق للشاشة الرئيسية أولاً ثم فعّل الإشعارات من أيقونة التطبيق.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      backgroundActive: false,
      message: 'تم رفض إذن الإشعارات من المتصفح.',
    };
  }

  if (!isPushSupported()) {
    return {
      ok: true,
      backgroundActive: false,
      message: 'تم تفعيل الإشعارات الفورية داخل المتصفح.',
    };
  }

  try {
    const keyRes = await fetch('./api/push/public-key');
    if (!keyRes.ok) {
      return {
        ok: true,
        backgroundActive: false,
        message: 'تم منح إذن الإشعارات بنجاح (التنبيهات اللحظية مفعّلة أثناء فتح التطبيق).',
      };
    }
    const keyData = (await keyRes.json()) as { supported?: boolean; publicKey?: string };
    if (!keyData.publicKey) {
      return {
        ok: true,
        backgroundActive: false,
        message: 'تم تفعيل إشعارات المتصفح بنجاح.',
      };
    }

    const reg = await getReadyServiceWorkerRegistration();
    if (!reg || !reg.pushManager) {
      return {
        ok: true,
        backgroundActive: false,
        message: 'تم تفعيل الإشعارات أثناء فتح التطبيق (خدمة الخلفية غير متوفرة حالياً في هذا المتصفح).',
      };
    }

    let subscription = await reg.pushManager.getSubscription();
    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      });
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (params.role === 'admin' && params.adminToken) {
      headers.Authorization = `Bearer ${params.adminToken}`;
    }

    const subRes = await fetch('./api/push/subscribe', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        role: params.role,
        clientKey: params.clientKey,
        subscription: subscription.toJSON(),
      }),
    });

    if (!subRes.ok) {
      return {
        ok: true,
        backgroundActive: false,
        message: 'تم منح إذن الإشعارات بنجاح أثناء فتح التطبيق.',
      };
    }

    return {
      ok: true,
      backgroundActive: true,
      message: 'تم تفعيل إشعارات الهاتف بالخلفية بنجاح — يصلك تنبيه فوري حتى عند إغلاق التطبيق ✅',
    };
  } catch {
    return {
      ok: true,
      backgroundActive: false,
      message: 'تم تفعيل الإشعارات المحلية أثناء فتح التطبيق.',
    };
  }
}

export function normalizeWhatsAppDigits(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  // Local Egyptian format 01xxxxxxxxx -> 201xxxxxxxxx
  if (digits.startsWith('01') && digits.length === 11) {
    return `20${digits.slice(1)}`;
  }
  if (digits.startsWith('00')) {
    return digits.slice(2);
  }
  return digits;
}

export function buildWhatsAppSendUrl(phoneNumber: string, text: string): string | null {
  const normalized = normalizeWhatsAppDigits(phoneNumber);
  if (!normalized) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}
