import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="bg-[#22C55E] text-[#050D09] px-4 py-1.5 text-xs font-extrabold flex items-center justify-center gap-2">
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>تعمل بدون إنترنت — سيتم المزامنة السحابية تلقائياً فور الاتصال</span>
    </div>
  );
};
