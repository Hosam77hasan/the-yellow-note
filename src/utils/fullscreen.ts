import { isIosDevice, isRunningStandalone } from './pushNotifications';

/**
 * Requests browser fullscreen mode on supported mobile Android browsers
 * when not yet installed to Home Screen, hiding address and navigation bars.
 */
export async function tryEnterFullscreen(): Promise<void> {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (isRunningStandalone() || isIosDevice()) return;
  if (window.innerWidth > 1024) return;
  if (!document.fullscreenEnabled || document.fullscreenElement) return;

  try {
    await document.documentElement.requestFullscreen({
      navigationUI: 'hide',
    } as FullscreenOptions);
  } catch {
    // Browser gesture requirements or policy restrictions ignored silently
  }
}

export async function shareCashDashApp(): Promise<'shared' | 'copied' | 'failed'> {
  if (typeof window === 'undefined') return 'failed';
  const shareUrl = `${window.location.origin}${window.location.pathname}`;
  const shareData: ShareData = {
    title: 'Cash Dash · بيع براحتك',
    text: 'Cash Dash — بيع براحتك | تطبيق إدارة المبيعات والعملاء والمخزن',
    url: shareUrl,
  };

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share(shareData);
      return 'shared';
    }
  } catch (err) {
    // Ignore user cancellation
    if (err instanceof Error && err.name === 'AbortError') {
      return 'failed';
    }
  }

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(shareUrl);
      return 'copied';
    }
  } catch {
    // Fallback below
  }

  try {
    const input = document.createElement('input');
    input.value = shareUrl;
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    document.body.removeChild(input);
    return 'copied';
  } catch {
    return 'failed';
  }
}
