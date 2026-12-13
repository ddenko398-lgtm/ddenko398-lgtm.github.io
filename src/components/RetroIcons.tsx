import React from 'react';

const pixelStyle: React.CSSProperties = {
  imageRendering: 'pixelated',
};

export function ComputerIcon({ size = 30 }: { size?: number }) {
  return (
    <img
      src="/assets/aistudio/image_ad590927.png"
      alt=""
      width={size}
      height={size}
      style={pixelStyle}
      className="shrink-0 block select-none"
      aria-hidden="true"
    />
  );
}

export function FolderIcon({ size = 16 }: { size?: number }) {
  return (
    <img
      src="/assets/aistudio/image_ab30f7da.png"
      alt=""
      width={size}
      height={size}
      style={pixelStyle}
      className="shrink-0 block select-none"
      aria-hidden="true"
    />
  );
}

export function DownloadGlobeIcon({ size = 16 }: { size?: number }) {
  return (
    <img
      src="/assets/aistudio/image_906d5263.png"
      alt=""
      width={size}
      height={size}
      style={pixelStyle}
      className="shrink-0 block select-none"
      aria-hidden="true"
    />
  );
}

export function EarthGlobeIcon({ size = 16 }: { size?: number }) {
  return (
    <img
      src="/assets/aistudio/image_45111a6a.png"
      alt=""
      width={size}
      height={size}
      style={pixelStyle}
      className="shrink-0 block select-none"
      aria-hidden="true"
    />
  );
}

export function LockIcon({ size = 16 }: { size?: number }) {
  return (
    <img
      src="/assets/aistudio/image_4d8eecf2.png"
      alt=""
      width={size}
      height={size}
      style={pixelStyle}
      className="shrink-0 block select-none"
      aria-hidden="true"
    />
  );
}

export function CommentsIcon({ size = 18 }: { size?: number }) {
  return (
    <img
      src="/assets/aistudio/image_6d37f176.png"
      alt=""
      width={size}
      height={size}
      style={pixelStyle}
      className="shrink-0 block select-none"
      aria-hidden="true"
    />
  );
}

export function HourglassWindowIcon({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="8" y="3" width="21" height="17" fill="#ffffff" stroke="#111111" strokeWidth="1.5" />
      <rect x="9" y="4" width="19" height="4" fill="#0a246a" />
      <rect x="24" y="5" width="3" height="2" fill="#d4d0c8" />
      <rect x="11" y="10" width="15" height="2" fill="#999999" />
      <rect x="11" y="14" width="11" height="2" fill="#cccccc" />
      <rect x="4" y="10" width="11" height="2" fill="#555555" stroke="#111" strokeWidth="1" />
      <rect x="4" y="26" width="11" height="2" fill="#555555" stroke="#111" strokeWidth="1" />
      <polygon points="5,12 14,12 10,19 14,26 5,26 9,19" fill="#f5e6ab" stroke="#111" strokeWidth="1" />
      <polygon points="7,14 12,14 9.5,18" fill="#d97706" />
      <polygon points="7,25 12,25 9.5,21" fill="#d97706" />
    </svg>
  );
}

export function SpeakerIcon({ muted = false, size = 14 }: { muted?: boolean; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="2" y="6" width="3" height="4" fill="#555555" stroke="#111111" strokeWidth="1" />
      <polygon points="5,6 9,2 9,14 5,10" fill="#c0c0c0" stroke="#111111" strokeWidth="1" />
      {muted ? (
        <>
          <line x1="11" y1="5" x2="15" y2="11" stroke="#990000" strokeWidth="1.5" />
          <line x1="15" y1="5" x2="11" y2="11" stroke="#990000" strokeWidth="1.5" />
        </>
      ) : (
        <>
          <path d="M11 6C12 7 12 9 11 10" stroke="#0a246a" strokeWidth="1.2" />
          <path d="M13 4C15 6 15 10 13 12" stroke="#0a246a" strokeWidth="1.2" />
        </>
      )}
    </svg>
  );
}
