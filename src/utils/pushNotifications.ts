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

export async function registerDevicePush(params: {
  role: 'admin' | 'customer';
  clientKey?: string;
  adminToken?: string | null;
}): Promise<{ ok: boolean; message: string }> {
  if (!('Notification' in window)) {
    return { ok: false, message: 'هذا المتصفح لا يدعم الإشعارات.' };
  }

  if (isIosDevice() && !isRunningStandalone()) {
    return {
      ok: false,
      message: 'على آيفون، أضف التطبيق للشاشة الرئيسية أولاً ثم فعّل الإشعارات من أيقونة التطبيق.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, message: 'تم رفض إذن الإشعارات من المتصفح.' };
  }

  if (!isPushSupported()) {
    return {
      ok: true,
      message: 'تم تفعيل الإشعارات الفورية داخل المتصفح.',
    };
  }

  try {
    const keyRes = await fetch('./api/push/public-key');
    if (!keyRes.ok) {
      return {
        ok: true,
        message: 'تم منح إذن الإشعارات بنجاح (التنبيهات اللحظية مفعّلة أثناء فتح التطبيق).',
      };
    }
    const keyData = (await keyRes.json()) as { supported?: boolean; publicKey?: string };
    if (!keyData.publicKey) {
      return { ok: true, message: 'تم تفعيل إشعارات المتصفح بنجاح.' };
    }

    const reg = await navigator.serviceWorker.ready;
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
        message: 'تم منح إذن الإشعارات بنجاح داخل المتصفح.',
      };
    }

    return {
      ok: true,
      message: 'تم تفعيل إشعارات الهاتف بنجاح حتى عند إغلاق التطبيق.',
    };
  } catch {
    return {
      ok: true,
      message: 'تم تفعيل الإشعارات المحلية بنجاح.',
    };
  }
}
