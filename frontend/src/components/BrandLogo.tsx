import React from 'react';

export const BrandLogo: React.FC<{ size?: number; className?: string }> = ({
  size = 40,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <defs>
      <linearGradient id="cxGrad" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#6366F1" />
        <stop offset="55%" stopColor="#4F46E5" />
        <stop offset="100%" stopColor="#06B6D4" />
      </linearGradient>
    </defs>
    <rect x="4" y="4" width="56" height="56" rx="18" fill="url(#cxGrad)" />
    <path
      d="M20 23C20 19.6863 22.6863 17 26 17H38C41.3137 17 44 19.6863 44 23V33C44 36.3137 41.3137 39 38 39H30L22 46V39H26C22.6863 39 20 36.3137 20 33V23Z"
      fill="white"
      fillOpacity="0.96"
    />
    <path
      d="M27.5 24.5L36.5 33.5M36.5 24.5L27.5 33.5"
      stroke="#4F46E5"
      strokeWidth="3.2"
      strokeLinecap="round"
    />
  </svg>
);
