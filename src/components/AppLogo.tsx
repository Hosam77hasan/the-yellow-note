import React from 'react';

interface AppLogoProps {
  size?: 'sm' | 'md' | 'lg';
  tradeName?: string;
}

export const AppLogo: React.FC<AppLogoProps> = ({ size = 'md', tradeName }) => {
  const iconClass =
    size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-16 w-16 rounded-2xl' : 'h-10 w-10 rounded-xl';
  const titleClass =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-3xl' : 'text-lg sm:text-xl';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <img
        src="./cash-dash-icon.png"
        alt="Cash Dash"
        referrerPolicy="no-referrer"
        className={`${iconClass} object-cover shrink-0 border border-[#4ADE80]/30 shadow-[0_4px_12px_rgba(34,197,94,0.28)]`}
      />
      <span className="flex flex-col text-right leading-none">
        <span dir="ltr" className={`${titleClass} font-extrabold tracking-tight text-[#4ADE80]`}>
          Cash Dash
        </span>
        {tradeName && (
          <span className="text-[10px] font-bold text-[#A7F3D0]/80 truncate max-w-[140px] sm:max-w-[180px] mt-1">
            {tradeName}
          </span>
        )}
      </span>
    </span>
  );
};
