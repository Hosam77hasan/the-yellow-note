import { useEffect, useMemo, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __cdDeferredPrompt?: BeforeInstallPromptEvent | null;
  }
}

const INSTALL_FLAG_PREFIX = 'cd_pwa_installed_v1_';

function readPersistedInstall(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writePersistedInstall(key: string, installed: boolean): void {
  try {
    if (installed) {
      localStorage.setItem(key, '1');
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

function checkStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function usePWAInstall(scope: string = 'owner') {
  const storageKey = `${INSTALL_FLAG_PREFIX}${scope}`;

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window !== 'undefined' && window.__cdDeferredPrompt ? window.__cdDeferredPrompt : null
  );
  const [isStandalone, setIsStandalone] = useState<boolean>(() => checkStandaloneMode());
  const [persistedInstalled, setPersistedInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    // If the browser already fired beforeinstallprompt, the app is definitely not currently installed.
    if (window.__cdDeferredPrompt) return false;
    return readPersistedInstall(storageKey);
  });
  const [justInstalled, setJustInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);

  useEffect(() => {
    const standaloneNow = checkStandaloneMode();
    setIsStandalone(standaloneNow);
    if (standaloneNow) {
      writePersistedInstall(storageKey, true);
      setPersistedInstalled(true);
    } else if (window.__cdDeferredPrompt) {
      writePersistedInstall(storageKey, false);
      setPersistedInstalled(false);
    } else {
      setPersistedInstalled(readPersistedInstall(storageKey));
    }

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));
    setIsAndroid(/android/.test(ua));
    setIsInAppBrowser(
      /whatsapp|fban|fbav|fb_iab|fbios|messenger|instagram|tiktok|bytedancewebview|musical_ly|line|snapchat|telegram|twitter|webview|;\s*wv\)/.test(
        ua
      )
    );

    if (window.__cdDeferredPrompt) {
      setDeferredPrompt(window.__cdDeferredPrompt);
    }

    // Feature-detect installed related web apps on Chromium/Android (owner app only)
    const navAny = window.navigator as unknown as {
      getInstalledRelatedApps?: () => Promise<Array<{ platform?: string; url?: string }>>;
    };
    if (
      scope === 'owner' &&
      !standaloneNow &&
      typeof navAny.getInstalledRelatedApps === 'function'
    ) {
      navAny
        .getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.length > 0 && !window.__cdDeferredPrompt) {
            writePersistedInstall(storageKey, true);
            setPersistedInstalled(true);
          }
        })
        .catch(() => {
          // Ignore unsupported browser errors
        });
    }

    const syncFromWindow = () => {
      if (window.__cdDeferredPrompt) {
        writePersistedInstall(storageKey, false);
        setPersistedInstalled(false);
        setDeferredPrompt(window.__cdDeferredPrompt);
      }
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__cdDeferredPrompt = promptEvent;
      writePersistedInstall(storageKey, false);
      setPersistedInstalled(false);
      setDeferredPrompt(promptEvent);
    };

    const handleAppInstalled = () => {
      window.__cdDeferredPrompt = null;
      writePersistedInstall(storageKey, true);
      setPersistedInstalled(true);
      setJustInstalled(true);
      setDeferredPrompt(null);
    };

    const standaloneMq = window.matchMedia('(display-mode: standalone)');
    const onDisplayChange = () => {
      const nowStandalone = checkStandaloneMode();
      setIsStandalone(nowStandalone);
      if (nowStandalone) {
        writePersistedInstall(storageKey, true);
        setPersistedInstalled(true);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('cd-install-ready', syncFromWindow);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('cd-app-installed', handleAppInstalled);
    if (typeof standaloneMq.addEventListener === 'function') {
      standaloneMq.addEventListener('change', onDisplayChange);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('cd-install-ready', syncFromWindow);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('cd-app-installed', handleAppInstalled);
      if (typeof standaloneMq.removeEventListener === 'function') {
        standaloneMq.removeEventListener('change', onDisplayChange);
      }
    };
  }, [storageKey]);

  const chromeIntentUrl = useMemo(() => {
    if (typeof window === 'undefined' || !isAndroid) return '';
    try {
      const scheme = window.location.protocol === 'http:' ? 'http' : 'https';
      return `intent://${window.location.host}${window.location.pathname}${window.location.search}#Intent;scheme=${scheme};package=com.android.chrome;end`;
    } catch {
      return '';
    }
  }, [isAndroid]);

  const install = async () => {
    const promptObj = deferredPrompt || window.__cdDeferredPrompt;
    if (!promptObj) return false;
    try {
      await promptObj.prompt();
      const { outcome } = await promptObj.userChoice;
      if (outcome === 'accepted') {
        window.__cdDeferredPrompt = null;
        writePersistedInstall(storageKey, true);
        setPersistedInstalled(true);
        setJustInstalled(true);
        setDeferredPrompt(null);
        window.dispatchEvent(new CustomEvent('cd-app-installed'));
        return true;
      }
    } catch {
      return false;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isStandalone,
    isInstalled: isStandalone || persistedInstalled,
    justInstalled,
    isIOS,
    isAndroid,
    isInAppBrowser,
    chromeIntentUrl,
    install,
  };
}
