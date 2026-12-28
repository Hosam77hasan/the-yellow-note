import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  PlusSquare,
  Share,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface InstallFirstScreenProps {
  variant: 'owner' | 'rep';
  installScope?: string;
  repName?: string;
  tradeName?: string;
  onContinueInBrowser: () => void;
}

export const InstallFirstScreen: React.FC<InstallFirstScreenProps> = ({
  variant,
  installScope,
  repName,
  tradeName,
  onContinueInBrowser,
}) => {
  const {
    isInstallable,
    isStandaloneCapturedByOwner,
    justInstalled,
    isIOS,
    isAndroid,
    isInAppBrowser,
    chromeIntentUrl,
    install,
  } = usePWAInstall(installScope || variant);

  const [copiedLink, setCopiedLink] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [promptUnavailableNote, setPromptUnavailableNote] = useState(false);

  const isInIframe = useMemo(() => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  }, []);

  const isMobile = isAndroid || isIOS;
  const isRep = variant === 'rep';
  const baseUrl = import.meta.env.BASE_URL || '/';
  const appTitle = isRep
    ? repName
      ? `Cash Dash · ${repName}`
      : 'Cash Dash · مندوب مبيعات'
    : 'Cash Dash · بيع براحتك';
  const appSubtitle = isRep
    ? tradeName
      ? `تطبيق مناديب مبيعات ${tradeName}`
      : 'تطبيق مندوب المبيعات السريع'
    : 'تطبيق إدارة المبيعات والعملاء والمخزن بملء الشاشة';
  const iconSrc = isRep ? `${baseUrl}rep-emblem-192.png` : `${baseUrl}cd-emblem-192.png`;

  const handleOneTapInstall = async () => {
    setPromptUnavailableNote(false);

    // Inside Android WebView or captured inside Owner standalone WebAPK -> jump directly to Chrome
    if ((isInAppBrowser || (isRep && isStandaloneCapturedByOwner)) && isAndroid && chromeIntentUrl) {
      window.location.href = chromeIntentUrl;
      return;
    }

    setInstalling(true);
    try {
      if (isInstallable || window.__cdDeferredPrompt) {
        await install();
        return;
      }

      // Wait briefly (up to 2.4s) in case Service Worker finishes activating right after load
      const ready = await new Promise<boolean>((resolve) => {
        const started = Date.now();
        const check = () => {
          if (window.__cdDeferredPrompt) {
            resolve(true);
            return;
          }
          if (Date.now() - started >= 2400) {
            resolve(false);
            return;
          }
          setTimeout(check, 150);
        };
        check();
      });

      if (ready) {
        await install();
      } else {
        setPromptUnavailableNote(true);
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleCopyUrl = async () => {
    try {
      const url = window.location.href;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement('input');
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Ignore clipboard restriction
    }
  };

  return (
    <div className="min-h-[100dvh] w-full cd-app-bg text-[#111827] flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-24 right-1/4 h-72 w-72 rounded-full bg-[#1faa53]/12 blur-[120px]" />
        <div className="absolute bottom-8 left-1/5 h-64 w-64 rounded-full bg-[#163828]/18 blur-[110px]" />
      </div>

      <div className="relative z-10 w-full max-w-md space-y-5">
        {/* App Emblem & Name */}
        <div className="text-center space-y-3">
          <div
            className={`mx-auto h-20 w-20 rounded-3xl p-2.5 shadow-2xl flex items-center justify-center border ${
              isRep
                ? 'bg-white border-white/40'
                : 'bg-[#12261B] border-[#1faa53]/35'
            }`}
          >
            <img
              src={iconSrc}
              alt={appTitle}
              referrerPolicy="no-referrer"
              className="h-full w-full object-contain rounded-2xl"
            />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#111827]">{appTitle}</h1>
            <p className="text-xs sm:text-sm font-semibold text-[#4b5563] mt-1">{appSubtitle}</p>
          </div>
        </div>

        {/* Main Install Card */}
        <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4 border border-[#1faa53]/35 shadow-2xl">
          {justInstalled ? (
            <div className="text-center space-y-3.5 py-2">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#6CC497]/20 border border-[#1faa53]/35">
                <CheckCircle2 className="h-7 w-7 text-[#15803d]" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base sm:text-lg font-extrabold text-[#111827]">
                  تم تثبيت التطبيق بنجاح
                </h2>
                <p className="text-xs sm:text-sm text-[#1f2937] leading-relaxed font-semibold">
                  {isMobile
                    ? 'أغلق المتصفح الآن، وافتح التطبيق مباشرة من الأيقونة المثبتة على شاشة موبايلك الرئيسية ليعمل معك بملء الشاشة.'
                    : 'أغلق المتصفح الآن، وافتح التطبيق من الأيقونة المثبتة على سطح المكتب أو قائمة التطبيقات ليعمل في نافذة مستقلة.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onContinueInBrowser}
                className="glass-key w-full min-h-[42px] rounded-2xl text-xs font-bold text-[#374151] hover:text-[#111827]"
              >
                متابعة الدخول هنا مؤقتاً
              </button>
            </div>
          ) : isIOS ? (
            /* iOS Safari (Apple restricts automatic install prompts on iPhone/iPad) */
            <div className="space-y-4">
              <div className="space-y-1 text-center">
                <h2 className="text-base sm:text-lg font-extrabold text-amber-800">
                  أضف التطبيق إلى الشاشة الرئيسية
                </h2>
                <p className="text-xs text-[#374151] leading-relaxed">
                  على هواتف آيفون (Safari) لا يسمح النظام بالتثبيت التلقائي بزر واحد — أضفه في خطوة سريعة ليفتح بملء الشاشة:
                </p>
              </div>

              {isInAppBrowser ? (
                <div className="space-y-2.5">
                  <div className="rounded-2xl border border-amber-400/60 bg-amber-50 p-3.5 text-xs leading-relaxed text-[#111827] space-y-1.5">
                    <p className="font-extrabold text-amber-800">
                      افتح الرابط أولاً في متصفح Safari:
                    </p>
                    <p className="text-[#1f2937]">
                      اضغط زر المشاركة أو القائمة ثم اختر <strong>الفتح في Safari</strong>، وبعدها اضغط «إضافة إلى الشاشة الرئيسية» ثم أغلق المتصفح وافتح الأيقونة.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="white-key w-full min-h-[46px] rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="h-4 w-4 text-[#1E4D36]" />
                        <span>تم نسخ الرابط — افتحه في Safari</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4 text-[#1A422E]" />
                        <span>نسخ الرابط لفتحه في Safari</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl border border-[#111827]/10 bg-[#f3f4f6]/70 p-3.5 space-y-2.5 text-xs text-[#111827] leading-relaxed">
                  <div className="flex items-start gap-2.5">
                    <Share className="h-4 w-4 shrink-0 text-[#15803d] mt-0.5" />
                    <span>
                      اضغط على زر <strong>المشاركة</strong> في متصفح Safari.
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <PlusSquare className="h-4 w-4 shrink-0 text-[#15803d] mt-0.5" />
                    <span>
                      اختر <strong>إضافة إلى الشاشة الرئيسية</strong> ثم أغلق Safari وافتح التطبيق من الأيقونة.
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Android & Desktop: ALWAYS 1-Tap Install Button (No 3-dots manual steps!) */
            <div className="space-y-4">
              <div className="space-y-1 text-center">
                <h2 className="text-base sm:text-lg font-extrabold text-amber-800">
                  ثبّت التطبيق لتجربة أفضل بملء الشاشة
                </h2>
                <p className="text-xs text-[#374151] leading-relaxed">
                  {isRep && isStandaloneCapturedByOwner
                    ? 'تم فتح رابط المندوب داخل تطبيق المالك المثبّت على هذا الهاتف — افتحه في Chrome أو أرسله لهاتف المندوب ليظهر التثبيت بملء الشاشة.'
                    : isInAppBrowser
                      ? 'افتح عبر Chrome وأضف الأيقونة ليعمل معك فوراً بملء الشاشة بدون شريط المتصفح.'
                      : 'أضف التطبيق الآن ليعمل معك بشكل أسرع وبملء الشاشة، وبعد التثبيت أغلِق المتصفح وافتحه من الأيقونة.'}
                </p>
              </div>

              <button
                type="button"
                disabled={installing}
                onClick={handleOneTapInstall}
                className="white-key w-full min-h-[52px] rounded-2xl text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg disabled:opacity-70"
              >
                {installing ? (
                  <>
                    <Loader2 className="h-4.5 w-4.5 text-[#1A422E] animate-spin shrink-0" />
                    <span>جاري تجهيز التثبيت...</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4.5 w-4.5 text-[#1A422E] shrink-0" />
                    <span>أضف إلى الشاشة الرئيسية</span>
                  </>
                )}
              </button>

              {(isInAppBrowser || (isRep && isStandaloneCapturedByOwner)) && (
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="glass-key w-full min-h-[42px] rounded-2xl text-xs font-extrabold text-[#1f2937] flex items-center justify-center gap-2"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#15803d]" />
                      <span className="text-[#15803d]">تم نسخ رابط التطبيق</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-[#15803d]" />
                      <span>نسخ رابط التطبيق</span>
                    </>
                  )}
                </button>
              )}

              {promptUnavailableNote && (
                <div className="rounded-2xl border border-amber-400/60 bg-amber-50 p-3.5 space-y-2.5 text-center">
                  {isInIframe ? (
                    <>
                      <p className="text-xs font-semibold text-amber-800 leading-relaxed">
                        أنت الآن داخل نافذة المعاينة — افتح التطبيق في نافذة مستقلة ليظهر زر التثبيت المباشر على جهازك.
                      </p>
                      <a
                        href={typeof window !== 'undefined' ? window.location.href : './'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="emerald-key w-full min-h-[42px] rounded-xl text-xs font-extrabold text-white inline-flex items-center justify-center gap-1.5"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>فتح التطبيق في نافذة مستقلة للتثبيت</span>
                      </a>
                    </>
                  ) : (
                    <>
                      <p className="text-xs font-semibold text-amber-800 leading-relaxed">
                        {isRep
                          ? isMobile
                            ? 'إذا لم يظهر مربع التثبيت تلقائياً: افتح قائمة المتصفح (⋮) بالأعلى واضغط «الإضافة إلى الشاشة الرئيسية». وإن كنت تجرّب على نفس هاتف المالك المثبّت عليه Cash Dash، أرسله لهاتف المندوب وسيظهر له التثبيت المباشر فوراً.'
                            : 'إذا كان التطبيق مثبتاً بالفعل، أغلِق المتصفح وافتحه من الأيقونة — أو اضغط أيقونة التثبيت بجوار شريط العنوان بالأعلى.'
                          : isMobile
                            ? 'لإتمام التثبيت: افتح قائمة المتصفح (⋮) بالأعلى واضغط «الإضافة إلى الشاشة الرئيسية» — أو إذا كان مثبتاً بالفعل أغلِق المتصفح وافتحه من الأيقونة.'
                            : 'لإتمام التثبيت اضغط أيقونة التثبيت بجوار شريط العنوان بالأعلى — أو إذا كان مثبتاً بالفعل أغلِق المتصفح وافتحه من الأيقونة.'}
                      </p>
                      {isAndroid && chromeIntentUrl && (
                        <a
                          href={chromeIntentUrl}
                          className="emerald-key w-full min-h-[40px] rounded-xl text-xs font-extrabold text-white inline-flex items-center justify-center gap-1.5"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>فتح في متصفح Chrome للتثبيت</span>
                        </a>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Secondary Escape Option */}
        {!justInstalled && (
          <div className="text-center">
            <button
              type="button"
              onClick={onContinueInBrowser}
              className="min-h-[40px] px-4 py-2 text-xs font-bold text-[#4b5563] hover:text-[#111827] underline transition"
            >
              تخطي والدخول مؤقتاً
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
