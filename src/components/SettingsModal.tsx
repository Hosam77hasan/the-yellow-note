import React, { useState } from 'react';
import { Check, Cloud, Crown, KeyRound, Store, X } from 'lucide-react';
import type { AppSettings } from '../types/ledger';
import { saveAppSettings } from '../db/ledgerDb';

interface SettingsModalProps {
  settings: AppSettings;
  onSaved: () => Promise<void>;
  onOpenSubscription: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onSaved,
  onOpenSubscription,
  onClose,
}) => {
  const [tradeName, setTradeName] = useState(settings.tradeName);
  const [newPin, setNewPin] = useState(settings.pinCode);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = newPin.replace(/\D/g, '').slice(0, 4);
    if (cleanPin.length !== 4) {
      setStatusMsg('يجب أن يكون الباسوورد 4 أرقام.');
      return;
    }
    const updated: AppSettings = {
      ...settings,
      tradeName: tradeName.trim() || settings.tradeName,
      pinCode: cleanPin,
      updatedAt: new Date().toISOString(),
    };
    await saveAppSettings(updated);
    await onSaved();
    setStatusMsg('تم حفظ الإعدادات ومزامنة الحساب بنجاح.');
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel flex max-h-[92dvh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-3xl text-[#E8F0EC] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h2 className="text-base font-extrabold text-[#E8F0EC]">الإعدادات</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-4">
          {statusMsg && (
            <div className="rounded-xl border border-[#6CC497]/40 bg-[#255C40]/25 p-2.5 text-xs font-bold text-[#B6C9BD]">
              {statusMsg}
            </div>
          )}

          {/* Edit Trade Name & PIN */}
          <form onSubmit={handleSaveSettings} className="space-y-3">
            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#9BB3A4] mb-1">
                <Store className="h-3.5 w-3.5 text-[#6CC497]" />
                <span>اسم التجارة / التاجر (يظهر على الفواتير)</span>
              </label>
              <input
                required
                type="text"
                value={tradeName}
                onChange={(e) => setTradeName(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-white/15 bg-[#0C1510] px-3 text-xs sm:text-sm font-bold text-[#E8F0EC] outline-none focus:border-[#6CC497]"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#9BB3A4] mb-1">
                <KeyRound className="h-3.5 w-3.5 text-[#6CC497]" />
                <span>تغيير الباسوورد (4 أرقام)</span>
              </label>
              <input
                required
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="w-full min-h-[40px] rounded-xl border border-white/15 bg-[#0C1510] px-3 font-num text-base font-extrabold tracking-widest text-center text-[#6CC497] outline-none focus:border-[#6CC497]"
              />
            </div>

            <button
              type="submit"
              className="emerald-key w-full min-h-[42px] rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5"
            >
              <Check className="h-4 w-4" />
              <span>حفظ الاسم والباسوورد</span>
            </button>
          </form>

          {/* Cloud Account Info */}
          <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5 space-y-1.5">
            <h3 className="text-xs sm:text-sm font-extrabold text-[#6CC497] flex items-center gap-1.5">
              <Cloud className="h-4 w-4" />
              <span>حفظ سحابي تلقائي لحسابك</span>
            </h3>
            <p className="text-[11px] text-[#9BB3A4] leading-relaxed">
              جميع بيانات منتجاتك وعملائك وفواتيرك محفوظة تلقائياً في حسابك السحابي مع دعم العمل دون إنترنت والمزامنة التلقائية فور الاتصال.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSubscription();
            }}
            className="white-key w-full min-h-[44px] rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2"
          >
            <Crown className="h-4 w-4 text-[#B45309]" />
            <span>الاشتراكات وتفعيل الحساب</span>
          </button>
        </div>
      </div>
    </div>
  );
};
