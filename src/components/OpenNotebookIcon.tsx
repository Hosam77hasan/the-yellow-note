import React from 'react';

interface OpenNotebookIconProps {
  className?: string;
}

/**
 * Clean, frameless open yellow notebook icon (كراسة صفرا مفتوحة بدون إطارات مزدوجة).
 */
export const OpenNotebookIcon: React.FC<OpenNotebookIconProps> = ({
  className = 'h-10 w-10',
}) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Yellow Open Book Cover Back */}
    <path
      d="M7 15C7 12.7909 8.79086 11 11 11H28C30.2 11 32 12.5 32 14.5C32 12.5 33.8 11 36 11H53C55.2091 11 57 12.7909 57 15V49C57 51.2091 55.2091 53 53 53H35.5C33.8 53 32.5 54 32 55C31.5 54 30.2 53 28.5 53H11C8.79086 53 7 51.2091 7 49V15Z"
      fill="#EAB308"
    />
    {/* Left & Right Open Yellow Pages */}
    <path
      d="M10.5 14.5C10.5 13.6716 11.1716 13 12 13H27.5C29.7 13 31.3 14.2 31.8 15.8V50.5C31 49.4 29.4 48.8 27.5 48.8H12C11.1716 48.8 10.5 48.1284 10.5 47.3V14.5Z"
      fill="#FEF08A"
    />
    <path
      d="M53.5 14.5C53.5 13.6716 52.8284 13 52 13H36.5C34.3 13 32.7 14.2 32.2 15.8V50.5C33 49.4 34.6 48.8 36.5 48.8H52C52.8284 48.8 53.5 48.1284 53.5 47.3V14.5Z"
      fill="#FDE047"
    />
    {/* Center Spine Shadow */}
    <line x1="32" y1="15.5" x2="32" y2="51.5" stroke="#A16207" strokeWidth="1.6" strokeLinecap="round" />
    {/* Delicate Notebook Lines (Left Page) */}
    <line x1="15" y1="21" x2="27.5" y2="21" stroke="#854D0E" strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" />
    <line x1="15" y1="27" x2="27.5" y2="27" stroke="#854D0E" strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" />
    <line x1="15" y1="33" x2="27.5" y2="33" stroke="#854D0E" strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" />
    <line x1="15" y1="39" x2="24" y2="39" stroke="#854D0E" strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" />
    {/* Delicate Notebook Lines (Right Page) */}
    <line x1="36.5" y1="21" x2="49" y2="21" stroke="#854D0E" strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" />
    <line x1="36.5" y1="27" x2="49" y2="27" stroke="#854D0E" strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" />
    <line x1="36.5" y1="33" x2="49" y2="33" stroke="#854D0E" strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" />
    <line x1="36.5" y1="39" x2="46" y2="39" stroke="#854D0E" strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" />
    {/* Chic Emerald Bookmark Ribbon */}
    <path d="M41 48.8V56L43.5 53.8L46 56V48.8H41Z" fill="#22C55E" />
  </svg>
);
