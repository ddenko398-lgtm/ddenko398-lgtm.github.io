import React, { useEffect, useRef, useState } from 'react';
import { BaldCatApp } from '../types';
import { getCustomArchiveFile } from '../utils/storage';
import { playWin98Sfx } from '../utils/win98Sfx';
import { DownloadGlobeIcon, EarthGlobeIcon, FolderIcon } from './RetroIcons';
import { WinProgressBar } from './WinProgressBar';

interface FileDownloadDialogProps {
  app: BaldCatApp;
  onComplete: (app: BaldCatApp, blob: Blob) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}

function FlyingPageIcon({ step }: { step: number }) {
  // Classic Win98/IE flying sheet position along an arc between globe and folder
  const offsets = [
    { x: 18, y: 10 },
    { x: 46, y: 4 },
    { x: 76, y: 2 },
    { x: 106, y: 5 },
    { x: 134, y: 11 },
  ];
  const pos = offsets[step % offsets.length];

  return (
    <svg
      width="170"
      height="36"
      viewBox="0 0 170 36"
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="block"
    >
      {/* Subtle dotted transfer track */}
      <line
        x1="10"
        y1="22"
        x2="160"
        y2="22"
        stroke="#808080"
        strokeWidth="1"
        strokeDasharray="2 3"
      />
      {/* Flying pixel document */}
      <g transform={`translate(${pos.x}, ${pos.y})`}>
        <rect x="0" y="0" width="14" height="17" fill="#ffffff" stroke="#111111" strokeWidth="1" />
        <polygon points="10,0 14,4 10,4" fill="#c0c0c0" stroke="#111111" strokeWidth="0.75" />
        <rect x="2" y="6" width="9" height="1" fill="#0a246a" />
        <rect x="2" y="9" width="8" height="1" fill="#555555" />
        <rect x="2" y="12" width="6" height="1" fill="#555555" />
      </g>
    </svg>
  );
}

export function FileDownloadDialog({
  app,
  onComplete,
  onCancel,
  onError,
}: FileDownloadDialogProps) {
  const [percent, setPercent] = useState(0);
  const [bytesReceived, setBytesReceived] = useState(0);
  const [totalBytes, setTotalBytes] = useState(Math.round(app.sizeMB * 1024 * 1024));
  const [rateKBps, setRateKBps] = useState<number>(0);
  const [animStep, setAnimStep] = useState(0);
  const [phaseText, setPhaseText] = useState(`Downloading ${app.zipName}...`);
  const [errorText, setErrorText] = useState('');

  const callbacksRef = useRef({ onComplete, onCancel, onError });
  callbacksRef.current = { onComplete, onCancel, onError };

  const sourceHost =
    typeof window !== 'undefined' && window.location.hostname
      ? window.location.hostname
      : 'ddenko398-lgtm.github.io';

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    playWin98Sfx('popup');

    const animTimer = window.setInterval(() => {
      setAnimStep((prev) => prev + 1);
    }, 150);

    async function runDownload() {
      const startTime = performance.now();
      const expectedBytes = Math.max(1024, Math.round(app.sizeMB * 1024 * 1024));

      try {
        let finalBlob: Blob | null = null;
        const localBlob = await getCustomArchiveFile(app.id);

        if (localBlob) {
          finalBlob = localBlob;
          setTotalBytes(localBlob.size);
        } else if (app.downloadUrl) {
          const res = await fetch(app.downloadUrl, { signal: controller.signal });
          if (!res.ok) {
            throw new Error('Download failed. Try again.');
          }

          const contentLengthHeader = res.headers.get('content-length');
          const parsedTotal = contentLengthHeader ? Number(contentLengthHeader) : 0;
          const targetTotal = parsedTotal > 0 ? parsedTotal : expectedBytes;
          setTotalBytes(targetTotal);

          if (res.body) {
            const reader = res.body.getReader();
            const chunks: BlobPart[] = [];
            let received = 0;

            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (cancelled) return;
              if (value) {
                chunks.push(value);
                received += value.byteLength;
                setBytesReceived(received);
                const elapsedSec = Math.max(0.08, (performance.now() - startTime) / 1000);
                setRateKBps(Math.round(received / 1024 / elapsedSec));
                const rawPct = Math.min(96, Math.round((received / Math.max(targetTotal, received)) * 100));
                setPercent((prev) => Math.max(prev, rawPct));
              }
            }

            finalBlob = new Blob(chunks, {
              type: res.headers.get('content-type') || 'application/octet-stream',
            });
            setTotalBytes(finalBlob.size);
          } else {
            finalBlob = await res.blob();
            setTotalBytes(finalBlob.size);
          }
        } else {
          throw new Error('Download failed. Try again.');
        }

        if (cancelled || !finalBlob) return;

        // Ensure small files still show the classic Win98 transfer bar smoothly (~950ms)
        const minVisualMs = 950;
        const elapsed = performance.now() - startTime;
        if (elapsed < minVisualMs) {
          const remaining = minVisualMs - elapsed;
          const steps = 10;
          const stepDelay = Math.max(30, Math.floor(remaining / steps));
          for (let i = 1; i <= steps; i++) {
            if (cancelled) return;
            await new Promise((resolve) => window.setTimeout(resolve, stepDelay));
            const pct = Math.min(99, Math.round((i / steps) * 98));
            setPercent((prev) => Math.max(prev, pct));
            setBytesReceived(Math.round((finalBlob.size * pct) / 100));
            const secs = Math.max(0.1, (performance.now() - startTime) / 1000);
            setRateKBps(Math.max(12, Math.round(((finalBlob.size * pct) / 100) / 1024 / secs)));
          }
        }

        if (cancelled) return;
        setBytesReceived(finalBlob.size);
        setPercent(100);
        setPhaseText('Download complete.');

        window.setTimeout(() => {
          if (cancelled || !finalBlob) return;
          callbacksRef.current.onComplete(app, finalBlob);
        }, 220);
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        const msg = err instanceof Error && err.message ? err.message : 'Download failed. Try again.';
        playWin98Sfx('error');
        setErrorText(msg);
        callbacksRef.current.onError(msg);
      }
    }

    runDownload();

    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(animTimer);
    };
  }, [app]);

  const downloadedMB = (bytesReceived / (1024 * 1024)).toFixed(2);
  const totalMB = (Math.max(totalBytes, bytesReceived) / (1024 * 1024)).toFixed(2);
  const timeLeftLabel =
    percent >= 100
      ? '0 sec'
      : rateKBps > 0 && totalBytes > bytesReceived
        ? `${Math.max(1, Math.ceil((totalBytes - bytesReceived) / 1024 / rateKBps))} sec (${downloadedMB} MB of ${totalMB} MB copied)`
        : `${downloadedMB} MB of ${totalMB} MB copied`;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="File Download"
    >
      <div className="win-window w-full max-w-[400px]">
        <div className="win-titlebar">
          <span className="flex items-center gap-1.5">
            <DownloadGlobeIcon size={14} />
            <span>File Download</span>
          </span>
          <button
            type="button"
            onClick={() => {
              playWin98Sfx('click');
              onCancel();
            }}
            className="w-[16px] h-[15px] bg-[#d4d0c8] text-[#111] text-[10px] font-bold leading-none flex items-center justify-center border-t border-l border-white border-r border-b border-r-[#404040] border-b-[#404040] cursor-pointer"
            aria-label="Cancel download"
          >
            ×
          </button>
        </div>

        <div className="p-3.5 space-y-3 bg-[#d4d0c8] text-[#111111]">
          {errorText ? (
            <>
              <div className="text-[12px] text-[#990000] font-bold">{errorText}</div>
              <div className="flex justify-end">
                <button type="button" onClick={onCancel} className="win-btn font-bold">
                  Close
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Classic server-to-folder flying document graphic */}
              <div className="flex items-center justify-between px-2 pt-0.5">
                <EarthGlobeIcon size={28} />
                <FlyingPageIcon step={animStep} />
                <FolderIcon size={28} />
              </div>

              <div className="text-[12px] leading-snug">
                <div className="font-bold truncate">{phaseText}</div>
                <div className="text-[#333333] truncate">From: {sourceHost}</div>
              </div>

              <WinProgressBar percent={percent} widthClass="w-full" />

              <div className="space-y-1 text-[11px] font-retro-ui tabular-nums text-[#222222]">
                <div className="flex justify-between gap-3">
                  <span className="text-[#444444] shrink-0">Estimated time left:</span>
                  <span className="truncate text-right">{timeLeftLabel}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#444444] shrink-0">Save to:</span>
                  <span className="truncate text-right font-retro-mono">{app.zipName}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#444444] shrink-0">Transfer rate:</span>
                  <span className="text-right">
                    {rateKBps > 0 ? `${rateKBps.toLocaleString()} KB/Sec` : 'Calculating...'}
                  </span>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button type="button" onClick={onCancel} className="win-btn">
                  Cancel
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
