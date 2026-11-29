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
    <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 select-none">
      <img
        src="./cash-dash-icon.png"
        alt="Cash Dash"
        referrerPolicy="no-referrer"
        className={`${iconClass} object-cover shrink-0 border border-white/15 shadow-sm`}
      />
      <span className="flex flex-col text-right leading-none">
        <span dir="ltr" className={`${titleClass} font-extrabold tracking-tight text-[#E8F0EC]`}>
          Cash Dash
        </span>
        {tradeName && (
          <span className="text-[10px] font-semibold text-[#8EA698] truncate max-w-[140px] sm:max-w-[180px] mt-0.5">
            {tradeName}
          </span>
        )}
      </span>
    </span>
  );
};
