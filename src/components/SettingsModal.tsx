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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel flex max-h-[92vh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-3xl text-[#ECFDF5] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-emerald-400/20 px-5 py-4">
          <h2 className="text-lg font-extrabold text-[#4ADE80]">الإعدادات</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {statusMsg && (
            <div className="rounded-2xl border border-[#4ADE80]/50 bg-[#22C55E]/15 p-3 text-xs font-bold text-[#86EFAC]">
              {statusMsg}
            </div>
          )}

          {/* Edit Trade Name & PIN */}
          <form onSubmit={handleSaveSettings} className="space-y-3.5">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#A7F3D0] mb-1.5">
                <Store className="h-4 w-4 text-[#4ADE80]" />
                <span>اسم التجارة / التاجر (يظهر على الفواتير)</span>
              </label>
              <input
                required
                type="text"
                value={tradeName}
                onChange={(e) => setTradeName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 text-sm font-bold text-[#ECFDF5]"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#A7F3D0] mb-1.5">
                <KeyRound className="h-4 w-4 text-[#4ADE80]" />
                <span>تغيير الباسوورد (4 أرقام)</span>
              </label>
              <input
                required
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="w-full min-h-[44px] rounded-xl border border-emerald-400/30 bg-black/40 px-3 font-num text-base font-extrabold tracking-widest text-center text-[#4ADE80]"
              />
            </div>

            <button
              type="submit"
              className="emerald-key w-full min-h-[44px] rounded-2xl text-sm font-extrabold flex items-center justify-center gap-1.5"
            >
              <Check className="h-4 w-4" />
              <span>حفظ الاسم والباسوورد</span>
            </button>
          </form>

          {/* Cloud Account Info */}
          <div className="rounded-2xl border border-emerald-400/25 bg-black/35 p-4 space-y-2">
            <h3 className="text-sm font-extrabold text-[#4ADE80] flex items-center gap-2">
              <Cloud className="h-4 w-4" />
              <span>حفظ سحابي تلقائي لحسابك</span>
            </h3>
            <p className="text-xs text-[#D1FAE5]/85 leading-relaxed">
              جميع بيانات منتجاتك وعملائك وفواتيرك محفوظة تلقائياً في حسابك السحابي على Firebase مع دعم العمل دون إنترنت والمزامنة التلقائية فور الاتصال.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSubscription();
            }}
            className="w-full min-h-[48px] rounded-2xl bg-white text-[#050D09] border-2 border-black text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-md"
          >
            <Crown className="h-4 w-4" />
            <span>الاشتراكات وتفعيل الحساب</span>
          </button>
        </div>
      </div>
    </div>
  );
};
