import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Check,
  Copy,
  FolderOpen,
  GripHorizontal,
  Heart,
  MessageSquareText,
  Pencil,
  Star,
  Tag as TagIcon,
} from 'lucide-react';
import type { TagRecord, TrackRecord } from '../types/soundflow';
import {
  formatBitrate,
  formatChannels,
  formatFileSize,
  formatSampleRate,
  formatTime,
} from '../utils/format';
import { TAG_GROUP_ORDER } from './Sidebar';

interface InspectorPanelProps {
  track: TrackRecord | null;
  allTags: TagRecord[];
  onToggleTag: (trackId: number, tagId: number) => void;
  onToggleFavorite: (trackId: number) => void;
  onSetRating: (trackId: number, rating: number) => void;
  onUpdateNotes: (trackId: number, notes: string) => void;
  onRenameTrack: (trackId: number, newTitle: string) => void;
  onCopyFile: (track: TrackRecord) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = React.memo(
  ({
    track,
    allTags,
    onToggleTag,
    onToggleFavorite,
    onSetRating,
    onUpdateNotes,
    onRenameTrack,
    onCopyFile,
  }) => {
    const [notes, setNotes] = useState('');
    const [noteSavedHint, setNoteSavedHint] = useState(false);
    const [editingTitle, setEditingTitle] = useState(false);
    const [titleDraft, setTitleDraft] = useState('');
    const saveTimerRef = useRef<number | null>(null);
    const pendingSaveRef = useRef<{ trackId: number; value: string } | null>(null);

    // Flush any unsaved notes immediately before switching tracks or unmounting
    useEffect(() => {
      return () => {
        if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
        if (pendingSaveRef.current) {
          onUpdateNotes(pendingSaveRef.current.trackId, pendingSaveRef.current.value);
          pendingSaveRef.current = null;
        }
      };
    }, [onUpdateNotes]);

    useEffect(() => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (pendingSaveRef.current && pendingSaveRef.current.trackId !== track?.id) {
        onUpdateNotes(pendingSaveRef.current.trackId, pendingSaveRef.current.value);
        pendingSaveRef.current = null;
      }
      setNotes(track?.notes ?? '');
      setNoteSavedHint(false);
      setEditingTitle(false);
      setTitleDraft(track?.title ?? '');
    }, [track?.id, track?.notes, track?.title, onUpdateNotes]);

    const commitRename = () => {
      setEditingTitle(false);
      if (!track) return;
      const trimmed = titleDraft.trim();
      if (!trimmed || trimmed === track.title) {
        setTitleDraft(track.title);
        return;
      }
      onRenameTrack(track.id, trimmed);
    };

    const handleNotesChange = (val: string) => {
      setNotes(val);
      if (!track) return;
      pendingSaveRef.current = { trackId: track.id, value: val };
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        if (pendingSaveRef.current) {
          onUpdateNotes(pendingSaveRef.current.trackId, pendingSaveRef.current.value);
          pendingSaveRef.current = null;
          setNoteSavedHint(true);
        }
      }, 240);
    };

    const groupedTags = useMemo(() => {
      const buckets = new Map<string, TagRecord[]>();
      for (const tg of allTags) {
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
    }, [allTags]);

    if (!track) {
      return (
        <aside className="sf-inspector w-[292px] shrink-0 rounded-[24px] overflow-hidden bg-white/95 dark:bg-[#141720] border border-zinc-200/80 dark:border-white/[0.07] shadow-2xs p-6 flex flex-col items-center justify-center text-center transition-colors">
          <div className="sf-bento-cell w-10 h-10 rounded-2xl bg-[#f4f5f8] dark:bg-[#1a1d26] ring-1 ring-black/[0.04] dark:ring-white/[0.06] flex items-center justify-center mb-3">
            <AudioLines className="w-4 h-4 text-zinc-400 dark:text-zinc-500" />
          </div>
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-300 mb-1">属性检视器</div>
          <p className="text-[11px] text-zinc-400 dark:text-zinc-500 leading-relaxed">
            选择音效查看规格、打细分标签或记录使用场景备注
          </p>
        </aside>
      );
    }

    const assignedTagIds = new Set(track.tags.map((t) => t.id));

    return (
      <aside className="sf-inspector w-[292px] shrink-0 rounded-[24px] overflow-hidden bg-white/95 dark:bg-[#141720] border border-zinc-200/80 dark:border-white/[0.07] shadow-2xs flex flex-col h-full transition-colors">
        <div className="flex-1 overflow-y-auto">
        {/* Header Card */}
        <div className="sf-inspector-section p-4 border-b border-[#eceef2] dark:border-[#22252e] bg-transparent">
          <div className="flex items-start justify-between gap-2 mb-1">
            {editingTitle ? (
              <input
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') {
                    setEditingTitle(false);
                    setTitleDraft(track.title);
                  }
                }}
                onBlur={commitRename}
                autoFocus
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 px-2 py-0.5 rounded-lg bg-white dark:bg-[#111319] ring-2 ring-blue-500 text-[13.5px] font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none"
                placeholder="输入自定义音效名称..."
              />
            ) : (
              <div
                onDoubleClick={() => {
                  setTitleDraft(track.title);
                  setEditingTitle(true);
                }}
                title="双击或点击右侧铅笔自定义改名"
                className="group/title flex-1 min-w-0 flex items-start gap-1.5 cursor-text"
              >
                <h2 className="text-[14px] font-semibold text-zinc-900 dark:text-zinc-100 break-all leading-snug">
                  {track.title}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(track.title);
                    setEditingTitle(true);
                  }}
                  className="mt-0.5 p-1 rounded-md text-zinc-400 opacity-60 group-hover/title:opacity-100 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] shrink-0 transition-all"
                  title="自定义改名"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              </div>
            )}
            <button
              onClick={() => onToggleFavorite(track.id)}
              className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                track.favorite
                  ? 'text-rose-500 bg-rose-50 dark:bg-rose-500/15'
                  : 'text-zinc-400 hover:text-rose-500 hover:bg-zinc-100 dark:hover:bg-[#232733]'
              }`}
              title="收藏"
            >
              <Heart className={`w-4 h-4 ${track.favorite ? 'fill-current' : ''}`} />
            </button>
          </div>

          <div className="text-[11px] text-zinc-400 dark:text-zinc-500 break-all mb-2.5">
            {track.fileName}
          </div>

          {/* 5-Star Rating + Copy File */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-0.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  onClick={() => onSetRating(track.id, track.rating === star ? 0 : star)}
                  className="p-0.5"
                  title={`${star} 星评分`}
                >
                  <Star
                    className={`w-3.5 h-3.5 ${
                      star <= track.rating
                        ? 'text-amber-400 fill-amber-400'
                        : 'text-zinc-300 dark:text-zinc-600 hover:text-amber-400'
                    }`}
                  />
                </button>
              ))}
            </div>
            <button
              onClick={() => onCopyFile(track)}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#f3f4f7] dark:bg-[#222632] hover:bg-[#e8ebf1] dark:hover:bg-[#2a2f3d] text-[11px] font-medium text-zinc-600 dark:text-zinc-300 transition-colors"
              title="复制文件到剪贴板 (Ctrl+C)"
            >
              <Copy className="w-3 h-3" />
              <span>复制文件</span>
            </button>
          </div>

          {/* Tactile Drag Capsule */}
          <div
            draggable
            onDragStart={(e) => {
              e.preventDefault();
              window.soundflow.startFileDrag(track.filePath);
            }}
            className="w-full py-2.5 px-3 rounded-full bg-gradient-to-b from-blue-50/90 to-indigo-50/60 dark:from-blue-500/15 dark:to-indigo-500/10 border border-blue-200/80 dark:border-blue-500/35 hover:border-blue-400 text-xs text-blue-700 dark:text-blue-300 font-semibold flex items-center justify-center gap-2 cursor-grab active:cursor-grabbing shadow-2xs transition-colors"
            title="按住直接拖到剪映 / PR / 达芬奇 / AE 时间轴"
          >
            <GripHorizontal className="w-4 h-4 text-blue-500 dark:text-blue-400" />
            <span>按住拖入剪辑软件（整条）</span>
          </div>
        </div>

        {/* Usage Scenario Notes */}
        <div className="sf-inspector-section p-4 border-b border-[#eceef2] dark:border-[#22252e] bg-white/60 dark:bg-[#151821]">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              <MessageSquareText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>使用场景备注（可搜索）</span>
            </div>
            {noteSavedHint && (
              <span className="text-[10.5px] text-emerald-600 dark:text-emerald-400 font-medium">
                ✓ 已自动保存
              </span>
            )}
          </div>
          <textarea
            value={notes}
            onChange={(e) => handleNotesChange(e.target.value)}
            onBlur={() => {
              if (saveTimerRef.current) {
                window.clearTimeout(saveTimerRef.current);
                saveTimerRef.current = null;
              }
              if (pendingSaveRef.current) {
                onUpdateNotes(pendingSaveRef.current.trackId, pendingSaveRef.current.value);
                pendingSaveRef.current = null;
                setNoteSavedHint(true);
              }
            }}
            placeholder="记录适用场景，如：片头科技转场、人物出场、悬疑铺底、字幕弹出...（顶部搜索框可直接按备注或拼音搜出）"
            rows={3}
            className="sf-bento-cell w-full p-2.5 text-xs bg-white dark:bg-[#101218] ring-1 ring-black/[0.07] dark:ring-white/[0.08] focus:ring-2 focus:ring-blue-500/40 rounded-xl text-zinc-800 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none resize-none shadow-2xs transition-shadow"
          />
        </div>

        {/* Bento Metadata Grid */}
        <div className="sf-inspector-section p-4 border-b border-[#eceef2] dark:border-[#22252e]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-2.5">
            音频规格
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="sf-bento-cell p-2.5 rounded-xl bg-white dark:bg-[#191c25] ring-1 ring-black/[0.04] dark:ring-white/[0.06]">
              <div className="text-[10.5px] text-zinc-400 dark:text-zinc-500 mb-0.5">时长</div>
              <div className="font-semibold text-zinc-800 dark:text-zinc-100 tabular-nums">
                {formatTime(track.duration, true)}
              </div>
            </div>
            <div className="sf-bento-cell p-2.5 rounded-xl bg-white dark:bg-[#191c25] ring-1 ring-black/[0.04] dark:ring-white/[0.06]">
              <div className="text-[10.5px] text-zinc-400 dark:text-zinc-500 mb-0.5">
                格式 / 大小
              </div>
              <div className="font-semibold text-zinc-800 dark:text-zinc-100 tabular-nums">
                {track.ext} · {formatFileSize(track.size)}
              </div>
            </div>
            <div className="sf-bento-cell p-2.5 rounded-xl bg-white dark:bg-[#191c25] ring-1 ring-black/[0.04] dark:ring-white/[0.06]">
              <div className="text-[10.5px] text-zinc-400 dark:text-zinc-500 mb-0.5">采样率</div>
              <div className="font-semibold text-zinc-800 dark:text-zinc-100 tabular-nums">
                {formatSampleRate(track.sampleRate)}
              </div>
            </div>
            <div className="sf-bento-cell p-2.5 rounded-xl bg-white dark:bg-[#191c25] ring-1 ring-black/[0.04] dark:ring-white/[0.06]">
              <div className="text-[10.5px] text-zinc-400 dark:text-zinc-500 mb-0.5">
                声道 / 码率
              </div>
              <div className="font-semibold text-zinc-800 dark:text-zinc-100 truncate">
                {formatChannels(track.channels)}
                {track.bitDepth
                  ? ` · ${track.bitDepth}bit`
                  : track.bitrate
                  ? ` · ${formatBitrate(track.bitrate)}`
                  : ''}
              </div>
            </div>
          </div>

          <button
            onClick={() => window.soundflow.showInExplorer(track.filePath)}
            className="sf-bento-cell mt-2.5 w-full py-2 px-3 rounded-full bg-white dark:bg-[#191c25] hover:bg-[#f3f4f7] dark:hover:bg-[#222632] ring-1 ring-black/[0.06] dark:ring-white/[0.08] text-xs font-medium text-zinc-700 dark:text-zinc-200 flex items-center justify-center gap-1.5 shadow-2xs transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-500" />
            <span>在资源管理器中显示</span>
          </button>
        </div>

        {/* Grouped Fine-Grained Categories & Tags */}
        <div className="p-4 space-y-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            <TagIcon className="w-3.5 h-3.5" />
            <span>细分分类标签（点击切换）</span>
          </div>

          {groupedTags.map(({ groupName, items }) => (
            <div key={groupName} className="space-y-1.5">
              <div className="text-[10.5px] font-semibold text-zinc-400 dark:text-zinc-500">
                {groupName}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {items.map((tag) => {
                  const active = assignedTagIds.has(tag.id);
                  return (
                    <button
                      key={tag.id}
                      onClick={() => onToggleTag(track.id, tag.id)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] transition-colors ${
                        active
                          ? 'font-semibold shadow-2xs'
                          : 'bg-white dark:bg-[#1b1e27] text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 ring-1 ring-black/[0.06] dark:ring-white/[0.07]'
                      }`}
                      style={
                        active
                          ? {
                              backgroundColor: `${tag.color}24`,
                              color: tag.color,
                              border: `1px solid ${tag.color}55`,
                            }
                          : undefined
                      }
                    >
                      {active ? (
                        <Check className="w-2.5 h-2.5" />
                      ) : (
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: tag.color }}
                        />
                      )}
                      <span>{tag.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        </div>
      </aside>
    );
  }
);

InspectorPanel.displayName = 'InspectorPanel';
