import React from 'react';
import { OpenNotebookIcon } from './OpenNotebookIcon';

interface AppLogoProps {
  size?: 'sm' | 'md' | 'lg';
  tradeName?: string;
}

export const AppLogo: React.FC<AppLogoProps> = ({ size = 'md', tradeName }) => {
  const iconClass =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-16 w-16' : 'h-10 w-10';
  const titleClass =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-3xl' : 'text-lg sm:text-xl';

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 select-none">
      <OpenNotebookIcon className={`${iconClass} shrink-0 drop-shadow-[0_4px_12px_rgba(250,204,21,0.35)]`} />
      <span className="flex flex-col text-right leading-none">
        <span className={`${titleClass} font-signature font-bold tracking-normal text-[#FACC15]`}>
          الكراسة الصفرا
        </span>
        {tradeName && (
          <span className="text-[10px] font-bold text-[#86EFAC]/80 truncate max-w-[160px] mt-1">
            {tradeName}
          </span>
        )}
      </span>
    </span>
  );
};
