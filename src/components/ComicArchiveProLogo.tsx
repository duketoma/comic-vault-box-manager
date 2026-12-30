import React from 'react';

interface LogoProps {
  className?: string;
  size?: number;
}

export const ComicArchiveProLogo: React.FC<LogoProps> = ({ className = 'w-9 h-9', size = 36 }) => {
  return (
    <img
      src="/icon.png"
      width={size}
      height={size}
      alt="Comic Archive Pro Logo"
      className={`${className} object-contain select-none`}
      draggable={false}
    />
  );
};
