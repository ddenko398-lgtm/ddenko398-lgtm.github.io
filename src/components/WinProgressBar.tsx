import React from 'react';

interface WinProgressBarProps {
  percent: number;
  widthClass?: string;
  showPercent?: boolean;
}

export function WinProgressBar({
  percent,
  widthClass = 'w-[280px]',
  showPercent = true,
}: WinProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const totalBlocks = 24;
  const filledBlocks = Math.round((clamped / 100) * totalBlocks);

  return (
    <div className="flex items-center gap-3">
      <div
        className={`${widthClass} h-[20px] bg-white p-[2px] flex items-center gap-[2px]`}
        style={{
          borderTop: '1px solid #6b6b6b',
          borderLeft: '1px solid #6b6b6b',
          borderRight: '1px solid #dfdfdf',
          borderBottom: '1px solid #dfdfdf',
          boxShadow: 'inset 1px 1px 0 #999999',
        }}
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        {Array.from({ length: totalBlocks }).map((_, idx) => (
          <div
            key={idx}
            className="h-full flex-1"
            style={{
              backgroundColor: idx < filledBlocks ? '#0a246a' : 'transparent',
            }}
          />
        ))}
      </div>
      {showPercent && (
        <span className="font-retro-mono text-[12px] text-[#111111] tabular-nums min-w-[36px]">
          {clamped}%
        </span>
      )}
    </div>
  );
}
