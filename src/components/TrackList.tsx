import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import {
  AudioWaveform,
  Check,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  Heart,
  MessageSquareText,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  Scissors,
  Star,
  Tag as TagIcon,
  Trash2,
  X,
} from 'lucide-react';
import type { TagRecord, TrackRecord } from '../types/soundflow';
import { audioVisualStore } from '../utils/audioBus';
import { formatCompactSeconds, formatSampleRate, formatTrackSpecs } from '../utils/format';
import { queryMatchesTrackNotes } from '../utils/search';
import { MiniWaveform } from './MiniWaveform';
import { TAG_GROUP_ORDER, type NavFilter } from './Sidebar';
import type { ViewMode } from './TopBar';

interface TrackListProps {
  tracks: TrackRecord[];
  allTags: TagRecord[];
  activeFilter: NavFilter;
  onSelectFilter: (filter: NavFilter, openInNewTab?: boolean) => void;
  searchQuery: string;
  fontScale?: number;
  itemScale?: number;
  onItemScaleChange?: (scale: number) => void;
  viewTitle: string;
  folderCount: number;
  viewMode: ViewMode;
  selectedTrackId: number | null;
  selectedTrackIds: Set<number>;
  onClearMultiSelect: () => void;
  onTrackDragStart: (track: TrackRecord) => void;
  playingTrackId: number | null;
  hoverPreviewEnabled: boolean;
  onSelectTrack: (
    track: TrackRecord,
    autoPlay?: boolean,
    seekRatio?: number,
    e?: React.MouseEvent
  ) => void;
  onHoverStart: (track: TrackRecord) => void;
  onHoverEnd: () => void;
  onToggleFavorite: (trackId: number) => void;
  onSetRating: (trackId: number, rating: number) => void;
  onToggleTag: (trackId: number, tagId: number) => void;
  onQuickCreateAndAssignTag: (trackId: number, tagName: string) => Promise<void>;
  onDeleteClip?: (trackId: number) => void;
  onAddFolder: () => void;
  hasFolders: boolean;
}

const CARD_ROW_HEIGHT = 188;
const LIST_ROW_HEIGHT = 54;

/** 4-bar live mini equalizer shown on the currently playing/auditioning card */
const MiniLiveEq: React.FC<{ color: string }> = ({ color }) => (
  <span className="inline-flex items-end gap-[1.5px] h-2.5 ml-1">
    <span className="sf-eq-bar w-[2px] h-full" style={{ backgroundColor: color }} />
    <span className="sf-eq-bar w-[2px] h-full" style={{ backgroundColor: color }} />
    <span className="sf-eq-bar w-[2px] h-full" style={{ backgroundColor: color }} />
    <span className="sf-eq-bar w-[2px] h-full" style={{ backgroundColor: color }} />
  </span>
);

/** Star Rating with Jelly Pop feedback on click */
const StarRating: React.FC<{
  rating: number;
  onChange: (r: number) => void;
}> = React.memo(({ rating, onChange }) => {
  const [poppedStar, setPoppedStar] = useState<number | null>(null);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`inline-flex items-center gap-0.5 transition-opacity ${
        rating > 0 ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
      }`}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= rating;
        const isPopped = poppedStar === star;
        return (
          <button
            key={star}
            type="button"
            onClick={() => {
              setPoppedStar(star);
              onChange(rating === star ? 0 : star);
              setTimeout(() => setPoppedStar((p) => (p === star ? null : p)), 380);
            }}
            className={`p-0.5 hover:scale-115 transition-transform ${
              isPopped ? 'sf-jelly-pop' : ''
            }`}
            title={`${star} 星`}
          >
            <Star
              className={`w-3 h-3 ${
                filled
                  ? 'text-amber-400 fill-amber-400'
                  : 'text-zinc-300 dark:text-zinc-600 hover:text-amber-400'
              }`}
            />
          </button>
        );
      })}
    </div>
  );
});
StarRating.displayName = 'StarRating';

interface TagPopoverAnchor {
  trackId: number;
  x: number;
  y: number;
  openUpward: boolean;
}

interface TrackCardProps {
  track: TrackRecord;
  indexLabel: string;
  rowHeight: number;
  itemScale: number;
  staggerMs: number | null;
  isSelected: boolean;
  isPlayingThis: boolean;
  isTagPopoverOpen: boolean;
  noteMatched: boolean;
  onSelectTrack: (
    track: TrackRecord,
    autoPlay?: boolean,
    seekRatio?: number,
    e?: React.MouseEvent
  ) => void;
  onTrackDragStart: (track: TrackRecord) => void;
  onMouseEnterItem: (track: TrackRecord) => void;
  onMouseLeaveItem: () => void;
  onToggleFavorite: (trackId: number) => void;
  onSetRating: (trackId: number, rating: number) => void;
  onOpenTagPopover: (trackId: number, btnEl: HTMLElement) => void;
  onDeleteClip?: (trackId: number) => void;
}

const TrackCard = React.memo<TrackCardProps>(
  ({
    track,
    indexLabel,
    rowHeight,
    itemScale,
    staggerMs,
    isSelected,
    isPlayingThis,
    isTagPopoverOpen,
    noteMatched,
    onSelectTrack,
    onTrackDragStart,
    onMouseEnterItem,
    onMouseLeaveItem,
    onToggleFavorite,
    onSetRating,
    onOpenTagPopover,
    onDeleteClip,
  }) => {
    const [heartPop, setHeartPop] = useState(false);

    const handleSeek = useCallback(
      (ratio: number) => onSelectTrack(track, true, ratio),
      [onSelectTrack, track]
    );

    const handleRate = useCallback(
      (r: number) => onSetRating(track.id, r),
      [onSetRating, track.id]
    );

    const hasTags = track.tags.length > 0;
    const waveHeight = Math.round(Math.max(30, Math.min(88, 48 * itemScale)));
    const titleFontPx = Number((11 + 2 * itemScale + Math.max(0, itemScale - 1) * 2).toFixed(1));
    const specFontPx = Number((9.5 + 1.5 * itemScale).toFixed(1));
    const tagFontPx = Number((9.2 + 1.3 * itemScale).toFixed(1));
    const padX = Math.round(9 + 7 * itemScale);
    const padY = Math.round(7 + 5 * itemScale);
    const gapPx = Math.max(10, Math.round(12 * itemScale));
    const maxVisibleTags =
      itemScale >= 1.25 ? (track.notes ? 2 : 3) : itemScale < 0.82 ? 1 : track.notes ? 1 : 2;

    return (
      <div
        draggable
        onDragStart={(e) => {
          e.preventDefault();
          onTrackDragStart(track);
        }}
        onClick={(e) => onSelectTrack(track, false, undefined, e)}
        onDoubleClick={() => onSelectTrack(track, true)}
        onMouseEnter={() => onMouseEnterItem(track)}
        onMouseLeave={onMouseLeaveItem}
        style={
          {
            height: `${rowHeight - gapPx}px`,
            padding: `${padY}px ${padX}px`,
            '--stagger-d': staggerMs !== null ? `${staggerMs}ms` : '0ms',
          } as React.CSSProperties
        }
        className={`sf-card sf-card-motion group relative rounded-[22px] border cursor-pointer flex flex-col justify-between ${
          staggerMs !== null ? 'sf-stagger-in' : ''
        } ${isSelected ? 'is-selected' : ''} ${isPlayingThis ? 'is-auditioning' : ''} ${
          isSelected
            ? 'bg-[#eff5ff] dark:bg-[#1a263c] border-blue-400/80 dark:border-blue-500/70 shadow-sm'
            : isPlayingThis
            ? 'bg-[#f6f9ff] dark:bg-[#182234] border-blue-300/80 dark:border-blue-400/50'
            : 'bg-white dark:bg-[#181b23] border-zinc-200/75 dark:border-white/[0.06] hover:border-zinc-300/90 dark:hover:border-white/[0.15] shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
        }`}
      >
        {/* Zone 1: Subtle Meta Header + Live EQ + Jelly Heart/Stars */}
        <div className="flex items-center justify-between h-4">
          <div className="flex items-center gap-1.5 text-[10.5px] text-zinc-400 dark:text-zinc-500 font-mono tabular-nums">
            <span>{indexLabel}</span>
            <span className="text-zinc-300 dark:text-zinc-700">·</span>
            <span className="uppercase">{track.ext}</span>
            {isPlayingThis && <MiniLiveEq color="#3b82f6" />}
            {track.isClip && (
              <span className="px-1.5 py-0.2 rounded-full bg-violet-50 dark:bg-violet-500/15 text-violet-600 dark:text-violet-300 text-[10px] font-sans font-semibold">
                片段
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <StarRating rating={track.rating} onChange={handleRate} />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setHeartPop(true);
                onToggleFavorite(track.id);
                setTimeout(() => setHeartPop(false), 380);
              }}
              className={`p-0.5 transition-opacity ${
                heartPop ? 'sf-jelly-pop' : ''
              } ${
                track.favorite
                  ? 'opacity-100 text-rose-500'
                  : 'opacity-0 group-hover:opacity-100 text-zinc-300 dark:text-zinc-600 hover:text-rose-500'
              }`}
              title="收藏 (F)"
            >
              <Heart className={`w-3.5 h-3.5 ${track.favorite ? 'fill-rose-500' : ''}`} />
            </button>
          </div>
        </div>

        {/* Zone 2: Borderless Tonal Waveform Well */}
        <div
          className={`sf-card-well rounded-2xl px-1.5 overflow-hidden transition-colors ${
            isSelected
              ? 'bg-white/85 dark:bg-[#111520]'
              : 'bg-[#f5f6f9] dark:bg-[#12141b] group-hover:bg-[#eef2f8] dark:group-hover:bg-[#141822]'
          }`}
        >
          <MiniWaveform
            trackId={track.id}
            initialPeaks={track.peaks}
            isSelected={isSelected || isPlayingThis}
            height={waveHeight}
            onSeekClick={handleSeek}
          />
        </div>

        {/* Zone 3: Title & Specs */}
        <div className="min-w-0 space-y-0.5">
          <div
            style={{ fontSize: `${titleFontPx}px` }}
            className={`font-semibold tracking-[-0.01em] truncate leading-snug ${
              isSelected
                ? 'text-blue-950 dark:text-blue-100'
                : 'text-zinc-800 dark:text-zinc-100'
            }`}
            title={track.title}
          >
            {track.title}
          </div>

          <div
            style={{ fontSize: `${specFontPx}px` }}
            className="flex items-center justify-between gap-2 text-zinc-400 dark:text-zinc-500 tabular-nums"
          >
            <span className="truncate">{formatTrackSpecs(track)}</span>
          </div>
        </div>

        {/* Zone 4: Footer — Notes / Soft Tag Pills / Hover Actions */}
        <div className="flex items-center justify-between gap-1.5 min-h-[20px]">
          <div className="flex items-center gap-1 min-w-0 overflow-hidden">
            {track.notes && (
              <span
                style={{ fontSize: `${tagFontPx}px` }}
                className={`inline-flex items-center gap-1 truncate px-1.5 py-0.5 rounded-md max-w-[130px] ${
                  noteMatched
                    ? 'bg-blue-100 dark:bg-blue-500/25 text-blue-700 dark:text-blue-300 font-semibold ring-1 ring-blue-300 dark:ring-blue-500/40'
                    : 'bg-zinc-100/90 dark:bg-white/[0.06] text-zinc-500 dark:text-zinc-400'
                }`}
                title={`场景备注：${track.notes}`}
              >
                <MessageSquareText className="w-2.5 h-2.5 shrink-0" />
                <span className="truncate">{track.notes}</span>
              </span>
            )}

            {track.tags.slice(0, maxVisibleTags).map((tag) => (
              <span
                key={tag.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenTagPopover(track.id, e.currentTarget);
                }}
                className="px-2 py-0.5 rounded-full font-medium truncate max-w-[96px] hover:brightness-95 active:scale-95 transition-transform"
                style={{
                  fontSize: `${tagFontPx}px`,
                  backgroundColor: `${tag.color}18`,
                  color: tag.color,
                }}
                title="点击编辑标签"
              >
                {tag.name}
              </span>
            ))}

            {track.tags.length > maxVisibleTags && (
              <span className="text-[10px] text-zinc-400 font-medium shrink-0">
                +{track.tags.length - maxVisibleTags}
              </span>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenTagPopover(track.id, e.currentTarget);
              }}
              className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-medium inline-flex items-center gap-0.5 shrink-0 active:scale-95 transition-all ${
                isTagPopoverOpen
                  ? 'opacity-100 bg-blue-600 text-white'
                  : 'opacity-0 group-hover:opacity-100 bg-zinc-100 dark:bg-white/[0.07] text-zinc-500 dark:text-zinc-300 hover:bg-blue-50 hover:text-blue-600'
              }`}
              title="添加或修改标签"
            >
              <Plus className="w-2.5 h-2.5" />
              {!hasTags && <span>标签</span>}
            </button>
          </div>

          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                window.soundflow.showInExplorer(track.filePath);
              }}
              className="p-1 rounded-md hover:bg-zinc-100 dark:hover:bg-white/[0.08] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              title="在文件夹中定位"
            >
              <FolderOpen className="w-3 h-3" />
            </button>
            {track.isClip && onDeleteClip && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteClip(track.id);
                }}
                className="p-1 rounded-md hover:bg-rose-50 dark:hover:bg-rose-500/15 text-zinc-400 hover:text-rose-500"
                title="删除片段"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
);
TrackCard.displayName = 'TrackCard';

interface TrackRowProps {
  track: TrackRecord;
  rowHeight: number;
  itemScale: number;
  staggerMs: number | null;
  isSelected: boolean;
  isPlayingThis: boolean;
  isTagPopoverOpen: boolean;
  noteMatched: boolean;
  onSelectTrack: (
    track: TrackRecord,
    autoPlay?: boolean,
    seekRatio?: number,
    e?: React.MouseEvent
  ) => void;
  onTrackDragStart: (track: TrackRecord) => void;
  onMouseEnterItem: (track: TrackRecord) => void;
  onMouseLeaveItem: () => void;
  onToggleFavorite: (trackId: number) => void;
  onSetRating: (trackId: number, rating: number) => void;
  onOpenTagPopover: (trackId: number, btnEl: HTMLElement) => void;
}

const TrackRow = React.memo<TrackRowProps>(
  ({
    track,
    rowHeight,
    itemScale,
    staggerMs,
    isSelected,
    isPlayingThis,
    isTagPopoverOpen,
    noteMatched,
    onSelectTrack,
    onTrackDragStart,
    onMouseEnterItem,
    onMouseLeaveItem,
    onToggleFavorite,
    onSetRating,
    onOpenTagPopover,
  }) => {
    const [heartPop, setHeartPop] = useState(false);

    const handleSeek = useCallback(
      (ratio: number) => onSelectTrack(track, true, ratio),
      [onSelectTrack, track]
    );

    const playBtnPx = Math.round(20 + 8 * itemScale + Math.max(0, itemScale - 1) * 8);
    const playIconPx = Math.round(9 + 3 * itemScale + Math.max(0, itemScale - 1) * 3);
    const titleFontPx = Number((10.5 + 2.5 * itemScale + Math.max(0, itemScale - 1) * 2).toFixed(1));
    const subFontPx = Number((9.2 + 1.8 * itemScale).toFixed(1));
    const waveHeight = Math.round(Math.max(20, Math.min(58, 32 * itemScale * (itemScale > 1 ? 1.08 : 0.96))));
    const tagFontPx = Number((9 + 1.5 * itemScale).toFixed(1));
    const durFontPx = Number((10 + 2 * itemScale).toFixed(1));
    const maxTags = itemScale >= 1.3 ? 2 : 2;
    const playColPx = playBtnPx + 4;
    const durColPx = Math.round(52 + 10 * itemScale);

    return (
      <div
        draggable
        onDragStart={(e) => {
          e.preventDefault();
          onTrackDragStart(track);
        }}
        onClick={(e) => onSelectTrack(track, false, undefined, e)}
        onDoubleClick={() => onSelectTrack(track, true)}
        onMouseEnter={() => onMouseEnterItem(track)}
        onMouseLeave={onMouseLeaveItem}
        style={
          {
            height: `${rowHeight - 2}px`,
            gridTemplateColumns: `${playColPx}px minmax(110px,1.3fr) minmax(110px,1.55fr) auto ${durColPx}px auto`,
            '--stagger-d': staggerMs !== null ? `${staggerMs}ms` : '0ms',
          } as React.CSSProperties
        }
        className={`sf-list-row group px-3 rounded-2xl grid items-center gap-2.5 cursor-pointer ${
          staggerMs !== null ? 'sf-stagger-in' : ''
        } ${isSelected ? 'is-selected' : ''} ${isPlayingThis ? 'is-auditioning' : ''} ${
          isSelected
            ? 'bg-[#eef4ff] dark:bg-blue-500/15'
            : isPlayingThis
            ? 'bg-[#f4f8ff] dark:bg-blue-500/10'
            : 'hover:bg-[#f4f5f8] dark:hover:bg-white/[0.04]'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelectTrack(track, true);
          }}
          style={{ width: `${playBtnPx}px`, height: `${playBtnPx}px` }}
          className={`rounded-full flex items-center justify-center active:scale-90 transition-all ${
            isPlayingThis
              ? 'bg-blue-600 text-white shadow-xs'
              : 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-500 dark:text-zinc-300 group-hover:bg-white dark:group-hover:bg-white/[0.12] group-hover:text-blue-600 dark:group-hover:text-blue-400'
          }`}
        >
          {isPlayingThis ? (
            <Pause
              style={{ width: `${playIconPx}px`, height: `${playIconPx}px` }}
              className="fill-current"
            />
          ) : (
            <Play
              style={{ width: `${playIconPx}px`, height: `${playIconPx}px` }}
              className="fill-current ml-0.5"
            />
          )}
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {track.isClip && (
              <span className="px-1.5 py-0.2 rounded-full bg-violet-50 dark:bg-violet-500/15 text-violet-600 dark:text-violet-300 text-[10px] font-semibold shrink-0">
                片段
              </span>
            )}
            <span
              style={{ fontSize: `${titleFontPx}px` }}
              className="font-semibold text-zinc-800 dark:text-zinc-100 truncate leading-snug"
            >
              {track.title}
            </span>
          </div>
          <div
            style={{ fontSize: `${subFontPx}px` }}
            className="flex items-center gap-1.5 text-zinc-400 dark:text-zinc-500 truncate"
          >
            <span>{track.ext}</span>
            {track.sampleRate && <span>· {formatSampleRate(track.sampleRate)}</span>}
            {track.notes && (
              <span
                className={`inline-flex items-center gap-0.5 truncate px-1.5 rounded ${
                  noteMatched
                    ? 'bg-blue-100 dark:bg-blue-500/25 text-blue-700 dark:text-blue-300 font-semibold'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                · {track.notes}
              </span>
            )}
          </div>
        </div>

        <div className="sf-card-well rounded-xl bg-[#f4f6f9] dark:bg-[#111319] px-1.5 overflow-hidden">
          <MiniWaveform
            trackId={track.id}
            initialPeaks={track.peaks}
            isSelected={isSelected || isPlayingThis}
            height={waveHeight}
            onSeekClick={handleSeek}
          />
        </div>

        <div className="hidden lg:flex items-center gap-1 justify-end">
          {track.tags.slice(0, maxTags).map((tag) => (
            <span
              key={tag.id}
              onClick={(e) => {
                e.stopPropagation();
                onOpenTagPopover(track.id, e.currentTarget);
              }}
              className="px-2 py-0.5 rounded-full font-medium truncate max-w-[92px]"
              style={{
                fontSize: `${tagFontPx}px`,
                backgroundColor: `${tag.color}18`,
                color: tag.color,
              }}
            >
              {tag.name}
            </span>
          ))}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenTagPopover(track.id, e.currentTarget);
            }}
            style={{ fontSize: `${tagFontPx}px` }}
            className={`px-1.5 py-0.5 rounded-full font-medium inline-flex items-center gap-0.5 transition-opacity ${
              isTagPopoverOpen
                ? 'opacity-100 bg-blue-600 text-white'
                : 'opacity-0 group-hover:opacity-100 bg-zinc-200/70 dark:bg-white/[0.08] text-zinc-600 dark:text-zinc-300'
            }`}
          >
            <Plus className="w-2.5 h-2.5" />
            <span>标签</span>
          </button>
        </div>

        <div
          style={{ fontSize: `${durFontPx}px` }}
          className="text-right text-zinc-500 dark:text-zinc-400 font-mono tabular-nums"
        >
          {formatCompactSeconds(track.duration)}
        </div>

        <div className="flex items-center justify-end gap-1.5">
          <StarRating
            rating={track.rating}
            onChange={(r) => onSetRating(track.id, r)}
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setHeartPop(true);
              onToggleFavorite(track.id);
              setTimeout(() => setHeartPop(false), 380);
            }}
            className={`p-0.5 transition-opacity ${heartPop ? 'sf-jelly-pop' : ''} ${
              track.favorite
                ? 'opacity-100 text-rose-500'
                : 'opacity-0 group-hover:opacity-100 text-zinc-300 dark:text-zinc-600 hover:text-rose-500'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${track.favorite ? 'fill-rose-500' : ''}`} />
          </button>
        </div>
      </div>
    );
  }
);
TrackRow.displayName = 'TrackRow';

export const TrackList: React.FC<TrackListProps> = React.memo(
  ({
    tracks,
    allTags,
    activeFilter,
    onSelectFilter,
    searchQuery,
    fontScale = 1,
    itemScale = 1,
    onItemScaleChange,
    viewTitle,
    viewMode,
    selectedTrackId,
    selectedTrackIds,
    onClearMultiSelect,
    onTrackDragStart,
    playingTrackId,
    hoverPreviewEnabled,
    onSelectTrack,
    onHoverStart,
    onHoverEnd,
    onToggleFavorite,
    onSetRating,
    onToggleTag,
    onQuickCreateAndAssignTag,
    onDeleteClip,
    onAddFolder,
    hasFolders,
  }) => {
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const scrollRafRef = useRef<number | null>(null);
    const [scrollTop, setScrollTop] = useState(0);
    const [viewportH, setViewportH] = useState(640);
    const [viewportW, setViewportW] = useState(820);

    // Randomized stagger entrance active briefly whenever switching category / viewMode!
    const [staggerActive, setStaggerActive] = useState(true);
    useEffect(() => {
      setStaggerActive(true);
      const t = window.setTimeout(() => setStaggerActive(false), 480);
      return () => window.clearTimeout(t);
    }, [viewTitle, viewMode]);

    const [tagAnchor, setTagAnchor] = useState<TagPopoverAnchor | null>(null);
    const [tagFilterInput, setTagFilterInput] = useState('');
    const popoverRef = useRef<HTMLDivElement | null>(null);

    const hoverTimerRef = useRef<number | null>(null);
    const hoverEnabledRef = useRef(hoverPreviewEnabled);
    hoverEnabledRef.current = hoverPreviewEnabled;

    useEffect(() => {
      const el = scrollRef.current;
      if (!el) return;
      const update = () => {
        setViewportH(el.clientHeight || 640);
        setViewportW(el.clientWidth || 820);
      };
      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    useEffect(() => {
      if (scrollRef.current && scrollTop > tracks.length * CARD_ROW_HEIGHT) {
        scrollRef.current.scrollTop = 0;
        setScrollTop(0);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [viewTitle, viewMode]);

    useEffect(() => {
      if (!tagAnchor) return;
      const handleOutside = (e: MouseEvent) => {
        if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
          setTagAnchor(null);
        }
      };
      const handleEsc = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setTagAnchor(null);
      };
      window.addEventListener('mousedown', handleOutside);
      window.addEventListener('keydown', handleEsc);
      return () => {
        window.removeEventListener('mousedown', handleOutside);
        window.removeEventListener('keydown', handleEsc);
      };
    }, [tagAnchor]);

    // Eagle-style Ctrl / Cmd + Mouse Wheel smooth item display zoom
    const itemScaleRef = useRef(itemScale);
    itemScaleRef.current = itemScale;
    useEffect(() => {
      const el = scrollRef.current;
      if (!el || !onItemScaleChange) return;
      const onWheel = (e: WheelEvent) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.05 : -0.05;
        const next = Math.max(
          0.7,
          Math.min(1.6, Number((itemScaleRef.current + delta).toFixed(2)))
        );
        if (next !== itemScaleRef.current) {
          onItemScaleChange(next);
        }
      };
      el.addEventListener('wheel', onWheel, { passive: false });
      return () => el.removeEventListener('wheel', onWheel);
    }, [onItemScaleChange]);

    const gridCols = useMemo(() => {
      const targetMinW = Math.round(236 * itemScale);
      const gap = Math.max(10, Math.round(14 * itemScale));
      return Math.max(1, Math.min(7, Math.floor((viewportW + gap) / (targetMinW + gap))));
    }, [viewportW, itemScale]);

    const cardRowHeight = useMemo(
      () =>
        Math.round(
          CARD_ROW_HEIGHT * (0.34 + 0.66 * itemScale) + Math.max(0, fontScale - 1) * 80
        ),
      [fontScale, itemScale]
    );
    const listRowHeight = useMemo(
      () =>
        Math.round(
          LIST_ROW_HEIGHT * (0.14 + 0.86 * itemScale) + Math.max(0, fontScale - 1) * 36
        ),
      [fontScale, itemScale]
    );

    const virtualSlice = useMemo(() => {
      if (viewMode === 'grid') {
        const totalRows = Math.ceil(tracks.length / gridCols);
        const startRow = Math.max(0, Math.floor(scrollTop / cardRowHeight) - 2);
        const endRow = Math.min(
          totalRows,
          Math.ceil((scrollTop + viewportH) / cardRowHeight) + 2
        );
        const startIdx = startRow * gridCols;
        const endIdx = Math.min(tracks.length, endRow * gridCols);
        return {
          totalHeight: totalRows * cardRowHeight,
          offsetY: startRow * cardRowHeight,
          startIdx,
          items: tracks.slice(startIdx, endIdx),
        };
      } else {
        const totalRows = tracks.length;
        const startIdx = Math.max(0, Math.floor(scrollTop / listRowHeight) - 4);
        const endIdx = Math.min(
          totalRows,
          Math.ceil((scrollTop + viewportH) / listRowHeight) + 4
        );
        return {
          totalHeight: totalRows * listRowHeight,
          offsetY: startIdx * listRowHeight,
          startIdx,
          items: tracks.slice(startIdx, endIdx),
        };
      }
    }, [tracks, viewMode, gridCols, scrollTop, viewportH, cardRowHeight, listRowHeight]);

    useEffect(() => {
      const missingIds = virtualSlice.items
        .filter((t) => (!t.peaks || t.peaks.length === 0) && !audioVisualStore.hasPeaks(t.id))
        .map((t) => t.id);
      if (missingIds.length === 0) return;

      const timer = window.setTimeout(() => {
        window.soundflow.requestPeaks(missingIds);
      }, 140);
      return () => window.clearTimeout(timer);
    }, [virtualSlice.items]);

    const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
      const top = e.currentTarget.scrollTop;
      setTagAnchor((prev) => (prev ? null : prev));
      if (scrollRafRef.current !== null) return;
      scrollRafRef.current = window.requestAnimationFrame(() => {
        scrollRafRef.current = null;
        setScrollTop(top);
      });
    }, []);

    const handleMouseEnterItem = useCallback(
      (track: TrackRecord) => {
        if (!hoverEnabledRef.current) return;
        if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = window.setTimeout(() => {
          onHoverStart(track);
        }, 90);
      },
      [onHoverStart]
    );

    const handleMouseLeaveItem = useCallback(() => {
      if (hoverTimerRef.current) {
        window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
      if (hoverEnabledRef.current) {
        onHoverEnd();
      }
    }, [onHoverEnd]);

    const handleOpenTagPopover = useCallback((trackId: number, btnEl: HTMLElement) => {
      setTagAnchor((prev) => {
        if (prev?.trackId === trackId) return null;
        const rect = btnEl.getBoundingClientRect();
        const menuW = 220;
        const menuH = 264;
        const x = Math.max(12, Math.min(rect.left, window.innerWidth - menuW - 12));
        const openUpward = rect.bottom + menuH > window.innerHeight - 20;
        const y = openUpward ? rect.top - 6 : rect.bottom + 6;
        return { trackId, x, y, openUpward };
      });
      setTagFilterInput('');
    }, []);

    const activePopoverTrack = useMemo(
      () => (tagAnchor ? tracks.find((t) => t.id === tagAnchor.trackId) ?? null : null),
      [tagAnchor, tracks]
    );

    const filteredPopoverTags = useMemo(() => {
      const q = tagFilterInput.trim().toLowerCase();
      if (!q) return allTags;
      return allTags.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          (t.groupName && t.groupName.toLowerCase().includes(q))
      );
    }, [allTags, tagFilterInput]);

    const groupedPopoverTags = useMemo(() => {
      const buckets = new Map<string, TagRecord[]>();
      for (const tg of filteredPopoverTags) {
        const g = tg.groupName || '自定义标签';
        const arr = buckets.get(g) ?? [];
        arr.push(tg);
        buckets.set(g, arr);
      }
      const keys = Array.from(buckets.keys()).sort((a, b) => {
        const ia = TAG_GROUP_ORDER.indexOf(a);
        const ib = TAG_GROUP_ORDER.indexOf(b);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return a.localeCompare(b, 'zh-CN');
      });
      return keys.map((groupName) => ({ groupName, items: buckets.get(groupName)! }));
    }, [filteredPopoverTags]);

    const handlePopoverKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter' && tagAnchor) {
        e.preventDefault();
        const trimmed = tagFilterInput.trim();
        if (!trimmed) return;
        const exact = allTags.find((t) => t.name.toLowerCase() === trimmed.toLowerCase());
        if (exact) {
          onToggleTag(tagAnchor.trackId, exact.id);
        } else {
          await onQuickCreateAndAssignTag(tagAnchor.trackId, trimmed);
        }
        setTagFilterInput('');
      }
    };

    // Eagle Subfolder Drill-Down & Breadcrumb Bar for Group / Tag views
    const eagleSubfolderContext = useMemo(() => {
      if (activeFilter.type === 'group') {
        const subTags = allTags.filter(
          (t) => (t.groupName || '自定义标签') === activeFilter.groupName
        );
        return {
          parentGroupName: activeFilter.groupName,
          activeTagId: null as number | null,
          siblings: subTags,
        };
      }
      if (activeFilter.type === 'tag') {
        const currentTag = allTags.find((t) => t.id === activeFilter.tagId);
        if (!currentTag) return null;
        const grp = currentTag.groupName || '自定义标签';
        const subTags = allTags.filter((t) => (t.groupName || '自定义标签') === grp);
        return {
          parentGroupName: grp,
          activeTagId: currentTag.id,
          siblings: subTags,
        };
      }
      return null;
    }, [activeFilter, allTags]);

    const renderEagleSubfolderBar = () => {
      if (!eagleSubfolderContext && selectedTrackIds.size <= 1) return null;
      return (
        <div className="mb-2.5 flex items-center justify-between gap-2 flex-wrap">
          {eagleSubfolderContext ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={(e) =>
                  onSelectFilter(
                    {
                      type: 'group',
                      groupName: eagleSubfolderContext.parentGroupName,
                      label: eagleSubfolderContext.parentGroupName,
                    },
                    e.ctrlKey || e.metaKey
                  )
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-all active:scale-95 ${
                  eagleSubfolderContext.activeTagId === null
                    ? 'sf-nav-active bg-white dark:bg-[#232836] text-zinc-900 dark:text-zinc-100 font-semibold shadow-2xs ring-1 ring-black/[0.06] dark:ring-white/[0.1]'
                    : 'bg-black/[0.04] dark:bg-white/[0.05] text-zinc-600 dark:text-zinc-300 hover:bg-black/[0.07] dark:hover:bg-white/[0.09]'
                }`}
              >
                <FolderOpen className="w-3.5 h-3.5 text-blue-500" />
                <span>{eagleSubfolderContext.parentGroupName}</span>
              </button>

              {eagleSubfolderContext.siblings.length > 0 && (
                <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              )}

              {eagleSubfolderContext.siblings.map((sub) => {
                const isSubActive = eagleSubfolderContext.activeTagId === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={(e) =>
                      onSelectFilter(
                        { type: 'tag', tagId: sub.id, label: sub.name },
                        e.ctrlKey || e.metaKey
                      )
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-all active:scale-95 ${
                      isSubActive
                        ? 'sf-nav-active bg-white dark:bg-[#232836] text-zinc-900 dark:text-zinc-100 font-semibold shadow-2xs ring-1 ring-blue-400/50'
                        : 'bg-white/60 dark:bg-white/[0.04] hover:bg-white dark:hover:bg-white/[0.08] text-zinc-600 dark:text-zinc-300 ring-1 ring-black/[0.04] dark:ring-white/[0.06]'
                    }`}
                  >
                    <Folder
                      className="w-3 h-3 shrink-0"
                      style={{ color: sub.color, fill: `${sub.color}26` }}
                    />
                    <span>{sub.name}</span>
                    {sub.trackCount > 0 && (
                      <span className="text-[10.5px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                        {sub.trackCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div />
          )}

          {selectedTrackIds.size > 1 && (
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-600 text-white text-xs font-medium shadow-sm">
              <span>已多选 {selectedTrackIds.size} 项 · 拖入左侧文件夹可批量归类</span>
              <button
                type="button"
                onClick={onClearMultiSelect}
                className="p-0.5 rounded-full hover:bg-white/20"
                title="取消多选"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      );
    };

    if (tracks.length === 0) {
      return (
        <div className="sf-empty-canvas flex-1 rounded-[24px] bg-white/60 dark:bg-[#14161d]/60 flex flex-col p-6 transition-colors">
          {renderEagleSubfolderBar()}
          <div className="flex-1 flex flex-col items-center justify-center">
          <div className="max-w-lg w-full text-center sf-stagger-in">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-b from-blue-50 to-blue-100/70 dark:from-blue-500/20 dark:to-blue-600/10 ring-1 ring-blue-200/60 dark:ring-blue-500/30 flex items-center justify-center mb-4 shadow-2xs">
              <AudioWaveform className="w-7 h-7 text-blue-600 dark:text-blue-400" />
            </div>
            <h3 className="text-[17px] font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5">
              {hasFolders ? '没有找到匹配的音频素材' : '打造你的本地音效与配乐工作台'}
            </h3>
            <p className="text-[13px] text-zinc-500 dark:text-zinc-400 mb-6 leading-relaxed">
              {hasFolders
                ? '试试清空搜索词（支持场景备注、拼音首字母如 bd）、切换格式，或选择其他分类。'
                : '采用原地索引技术，无需复制或移动你硬盘里的原有文件，即刻预览波形、裁剪片段并拖入剪辑软件。'}
            </p>

            {!hasFolders && (
              <>
                <div className="grid grid-cols-3 gap-3 mb-6 text-left">
                  <div className="sf-card sf-card-motion p-3.5 rounded-2xl bg-white dark:bg-[#191c25] border border-zinc-200/75 dark:border-white/[0.06]">
                    <div className="w-6 h-6 rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center mb-2">
                      <FolderPlus className="w-3.5 h-3.5" />
                    </div>
                    <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 mb-0.5">
                      1. 关联文件夹
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-normal">
                      原地扫描已有音效目录，零额外空间占用
                    </div>
                  </div>
                  <div className="sf-card sf-card-motion p-3.5 rounded-2xl bg-white dark:bg-[#191c25] border border-zinc-200/75 dark:border-white/[0.06]">
                    <div className="w-6 h-6 rounded-lg bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400 flex items-center justify-center mb-2">
                      <Scissors className="w-3.5 h-3.5" />
                    </div>
                    <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 mb-0.5">
                      2. 波形截取
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-normal">
                      悬停即试听，底部灵动岛展开框选入出点
                    </div>
                  </div>
                  <div className="sf-card sf-card-motion p-3.5 rounded-2xl bg-white dark:bg-[#191c25] border border-zinc-200/75 dark:border-white/[0.06]">
                    <div className="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mb-2">
                      <MousePointerClick className="w-3.5 h-3.5" />
                    </div>
                    <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 mb-0.5">
                      3. 拖入剪辑
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-normal">
                      直接拖进剪映、PR、达芬奇、AE 时间轴
                    </div>
                  </div>
                </div>

                <button
                  onClick={onAddFolder}
                  className="sf-btn-sheen sf-primary-cta inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-blue-600 hover:bg-blue-500 active:scale-95 text-white text-[13px] font-semibold shadow-md shadow-blue-600/20 transition-all"
                >
                  <FolderPlus className="w-4 h-4" />
                  <span>选择本地音乐 / 音效文件夹</span>
                </button>
              </>
            )}
          </div>
          </div>
        </div>
      );
    }

    const assignedPopoverTagIds = new Set(activePopoverTrack?.tags.map((t) => t.id) ?? []);

    return (
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="sf-empty-canvas flex-1 rounded-[24px] bg-transparent overflow-y-auto overflow-x-hidden px-1.5 pt-2 pb-16 transition-colors"
      >
        {renderEagleSubfolderBar()}
        <div style={{ height: `${virtualSlice.totalHeight}px`, position: 'relative' }}>
          <div style={{ transform: `translateY(${virtualSlice.offsetY}px)` }}>
            {viewMode === 'grid' ? (
              <div
                className="grid"
                style={{
                  gap: `${Math.max(10, Math.round(14 * itemScale))}px`,
                  gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))`,
                }}
              >
                {virtualSlice.items.map((track, localIdx) => {
                  const absIdx = virtualSlice.startIdx + localIdx;
                  const randDelay = staggerActive
                    ? ((track.id * 73 + localIdx * 37) % 150)
                    : null;
                  const isCardSelected =
                    track.id === selectedTrackId || selectedTrackIds.has(track.id);
                  return (
                    <TrackCard
                      key={track.id}
                      track={track}
                      indexLabel={String(absIdx + 1).padStart(3, '0')}
                      rowHeight={cardRowHeight}
                      itemScale={itemScale}
                      staggerMs={randDelay}
                      isSelected={isCardSelected}
                      isPlayingThis={track.id === playingTrackId}
                      isTagPopoverOpen={tagAnchor?.trackId === track.id}
                      noteMatched={queryMatchesTrackNotes(track.notes, searchQuery)}
                      onSelectTrack={onSelectTrack}
                      onTrackDragStart={onTrackDragStart}
                      onMouseEnterItem={handleMouseEnterItem}
                      onMouseLeaveItem={handleMouseLeaveItem}
                      onToggleFavorite={onToggleFavorite}
                      onSetRating={onSetRating}
                      onOpenTagPopover={handleOpenTagPopover}
                      onDeleteClip={onDeleteClip}
                    />
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-white/[0.04]">
                {virtualSlice.items.map((track, localIdx) => {
                  const randDelay = staggerActive
                    ? ((track.id * 59 + localIdx * 29) % 120)
                    : null;
                  const isRowSelected =
                    track.id === selectedTrackId || selectedTrackIds.has(track.id);
                  return (
                    <TrackRow
                      key={track.id}
                      track={track}
                      rowHeight={listRowHeight}
                      itemScale={itemScale}
                      staggerMs={randDelay}
                      isSelected={isRowSelected}
                      isPlayingThis={track.id === playingTrackId}
                      isTagPopoverOpen={tagAnchor?.trackId === track.id}
                      noteMatched={queryMatchesTrackNotes(track.notes, searchQuery)}
                      onSelectTrack={onSelectTrack}
                      onTrackDragStart={onTrackDragStart}
                      onMouseEnterItem={handleMouseEnterItem}
                      onMouseLeaveItem={handleMouseLeaveItem}
                      onToggleFavorite={onToggleFavorite}
                      onSetRating={onSetRating}
                      onOpenTagPopover={handleOpenTagPopover}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Portal Floating Tag Picker Menu with sf-popover-in spring reveal */}
        {tagAnchor &&
          activePopoverTrack &&
          ReactDOM.createPortal(
            <div
              ref={popoverRef}
              style={{
                position: 'fixed',
                left: `${tagAnchor.x}px`,
                top: tagAnchor.openUpward ? undefined : `${tagAnchor.y}px`,
                bottom: tagAnchor.openUpward
                  ? `${window.innerHeight - tagAnchor.y}px`
                  : undefined,
                width: '220px',
                zIndex: 9999,
              }}
              className="sf-popover-in sf-glass-modal rounded-2xl bg-white dark:bg-[#1a1d26] border border-zinc-200/80 dark:border-[#2a2f3d] shadow-2xl ring-1 ring-black/[0.04] dark:ring-white/[0.08] p-2 select-none"
            >
              <div className="px-1.5 pb-1.5 mb-1.5 border-b border-zinc-100 dark:border-[#252936]">
                <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 truncate mb-1.5 flex items-center gap-1">
                  <TagIcon className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate">{activePopoverTrack.title}</span>
                </div>
                <input
                  type="text"
                  value={tagFilterInput}
                  onChange={(e) => setTagFilterInput(e.target.value)}
                  onKeyDown={handlePopoverKeyDown}
                  placeholder="搜索或输入新标签回车..."
                  autoFocus
                  className="w-full px-2.5 py-1 text-xs bg-[#f3f4f7] dark:bg-[#111319] focus:bg-white dark:focus:bg-[#111319] border border-transparent dark:border-[#282d3b] focus:border-blue-500 rounded-lg text-zinc-800 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none"
                />
              </div>

              <div className="max-h-56 overflow-y-auto space-y-2 pr-0.5">
                {groupedPopoverTags.map(({ groupName, items }) => (
                  <div key={groupName} className="space-y-0.5">
                    <div className="px-2 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                      {groupName}
                    </div>
                    {items.map((tag) => {
                      const has = assignedPopoverTagIds.has(tag.id);
                      return (
                        <button
                          key={tag.id}
                          type="button"
                          onClick={() => onToggleTag(activePopoverTrack.id, tag.id)}
                          className={`w-full px-2 py-1 rounded-lg text-xs flex items-center justify-between transition-colors text-left ${
                            has
                              ? 'bg-blue-50/80 dark:bg-blue-500/20 text-blue-900 dark:text-blue-200 font-semibold'
                              : 'text-zinc-700 dark:text-zinc-300 hover:bg-[#f4f5f8] dark:hover:bg-[#232733]'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: tag.color }}
                            />
                            <span className="truncate">{tag.name}</span>
                          </span>
                          {has && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                ))}

                {tagFilterInput.trim().length > 0 &&
                  !allTags.some(
                    (t) => t.name.toLowerCase() === tagFilterInput.trim().toLowerCase()
                  ) && (
                    <button
                      type="button"
                      onClick={async () => {
                        const name = tagFilterInput.trim();
                        if (!name) return;
                        await onQuickCreateAndAssignTag(activePopoverTrack.id, name);
                        setTagFilterInput('');
                      }}
                      className="w-full px-2 py-1.5 rounded-lg text-xs text-blue-600 hover:bg-blue-50 font-medium flex items-center gap-1.5 text-left"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">新建并打标「{tagFilterInput.trim()}」</span>
                    </button>
                  )}
              </div>
            </div>,
            document.body
          )}
      </div>
    );
  }
);

TrackList.displayName = 'TrackList';
