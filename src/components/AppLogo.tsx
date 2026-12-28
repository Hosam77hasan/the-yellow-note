import React from 'react';

interface AppLogoProps {
  size?: 'sm' | 'md' | 'lg';
  tradeName?: string;
  tone?: 'dark' | 'light';
}

export const AppLogo: React.FC<AppLogoProps> = ({ size = 'md', tradeName, tone = 'dark' }) => {
  const iconClass =
    size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-16 w-16 rounded-2xl' : 'h-10 w-10 rounded-xl';
  const titleClass =
    size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-3xl' : 'text-xl sm:text-2xl';
  const isLight = tone === 'light';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <img
        src="./cd-emblem-192.png"
        alt="Cash Dash"
        referrerPolicy="no-referrer"
        className={`${iconClass} object-cover shrink-0 shadow-md ${
          isLight ? 'border border-white/25' : 'border border-[#111827]/12'
        }`}
      />
      <span className="flex flex-col text-right leading-none">
        <span
          dir="ltr"
          className={`${titleClass} font-editorial-display tracking-wide ${
            isLight
              ? 'text-white cd-floating-text-shadow'
              : 'text-[#111827] cd-text-shadow'
          }`}
        >
          Cash Dash
        </span>
        {tradeName && (
          <span
            className={`text-[10px] font-bold truncate max-w-[140px] sm:max-w-[180px] mt-0.5 ${
              isLight ? 'text-white/80 cd-floating-text-shadow' : 'text-[#6b7280]'
            }`}
          >
            {tradeName}
          </span>
        )}
      </span>
    </span>
  );
};
