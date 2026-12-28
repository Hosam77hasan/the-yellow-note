import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="bg-[#1faa53] text-white border-b border-[#111827]/10 px-4 py-1 text-[11px] font-bold flex items-center justify-center gap-2">
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>تعمل بدون إنترنت — سيتم المزامنة السحابية تلقائياً فور الاتصال</span>
    </div>
  );
};
