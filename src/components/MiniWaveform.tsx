import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { audioVisualStore } from '../utils/audioBus';

interface MiniWaveformProps {
  trackId: number;
  initialPeaks?: number[];
  isSelected?: boolean;
  height?: number;
  onSeekClick?: (ratio: number) => void;
}

const BAR_COUNT = 48;
const VIEW_W = 240;

function generatePlaceholderPeaks(seed: number): number[] {
  let h = (seed * 2654435761) >>> 0;
  const out = new Array<number>(BAR_COUNT);
  for (let i = 0; i < BAR_COUNT; i++) {
    h ^= (i + 1) * 16777619;
    h = Math.imul(h, 2246822519) >>> 0;
    const env = Math.sin((Math.PI * (i + 1)) / (BAR_COUNT + 1));
    out[i] = Math.max(6, Math.round(((h % 65) + 12) * (0.3 + 0.7 * env)));
  }
  return out;
}

/**
 * 60fps Direct-DOM SVG Symmetrical Waveform.
 * Subscribes directly to audioVisualStore and mutates clipRect/playheadLine via DOM refs,
 * causing ZERO React re-renders during hover preview playback!
 */
export const MiniWaveform: React.FC<MiniWaveformProps> = React.memo(
  ({ trackId, initialPeaks, isSelected = false, height = 50, onSeekClick }) => {
    const clipId = useId();
    const [peaks, setPeaks] = useState<number[] | undefined>(
      () =>
        audioVisualStore.getPeaks(trackId) ??
        (initialPeaks && initialPeaks.length > 0 ? initialPeaks : undefined)
    );

    const clipRectRef = useRef<SVGRectElement | null>(null);
    const playheadRef = useRef<SVGLineElement | null>(null);
    const overlayGroupRef = useRef<SVGGElement | null>(null);

    useEffect(() => {
      const existing = audioVisualStore.getPeaks(trackId);
      if (existing && existing.length > 0) {
        setPeaks(existing);
      } else if (initialPeaks && initialPeaks.length > 0) {
        setPeaks(initialPeaks);
      } else {
        setPeaks(undefined);
      }
      return audioVisualStore.subscribePeaks(trackId, (newPeaks) => {
        setPeaks(newPeaks);
      });
    }, [trackId, initialPeaks]);

    // Direct 60fps DOM progress mutation — zero React re-renders!
    useEffect(() => {
      const applyDom = (progress: number, playing: boolean) => {
        const clamped = Math.max(0, Math.min(1, progress));
        const x = clamped * VIEW_W;
        const visible = clamped > 0.001 || playing;

        if (overlayGroupRef.current) {
          overlayGroupRef.current.style.display = visible ? '' : 'none';
        }
        if (clipRectRef.current) {
          clipRectRef.current.setAttribute('width', x.toFixed(2));
        }
        if (playheadRef.current) {
          const xStr = x.toFixed(2);
          playheadRef.current.setAttribute('x1', xStr);
          playheadRef.current.setAttribute('x2', xStr);
        }
      };

      const init = audioVisualStore.getTrackState(trackId);
      applyDom(init.progress, init.playing);

      return audioVisualStore.subscribeProgress(trackId, applyDom);
    }, [trackId]);

    const barsPath = useMemo(() => {
      const src = peaks && peaks.length >= 8 ? peaks : generatePlaceholderPeaks(trackId);
      const midY = height / 2;
      const maxHalf = (height - 10) / 2;
      const step = (VIEW_W - 12) / BAR_COUNT;

      let d = '';
      for (let i = 0; i < BAR_COUNT; i++) {
        const idx = Math.min(src.length - 1, Math.floor((i / BAR_COUNT) * src.length));
        const val = src[idx] ?? 6;
        const half = Math.max(1.4, (val / 100) * maxHalf);
        const x = (6 + i * step + step * 0.25).toFixed(1);
        const y1 = (midY - half).toFixed(1);
        const y2 = (midY + half).toFixed(1);
        d += `M${x},${y1}L${x},${y2}`;
      }
      return d;
    }, [peaks, trackId, height]);

    const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
      if (!onSeekClick) return;
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      onSeekClick(ratio);
    };

    return (
      <svg
        viewBox={`0 0 ${VIEW_W} ${height}`}
        preserveAspectRatio="none"
        onClick={handleClick}
        style={{ height: `${height}px` }}
        className="w-full block cursor-pointer"
      >
        <defs>
          <clipPath id={clipId}>
            <rect ref={clipRectRef} x={0} y={0} width={0} height={height} />
          </clipPath>
        </defs>

        {/* Center horizontal axis */}
        <line
          x1={4}
          y1={height / 2}
          x2={VIEW_W - 4}
          y2={height / 2}
          stroke="var(--sf-wave-axis)"
          strokeWidth={1}
        />

        {/* Idle waveform bars */}
        <path
          d={barsPath}
          stroke={isSelected ? 'var(--sf-wave-idle-selected)' : 'var(--sf-wave-idle)'}
          strokeWidth={2}
          strokeLinecap="round"
          fill="none"
        />

        {/* 60fps direct-DOM played waveform + playhead */}
        <g ref={overlayGroupRef} style={{ display: 'none' }}>
          <path
            d={barsPath}
            clipPath={`url(#${clipId})`}
            stroke="var(--sf-wave-progress)"
            strokeWidth={2}
            strokeLinecap="round"
            fill="none"
          />
          <line
            ref={playheadRef}
            x1={0}
            y1={3}
            x2={0}
            y2={height - 3}
            stroke="var(--sf-wave-cursor)"
            strokeWidth={1.6}
          />
        </g>
      </svg>
    );
  }
);

MiniWaveform.displayName = 'MiniWaveform';
