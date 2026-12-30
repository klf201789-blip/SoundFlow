import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import WaveSurfer from 'wavesurfer.js';
import RegionsPlugin, { Region } from 'wavesurfer.js/dist/plugins/regions.esm.js';
import TimelinePlugin from 'wavesurfer.js/dist/plugins/timeline.esm.js';
import {
  ChevronDown,
  ChevronUp,
  GripHorizontal,
  Pause,
  Play,
  Repeat,
  Save,
  Scissors,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ThemeMode, TrackRecord, TrimRequest } from '../types/soundflow';
import { formatTime } from '../utils/format';
import { DEFAULT_THEME } from '../utils/theme';

export interface WaveformDockHandle {
  togglePlay: () => void;
  pause: () => void;
  seekAndPlay: (ratio: number) => void;
  setInPoint: () => void;
  setOutPoint: () => void;
  clearRegion: () => void;
}

interface WaveformDockProps {
  track: TrackRecord | null;
  auditionTrack: TrackRecord | null;
  showInspector?: boolean;
  theme?: ThemeMode;
  autoPlaySignal: number;
  initialSeekRatio?: number;
  volume: number;
  muted: boolean;
  onVolumeChange: (v: number) => void;
  onToggleMute: () => void;
  defaultExportFormat: 'wav' | 'mp3';
  ffmpegAvailable: boolean;
  onBeforePlay: () => void;
  onPlayStateChange: (playing: boolean) => void;
  onProgressChange: (ratio: number) => void;
  onClipSaved: (track: TrackRecord) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const FADE_OPTIONS = [0, 0.1, 0.3, 0.5, 1.0];

function getWavePalette(theme: ThemeMode) {
  switch (theme) {
    case 'glass-dark':
      return {
        waveColor: 'rgba(148, 163, 184, 0.45)',
        progressColor: '#10b981',
        cursorColor: '#34d399',
        regionColor: 'rgba(16, 185, 129, 0.17)',
      };
    case 'glass-light':
      return {
        waveColor: '#9ca3af',
        progressColor: '#2563eb',
        cursorColor: '#ea580c',
        regionColor: 'rgba(37, 99, 235, 0.14)',
      };
    case 'dark':
      return {
        waveColor: '#475569',
        progressColor: '#3b82f6',
        cursorColor: '#e11d48',
        regionColor: 'rgba(59, 130, 246, 0.16)',
      };
    case 'light':
    default:
      return {
        waveColor: '#cbd5e1',
        progressColor: '#2563eb',
        cursorColor: '#e11d48',
        regionColor: 'rgba(37, 99, 235, 0.14)',
      };
  }
}

export const WaveformDock = React.forwardRef<WaveformDockHandle, WaveformDockProps>(
  (
    {
      track,
      auditionTrack,
      showInspector = true,
      theme = DEFAULT_THEME,
      autoPlaySignal,
      initialSeekRatio,
      volume,
      muted,
      onVolumeChange,
      onToggleMute,
      defaultExportFormat,
      ffmpegAvailable,
      onBeforePlay,
      onPlayStateChange,
      onProgressChange,
      onClipSaved,
      onNotify,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const timelineRef = useRef<HTMLDivElement | null>(null);
    const wsRef = useRef<WaveSurfer | null>(null);
    const regionsRef = useRef<RegionsPlugin | null>(null);
    const activeRegionRef = useRef<Region | null>(null);

    // Dynamic Island collapsed vs expanded state! Auto-expands whenever user selects a track.
    const [collapsed, setCollapsed] = useState(true);

    const [isReady, setIsReady] = useState(false);
    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [zoom, setZoom] = useState(0);
    const [loopRegion, setLoopRegion] = useState(true);

    const [regionRange, setRegionRange] = useState<{ start: number; end: number } | null>(null);
    const [fadeIn, setFadeIn] = useState(0);
    const [fadeOut, setFadeOut] = useState(0);
    const [exportFormat, setExportFormat] = useState<'wav' | 'mp3'>(defaultExportFormat);
    const [savingClip, setSavingClip] = useState(false);

    const loopRegionRef = useRef(loopRegion);
    loopRegionRef.current = loopRegion;
    const seekRatioRef = useRef(initialSeekRatio);
    seekRatioRef.current = initialSeekRatio;

    useEffect(() => {
      setExportFormat(defaultExportFormat);
    }, [defaultExportFormat]);

    // Auto-expand Dynamic Island into full Waveform Studio whenever user selects a new track
    useEffect(() => {
      if (track) {
        setCollapsed(false);
      } else {
        setCollapsed(true);
      }
    }, [track?.id, track]);

    const syncRegionState = useCallback((region: Region | null) => {
      activeRegionRef.current = region;
      if (region) {
        setRegionRange({ start: region.start, end: region.end });
      } else {
        setRegionRange(null);
      }
    }, []);

    const ensureSingleRegion = useCallback(
      (start: number, end: number) => {
        const regions = regionsRef.current;
        if (!regions) return;
        const safeStart = Math.max(0, Math.min(start, end));
        const safeEnd = Math.max(safeStart + 0.05, end);

        regions.clearRegions();
        const region = regions.addRegion({
          start: safeStart,
          end: safeEnd,
          color: getWavePalette(theme).regionColor,
          drag: true,
          resize: true,
        });
        syncRegionState(region);
      },
      [syncRegionState, theme]
    );

    useEffect(() => {
      if (!containerRef.current || !timelineRef.current) return;

      if (wsRef.current) {
        wsRef.current.destroy();
        wsRef.current = null;
      }

      activeRegionRef.current = null;
      setRegionRange(null);
      setIsReady(false);
      setIsPlaying(false);
      onPlayStateChange(false);
      onProgressChange(0);
      setCurrentTime(0);
      setDuration(track?.duration ?? 0);
      setZoom(0);

      if (!track) return;

      const regions = RegionsPlugin.create();
      regionsRef.current = regions;

      const timeline = TimelinePlugin.create({
        container: timelineRef.current,
        height: 15,
        style: {
          fontSize: '10px',
          color: '#94a3b8',
        },
      });

      const pal = getWavePalette(theme);
      const ws = WaveSurfer.create({
        container: containerRef.current,
        height: 72,
        waveColor: pal.waveColor,
        progressColor: pal.progressColor,
        cursorColor: pal.cursorColor,
        cursorWidth: 2,
        barWidth: 2,
        barGap: 1.5,
        barRadius: 2,
        normalize: true,
        autoScroll: true,
        autoCenter: true,
        plugins: [regions, timeline],
      });

      wsRef.current = ws;
      ws.setVolume(muted ? 0 : volume);

      regions.enableDragSelection({
        color: pal.regionColor,
      });

      regions.on('region-created', (region) => {
        for (const existing of regions.getRegions()) {
          if (existing.id !== region.id) {
            existing.remove();
          }
        }
        syncRegionState(region);
      });

      regions.on('region-updated', (region) => {
        syncRegionState(region);
      });

      regions.on('region-out', (region) => {
        if (
          activeRegionRef.current &&
          activeRegionRef.current.id === region.id &&
          loopRegionRef.current
        ) {
          region.play();
        }
      });

      ws.on('ready', () => {
        setIsReady(true);
        const dur = ws.getDuration();
        setDuration(dur);
        if (seekRatioRef.current !== undefined && dur > 0) {
          ws.seekTo(Math.max(0, Math.min(1, seekRatioRef.current)));
        }
        if (autoPlaySignal > 0) {
          onBeforePlay();
          ws.play().catch(() => {});
        }
      });

      ws.on('timeupdate', (t) => {
        setCurrentTime(t);
        const dur = ws.getDuration();
        if (dur > 0) onProgressChange(t / dur);
      });

      ws.on('play', () => {
        onBeforePlay();
        setIsPlaying(true);
        onPlayStateChange(true);
      });

      ws.on('pause', () => {
        setIsPlaying(false);
        onPlayStateChange(false);
      });

      ws.on('finish', () => {
        setIsPlaying(false);
        onPlayStateChange(false);
        onProgressChange(0);
      });

      ws.on('error', (err) => {
        onNotify(`音频加载失败: ${String(err)}`, 'error');
      });

      ws.load(window.soundflow.getMediaUrl(track.filePath));

      return () => {
        ws.destroy();
        wsRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [track?.id]);

    const prevAutoPlayRef = useRef(autoPlaySignal);
    useEffect(() => {
      if (autoPlaySignal !== prevAutoPlayRef.current) {
        prevAutoPlayRef.current = autoPlaySignal;
        if (wsRef.current && isReady) {
          if (initialSeekRatio !== undefined) {
            onBeforePlay();
            wsRef.current.seekTo(Math.max(0, Math.min(1, initialSeekRatio)));
            wsRef.current.play().catch(() => {});
          } else {
            if (!wsRef.current.isPlaying()) onBeforePlay();
            wsRef.current.playPause();
          }
        }
      }
    }, [autoPlaySignal, initialSeekRatio, isReady, onBeforePlay]);

    useEffect(() => {
      if (wsRef.current) {
        const pal = getWavePalette(theme);
        wsRef.current.setOptions({
          waveColor: pal.waveColor,
          progressColor: pal.progressColor,
          cursorColor: pal.cursorColor,
        });
      }
    }, [theme]);

    useEffect(() => {
      if (wsRef.current) {
        wsRef.current.setVolume(muted ? 0 : volume);
      }
    }, [volume, muted]);

    useEffect(() => {
      if (wsRef.current && isReady) {
        wsRef.current.zoom(zoom);
      }
    }, [zoom, isReady]);

    const handleTogglePlay = useCallback(() => {
      const ws = wsRef.current;
      if (!ws || !isReady) return;
      if (ws.isPlaying()) {
        ws.pause();
      } else {
        onBeforePlay();
        if (activeRegionRef.current) {
          const t = ws.getCurrentTime();
          const r = activeRegionRef.current;
          if (t < r.start || t >= r.end - 0.02) {
            r.play();
          } else {
            ws.play();
          }
        } else {
          ws.play();
        }
      }
    }, [isReady, onBeforePlay]);

    const handlePause = useCallback(() => {
      if (wsRef.current && wsRef.current.isPlaying()) {
        wsRef.current.pause();
      }
    }, []);

    const handleSeekAndPlay = useCallback(
      (ratio: number) => {
        const ws = wsRef.current;
        if (!ws || !isReady) return;
        onBeforePlay();
        ws.seekTo(Math.max(0, Math.min(1, ratio)));
        ws.play().catch(() => {});
      },
      [isReady, onBeforePlay]
    );

    const handleSetInPoint = useCallback(() => {
      const ws = wsRef.current;
      if (!ws || !isReady) return;
      const now = ws.getCurrentTime();
      const total = ws.getDuration();
      const curEnd =
        activeRegionRef.current?.end ?? Math.min(total, now + Math.max(1, total * 0.25));
      ensureSingleRegion(now, curEnd > now + 0.05 ? curEnd : total);
    }, [isReady, ensureSingleRegion]);

    const handleSetOutPoint = useCallback(() => {
      const ws = wsRef.current;
      if (!ws || !isReady) return;
      const now = ws.getCurrentTime();
      const curStart = activeRegionRef.current?.start ?? Math.max(0, now - 2);
      ensureSingleRegion(curStart < now - 0.05 ? curStart : 0, now);
    }, [isReady, ensureSingleRegion]);

    const handleClearRegion = useCallback(() => {
      regionsRef.current?.clearRegions();
      syncRegionState(null);
    }, [syncRegionState]);

    useImperativeHandle(
      ref,
      () => ({
        togglePlay: handleTogglePlay,
        pause: handlePause,
        seekAndPlay: handleSeekAndPlay,
        setInPoint: handleSetInPoint,
        setOutPoint: handleSetOutPoint,
        clearRegion: handleClearRegion,
      }),
      [
        handleTogglePlay,
        handlePause,
        handleSeekAndPlay,
        handleSetInPoint,
        handleSetOutPoint,
        handleClearRegion,
      ]
    );

    const buildTrimRequest = (saveToLibrary: boolean): TrimRequest | null => {
      if (!track || !regionRange) return null;
      return {
        trackId: track.id,
        filePath: track.filePath,
        start: regionRange.start,
        end: regionRange.end,
        fadeIn,
        fadeOut,
        format: exportFormat,
        saveToLibrary,
      };
    };

    const handleDragClipToNLE = (e: React.DragEvent) => {
      e.preventDefault();
      if (!track) return;

      if (!regionRange) {
        window.soundflow.startFileDrag(track.filePath);
        return;
      }

      if (!ffmpegAvailable) {
        onNotify('未检测到 FFmpeg，请在设置中配置 FFmpeg 路径后再截取片段', 'error');
        return;
      }

      const req = buildTrimRequest(false);
      if (!req) return;
      const res = window.soundflow.startClipDrag(req);
      if (!res.ok) {
        onNotify(`片段截取失败: ${res.error || '未知错误'}`, 'error');
      }
    };

    const handleSaveClip = async () => {
      if (!track || !regionRange) return;
      if (!ffmpegAvailable) {
        onNotify('未检测到 FFmpeg，请在设置中配置 FFmpeg 路径', 'error');
        return;
      }
      const req = buildTrimRequest(true);
      if (!req) return;
      setSavingClip(true);
      const res = await window.soundflow.exportClip(req);
      setSavingClip(false);
      if (res.ok && res.track) {
        onClipSaved(res.track);
        onNotify(`已保存到片段库：${res.track.fileName}`, 'success');
      } else {
        onNotify(`保存片段失败：${res.error || '未知错误'}`, 'error');
      }
    };

    const selectionDuration = regionRange ? Math.max(0, regionRange.end - regionRange.start) : 0;
    const isIslandMode = !track || collapsed;
    const islandActiveTrack = isPlaying ? track : auditionTrack ?? track;
    const islandIsAuditioning = isPlaying || Boolean(auditionTrack);

    return (
      <>
        {/* MODE A: FLOATING DYNAMIC ISLAND CAPSULE — Centered in middle workspace, tracking Sidebar & Inspector! */}
        {isIslandMode && (
          <div
            style={{
              left: '284px',
              right: showInspector ? '312px' : '10px',
              transition: 'right 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="pointer-events-none fixed bottom-4 z-30 flex justify-center px-6"
          >
            <div
              onClick={() => {
                if (track) setCollapsed(false);
              }}
              className={`pointer-events-auto sf-island-expand sf-glass-modal flex items-center gap-3 px-4 py-2 rounded-full backdrop-blur-xl border transition-all duration-300 ${
                track ? 'cursor-pointer hover:scale-[1.015]' : ''
              } ${
                islandIsAuditioning
                  ? 'bg-white/95 dark:bg-[#1a1f2c]/95 border-blue-300/85 dark:border-blue-400/35 text-zinc-900 dark:text-white shadow-[0_10px_30px_rgba(37,99,235,0.15)] dark:shadow-[0_10px_36px_rgba(0,0,0,0.58)]'
                  : 'bg-white/90 dark:bg-[#191c25]/90 border-zinc-200/85 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 shadow-[0_8px_28px_rgba(15,23,42,0.10)] dark:shadow-[0_10px_36px_rgba(0,0,0,0.55)]'
              }`}
            >
              {/* Left: Live 4-Bar Equalizer when auditioning, or calm pulse dot */}
              {islandIsAuditioning ? (
                <div className="flex items-end gap-[2px] h-3.5 px-0.5">
                  <span className="sf-eq-bar w-[2.5px] h-full bg-sky-500 dark:bg-sky-400" />
                  <span className="sf-eq-bar w-[2.5px] h-full bg-blue-600 dark:bg-blue-400" />
                  <span className="sf-eq-bar w-[2.5px] h-full bg-indigo-500 dark:bg-indigo-400" />
                  <span className="sf-eq-bar w-[2.5px] h-full bg-amber-500 dark:bg-amber-400" />
                </div>
              ) : (
                <span className="w-2 h-2 rounded-full bg-blue-500/80" />
              )}

              {/* Center: Track title or quick guide */}
              <div className="text-xs font-medium max-w-[320px] truncate">
                {islandActiveTrack ? (
                  <span className="flex items-center gap-2">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {islandActiveTrack.title}
                    </span>
                    {isPlaying && (
                      <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-300 tabular-nums">
                        {formatTime(currentTime, true)}
                      </span>
                    )}
                  </span>
                ) : (
                  <span>悬停任意卡片自动试听 · 点选音效展开波形截取台</span>
                )}
              </div>

              {/* Right: Play/Pause + Expand controls when a track is loaded */}
              {track && (
                <div
                  className="flex items-center gap-1.5 pl-2.5 border-l border-zinc-200/90 dark:border-white/15"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    className="p-1 rounded-full text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white hover:bg-black/[0.07] dark:hover:bg-white/10 transition-colors"
                    title="播放 / 暂停"
                  >
                    {isPlaying ? (
                      <Pause className="w-3.5 h-3.5 fill-current" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-current" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCollapsed(false)}
                    className="sf-primary-cta inline-flex items-center gap-0.5 px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-500 transition-colors"
                  >
                    <span>展开裁剪</span>
                    <ChevronUp className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* MODE B: EXPANDED STUDIO WAVEFORM & CLIP TRIMMER CONSOLE (Floating Rounded Island) */}
        <section
          className={
            isIslandMode
              ? 'hidden'
              : 'sf-dock sf-island-expand relative z-20 shrink-0 rounded-[24px] bg-white/95 dark:bg-[#141720] border border-zinc-200/80 dark:border-white/[0.08] shadow-dock flex flex-col overflow-hidden'
          }
        >
          {/* Layer 1: Rounded Studio Waveform Well */}
          <div className="sf-dock-well mx-3.5 mt-3 px-4 pt-2 pb-1 rounded-[18px] bg-[#f6f7fa] dark:bg-[#0e1015] border border-zinc-200/60 dark:border-white/[0.06] relative">
            {/* Collapse back into Dynamic Island button */}
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="absolute top-2 left-3 z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/85 dark:bg-[#1b1e28]/90 hover:bg-white dark:hover:bg-[#252936] text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400 ring-1 ring-black/[0.06] dark:ring-white/[0.08] shadow-2xs transition-all active:scale-95"
              title="收起为迷你灵动岛悬浮条"
            >
              <ChevronDown className="w-3 h-3" />
              <span>收起灵动岛</span>
            </button>

            <div>
              <div ref={containerRef} className="w-full" />
              <div ref={timelineRef} className="w-full mt-0.5" />
            </div>

            {track && !isReady && (
              <div className="absolute inset-0 rounded-2xl bg-[#f6f7fa]/85 dark:bg-[#0e1015]/85 backdrop-blur-[1px] flex items-center justify-center text-xs font-medium text-zinc-500 dark:text-zinc-400">
                正在绘制波形...
              </div>
            )}

            {regionRange && (
              <div className="sf-popover-in absolute top-2 right-3 z-10 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-[11px] font-medium shadow-sm tabular-nums">
                <Scissors className="w-3 h-3" />
                <span>
                  {formatTime(regionRange.start, true)} – {formatTime(regionRange.end, true)} (
                  {selectionDuration.toFixed(2)}s)
                </span>
                <button
                  onClick={handleClearRegion}
                  className="ml-0.5 hover:bg-white/20 rounded-full p-0.5 transition-colors"
                  title="清除选区 (Esc)"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            )}
          </div>

          {/* Layer 2: Precision Transport & Clip Console */}
          <div className="px-4 py-2 flex items-center justify-between gap-3 flex-wrap">
            {/* Left: Play + Live EQ + Title + Timecode + Volume */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={handleTogglePlay}
                disabled={!track || !isReady}
                className="sf-primary-cta w-9 h-9 rounded-full bg-blue-600 hover:bg-blue-500 active:scale-90 disabled:bg-[#eef0f4] dark:disabled:bg-[#1e212a] disabled:text-zinc-400 dark:disabled:text-zinc-600 text-white flex items-center justify-center shadow-md shadow-blue-600/20 disabled:shadow-none transition-all shrink-0"
                title="播放 / 暂停 (Space)"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 truncate max-w-[200px]">
                    {track ? track.title : '准备就绪'}
                  </span>
                  {isPlaying && (
                    <span className="inline-flex items-end gap-[1.5px] h-3">
                      <span className="sf-eq-bar w-[2px] h-full bg-blue-500" />
                      <span className="sf-eq-bar w-[2px] h-full bg-sky-400" />
                      <span className="sf-eq-bar w-[2px] h-full bg-indigo-500" />
                      <span className="sf-eq-bar w-[2px] h-full bg-blue-400" />
                    </span>
                  )}
                </div>
                <div className="text-[11.5px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                  <span className="text-zinc-800 dark:text-zinc-200 font-semibold">
                    {formatTime(currentTime, true)}
                  </span>
                  <span className="mx-1 text-zinc-300 dark:text-zinc-600">/</span>
                  <span>{formatTime(duration, true)}</span>
                </div>
              </div>

              <div className="hidden sm:flex items-center gap-2 ml-2 pl-3 border-l border-[#eceef2] dark:border-[#232733]">
                <button
                  onClick={onToggleMute}
                  className="text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
                  title={muted ? '取消静音' : '静音'}
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="w-4 h-4 text-rose-500" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={muted ? 0 : volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  className="studio-slider w-16"
                />
              </div>
            </div>

            {/* Center: Full Rounded Capsule In / Out / Loop + Fade Chips + Zoom */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex items-center p-0.5 rounded-full bg-black/[0.045] dark:bg-white/[0.06] border border-black/[0.04] dark:border-white/[0.06]">
                <button
                  onClick={handleSetInPoint}
                  disabled={!track || !isReady}
                  className="px-3 py-1 text-xs font-medium rounded-full text-zinc-700 dark:text-zinc-200 hover:bg-white dark:hover:bg-[#282c38] active:scale-95 disabled:opacity-40 transition-all"
                  title="设当前位置为入点 (快捷键 I)"
                >
                  入点 <span className="text-[10px] text-zinc-400 font-mono">I</span>
                </button>
                <button
                  onClick={handleSetOutPoint}
                  disabled={!track || !isReady}
                  className="px-3 py-1 text-xs font-medium rounded-full text-zinc-700 dark:text-zinc-200 hover:bg-white dark:hover:bg-[#282c38] active:scale-95 disabled:opacity-40 transition-all"
                  title="设当前位置为出点 (快捷键 O)"
                >
                  出点 <span className="text-[10px] text-zinc-400 font-mono">O</span>
                </button>
                <button
                  onClick={() => setLoopRegion((v) => !v)}
                  disabled={!track}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1 active:scale-95 transition-all ${
                    loopRegion
                      ? 'bg-white dark:bg-[#282c38] text-blue-600 dark:text-blue-400 shadow-pill'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                  title="循环试听选区"
                >
                  <Repeat className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">循环</span>
                </button>
              </div>

              {regionRange && (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setFadeIn(
                        FADE_OPTIONS[(FADE_OPTIONS.indexOf(fadeIn) + 1) % FADE_OPTIONS.length]
                      )
                    }
                    className={`px-3 py-1 rounded-full text-xs font-medium border active:scale-95 transition-all ${
                      fadeIn > 0
                        ? 'bg-blue-50 dark:bg-blue-500/20 border-blue-200 dark:border-blue-500/40 text-blue-700 dark:text-blue-300'
                        : 'bg-black/[0.045] dark:bg-white/[0.06] border-transparent text-zinc-600 dark:text-zinc-300 hover:bg-black/[0.08] dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    淡入 {fadeIn}s
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFadeOut(
                        FADE_OPTIONS[(FADE_OPTIONS.indexOf(fadeOut) + 1) % FADE_OPTIONS.length]
                      )
                    }
                    className={`px-3 py-1 rounded-full text-xs font-medium border active:scale-95 transition-all ${
                      fadeOut > 0
                        ? 'bg-blue-50 dark:bg-blue-500/20 border-blue-200 dark:border-blue-500/40 text-blue-700 dark:text-blue-300'
                        : 'bg-black/[0.045] dark:bg-white/[0.06] border-transparent text-zinc-600 dark:text-zinc-300 hover:bg-black/[0.08] dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    淡出 {fadeOut}s
                  </button>
                </div>
              )}

              <div className="hidden md:flex items-center gap-1.5 pl-1">
                <button
                  onClick={() => setZoom((z) => Math.max(0, z - 40))}
                  disabled={!track || !isReady || zoom === 0}
                  className="p-1 rounded-lg hover:bg-[#f2f4f8] dark:hover:bg-[#1e212a] text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 disabled:opacity-35 transition-colors"
                  title="缩小波形"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <input
                  type="range"
                  min={0}
                  max={300}
                  step={10}
                  value={zoom}
                  disabled={!track || !isReady}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="studio-slider w-16 disabled:opacity-40"
                />
                <button
                  onClick={() => setZoom((z) => Math.min(300, z + 40))}
                  disabled={!track || !isReady}
                  className="p-1 rounded-lg hover:bg-[#f2f4f8] dark:hover:bg-[#1e212a] text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 disabled:opacity-35 transition-colors"
                  title="放大波形"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Right: Full Rounded Format Toggle + Save Clip + Hero Sheen Drag-to-NLE Capsule */}
            <div className="flex items-center gap-2">
              {regionRange && (
                <>
                  <div className="inline-flex items-center p-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.06]">
                    {(['wav', 'mp3'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        onClick={() => setExportFormat(fmt)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase transition-colors ${
                          exportFormat === fmt
                            ? 'bg-white dark:bg-[#2b303d] text-zinc-900 dark:text-zinc-100 shadow-pill'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={handleSaveClip}
                    disabled={savingClip}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white dark:bg-[#1d2029] hover:bg-[#f4f5f8] dark:hover:bg-[#262b37] ring-1 ring-black/[0.08] dark:ring-white/[0.1] text-xs text-zinc-800 dark:text-zinc-100 font-medium shadow-2xs active:scale-95 transition-all disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{savingClip ? '保存中...' : '另存片段'}</span>
                  </button>
                </>
              )}

              <div
                draggable={Boolean(track)}
                onDragStart={handleDragClipToNLE}
                className={`sf-btn-sheen flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  track
                    ? regionRange
                      ? 'sf-primary-cta bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/25 cursor-grab active:cursor-grabbing'
                      : 'sf-primary-cta bg-zinc-900 dark:bg-blue-600 hover:bg-zinc-800 dark:hover:bg-blue-500 text-white shadow-sm cursor-grab active:cursor-grabbing'
                    : 'bg-[#eef0f4] dark:bg-[#1e212a] text-zinc-400 dark:text-zinc-600 cursor-not-allowed'
                }`}
                title={
                  regionRange
                    ? '按住直接把当前选区片段拖入剪映 / PR / 达芬奇时间轴'
                    : '按住直接把整条音频拖入剪辑软件'
                }
              >
                <GripHorizontal className="w-4 h-4 opacity-90" />
                <span>{regionRange ? '拖入剪辑软件（选区片段）' : '拖入剪辑软件'}</span>
              </div>
            </div>
          </div>
        </section>
      </>
    );
  }
);

WaveformDock.displayName = 'WaveformDock';
