import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import {
  AudioWaveform,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ExternalLink,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Heart,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FolderRecord,
  TagGroupRecord,
  TagRecord,
  TrackRecord,
} from '../types/soundflow';
import { getDotColor, TAG_COLORS } from '../utils/format';

export type NavFilter =
  | { type: 'all'; label: string }
  | { type: 'uncategorized'; label: string }
  | { type: 'favorites'; label: string }
  | { type: 'clips'; label: string }
  | { type: 'folder'; folderId: number; subDir?: string; label: string }
  | { type: 'group'; groupName: string; label: string }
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
  tagGroups: TagGroupRecord[];
  tags: TagRecord[];
  tracks: TrackRecord[];
  activeFilter: NavFilter;
  onSelectFilter: (filter: NavFilter, openInNewTab?: boolean) => void;
  totalCount: number;
  favoriteCount: number;
  clipCount: number;
  scanningFolderId: number | 'new' | null;
  isDraggingTracks: boolean;
  onAddFolder: () => void;
  onRescanFolder: (folderId: number) => void;
  onRemoveFolder: (folderId: number) => void;
  onCreateTagGroup: (name: string, color?: string) => Promise<void>;
  onRenameTagGroup: (oldName: string, newName: string, newColor?: string) => Promise<void>;
  onDeleteTagGroup: (groupName: string) => Promise<void>;
  onCreateTag: (
    name: string,
    color: string,
    kind: 'category' | 'tag',
    groupName?: string
  ) => Promise<void>;
  onRenameTag: (tagId: number, newName: string, newColor?: string) => Promise<void>;
  onMoveTagToGroup: (tagId: number, groupName: string) => Promise<void>;
  onDeleteTag: (tagId: number) => void;
  onDropTracksToTag: (tagId: number, droppedFilePaths: string[]) => Promise<void>;
  onDropTracksToGroup: (groupName: string, droppedFilePaths: string[]) => Promise<void>;
}

type ContextMenuState =
  | {
      kind: 'tag';
      tag: TagRecord;
      x: number;
      y: number;
      confirmDelete: boolean;
      showMoveList: boolean;
    }
  | {
      kind: 'group';
      groupName: string;
      color: string;
      itemCount: number;
      x: number;
      y: number;
      confirmDelete: boolean;
    };

export const Sidebar: React.FC<SidebarProps> = React.memo(
  ({
    folders,
    tagGroups,
    tags,
    tracks,
    activeFilter,
    onSelectFilter,
    totalCount,
    favoriteCount,
    clipCount,
    scanningFolderId,
    isDraggingTracks,
    onAddFolder,
    onRescanFolder,
    onRemoveFolder,
    onCreateTagGroup,
    onRenameTagGroup,
    onDeleteTagGroup,
    onCreateTag,
    onRenameTag,
    onMoveTagToGroup,
    onDeleteTag,
    onDropTracksToTag,
    onDropTracksToGroup,
  }) => {
    const [expandedFolders, setExpandedFolders] = useState<Record<number, boolean>>({});
    const [groupOpenOverrides, setGroupOpenOverrides] = useState<Record<string, boolean>>({});

    // Eagle quick folder search
    const [showTreeSearch, setShowTreeSearch] = useState(false);
    const [treeQuery, setTreeQuery] = useState('');

    // Eagle inline creation states (zero clunky multi-field forms!)
    const [creatingGroup, setCreatingGroup] = useState(false);
    const [newGroupDraft, setNewGroupDraft] = useState('');

    const [creatingChildInGroup, setCreatingChildInGroup] = useState<string | null>(null);
    const [newChildDraft, setNewChildDraft] = useState('');

    // Eagle double-click / context-menu inline rename states
    const [editingTagId, setEditingTagId] = useState<number | null>(null);
    const [editingGroupName, setEditingGroupName] = useState<string | null>(null);
    const [renameDraft, setRenameDraft] = useState('');

    // Drag-over visual target state
    const [dropHoverTarget, setDropHoverTarget] = useState<string | null>(null);
    const hoverExpandTimerRef = useRef<number | null>(null);

    const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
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

    // Subfolder tree per root local disk folder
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

    // Deduplicated track count per parent group (Eagle shows true unique assets in folder!)
    const uniqueCountByGroup = useMemo(() => {
      const map = new Map<string, number>();
      for (const tr of tracks) {
        if (!tr.tags || tr.tags.length === 0) continue;
        const seenGroups = new Set<string>();
        for (const tg of tr.tags) {
          const g = tg.groupName || '自定义标签';
          if (!seenGroups.has(g)) {
            seenGroups.add(g);
            map.set(g, (map.get(g) ?? 0) + 1);
          }
        }
      }
      return map;
    }, [tracks]);

    // Build complete Eagle folder tree from tagGroups + tags (including empty newly created groups!)
    const eagleTree = useMemo(() => {
      const groupColorMap = new Map<string, { color: string; sortOrder: number }>();
      tagGroups.forEach((g, idx) => {
        groupColorMap.set(g.name, { color: g.color, sortOrder: g.sortOrder ?? idx * 10 });
      });

      const buckets = new Map<string, TagRecord[]>();
      for (const g of tagGroups) {
        buckets.set(g.name, []);
      }
      for (const tg of tags) {
        const g = tg.groupName || '自定义标签';
        if (!buckets.has(g)) {
          buckets.set(g, []);
          groupColorMap.set(g, { color: getDotColor(g), sortOrder: 999 });
        }
        buckets.get(g)!.push(tg);
      }

      const q = treeQuery.trim().toLowerCase();
      const orderedNames = Array.from(buckets.keys()).sort((a, b) => {
        const oa = groupColorMap.get(a)?.sortOrder ?? 999;
        const ob = groupColorMap.get(b)?.sortOrder ?? 999;
        if (oa !== ob) return oa - ob;
        const ia = TAG_GROUP_ORDER.indexOf(a);
        const ib = TAG_GROUP_ORDER.indexOf(b);
        if (ia !== -1 && ib !== -1) return ia - ib;
        return a.localeCompare(b, 'zh-CN');
      });

      const result: Array<{
        groupName: string;
        color: string;
        items: TagRecord[];
        trackCount: number;
      }> = [];

      for (const groupName of orderedNames) {
        const allItems = buckets.get(groupName)!;
        const groupMeta = groupColorMap.get(groupName);
        const color = groupMeta?.color || allItems[0]?.color || '#3b82f6';
        const trackCount = uniqueCountByGroup.get(groupName) ?? 0;

        if (!q) {
          result.push({ groupName, color, items: allItems, trackCount });
        } else {
          const groupMatches = groupName.toLowerCase().includes(q);
          const matchedItems = allItems.filter((it) => it.name.toLowerCase().includes(q));
          if (groupMatches || matchedItems.length > 0) {
            result.push({
              groupName,
              color,
              items: groupMatches ? allItems : matchedItems,
              trackCount,
            });
          }
        }
      }
      return result;
    }, [tagGroups, tags, uniqueCountByGroup, treeQuery]);

    const isGroupOpen = (
      groupName: string,
      items: TagRecord[],
      trackCount: number,
      idx: number
    ) => {
      if (treeQuery.trim()) return true;
      if (creatingChildInGroup === groupName) return true;
      if (groupOpenOverrides[groupName] !== undefined) {
        return groupOpenOverrides[groupName];
      }
      if (activeFilter.type === 'group' && activeFilter.groupName === groupName) {
        return true;
      }
      if (activeFilter.type === 'tag' && items.some((t) => t.id === activeFilter.tagId)) {
        return true;
      }
      if (idx === 0 || trackCount > 0 || items.length === 0) {
        return true;
      }
      return false;
    };

    const allGroupsOpen =
      eagleTree.length > 0 &&
      eagleTree.every((g, i) => isGroupOpen(g.groupName, g.items, g.trackCount, i));

    const handleToggleAllGroups = () => {
      const nextOpen = !allGroupsOpen;
      const nextMap: Record<string, boolean> = {};
      for (const g of eagleTree) {
        nextMap[g.groupName] = nextOpen;
      }
      setGroupOpenOverrides(nextMap);
    };

    const commitCreateGroup = async () => {
      const trimmed = newGroupDraft.trim();
      setCreatingGroup(false);
      setNewGroupDraft('');
      if (!trimmed) return;
      const color = TAG_COLORS[eagleTree.length % TAG_COLORS.length];
      await onCreateTagGroup(trimmed, color);
      setGroupOpenOverrides((p) => ({ ...p, [trimmed]: true }));
    };

    const startCreateChildInGroup = (groupName: string, e?: React.MouseEvent) => {
      e?.stopPropagation();
      setGroupOpenOverrides((p) => ({ ...p, [groupName]: true }));
      setCreatingChildInGroup(groupName);
      setNewChildDraft('');
      setCtxMenu(null);
    };

    const commitCreateChild = async (groupName: string, groupColor: string) => {
      const trimmed = newChildDraft.trim();
      setCreatingChildInGroup(null);
      setNewChildDraft('');
      if (!trimmed) return;
      await onCreateTag(trimmed, groupColor, 'category', groupName);
    };

    const commitRenameTag = async (tag: TagRecord) => {
      const trimmed = renameDraft.trim();
      setEditingTagId(null);
      if (!trimmed || trimmed === tag.name) return;
      await onRenameTag(tag.id, trimmed);
    };

    const commitRenameGroup = async (oldName: string) => {
      const trimmed = renameDraft.trim();
      setEditingGroupName(null);
      if (!trimmed || trimmed === oldName) return;
      await onRenameTagGroup(oldName, trimmed);
    };

    const openTagContextMenu = (e: React.MouseEvent, tag: TagRecord) => {
      e.preventDefault();
      e.stopPropagation();
      const menuW = 224;
      const menuH = 260;
      const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 8));
      const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8));
      setCtxMenu({
        kind: 'tag',
        tag,
        x,
        y,
        confirmDelete: false,
        showMoveList: false,
      });
    };

    const openGroupContextMenu = (
      e: React.MouseEvent,
      groupName: string,
      color: string,
      itemCount: number
    ) => {
      e.preventDefault();
      e.stopPropagation();
      const menuW = 224;
      const menuH = 240;
      const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 8));
      const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8));
      setCtxMenu({
        kind: 'group',
        groupName,
        color,
        itemCount,
        x,
        y,
        confirmDelete: false,
      });
    };

    const extractDroppedPaths = (e: React.DragEvent): string[] => {
      const files = Array.from(e.dataTransfer.files || []);
      const paths: string[] = [];
      for (const f of files) {
        try {
          const p = window.soundflow.getPathForFile(f);
          if (p) paths.push(p);
        } catch {
          // ignore
        }
      }
      return paths;
    };

    const navItemClass = (active: boolean) =>
      `group flex items-center justify-between w-full px-3 py-1.5 rounded-2xl text-[13px] transition-all active:scale-[0.985] cursor-pointer ${
        active
          ? 'sf-nav-active bg-white dark:bg-[#1e222d] text-zinc-900 dark:text-zinc-100 font-semibold shadow-[0_1px_3px_rgba(15,23,42,0.07)] ring-1 ring-black/[0.04] dark:ring-white/[0.08]'
          : 'text-zinc-600 dark:text-zinc-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.045] hover:text-zinc-900 dark:hover:text-zinc-100 font-medium'
      }`;

    const countClass = (active: boolean) =>
      `text-[11.5px] tabular-nums transition-colors ${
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

        <div className="flex-1 overflow-y-auto px-2.5 pt-1 pb-5 space-y-4">
          {/* Section 1: Eagle Smart Library Views (全部 / 未分类 / 收藏 / 已截取片段) */}
          <div>
            <div className="px-2.5 mb-1 text-[11px] font-semibold tracking-wider text-zinc-400 dark:text-zinc-500 uppercase">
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

          {/* Section 2: Local Indexed Disk Folders */}
          <div>
            <div className="px-2.5 mb-1 flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-zinc-400 dark:text-zinc-500 uppercase">
                本地源目录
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
                className="w-full py-2.5 px-3 rounded-2xl bg-white/60 dark:bg-[#171921] hover:bg-white dark:hover:bg-[#1c1f29] border border-dashed border-zinc-300/90 dark:border-zinc-700 hover:border-blue-400 text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 flex items-center justify-center gap-2 transition-colors"
              >
                <FolderPlus className="w-3.5 h-3.5 text-blue-500" />
                <span className="font-medium">添加本地文件夹</span>
              </button>
            ) : (
              <div className="space-y-0.5">
                {folders.map((folder) => {
                  const isRootActive =
                    activeFilter.type === 'folder' &&
                    activeFilter.folderId === folder.id &&
                    !activeFilter.subDir;
                  const isScanning = scanningFolderId === folder.id;
                  const subDirs = subDirsByFolder.get(folder.id) ?? [];
                  const isExpanded = expandedFolders[folder.id] ?? false;

                  return (
                    <div key={folder.id}>
                      <div
                        className={`group flex items-center justify-between w-full px-2 py-1.5 rounded-2xl text-[13.5px] cursor-pointer active:scale-[0.985] transition-all ${
                          isRootActive
                            ? 'sf-nav-active bg-white dark:bg-[#1e222d] text-zinc-900 dark:text-zinc-100 font-semibold shadow-[0_1px_3px_rgba(15,23,42,0.07)] ring-1 ring-black/[0.04] dark:ring-white/[0.08]'
                            : 'font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.045] hover:text-zinc-900 dark:hover:text-zinc-100'
                        }`}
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
                          {subDirs.length > 0 ? (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedFolders((p) => ({ ...p, [folder.id]: !isExpanded }));
                              }}
                              className="w-5 h-5 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-center text-zinc-400 shrink-0"
                            >
                              <ChevronRight
                                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                  isExpanded ? 'rotate-90' : ''
                                }`}
                              />
                            </button>
                          ) : (
                            <span className="w-5 shrink-0" />
                          )}
                          <Folder className="w-4 h-4 shrink-0 text-amber-500/90 fill-amber-500/15" />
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

                      {subDirs.length > 0 && (
                        <div className={`sf-accordion-grid ${isExpanded ? 'is-open' : ''}`}>
                          <div className="sf-accordion-inner">
                            <div className="ml-[18px] pl-2.5 mt-0.5 mb-1 border-l border-zinc-200/85 dark:border-white/[0.08] space-y-0.5">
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
                                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl text-[12.5px] cursor-pointer active:scale-[0.985] transition-all ${
                                      subActive
                                        ? 'sf-nav-active bg-white dark:bg-[#1e222d] text-zinc-900 dark:text-zinc-100 font-semibold shadow-2xs ring-1 ring-black/[0.04] dark:ring-white/[0.07]'
                                        : 'text-zinc-600 dark:text-zinc-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-zinc-900 dark:hover:text-zinc-100'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <Folder
                                        className="w-3.5 h-3.5 shrink-0"
                                        style={{
                                          color: getDotColor(sub.subDir),
                                          fill: `${getDotColor(sub.subDir)}22`,
                                        }}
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

          {/* Section 3: EAGLE-STYLE COLORED FOLDER & SUBFOLDER TREE */}
          <div>
            <div className="px-2.5 mb-1 flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-zinc-400 dark:text-zinc-500 uppercase">
                分类文件夹 ({tags.length})
              </span>
              <div className="flex items-center gap-0.5">
                <button
                  onClick={() => {
                    setShowTreeSearch((s) => !s);
                    if (showTreeSearch) setTreeQuery('');
                  }}
                  title="快速筛选文件夹"
                  className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors ${
                    showTreeSearch || treeQuery
                      ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                      : 'hover:bg-black/[0.06] dark:hover:bg-white/[0.06] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
                  }`}
                >
                  <Search className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={handleToggleAllGroups}
                  title={allGroupsOpen ? '全部收起' : '全部展开'}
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
                    setCreatingGroup(true);
                    setNewGroupDraft('');
                  }}
                  title="新建顶级分组文件夹"
                  className="w-6 h-6 rounded-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.06] text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 flex items-center justify-center transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Eagle Quick Folder Filter Bar */}
            {showTreeSearch && (
              <div className="px-1 mb-2 relative">
                <Search className="w-3 h-3 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={treeQuery}
                  onChange={(e) => setTreeQuery(e.target.value)}
                  placeholder="快速查找分组..."
                  autoFocus
                  className="w-full pl-7 pr-6 py-1 text-xs rounded-xl bg-black/[0.045] dark:bg-white/[0.06] text-zinc-800 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                {treeQuery && (
                  <button
                    type="button"
                    onClick={() => setTreeQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            {/* Drag-to-classify hint banner when dragging audio cards */}
            {isDraggingTracks && (
              <div className="mx-1 mb-2 px-2.5 py-1 rounded-xl bg-blue-500/12 border border-blue-400/35 text-[11px] text-blue-700 dark:text-blue-300 font-medium flex items-center gap-1.5">
                <FolderInput className="w-3.5 h-3.5 shrink-0" />
                <span>松开归入对应文件夹</span>
              </div>
            )}

            {/* Eagle Inline New Top-Level Group Input Row */}
            {creatingGroup && (
              <div className="mb-1 px-2 py-1 rounded-xl bg-white dark:bg-[#1d212c] ring-2 ring-blue-500 flex items-center gap-2">
                <Folder className="w-4 h-4 text-blue-500 fill-blue-500/20 shrink-0" />
                <input
                  type="text"
                  value={newGroupDraft}
                  onChange={(e) => setNewGroupDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitCreateGroup();
                    if (e.key === 'Escape') {
                      setCreatingGroup(false);
                      setNewGroupDraft('');
                    }
                  }}
                  onBlur={commitCreateGroup}
                  placeholder="输入新分组名，回车创建..."
                  autoFocus
                  className="w-full bg-transparent text-[13px] text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none"
                />
              </div>
            )}

            <div className="space-y-0.5">
              {eagleTree.map(({ groupName, color, items, trackCount }, idx) => {
                const open = isGroupOpen(groupName, items, trackCount, idx);
                const isGroupSelected =
                  activeFilter.type === 'group' && activeFilter.groupName === groupName;
                const hasActiveChild =
                  activeFilter.type === 'tag' &&
                  items.some((t) => t.id === activeFilter.tagId);
                const isEditingThisGroup = editingGroupName === groupName;
                const isDropTargetGroup = dropHoverTarget === `group:${groupName}`;

                return (
                  <div key={groupName}>
                    {/* EAGLE PARENT FOLDER ROW: Chevron toggles expand; Row click filters entire group! */}
                    <div
                      onClick={(e) => {
                        if (isEditingThisGroup) return;
                        onSelectFilter(
                          { type: 'group', groupName, label: groupName },
                          e.ctrlKey || e.metaKey
                        );
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditingGroupName(groupName);
                        setRenameDraft(groupName);
                      }}
                      onContextMenu={(e) =>
                        openGroupContextMenu(e, groupName, color, items.length)
                      }
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const key = `group:${groupName}`;
                        if (dropHoverTarget !== key) {
                          setDropHoverTarget(key);
                          if (!open) {
                            if (hoverExpandTimerRef.current) {
                              window.clearTimeout(hoverExpandTimerRef.current);
                            }
                            hoverExpandTimerRef.current = window.setTimeout(() => {
                              setGroupOpenOverrides((p) => ({ ...p, [groupName]: true }));
                            }, 380);
                          }
                        }
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                          setDropHoverTarget((cur) =>
                            cur === `group:${groupName}` ? null : cur
                          );
                          if (hoverExpandTimerRef.current) {
                            window.clearTimeout(hoverExpandTimerRef.current);
                            hoverExpandTimerRef.current = null;
                          }
                        }
                      }}
                      onDrop={async (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setDropHoverTarget(null);
                        if (hoverExpandTimerRef.current) {
                          window.clearTimeout(hoverExpandTimerRef.current);
                          hoverExpandTimerRef.current = null;
                        }
                        const movedTagIdStr = e.dataTransfer.getData(
                          'application/x-soundflow-tag'
                        );
                        if (movedTagIdStr) {
                          await onMoveTagToGroup(Number(movedTagIdStr), groupName);
                          setGroupOpenOverrides((p) => ({ ...p, [groupName]: true }));
                          return;
                        }
                        const droppedPaths = extractDroppedPaths(e);
                        await onDropTracksToGroup(groupName, droppedPaths);
                      }}
                      role="button"
                      tabIndex={0}
                      title="单击查看该组全部音频 · 双击重命名 · 右键更多管理 · 可直接拖入音频或子文件夹"
                      className={`group flex items-center justify-between px-2 py-1.5 rounded-2xl text-[13.5px] cursor-pointer active:scale-[0.985] transition-all ${
                        isDropTargetGroup
                          ? 'bg-blue-500/15 ring-2 ring-blue-500 text-blue-700 dark:text-blue-300 font-semibold'
                          : isGroupSelected
                          ? 'sf-nav-active bg-white dark:bg-[#1e222d] text-zinc-900 dark:text-zinc-100 font-semibold shadow-[0_1px_3px_rgba(15,23,42,0.07)] ring-1 ring-black/[0.04] dark:ring-white/[0.08]'
                          : hasActiveChild && !open
                          ? 'bg-blue-50/70 dark:bg-blue-500/12 text-blue-700 dark:text-blue-300 font-semibold'
                          : 'font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.045]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        {/* Separate Chevron Hit Target */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setGroupOpenOverrides((p) => ({ ...p, [groupName]: !open }));
                          }}
                          className="w-5 h-5 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-center text-zinc-400 shrink-0"
                          title={open ? '收起子文件夹' : '展开子文件夹'}
                        >
                          <ChevronRight
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${
                              open ? 'rotate-90' : ''
                            }`}
                          />
                        </button>

                        {open ? (
                          <FolderOpen
                            className="w-4 h-4 shrink-0 transition-colors"
                            style={{ color, fill: `${color}24` }}
                          />
                        ) : (
                          <Folder
                            className="w-4 h-4 shrink-0 transition-colors"
                            style={{ color, fill: `${color}24` }}
                          />
                        )}

                        {isEditingThisGroup ? (
                          <input
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRenameGroup(groupName);
                              if (e.key === 'Escape') setEditingGroupName(null);
                            }}
                            onBlur={() => commitRenameGroup(groupName)}
                            autoFocus
                            onFocus={(e) => e.currentTarget.select()}
                            className="w-full px-1.5 py-0.2 rounded bg-white dark:bg-[#111319] ring-1 ring-blue-500 text-[13px] font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none"
                          />
                        ) : (
                          <span className="truncate">{groupName}</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0 ml-1">
                        {/* Eagle Hover '+' Add Subfolder Button */}
                        <button
                          type="button"
                          onClick={(e) => startCreateChildInGroup(groupName, e)}
                          title={`在「${groupName}」下新建子分类`}
                          className="opacity-0 group-hover:opacity-100 w-5 h-5 rounded-md hover:bg-black/[0.07] dark:hover:bg-white/[0.1] text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 flex items-center justify-center transition-opacity"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        {trackCount > 0 && (
                          <span className={countClass(isGroupSelected)}>{trackCount}</span>
                        )}
                      </div>
                    </div>

                    {/* EAGLE SUBFOLDER CHILDREN + INLINE CREATE INPUT */}
                    <div className={`sf-accordion-grid ${open ? 'is-open' : ''}`}>
                      <div className="sf-accordion-inner">
                        <div className="ml-[18px] pl-2.5 mt-0.5 mb-1 border-l border-zinc-200/85 dark:border-white/[0.08] space-y-0.5">
                          {creatingChildInGroup === groupName && (
                            <div className="px-2 py-1 rounded-xl bg-white dark:bg-[#1d212c] ring-2 ring-blue-500 flex items-center gap-2">
                              <Folder
                                className="w-3.5 h-3.5 shrink-0"
                                style={{ color, fill: `${color}24` }}
                              />
                              <input
                                type="text"
                                value={newChildDraft}
                                onChange={(e) => setNewChildDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitCreateChild(groupName, color);
                                  if (e.key === 'Escape') {
                                    setCreatingChildInGroup(null);
                                    setNewChildDraft('');
                                  }
                                }}
                                onBlur={() => commitCreateChild(groupName, color)}
                                placeholder="子分类名称，回车确认..."
                                autoFocus
                                className="w-full bg-transparent text-[12.5px] text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none"
                              />
                            </div>
                          )}

                          {items.length === 0 && creatingChildInGroup !== groupName && (
                            <button
                              type="button"
                              onClick={(e) => startCreateChildInGroup(groupName, e)}
                              className="w-full px-2.5 py-1 rounded-xl text-[11.5px] text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-black/[0.03] dark:hover:bg-white/[0.03] flex items-center gap-1.5 text-left transition-colors"
                            >
                              <Plus className="w-3 h-3" />
                              <span>新建子分类...</span>
                            </button>
                          )}

                          {items.map((tag) => {
                            const isActive =
                              activeFilter.type === 'tag' && activeFilter.tagId === tag.id;
                            const isEditingThisTag = editingTagId === tag.id;
                            const isDropTargetTag = dropHoverTarget === `tag:${tag.id}`;

                            return (
                              <div
                                key={tag.id}
                                draggable={!isEditingThisTag}
                                onDragStart={(e) => {
                                  e.stopPropagation();
                                  e.dataTransfer.setData(
                                    'application/x-soundflow-tag',
                                    String(tag.id)
                                  );
                                  e.dataTransfer.effectAllowed = 'move';
                                }}
                                onDragOver={(e) => {
                                  // Only accept audio track drops onto child folders (not tag-onto-tag)
                                  if (
                                    e.dataTransfer.types.includes('application/x-soundflow-tag')
                                  ) {
                                    return;
                                  }
                                  e.preventDefault();
                                  e.stopPropagation();
                                  const key = `tag:${tag.id}`;
                                  if (dropHoverTarget !== key) setDropHoverTarget(key);
                                }}
                                onDragLeave={(e) => {
                                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                                    setDropHoverTarget((cur) =>
                                      cur === `tag:${tag.id}` ? null : cur
                                    );
                                  }
                                }}
                                onDrop={async (e) => {
                                  if (
                                    e.dataTransfer.types.includes('application/x-soundflow-tag')
                                  ) {
                                    return;
                                  }
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setDropHoverTarget(null);
                                  const droppedPaths = extractDroppedPaths(e);
                                  await onDropTracksToTag(tag.id, droppedPaths);
                                }}
                                onClick={(e) => {
                                  if (isEditingThisTag) return;
                                  onSelectFilter(
                                    { type: 'tag', tagId: tag.id, label: tag.name },
                                    e.ctrlKey || e.metaKey
                                  );
                                }}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  setEditingTagId(tag.id);
                                  setRenameDraft(tag.name);
                                }}
                                onContextMenu={(e) => openTagContextMenu(e, tag)}
                                role="button"
                                tabIndex={0}
                                title="单击筛选 · 双击重命名 · 拖拽可移动分组 · 将音效拖入此项即可归类"
                                className={`group flex items-center justify-between px-2.5 py-1.5 rounded-xl text-[12.5px] cursor-pointer active:scale-[0.985] transition-all ${
                                  isDropTargetTag
                                    ? 'bg-blue-500/15 ring-2 ring-blue-500 text-blue-700 dark:text-blue-300 font-semibold scale-[1.01]'
                                    : isActive
                                    ? 'sf-nav-active bg-white dark:bg-[#1e222d] text-zinc-900 dark:text-zinc-100 font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.06)] ring-1 ring-black/[0.04] dark:ring-white/[0.08]'
                                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.045] hover:text-zinc-900 dark:hover:text-zinc-100'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                  <Folder
                                    className="w-3.5 h-3.5 shrink-0"
                                    style={{
                                      color: tag.color,
                                      fill: `${tag.color}22`,
                                    }}
                                  />
                                  {isEditingThisTag ? (
                                    <input
                                      type="text"
                                      value={renameDraft}
                                      onChange={(e) => setRenameDraft(e.target.value)}
                                      onClick={(e) => e.stopPropagation()}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') commitRenameTag(tag);
                                        if (e.key === 'Escape') setEditingTagId(null);
                                      }}
                                      onBlur={() => commitRenameTag(tag)}
                                      autoFocus
                                      onFocus={(e) => e.currentTarget.select()}
                                      className="w-full px-1.5 py-0.2 rounded bg-white dark:bg-[#111319] ring-1 ring-blue-500 text-[12.5px] font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none"
                                    />
                                  ) : (
                                    <span className="truncate">{tag.name}</span>
                                  )}
                                </div>

                                {isDropTargetTag ? (
                                  <span className="ml-1.5 px-1.5 py-0.2 rounded-full bg-blue-600 text-white text-[10px] font-semibold shrink-0">
                                    + 归入
                                  </span>
                                ) : tag.trackCount > 0 ? (
                                  <span className={`ml-2 shrink-0 ${countClass(isActive)}`}>
                                    {tag.trackCount}
                                  </span>
                                ) : null}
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

        {/* EAGLE-STYLE RIGHT-CLICK CONTEXT MENU (Supports both Parent Groups & Child Subfolders!) */}
        {ctxMenu &&
          ReactDOM.createPortal(
            <div
              ref={ctxMenuRef}
              style={{
                position: 'fixed',
                left: `${ctxMenu.x}px`,
                top: `${ctxMenu.y}px`,
                width: '228px',
                zIndex: 9999,
              }}
              className="sf-popover-in sf-glass-modal rounded-2xl bg-white dark:bg-[#1a1d26] border border-zinc-200/80 dark:border-[#2c3140] shadow-2xl p-2 select-none text-xs"
            >
              {ctxMenu.kind === 'group' ? (
                <div className="space-y-0.5">
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 flex items-center gap-2 border-b border-zinc-100 dark:border-white/[0.06] mb-1">
                    <Folder
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: ctxMenu.color, fill: `${ctxMenu.color}28` }}
                    />
                    <span className="truncate">{ctxMenu.groupName}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => startCreateChildInGroup(ctxMenu.groupName)}
                    className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-zinc-700 dark:text-zinc-200 hover:bg-[#f3f4f7] dark:hover:bg-white/[0.06] text-left"
                  >
                    <FolderPlus className="w-3.5 h-3.5 text-blue-500" />
                    <span>新建子分类</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onSelectFilter(
                        {
                          type: 'group',
                          groupName: ctxMenu.groupName,
                          label: ctxMenu.groupName,
                        },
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
                    onClick={() => {
                      setEditingGroupName(ctxMenu.groupName);
                      setRenameDraft(ctxMenu.groupName);
                      setCtxMenu(null);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-zinc-700 dark:text-zinc-200 hover:bg-[#f3f4f7] dark:hover:bg-white/[0.06] text-left"
                  >
                    <Pencil className="w-3.5 h-3.5 text-zinc-400" />
                    <span>重命名分组</span>
                  </button>

                  {/* Eagle 1-Click Folder Color Swatches */}
                  <div className="px-2.5 py-2 border-t border-b border-zinc-100 dark:border-white/[0.06] my-1">
                    <div className="text-[10.5px] text-zinc-400 mb-1.5">文件夹颜色</div>
                    <div className="flex items-center justify-between">
                      {TAG_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={async () => {
                            await onRenameTagGroup(ctxMenu.groupName, ctxMenu.groupName, c);
                            setCtxMenu(null);
                          }}
                          className={`w-4 h-4 rounded-full transition-transform ${
                            ctxMenu.color === c
                              ? 'scale-115 ring-2 ring-offset-1 ring-zinc-400'
                              : 'opacity-80 hover:opacity-100 hover:scale-110'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>

                  {!ctxMenu.confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setCtxMenu({ ...ctxMenu, confirmDelete: true })}
                      className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-left"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>删除此分组...</span>
                    </button>
                  ) : (
                    <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 space-y-1.5 mt-1">
                      <div className="text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                        确定删除分组「{ctxMenu.groupName}」及其 {ctxMenu.itemCount}{' '}
                        个子分类？（不删除本地音频文件）
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCtxMenu({ ...ctxMenu, confirmDelete: false })}
                          className="px-2 py-0.5 rounded-md text-[11px] text-zinc-600 dark:text-zinc-300"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteTagGroup(ctxMenu.groupName);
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
                <div className="space-y-0.5">
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 flex items-center gap-2 border-b border-zinc-100 dark:border-white/[0.06] mb-1">
                    <Folder
                      className="w-3.5 h-3.5 shrink-0"
                      style={{
                        color: ctxMenu.tag.color,
                        fill: `${ctxMenu.tag.color}28`,
                      }}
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
                    onClick={() => {
                      setEditingTagId(ctxMenu.tag.id);
                      setRenameDraft(ctxMenu.tag.name);
                      setCtxMenu(null);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-zinc-700 dark:text-zinc-200 hover:bg-[#f3f4f7] dark:hover:bg-white/[0.06] text-left"
                  >
                    <Pencil className="w-3.5 h-3.5 text-zinc-400" />
                    <span>重命名（或直接双击）</span>
                  </button>

                  {/* Move Subfolder to Another Group */}
                  <button
                    type="button"
                    onClick={() =>
                      setCtxMenu({ ...ctxMenu, showMoveList: !ctxMenu.showMoveList })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between text-zinc-700 dark:text-zinc-200 hover:bg-[#f3f4f7] dark:hover:bg-white/[0.06] text-left"
                  >
                    <span className="flex items-center gap-2">
                      <FolderInput className="w-3.5 h-3.5 text-zinc-400" />
                      <span>移动到其他分组</span>
                    </span>
                    <ChevronRight
                      className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${
                        ctxMenu.showMoveList ? 'rotate-90' : ''
                      }`}
                    />
                  </button>

                  {ctxMenu.showMoveList && (
                    <div className="mx-1 p-1 rounded-xl bg-[#f4f5f8] dark:bg-[#12141c] max-h-32 overflow-y-auto space-y-0.5">
                      {eagleTree
                        .filter((g) => g.groupName !== ctxMenu.tag.groupName)
                        .map((g) => (
                          <button
                            key={g.groupName}
                            type="button"
                            onClick={async () => {
                              await onMoveTagToGroup(ctxMenu.tag.id, g.groupName);
                              setGroupOpenOverrides((p) => ({ ...p, [g.groupName]: true }));
                              setCtxMenu(null);
                            }}
                            className="w-full px-2 py-1 rounded-lg text-[11.5px] text-zinc-700 dark:text-zinc-300 hover:bg-white dark:hover:bg-white/[0.08] flex items-center gap-2 text-left"
                          >
                            <Folder
                              className="w-3 h-3 shrink-0"
                              style={{ color: g.color, fill: `${g.color}24` }}
                            />
                            <span className="truncate">{g.groupName}</span>
                          </button>
                        ))}
                    </div>
                  )}

                  {/* Eagle 1-Click Folder Color Swatches */}
                  <div className="px-2.5 py-2 border-t border-b border-zinc-100 dark:border-white/[0.06] my-1">
                    <div className="text-[10.5px] text-zinc-400 mb-1.5">文件夹颜色</div>
                    <div className="flex items-center justify-between">
                      {TAG_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={async () => {
                            await onRenameTag(ctxMenu.tag.id, ctxMenu.tag.name, c);
                            setCtxMenu(null);
                          }}
                          className={`w-4 h-4 rounded-full transition-transform ${
                            ctxMenu.tag.color === c
                              ? 'scale-115 ring-2 ring-offset-1 ring-zinc-400'
                              : 'opacity-80 hover:opacity-100 hover:scale-110'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>

                  {!ctxMenu.confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setCtxMenu({ ...ctxMenu, confirmDelete: true })}
                      className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-left"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>删除此分类...</span>
                    </button>
                  ) : (
                    <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 space-y-1.5 mt-1">
                      <div className="text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                        确定删除「{ctxMenu.tag.name}」吗？（不会删除本地音频文件）
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCtxMenu({ ...ctxMenu, confirmDelete: false })}
                          className="px-2 py-0.5 rounded-md text-[11px] text-zinc-600 dark:text-zinc-300"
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
              )}
            </div>,
            document.body
          )}
      </aside>
    );
  }
);

Sidebar.displayName = 'Sidebar';
