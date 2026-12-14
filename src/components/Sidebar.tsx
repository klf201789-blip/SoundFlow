import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import {
  AudioWaveform,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ExternalLink,
  Folder,
  FolderPlus,
  Heart,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Scissors,
  Trash2,
  X,
} from 'lucide-react';
import type { FolderRecord, TagRecord, TrackRecord } from '../types/soundflow';
import { getDotColor, TAG_COLORS } from '../utils/format';

export type NavFilter =
  | { type: 'all'; label: string }
  | { type: 'favorites'; label: string }
  | { type: 'clips'; label: string }
  | { type: 'folder'; folderId: number; subDir?: string; label: string }
  | { type: 'tag'; tagId: number; label: string };

export const TAG_GROUP_ORDER = [
  '转场与节奏',
  '短视频与综艺',
  '界面与科技',
  '动作与拟音',
  '环境与人声',
  '配乐 BGM',
  '自定义标签',
];

interface SidebarProps {
  folders: FolderRecord[];
  tags: TagRecord[];
  tracks: TrackRecord[];
  activeFilter: NavFilter;
  onSelectFilter: (filter: NavFilter, openInNewTab?: boolean) => void;
  totalCount: number;
  favoriteCount: number;
  clipCount: number;
  scanningFolderId: number | 'new' | null;
  onAddFolder: () => void;
  onRescanFolder: (folderId: number) => void;
  onRemoveFolder: (folderId: number) => void;
  onCreateTag: (
    name: string,
    color: string,
    kind: 'category' | 'tag',
    groupName?: string
  ) => Promise<void>;
  onRenameTag: (tagId: number, newName: string, newColor?: string) => Promise<void>;
  onDeleteTag: (tagId: number) => void;
}

interface TagContextMenuState {
  tag: TagRecord;
  x: number;
  y: number;
  editing: boolean;
  confirmDelete: boolean;
  draftName: string;
  draftColor: string;
}

export const Sidebar: React.FC<SidebarProps> = React.memo(
  ({
    folders,
    tags,
    tracks,
    activeFilter,
    onSelectFilter,
    totalCount,
    favoriteCount,
    clipCount,
    scanningFolderId,
    onAddFolder,
    onRescanFolder,
    onRemoveFolder,
    onCreateTag,
    onRenameTag,
    onDeleteTag,
  }) => {
    const [addingTag, setAddingTag] = useState(false);
    const [manageMode, setManageMode] = useState(false);
    const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

    const [newTagName, setNewTagName] = useState('');
    const [newTagColor, setNewTagColor] = useState(TAG_COLORS[0]);
    const [newTagGroup, setNewTagGroup] = useState('自定义标签');

    const [expandedFolders, setExpandedFolders] = useState<Record<number, boolean>>({});
    const [groupOpenOverrides, setGroupOpenOverrides] = useState<Record<string, boolean>>({});

    const [ctxMenu, setCtxMenu] = useState<TagContextMenuState | null>(null);
    const ctxMenuRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      if (!ctxMenu) return;
      const onDown = (e: MouseEvent) => {
        if (ctxMenuRef.current && !ctxMenuRef.current.contains(e.target as Node)) {
          setCtxMenu(null);
        }
      };
      const onEsc = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setCtxMenu(null);
      };
      window.addEventListener('mousedown', onDown);
      window.addEventListener('keydown', onEsc);
      return () => {
        window.removeEventListener('mousedown', onDown);
        window.removeEventListener('keydown', onEsc);
      };
    }, [ctxMenu]);

    // Subfolder tree per root folder
    const subDirsByFolder = useMemo(() => {
      const map = new Map<number, Array<{ subDir: string; count: number }>>();
      for (const f of folders) {
        const counts = new Map<string, number>();
        for (const t of tracks) {
          if (t.folderId !== f.id || t.isClip || !t.subDir) continue;
          const topSeg = t.subDir.split('/')[0];
          counts.set(topSeg, (counts.get(topSeg) ?? 0) + 1);
        }
        const list = Array.from(counts.entries())
          .map(([subDir, count]) => ({ subDir, count }))
          .sort((a, b) => a.subDir.localeCompare(b.subDir, 'zh-CN', { numeric: true }));
        map.set(f.id, list);
      }
      return map;
    }, [folders, tracks]);

    // Grouped fine-grained tags
    const groupedTags = useMemo(() => {
      const buckets = new Map<string, TagRecord[]>();
      for (const tg of tags) {
        const g = tg.groupName || '自定义标签';
        const arr = buckets.get(g) ?? [];
        arr.push(tg);
        buckets.set(g, arr);
      }
      const orderedKeys = Array.from(buckets.keys()).sort((a, b) => {
        const ia = TAG_GROUP_ORDER.indexOf(a);
        const ib = TAG_GROUP_ORDER.indexOf(b);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return a.localeCompare(b, 'zh-CN');
      });
      return orderedKeys.map((groupName) => {
        const items = buckets.get(groupName)!;
        const usedCount = items.reduce((sum, item) => sum + item.trackCount, 0);
        return { groupName, items, usedCount };
      });
    }, [tags]);

    const isGroupOpen = (groupName: string, items: TagRecord[], usedCount: number, idx: number) => {
      if (groupOpenOverrides[groupName] !== undefined) {
        return groupOpenOverrides[groupName];
      }
      if (activeFilter.type === 'tag' && items.some((t) => t.id === activeFilter.tagId)) {
        return true;
      }
      if (idx === 0 || groupName === '自定义标签' || usedCount > 0) {
        return true;
      }
      return false;
    };

    const allGroupsOpen = groupedTags.every((g, i) =>
      isGroupOpen(g.groupName, g.items, g.usedCount, i)
    );

    const handleToggleAllGroups = () => {
      const nextOpen = !allGroupsOpen;
      const nextMap: Record<string, boolean> = {};
      for (const g of groupedTags) {
        nextMap[g.groupName] = nextOpen;
      }
      setGroupOpenOverrides(nextMap);
    };

    const handleSubmitTag = async (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = newTagName.trim();
      if (!trimmed) return;
      await onCreateTag(trimmed, newTagColor, 'category', newTagGroup);
      setGroupOpenOverrides((p) => ({ ...p, [newTagGroup]: true }));
      setNewTagName('');
      setAddingTag(false);
    };

    const openContextMenu = (e: React.MouseEvent, tag: TagRecord) => {
      e.preventDefault();
      e.stopPropagation();
      const menuW = 210;
      const menuH = 190;
      const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 8));
      const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8));
      setCtxMenu({
        tag,
        x,
        y,
        editing: false,
        confirmDelete: false,
        draftName: tag.name,
        draftColor: tag.color,
      });
    };

    const navItemClass = (active: boolean) =>
      `group flex items-center justify-between w-full px-3 py-2 rounded-2xl text-[13px] transition-all active:scale-[0.985] cursor-pointer ${
        active
          ? 'sf-nav-active bg-white dark:bg-[#1e222d] text-zinc-900 dark:text-zinc-100 font-semibold shadow-[0_1px_3px_rgba(15,23,42,0.07)] ring-1 ring-black/[0.04] dark:ring-white/[0.08]'
          : 'text-zinc-600 dark:text-zinc-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.045] hover:text-zinc-900 dark:hover:text-zinc-100 font-medium'
      }`;

    const countClass = (active: boolean) =>
      `text-xs tabular-nums transition-colors ${
        active
          ? 'text-blue-600 dark:text-blue-400 font-semibold'
          : 'text-zinc-400 dark:text-zinc-500'
      }`;

    return (
      <aside className="sf-sidebar w-[264px] shrink-0 rounded-[24px] overflow-hidden bg-white/95 dark:bg-[#141720] border border-zinc-200/80 dark:border-white/[0.07] shadow-2xs flex flex-col h-full select-none transition-colors">
        {/* Draggable Brand Header */}
        <div className="h-11 px-4 flex items-center justify-between app-drag shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-xl bg-gradient-to-b from-blue-500 to-blue-600 flex items-center justify-center shadow-sm shadow-blue-600/20">
              <AudioWaveform className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="text-[14px] font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              SoundFlow
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-3 pt-1.5 pb-5 space-y-5">
          {/* Section 1: Library Views */}
          <div>
            <div className="px-2.5 mb-1.5 text-[11px] font-semibold tracking-wider text-zinc-400 dark:text-zinc-500 uppercase">
              资料库
            </div>
            <div className="space-y-0.5">
              <button
                onClick={(e) =>
                  onSelectFilter({ type: 'all', label: '全部音频' }, e.ctrlKey || e.metaKey)
                }
                className={navItemClass(activeFilter.type === 'all')}
              >
                <span className="flex items-center gap-2.5">
                  <Layers
                    className={`w-4 h-4 ${
                      activeFilter.type === 'all'
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  />
                  <span>全部音频</span>
                </span>
                <span className={countClass(activeFilter.type === 'all')}>{totalCount}</span>
              </button>

              <button
                onClick={(e) =>
                  onSelectFilter({ type: 'favorites', label: '我的收藏' }, e.ctrlKey || e.metaKey)
                }
                className={navItemClass(activeFilter.type === 'favorites')}
              >
                <span className="flex items-center gap-2.5">
                  <Heart
                    className={`w-4 h-4 ${
                      activeFilter.type === 'favorites'
                        ? 'text-rose-500 fill-rose-500'
                        : 'text-rose-400'
                    }`}
                  />
                  <span>我的收藏</span>
                </span>
                <span className={countClass(activeFilter.type === 'favorites')}>
                  {favoriteCount}
                </span>
              </button>

              <button
                onClick={(e) =>
                  onSelectFilter({ type: 'clips', label: '已截取片段' }, e.ctrlKey || e.metaKey)
                }
                className={navItemClass(activeFilter.type === 'clips')}
              >
                <span className="flex items-center gap-2.5">
                  <Scissors
                    className={`w-4 h-4 ${
                      activeFilter.type === 'clips'
                        ? 'text-violet-600 dark:text-violet-400'
                        : 'text-violet-400'
                    }`}
                  />
                  <span>已截取片段</span>
                </span>
                <span className={countClass(activeFilter.type === 'clips')}>{clipCount}</span>
              </button>
            </div>
          </div>

          {/* Section 2: Local Indexed Folders */}
          <div>
            <div className="px-2.5 mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-zinc-400 dark:text-zinc-500 uppercase">
                本地文件夹
              </span>
              <button
                onClick={onAddFolder}
                disabled={scanningFolderId !== null}
                title="关联本地音效文件夹"
                className="w-6 h-6 rounded-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.06] text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 flex items-center justify-center transition-colors disabled:opacity-40"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </div>

            {folders.length === 0 ? (
              <button
                onClick={onAddFolder}
                className="w-full py-3 px-3 rounded-xl bg-white/60 dark:bg-[#171921] hover:bg-white dark:hover:bg-[#1c1f29] border border-dashed border-zinc-300/90 dark:border-zinc-700 hover:border-blue-400 text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 flex items-center justify-center gap-2 transition-colors"
              >
                <FolderPlus className="w-3.5 h-3.5 text-blue-500" />
                <span className="font-medium">添加本地文件夹</span>
              </button>
            ) : (
              <div className="space-y-1">
                {folders.map((folder) => {
                  const isRootActive =
                    activeFilter.type === 'folder' &&
                    activeFilter.folderId === folder.id &&
                    !activeFilter.subDir;
                  const isScanning = scanningFolderId === folder.id;
                  const subDirs = subDirsByFolder.get(folder.id) ?? [];
                  const isExpanded = expandedFolders[folder.id] ?? true;

                  return (
                    <div key={folder.id}>
                      <div
                        className={navItemClass(isRootActive)}
                        onClick={(e) =>
                          onSelectFilter(
                            { type: 'folder', folderId: folder.id, label: folder.name },
                            e.ctrlKey || e.metaKey
                          )
                        }
                        role="button"
                        tabIndex={0}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {subDirs.length > 0 && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedFolders((p) => ({ ...p, [folder.id]: !isExpanded }));
                              }}
                              className="p-0.5 -ml-1 rounded hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-zinc-400"
                            >
                              <ChevronRight
                                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                  isExpanded ? 'rotate-90' : ''
                                }`}
                              />
                            </button>
                          )}
                          <Folder className="w-4 h-4 shrink-0 text-amber-500/90" />
                          <span className="truncate" title={folder.path}>
                            {folder.name}
                          </span>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onRescanFolder(folder.id);
                            }}
                            title="重新扫描"
                            className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-zinc-400 hover:text-blue-600 transition-opacity"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${
                                isScanning ? 'animate-spin text-blue-600' : ''
                              }`}
                            />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemoveFolder(folder.id);
                            }}
                            title="移出资料库（保留原文件）"
                            className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-zinc-400 hover:text-rose-500 transition-opacity"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                          <span className={`ml-0.5 ${countClass(isRootActive)}`}>
                            {folder.trackCount}
                          </span>
                        </div>
                      </div>

                      {/* Spring Accordion Subfolder Tree */}
                      {subDirs.length > 0 && (
                        <div className={`sf-accordion-grid ${isExpanded ? 'is-open' : ''}`}>
                          <div className="sf-accordion-inner">
                            <div className="ml-4 pl-2.5 mt-0.5 mb-1 border-l border-zinc-200/90 dark:border-white/[0.08] space-y-0.5">
                              {subDirs.map((sub) => {
                                const subActive =
                                  activeFilter.type === 'folder' &&
                                  activeFilter.folderId === folder.id &&
                                  activeFilter.subDir === sub.subDir;
                                return (
                                  <div
                                    key={sub.subDir}
                                    onClick={(e) =>
                                      onSelectFilter(
                                        {
                                          type: 'folder',
                                          folderId: folder.id,
                                          subDir: sub.subDir,
                                          label: sub.subDir,
                                        },
                                        e.ctrlKey || e.metaKey
                                      )
                                    }
                                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[12.5px] cursor-pointer transition-colors ${
                                      subActive
                                        ? 'sf-nav-active bg-white dark:bg-[#1e222d] text-zinc-900 dark:text-zinc-100 font-semibold shadow-2xs ring-1 ring-black/[0.04] dark:ring-white/[0.07]'
                                        : 'text-zinc-600 dark:text-zinc-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-zinc-900 dark:hover:text-zinc-100'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{ backgroundColor: getDotColor(sub.subDir) }}
                                      />
                                      <span className="truncate">{sub.subDir}</span>
                                    </div>
                                    <span className="text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums ml-1.5">
                                      {sub.count}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 3: Full-Width Readable Category Tree (ZERO accidental hover × button!) */}
          <div>
            <div className="px-2.5 mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-zinc-400 dark:text-zinc-500 uppercase">
                分类目录
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={handleToggleAllGroups}
                  title={allGroupsOpen ? '收起全部大类' : '展开全部大类'}
                  className="w-6 h-6 rounded-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.06] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 flex items-center justify-center transition-colors"
                >
                  {allGroupsOpen ? (
                    <ChevronsDownUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronsUpDown className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  onClick={() => {
                    setManageMode((m) => !m);
                    setConfirmDeleteId(null);
                  }}
                  title={manageMode ? '退出标签管理模式' : '管理标签（编辑或删除，平时锁定防误删）'}
                  className={`px-1.5 h-6 rounded-lg text-[11px] font-medium flex items-center gap-1 transition-colors ${
                    manageMode
                      ? 'bg-blue-600 text-white'
                      : 'hover:bg-black/[0.06] dark:hover:bg-white/[0.06] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
                  }`}
                >
                  <Pencil className="w-3 h-3" />
                  {manageMode && <span>完成</span>}
                </button>
                <button
                  onClick={() => setAddingTag((v) => !v)}
                  title="新建细分分类"
                  className="w-6 h-6 rounded-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.06] text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 flex items-center justify-center transition-colors"
                >
                  {addingTag ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {addingTag && (
              <form
                onSubmit={handleSubmitTag}
                className="sf-popover-in sf-glass-modal mb-3 p-3 rounded-xl bg-white dark:bg-[#191c25] shadow-card ring-1 ring-black/[0.05] dark:ring-white/[0.08] space-y-2.5"
              >
                <input
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  placeholder="输入分类名，如：机械变形..."
                  autoFocus
                  className="w-full px-2.5 py-1.5 text-xs bg-[#f4f5f8] dark:bg-[#111319] border border-transparent rounded-lg text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:border-blue-500"
                />
                <div className="flex flex-wrap gap-1">
                  {TAG_GROUP_ORDER.map((g) => (
                    <button
                      type="button"
                      key={g}
                      onClick={() => setNewTagGroup(g)}
                      className={`px-2 py-0.5 rounded-md text-[11px] transition-colors ${
                        newTagGroup === g
                          ? 'bg-blue-600 text-white font-medium'
                          : 'bg-[#f3f4f7] dark:bg-[#232733] text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between pt-0.5">
                  <div className="flex items-center gap-1.5">
                    {TAG_COLORS.map((c) => (
                      <button
                        type="button"
                        key={c}
                        onClick={() => setNewTagColor(c)}
                        className={`w-4 h-4 rounded-full transition-transform ${
                          newTagColor === c
                            ? 'scale-110 ring-2 ring-offset-1 ring-zinc-400'
                            : 'opacity-75 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                  <button
                    type="submit"
                    className="px-3 py-1 text-xs rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium"
                  >
                    创建
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-1">
              {groupedTags.map(({ groupName, items, usedCount }, idx) => {
                const open = isGroupOpen(groupName, items, usedCount, idx);
                const hasActiveChild =
                  activeFilter.type === 'tag' &&
                  items.some((t) => t.id === activeFilter.tagId);

                return (
                  <div key={groupName}>
                    {/* Clean Accordion Group Header */}
                    <button
                      type="button"
                      onClick={() =>
                        setGroupOpenOverrides((p) => ({ ...p, [groupName]: !open }))
                      }
                      className={`w-full px-2.5 py-1.5 flex items-center justify-between text-[12.5px] rounded-xl transition-colors ${
                        hasActiveChild && !open
                          ? 'bg-blue-50/80 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold'
                          : 'font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <ChevronRight
                          className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${
                            open ? 'rotate-90' : ''
                          }`}
                        />
                        <span>{groupName}</span>
                      </span>
                      {usedCount > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full bg-black/[0.045] dark:bg-white/[0.06] text-[11px] font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
                          {usedCount}
                        </span>
                      )}
                    </button>

                    {/* Smooth Spring Accordion Full-Width Legible Subcategory List */}
                    <div className={`sf-accordion-grid ${open ? 'is-open' : ''}`}>
                      <div className="sf-accordion-inner">
                        <div className="ml-4 pl-2.5 mt-0.5 mb-1.5 border-l border-zinc-200/90 dark:border-white/[0.08] space-y-0.5">
                          {items.map((tag) => {
                            const isActive =
                              activeFilter.type === 'tag' && activeFilter.tagId === tag.id;
                            const isConfirming = confirmDeleteId === tag.id;

                            return (
                              <div
                                key={tag.id}
                                onClick={(e) => {
                                  if (manageMode) return;
                                  onSelectFilter(
                                    { type: 'tag', tagId: tag.id, label: tag.name },
                                    e.ctrlKey || e.metaKey
                                  );
                                }}
                                onContextMenu={(e) => openContextMenu(e, tag)}
                                role="button"
                                tabIndex={0}
                                title="左键筛选 · 右键重命名/换色/管理"
                                className={`group flex items-center justify-between px-2.5 py-1.5 rounded-xl text-[13px] cursor-pointer transition-all active:scale-[0.99] ${
                                  isActive
                                    ? 'sf-nav-active bg-white dark:bg-[#1e222d] text-zinc-900 dark:text-zinc-100 font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.06)] ring-1 ring-black/[0.04] dark:ring-white/[0.08]'
                                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.045] hover:text-zinc-900 dark:hover:text-zinc-100'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0 shadow-2xs"
                                    style={{ backgroundColor: tag.color }}
                                  />
                                  <span className="truncate">{tag.name}</span>
                                </div>

                                {/* Safe Right Area: ONLY count in normal mode! Delete button ONLY in explicit Manage Mode! */}
                                {!manageMode ? (
                                  tag.trackCount > 0 ? (
                                    <span className={`ml-2 shrink-0 ${countClass(isActive)}`}>
                                      {tag.trackCount}
                                    </span>
                                  ) : null
                                ) : (
                                  <div
                                    className="flex items-center gap-1 shrink-0"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {isConfirming ? (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onDeleteTag(tag.id);
                                            setConfirmDeleteId(null);
                                          }}
                                          className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[10.5px] font-semibold"
                                        >
                                          确认删除
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteId(null)}
                                          className="px-1 py-0.5 rounded text-[10.5px] text-zinc-400 hover:text-zinc-700"
                                        >
                                          取消
                                        </button>
                                      </>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(tag.id)}
                                        className="p-1 rounded-md text-zinc-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors"
                                        title="删除此标签"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Safe Right-Click Context Menu for Tags (Rename / Recolor / Open in New Tab / Confirm Delete) */}
        {ctxMenu &&
          ReactDOM.createPortal(
            <div
              ref={ctxMenuRef}
              style={{
                position: 'fixed',
                left: `${ctxMenu.x}px`,
                top: `${ctxMenu.y}px`,
                width: '216px',
                zIndex: 9999,
              }}
              className="sf-popover-in sf-glass-modal rounded-2xl bg-white dark:bg-[#1a1d26] border border-zinc-200/80 dark:border-[#2c3140] shadow-2xl p-2 select-none text-xs"
            >
              {!ctxMenu.editing ? (
                <div className="space-y-0.5">
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 flex items-center gap-2 border-b border-zinc-100 dark:border-white/[0.06] mb-1">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: ctxMenu.tag.color }}
                    />
                    <span className="truncate">{ctxMenu.tag.name}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onSelectFilter(
                        { type: 'tag', tagId: ctxMenu.tag.id, label: ctxMenu.tag.name },
                        true
                      );
                      setCtxMenu(null);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-zinc-700 dark:text-zinc-200 hover:bg-[#f3f4f7] dark:hover:bg-white/[0.06] text-left"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
                    <span>在新页签中打开</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCtxMenu({ ...ctxMenu, editing: true })}
                    className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-zinc-700 dark:text-zinc-200 hover:bg-[#f3f4f7] dark:hover:bg-white/[0.06] text-left"
                  >
                    <Pencil className="w-3.5 h-3.5 text-zinc-400" />
                    <span>重命名 / 更换颜色</span>
                  </button>

                  {!ctxMenu.confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setCtxMenu({ ...ctxMenu, confirmDelete: true })}
                      className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-left"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>删除此分类标签...</span>
                    </button>
                  ) : (
                    <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 space-y-1.5 mt-1">
                      <div className="text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                        确定删除「{ctxMenu.tag.name}」吗？（不会删除音频文件）
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCtxMenu({ ...ctxMenu, confirmDelete: false })}
                          className="px-2 py-0.5 rounded-md text-[11px] text-zinc-600 dark:text-zinc-300 hover:bg-black/[0.05]"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteTag(ctxMenu.tag.id);
                            setCtxMenu(null);
                          }}
                          className="px-2.5 py-0.5 rounded-md bg-rose-600 text-white text-[11px] font-semibold"
                        >
                          确认删除
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await onRenameTag(ctxMenu.tag.id, ctxMenu.draftName, ctxMenu.draftColor);
                    setCtxMenu(null);
                  }}
                  className="p-1 space-y-2.5"
                >
                  <div className="text-[11px] font-semibold text-zinc-500">编辑分类标签</div>
                  <input
                    type="text"
                    value={ctxMenu.draftName}
                    onChange={(e) => setCtxMenu({ ...ctxMenu, draftName: e.target.value })}
                    autoFocus
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-[#f3f4f7] dark:bg-[#111319] text-zinc-900 dark:text-zinc-100 border border-transparent focus:border-blue-500 focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5">
                    {TAG_COLORS.map((c) => (
                      <button
                        type="button"
                        key={c}
                        onClick={() => setCtxMenu({ ...ctxMenu, draftColor: c })}
                        className={`w-4 h-4 rounded-full transition-transform ${
                          ctxMenu.draftColor === c
                            ? 'scale-115 ring-2 ring-offset-1 ring-zinc-400'
                            : 'opacity-75 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                  <div className="flex justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setCtxMenu(null)}
                      className="px-2.5 py-1 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1 rounded-lg bg-blue-600 text-white font-semibold"
                    >
                      保存
                    </button>
                  </div>
                </form>
              )}
            </div>,
            document.body
          )}
      </aside>
    );
  }
);

Sidebar.displayName = 'Sidebar';
