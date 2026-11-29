import React, { useState } from 'react';
import { Download, Smartphone, X, Share, PlusSquare, MoreVertical } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="glass-key w-full min-h-[42px] flex items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-extrabold text-[#E8F0EC]"
      >
        <Smartphone className="h-4 w-4 shrink-0 text-[#6CC497]" />
        <span>إضافة التطبيق إلى الشاشة الرئيسية</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="glass-panel w-full sm:max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] text-[#E8F0EC] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h3 className="text-base font-extrabold text-[#E8F0EC]">تثبيت Cash Dash</h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3.5 space-y-3.5 text-xs sm:text-sm leading-relaxed text-[#B6C9BD]">
              {isIOS ? (
                <div className="space-y-2.5 rounded-2xl border border-white/10 bg-black/35 p-3.5">
                  <p className="font-bold text-[#6CC497]">خطوات التثبيت على آيفون (Safari):</p>
                  <div className="flex items-start gap-2">
                    <Share className="h-4 w-4 shrink-0 text-[#6CC497] mt-0.5" />
                    <span>١. اضغط على زر <strong>المشاركة</strong> أسفل متصفح Safari.</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <PlusSquare className="h-4 w-4 shrink-0 text-[#6CC497] mt-0.5" />
                    <span>٢. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.</span>
                  </div>
                </div>
              ) : isAndroid ? (
                <div className="space-y-2.5 rounded-2xl border border-white/10 bg-black/35 p-3.5">
                  <p className="font-bold text-[#6CC497]">خطوات التثبيت على أندرويد (Chrome):</p>
                  <div className="flex items-start gap-2">
                    <MoreVertical className="h-4 w-4 shrink-0 text-[#6CC497] mt-0.5" />
                    <span>١. اضغط على النقاط الثلاث أعلى المتصفح.</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <Download className="h-4 w-4 shrink-0 text-[#6CC497] mt-0.5" />
                    <span>٢. اختر <strong>تثبيت التطبيق</strong> أو <strong>إضافة إلى الشاشة الرئيسية</strong>.</span>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 rounded-2xl border border-white/10 bg-black/35 p-3.5">
                  <p className="font-bold text-[#6CC497]">التثبيت كتطبيق مستقل:</p>
                  <p>
                    على أندرويد: من قائمة المتصفح اختر <strong>تثبيت التطبيق</strong>. على آيفون: من Safari اضغط <strong>مشاركة</strong> ثم <strong>إضافة إلى الشاشة الرئيسية</strong>.
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="white-key w-full min-h-[42px] rounded-2xl py-2 text-xs sm:text-sm font-extrabold"
              >
                فهمت
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
