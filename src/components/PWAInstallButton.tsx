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
        className="glass-key w-full min-h-[48px] flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs sm:text-sm font-extrabold text-[#4ADE80]"
      >
        <Smartphone className="h-4 w-4 shrink-0" />
        <span>إضافة التطبيق إلى الشاشة الرئيسية</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 text-[#ECFDF5] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-emerald-400/20 pb-3">
              <h3 className="text-lg font-extrabold text-[#4ADE80]">تثبيت الكراسة الصفرا</h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/10"
                aria-label="إغلاق"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm leading-relaxed text-[#D1FAE5]">
              {isIOS ? (
                <div className="space-y-3 rounded-2xl border border-emerald-400/20 bg-black/40 p-4">
                  <p className="font-bold text-[#4ADE80]">خطوات التثبيت على آيفون (Safari):</p>
                  <div className="flex items-start gap-2.5">
                    <Share className="h-5 w-5 shrink-0 text-[#4ADE80] mt-0.5" />
                    <span>١. اضغط على زر <strong>المشاركة</strong> أسفل متصفح Safari.</span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <PlusSquare className="h-5 w-5 shrink-0 text-[#4ADE80] mt-0.5" />
                    <span>٢. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.</span>
                  </div>
                </div>
              ) : isAndroid ? (
                <div className="space-y-3 rounded-2xl border border-emerald-400/20 bg-black/40 p-4">
                  <p className="font-bold text-[#4ADE80]">خطوات التثبيت على أندرويد (Chrome):</p>
                  <div className="flex items-start gap-2.5">
                    <MoreVertical className="h-5 w-5 shrink-0 text-[#4ADE80] mt-0.5" />
                    <span>١. اضغط على النقاط الثلاث أعلى المتصفح.</span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Download className="h-5 w-5 shrink-0 text-[#4ADE80] mt-0.5" />
                    <span>٢. اختر <strong>تثبيت التطبيق</strong> أو <strong>إضافة إلى الشاشة الرئيسية</strong>.</span>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 rounded-2xl border border-emerald-400/20 bg-black/40 p-4">
                  <p className="font-bold text-[#4ADE80]">التثبيت كتطبيق مستقل:</p>
                  <p>
                    على أندرويد: من قائمة المتصفح اختر <strong>تثبيت التطبيق</strong>. على آيفون: من Safari اضغط <strong>مشاركة</strong> ثم <strong>إضافة إلى الشاشة الرئيسية</strong>.
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="emerald-key w-full min-h-[46px] rounded-2xl py-2.5 text-sm font-extrabold"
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
