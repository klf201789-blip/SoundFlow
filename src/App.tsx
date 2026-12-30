import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FolderPlus, Plus, X } from 'lucide-react';
import { Sidebar, type NavFilter } from './components/Sidebar';
import { TopBar, type SortKey, type ViewMode } from './components/TopBar';
import { TrackList } from './components/TrackList';
import { InspectorPanel } from './components/InspectorPanel';
import { WaveformDock, type WaveformDockHandle } from './components/WaveformDock';
import { SettingsModal } from './components/SettingsModal';
import { UpdateModal } from './components/UpdateModal';
import { ToastStack, type ToastItem } from './components/ToastStack';
import type {
  AppSettings,
  FolderRecord,
  TagGroupRecord,
  TagRecord,
  ThemeMode,
  TrackRecord,
  UpdateInfo,
} from './types/soundflow';
import { audioVisualStore } from './utils/audioBus';
import { getDotColor } from './utils/format';
import { matchesQuery, naturalCollator } from './utils/search';
import { DEFAULT_THEME, resolveTheme } from './utils/theme';

interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface WorkspaceTab {
  id: string;
  filter: NavFilter;
  searchQuery: string;
}

export default function App() {
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [tagGroups, setTagGroups] = useState<TagGroupRecord[]>([]);
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [tracks, setTracks] = useState<TrackRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    exportDir: '',
    ffmpegPath: 'ffmpeg',
    defaultExportFormat: 'wav',
    hoverPreview: true,
    fontScale: 1,
    itemScale: 1,
    theme: DEFAULT_THEME,
  });
  const [ffmpegAvailable, setFfmpegAvailable] = useState(true);

  const [tabs, setTabs] = useState<WorkspaceTab[]>([
    { id: 'tab-1', filter: { type: 'all', label: '全部音频' }, searchQuery: '' },
  ]);
  const [activeTabId, setActiveTabId] = useState('tab-1');

  const [formatFilter, setFormatFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [sortBy, setSortBy] = useState<SortKey>('name');
  const [showInspector, setShowInspector] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [appVersion, setAppVersion] = useState('1.2.6');
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);

  const [selectedTrackId, setSelectedTrackId] = useState<number | null>(null);
  const [selectedTrackIds, setSelectedTrackIds] = useState<Set<number>>(() => new Set());
  const [isDraggingTracks, setIsDraggingTracks] = useState(false);
  const draggingTrackIdsRef = useRef<number[] | null>(null);
  const [autoPlaySignal, setAutoPlaySignal] = useState(0);
  const [initialSeekRatio, setInitialSeekRatio] = useState<number | undefined>(undefined);
  const [dockPlaying, setDockPlaying] = useState(false);

  // Dedicated zero-rerender 60fps hover preview audio engine
  const hoverAudioRef = useRef<HTMLAudioElement | null>(null);
  const hoverRafRef = useRef<number | null>(null);
  const hoverTrackIdRef = useRef<number | null>(null);
  const [hoverPlayingId, setHoverPlayingId] = useState<number | null>(null);

  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [scanningFolderId, setScanningFolderId] = useState<number | 'new' | null>(null);
  const [isDraggingFolderOver, setIsDraggingFolderOver] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const waveformRef = useRef<WaveformDockHandle | null>(null);
  const dockPlayingRef = useRef(false);
  dockPlayingRef.current = dockPlaying;
  const selectedTrackIdRef = useRef<number | null>(null);
  selectedTrackIdRef.current = selectedTrackId;

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId]
  );
  const activeFilter = activeTab.filter;
  const searchQuery = activeTab.searchQuery;

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: 'info' | 'success' | 'error' = 'info') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-4), { id, message, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3400);
    },
    []
  );

  const applyFontScaleDom = useCallback((scale: number) => {
    const safe = Number.isFinite(scale) ? Math.max(0.85, Math.min(1.35, scale)) : 1;
    document.documentElement.style.setProperty('--sf-font-scale', String(safe));
  }, []);

  const applyThemeDom = useCallback((theme: ThemeMode) => {
    const isDarkLike = theme === 'dark' || theme === 'glass-dark';
    document.documentElement.classList.toggle('dark', isDarkLike);
    document.documentElement.setAttribute('data-theme', theme);
  }, []);

  const reloadLibrary = useCallback(async () => {
    const snapshot = await window.soundflow.getLibrary();
    audioVisualStore.setInitialPeaks(snapshot.tracks);
    setFolders(snapshot.folders);
    setTagGroups(snapshot.tagGroups || []);
    setTags(snapshot.tags);
    setTracks(snapshot.tracks);
    const theme = resolveTheme(snapshot.settings.theme);
    setSettings({ ...snapshot.settings, theme });
    setFfmpegAvailable(snapshot.ffmpegAvailable);
    applyFontScaleDom(snapshot.settings.fontScale || 1);
    applyThemeDom(theme);
  }, [applyFontScaleDom, applyThemeDom]);

  useEffect(() => {
    const clearDragIfReleased = (e: MouseEvent) => {
      if (draggingTrackIdsRef.current !== null && e.buttons === 0) {
        draggingTrackIdsRef.current = null;
        setIsDraggingTracks(false);
      }
    };
    window.addEventListener('mousemove', clearDragIfReleased);
    window.addEventListener('mouseup', clearDragIfReleased);
    return () => {
      window.removeEventListener('mousemove', clearDragIfReleased);
      window.removeEventListener('mouseup', clearDragIfReleased);
    };
  }, []);

  useEffect(() => {
    reloadLibrary();
    // Update peaks directly in audioVisualStore — ZERO setTracks() calls, ZERO 6500-item re-sorts!
    const offPeaks = window.soundflow.onPeaksUpdated((batch) => {
      audioVisualStore.updatePeaksBatch(batch);
    });
    return () => {
      offPeaks();
    };
  }, [reloadLibrary]);

  useEffect(() => {
    if (hoverAudioRef.current) {
      hoverAudioRef.current.volume = muted ? 0 : volume;
    }
  }, [volume, muted]);

  const stopHoverRaf = useCallback(() => {
    if (hoverRafRef.current !== null) {
      window.cancelAnimationFrame(hoverRafRef.current);
      hoverRafRef.current = null;
    }
  }, []);

  const startHoverRaf = useCallback(() => {
    stopHoverRaf();
    const tick = () => {
      const audio = hoverAudioRef.current;
      const tid = hoverTrackIdRef.current;
      if (!audio || audio.paused || tid === null) {
        hoverRafRef.current = null;
        return;
      }
      const ratio = audio.duration > 0 ? audio.currentTime / audio.duration : 0;
      audioVisualStore.emitProgress(tid, ratio, true);
      hoverRafRef.current = window.requestAnimationFrame(tick);
    };
    hoverRafRef.current = window.requestAnimationFrame(tick);
  }, [stopHoverRaf]);

  const stopHoverAudio = useCallback(() => {
    stopHoverRaf();
    const audio = hoverAudioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    const prevId = hoverTrackIdRef.current;
    hoverTrackIdRef.current = null;
    setHoverPlayingId((cur) => (cur !== null ? null : cur));
    if (prevId !== null && !dockPlayingRef.current) {
      audioVisualStore.emitProgress(prevId, 0, false);
    }
  }, [stopHoverRaf]);

  const handleHoverStart = useCallback(
    (track: TrackRecord) => {
      if (!settings.hoverPreview || dockPlayingRef.current) return;
      const audio = hoverAudioRef.current;
      if (!audio) return;

      stopHoverRaf();
      hoverTrackIdRef.current = track.id;
      setHoverPlayingId(track.id);
      audioVisualStore.emitProgress(track.id, 0, true);

      audio.src = window.soundflow.getMediaUrl(track.filePath);
      audio.currentTime = 0;
      audio
        .play()
        .then(() => {
          if (hoverTrackIdRef.current === track.id) {
            startHoverRaf();
          }
        })
        .catch(() => {});
    },
    [settings.hoverPreview, startHoverRaf, stopHoverRaf]
  );

  const handleHoverEnd = useCallback(() => {
    stopHoverAudio();
  }, [stopHoverAudio]);

  const handleDockProgressChange = useCallback((ratio: number) => {
    const sid = selectedTrackIdRef.current;
    if (sid !== null) {
      audioVisualStore.emitProgress(sid, ratio, dockPlayingRef.current);
    }
  }, []);

  const handleDockPlayStateChange = useCallback((playing: boolean) => {
    setDockPlaying(playing);
    dockPlayingRef.current = playing;
    const sid = selectedTrackIdRef.current;
    if (!playing && sid !== null) {
      const cur = audioVisualStore.getTrackState(sid);
      audioVisualStore.emitProgress(sid, cur.progress, false);
    }
  }, []);

  const updateActiveTab = useCallback(
    (patch: Partial<WorkspaceTab>) => {
      setTabs((prev) => prev.map((t) => (t.id === activeTabId ? { ...t, ...patch } : t)));
    },
    [activeTabId]
  );

  const handleSearchChange = useCallback(
    (q: string) => updateActiveTab({ searchQuery: q }),
    [updateActiveTab]
  );

  const handleSelectFilter = useCallback(
    (filter: NavFilter, openInNewTab = false) => {
      if (openInNewTab) {
        const newId = `tab-${Date.now()}`;
        setTabs((prev) => [...prev, { id: newId, filter, searchQuery: '' }]);
        setActiveTabId(newId);
      } else {
        updateActiveTab({ filter });
      }
    },
    [updateActiveTab]
  );

  const handleAddTab = useCallback(() => {
    const newId = `tab-${Date.now()}`;
    setTabs((prev) => [
      ...prev,
      { id: newId, filter: { type: 'all', label: '全部音频' }, searchQuery: '' },
    ]);
    setActiveTabId(newId);
  }, []);

  const topBarTabs = useMemo(
    () => tabs.map((t) => ({ id: t.id, label: t.filter.label })),
    [tabs]
  );

  const handleCloseTab = useCallback(
    (tabId: string, e: React.MouseEvent) => {
      e.stopPropagation();
      if (tabs.length <= 1) return;
      const idx = tabs.findIndex((t) => t.id === tabId);
      const nextTabs = tabs.filter((t) => t.id !== tabId);
      setTabs(nextTabs);
      if (activeTabId === tabId) {
        setActiveTabId(nextTabs[Math.max(0, idx - 1)].id);
      }
    },
    [tabs, activeTabId]
  );

  const availableFormats = useMemo(() => {
    const set = new Set<string>();
    for (const t of tracks) {
      if (t.ext) set.add(t.ext);
    }
    return Array.from(set).sort();
  }, [tracks]);

  const filteredTracks = useMemo(() => {
    const list = tracks.filter((t) => {
      if (activeFilter.type === 'uncategorized' && t.tags.length > 0) return false;
      if (activeFilter.type === 'favorites' && !t.favorite) return false;
      if (activeFilter.type === 'clips' && !t.isClip) return false;
      if (
        activeFilter.type === 'group' &&
        !t.tags.some((tg) => (tg.groupName || '自定义标签') === activeFilter.groupName)
      ) {
        return false;
      }
      if (activeFilter.type === 'tag' && !t.tags.some((tg) => tg.id === activeFilter.tagId)) {
        return false;
      }
      if (activeFilter.type === 'folder') {
        if (t.folderId !== activeFilter.folderId) return false;
        if (activeFilter.subDir) {
          if (
            t.subDir !== activeFilter.subDir &&
            !t.subDir.startsWith(`${activeFilter.subDir}/`)
          ) {
            return false;
          }
        }
      }

      if (formatFilter !== 'ALL' && t.ext !== formatFilter) return false;
      return matchesQuery(t, searchQuery);
    });

    const sorted = [...list];
    switch (sortBy) {
      case 'name':
        sorted.sort((a, b) => naturalCollator.compare(a.title, b.title));
        break;
      case 'duration':
        sorted.sort((a, b) => b.duration - a.duration);
        break;
      case 'size':
        sorted.sort((a, b) => b.size - a.size);
        break;
      case 'newest':
      default:
        sorted.sort((a, b) => b.createdAt - a.createdAt);
        break;
    }
    return sorted;
  }, [tracks, activeFilter, formatFilter, searchQuery, sortBy]);

  const selectedTrack = useMemo(
    () => tracks.find((t) => t.id === selectedTrackId) ?? null,
    [tracks, selectedTrackId]
  );

  const handleSelectTrack = useCallback(
    (track: TrackRecord, autoPlay = false, seekRatio?: number, e?: React.MouseEvent) => {
      stopHoverAudio();

      // Eagle Ctrl/Cmd + Click multi-selection
      if (e && (e.ctrlKey || e.metaKey) && seekRatio === undefined) {
        setSelectedTrackIds((prev) => {
          const next = new Set(prev);
          if (prev.size === 0 && selectedTrackIdRef.current !== null) {
            next.add(selectedTrackIdRef.current);
          }
          if (next.has(track.id)) {
            next.delete(track.id);
          } else {
            next.add(track.id);
          }
          return next;
        });
        setSelectedTrackId(track.id);
        return;
      }

      // Eagle Shift + Click range multi-selection
      if (e && e.shiftKey && selectedTrackIdRef.current !== null && seekRatio === undefined) {
        const anchorIdx = filteredTracks.findIndex((t) => t.id === selectedTrackIdRef.current);
        const targetIdx = filteredTracks.findIndex((t) => t.id === track.id);
        if (anchorIdx !== -1 && targetIdx !== -1) {
          const lo = Math.min(anchorIdx, targetIdx);
          const hi = Math.max(anchorIdx, targetIdx);
          const rangeIds = new Set<number>();
          for (let i = lo; i <= hi; i++) {
            rangeIds.add(filteredTracks[i].id);
          }
          setSelectedTrackIds(rangeIds);
          return;
        }
      }

      if (selectedTrackIdRef.current === track.id && seekRatio !== undefined) {
        waveformRef.current?.seekAndPlay(seekRatio);
        return;
      }
      setSelectedTrackId(track.id);
      setSelectedTrackIds(new Set([track.id]));
      setInitialSeekRatio(seekRatio);
      if (autoPlay || seekRatio !== undefined) {
        setAutoPlaySignal((n) => n + 1);
      }
    },
    [stopHoverAudio, filteredTracks]
  );

  const handleClearMultiSelect = useCallback(() => {
    setSelectedTrackIds(
      selectedTrackIdRef.current !== null ? new Set([selectedTrackIdRef.current]) : new Set()
    );
  }, []);

  const handleTrackDragStart = useCallback(
    (track: TrackRecord) => {
      const batch =
        selectedTrackIds.has(track.id) && selectedTrackIds.size > 1
          ? Array.from(selectedTrackIds)
          : [track.id];
      draggingTrackIdsRef.current = batch;
      setIsDraggingTracks(true);
      window.soundflow.startFileDrag(track.filePath);
    },
    [selectedTrackIds]
  );

  const handleAddFolder = useCallback(async () => {
    setScanningFolderId('new');
    try {
      const res = await window.soundflow.pickAndAddFolder();
      if (res) {
        await reloadLibrary();
        handleSelectFilter({
          type: 'folder',
          folderId: res.folder.id,
          label: res.folder.name,
        });
        notify(
          `已索引「${res.folder.name}」：新增 ${res.added} 条，共 ${res.total} 条音频`,
          'success'
        );
      }
    } finally {
      setScanningFolderId(null);
    }
  }, [reloadLibrary, handleSelectFilter, notify]);

  const handleWindowDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFolderOver(false);
    if (draggingTrackIdsRef.current !== null) {
      draggingTrackIdsRef.current = null;
      setIsDraggingTracks(false);
      return;
    }
    if (e.dataTransfer.types.includes('application/x-soundflow-tag')) {
      return;
    }
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    const droppedPaths = files
      .map((f) => {
        try {
          return window.soundflow.getPathForFile(f);
        } catch {
          return '';
        }
      })
      .filter(Boolean);
    if (droppedPaths.length === 0) return;

    const autoTagId = activeFilter.type === 'tag' ? activeFilter.tagId : null;

    setScanningFolderId('new');
    try {
      const res = await window.soundflow.importDroppedPaths(droppedPaths, autoTagId);
      const hasFolders = res.folders.length > 0;
      const hasTracks = res.importedTracks.length > 0;

      if (!hasFolders && !hasTracks) {
        notify('未检测到支持的音频文件（支持 WAV / MP3 / FLAC / M4A / OGG 等）', 'info');
        return;
      }

      await reloadLibrary();

      if (hasFolders && !hasTracks) {
        const firstFolder = res.folders[0];
        handleSelectFilter({
          type: 'folder',
          folderId: firstFolder.folder.id,
          label: firstFolder.folder.name,
        });
        const totalAll = res.folders.reduce((sum, f) => sum + f.total, 0);
        notify(
          res.folders.length === 1
            ? `已关联「${firstFolder.folder.name}」：共 ${firstFolder.total} 条音频`
            : `已关联 ${res.folders.length} 个文件夹：共 ${totalAll} 条音频`,
          'success'
        );
      } else if (hasTracks && !hasFolders) {
        if (
          activeFilter.type === 'folder' ||
          activeFilter.type === 'favorites' ||
          activeFilter.type === 'clips'
        ) {
          handleSelectFilter({ type: 'all', label: '全部音频' });
        }
        setSelectedTrackId(res.importedTracks[0].id);
        const tagSuffix =
          autoTagId !== null ? `，并已归入「${activeFilter.label}」` : '';
        notify(
          res.importedTracks.length === 1
            ? `已导入音频「${res.importedTracks[0].title}」${tagSuffix}`
            : `已导入 ${res.importedTracks.length} 条音频文件${tagSuffix}`,
          'success'
        );
      } else {
        handleSelectFilter({ type: 'all', label: '全部音频' });
        setSelectedTrackId(res.importedTracks[0].id);
        notify(
          `已导入 ${res.importedTracks.length} 条单个音频并关联 ${res.folders.length} 个文件夹`,
          'success'
        );
      }
    } finally {
      setScanningFolderId(null);
    }
  };

  const handleRescanFolder = useCallback(
    async (folderId: number) => {
      setScanningFolderId(folderId);
      try {
        const res = await window.soundflow.rescanFolder(folderId);
        if (res) {
          await reloadLibrary();
          notify(
            `已刷新「${res.folder.name}」：+${res.added} / 更新 ${res.updated} / 移除 ${res.removed}`,
            'success'
          );
        }
      } finally {
        setScanningFolderId(null);
      }
    },
    [reloadLibrary, notify]
  );

  const handleRemoveFolder = useCallback(
    async (folderId: number) => {
      await window.soundflow.removeFolder(folderId);
      if (activeFilter.type === 'folder' && activeFilter.folderId === folderId) {
        handleSelectFilter({ type: 'all', label: '全部音频' });
      }
      await reloadLibrary();
      notify('已从资料库移除该文件夹（本地原文件未受影响）', 'info');
    },
    [activeFilter, handleSelectFilter, reloadLibrary, notify]
  );

  const handleCreateTagGroup = useCallback(
    async (name: string, color = '#3b82f6') => {
      const created = await window.soundflow.createTagGroup(name, color);
      setTagGroups((prev) => {
        if (prev.some((g) => g.name === created.name)) return prev;
        return [...prev, created];
      });
      notify(`已创建分组「${created.name}」`, 'success');
    },
    [notify]
  );

  const handleRenameTagGroup = useCallback(
    async (oldName: string, newName: string, newColor?: string) => {
      const res = await window.soundflow.renameTagGroup(oldName, newName, newColor);
      setTagGroups(res.tagGroups);
      setTags(res.tags);
      if (newName && newName !== oldName) {
        setTracks((prev) =>
          prev.map((tr) =>
            tr.tags.some((tg) => tg.groupName === oldName)
              ? {
                  ...tr,
                  tags: tr.tags.map((tg) =>
                    tg.groupName === oldName ? { ...tg, groupName: newName } : tg
                  ),
                }
              : tr
          )
        );
        if (activeFilter.type === 'group' && activeFilter.groupName === oldName) {
          updateActiveTab({
            filter: { type: 'group', groupName: newName, label: newName },
          });
        }
        notify(`分组已重命名为「${newName}」`, 'success');
      }
    },
    [activeFilter, updateActiveTab, notify]
  );

  const handleDeleteTagGroup = useCallback(
    async (groupName: string) => {
      const removedTagIds = new Set(
        tags.filter((t) => (t.groupName || '自定义标签') === groupName).map((t) => t.id)
      );
      await window.soundflow.deleteTagGroup(groupName);
      setTagGroups((prev) => prev.filter((g) => g.name !== groupName));
      setTags((prev) => prev.filter((t) => !removedTagIds.has(t.id)));
      setTracks((prev) =>
        prev.map((tr) =>
          tr.tags.some((tg) => removedTagIds.has(tg.id))
            ? { ...tr, tags: tr.tags.filter((tg) => !removedTagIds.has(tg.id)) }
            : tr
        )
      );
      if (
        (activeFilter.type === 'group' && activeFilter.groupName === groupName) ||
        (activeFilter.type === 'tag' && removedTagIds.has(activeFilter.tagId))
      ) {
        handleSelectFilter({ type: 'all', label: '全部音频' });
      }
      notify(`已删除分组「${groupName}」`, 'info');
    },
    [tags, activeFilter, handleSelectFilter, notify]
  );

  const handleMoveTagToGroup = useCallback(
    async (tagId: number, groupName: string) => {
      const updated = await window.soundflow.moveTagToGroup(tagId, groupName);
      if (!updated) return;
      setTags((prev) => prev.map((t) => (t.id === tagId ? updated : t)));
      setTracks((prev) =>
        prev.map((tr) =>
          tr.tags.some((tg) => tg.id === tagId)
            ? {
                ...tr,
                tags: tr.tags.map((tg) => (tg.id === tagId ? updated : tg)),
              }
            : tr
        )
      );
      notify(`已将「${updated.name}」移至「${groupName}」`, 'success');
    },
    [notify]
  );

  const resolveDraggedTrackIds = useCallback(
    (droppedFilePaths: string[]): number[] => {
      if (draggingTrackIdsRef.current && draggingTrackIdsRef.current.length > 0) {
        return [...draggingTrackIdsRef.current];
      }
      if (droppedFilePaths.length > 0) {
        const pathSet = new Set(droppedFilePaths);
        return tracks.filter((t) => pathSet.has(t.filePath)).map((t) => t.id);
      }
      return [];
    },
    [tracks]
  );

  const handleDropTracksToTag = useCallback(
    async (tagId: number, droppedFilePaths: string[]) => {
      setIsDraggingFolderOver(false);
      const ids = resolveDraggedTrackIds(droppedFilePaths);
      draggingTrackIdsRef.current = null;
      setIsDraggingTracks(false);

      // If dragged from OS Explorer/Finder directly onto a sidebar category, import & classify in one step!
      if (ids.length === 0 && droppedFilePaths.length > 0) {
        setScanningFolderId('new');
        try {
          const res = await window.soundflow.importDroppedPaths(droppedFilePaths, tagId);
          if (res.importedTracks.length > 0 || res.folders.length > 0) {
            await reloadLibrary();
            const targetTag = tags.find((t) => t.id === tagId);
            if (res.importedTracks.length > 0) {
              setSelectedTrackId(res.importedTracks[0].id);
              notify(
                `已导入 ${res.importedTracks.length} 条音频并归入「${targetTag?.name || '分类'}」`,
                'success'
              );
            } else {
              notify(`已关联 ${res.folders.length} 个文件夹`, 'success');
            }
          }
        } finally {
          setScanningFolderId(null);
        }
        return;
      }

      if (ids.length === 0) return;

      const updatedTracks = await window.soundflow.assignTagToTracks(ids, tagId);
      if (updatedTracks.length === 0) return;
      const updatedMap = new Map(updatedTracks.map((t) => [t.id, t]));

      let newlyAddedCount = 0;
      setTracks((prev) =>
        prev.map((tr) => {
          const nextTr = updatedMap.get(tr.id);
          if (!nextTr) return tr;
          if (!tr.tags.some((tg) => tg.id === tagId)) {
            newlyAddedCount++;
          }
          return nextTr;
        })
      );
      if (newlyAddedCount > 0) {
        setTags((prev) =>
          prev.map((tg) =>
            tg.id === tagId ? { ...tg, trackCount: tg.trackCount + newlyAddedCount } : tg
          )
        );
      }
      const targetTag = tags.find((t) => t.id === tagId);
      notify(
        `已将 ${updatedTracks.length} 条音频归入「${targetTag?.name || '分类'}」`,
        'success'
      );
    },
    [resolveDraggedTrackIds, reloadLibrary, tags, notify]
  );

  const handleDropTracksToGroup = useCallback(
    async (groupName: string, droppedFilePaths: string[]) => {
      setIsDraggingFolderOver(false);
      const ids = resolveDraggedTrackIds(droppedFilePaths);
      draggingTrackIdsRef.current = null;
      setIsDraggingTracks(false);
      if (ids.length === 0 && droppedFilePaths.length === 0) return;

      let targetTag = tags.find((t) => (t.groupName || '自定义标签') === groupName);
      if (!targetTag) {
        const grpColor =
          tagGroups.find((g) => g.name === groupName)?.color || getDotColor(groupName);
        targetTag = await window.soundflow.createTag(
          groupName,
          grpColor,
          'category',
          groupName
        );
        setTags((prev) => [...prev, targetTag!]);
      }
      await handleDropTracksToTag(targetTag.id, droppedFilePaths);
    },
    [resolveDraggedTrackIds, tags, tagGroups, handleDropTracksToTag]
  );

  const handleCreateTag = useCallback(
    async (
      name: string,
      color: string,
      kind: 'category' | 'tag',
      groupName = '自定义标签'
    ) => {
      const created = await window.soundflow.createTag(name, color, kind, groupName);
      setTags((prev) => {
        if (prev.some((t) => t.id === created.id)) return prev;
        return [...prev, created];
      });
      setTagGroups((prev) => {
        if (prev.some((g) => g.name === groupName)) return prev;
        return [...prev, { name: groupName, color, sortOrder: prev.length * 10 + 10 }];
      });
      notify(`已创建分类「${name}」`, 'success');
    },
    [notify]
  );

  const handleRenameTag = useCallback(
    async (tagId: number, newName: string, newColor?: string) => {
      const updated = await window.soundflow.renameTag(tagId, newName, newColor);
      if (!updated) return;
      setTags((prev) => prev.map((t) => (t.id === tagId ? updated : t)));
      setTracks((prev) =>
        prev.map((tr) =>
          tr.tags.some((tg) => tg.id === tagId)
            ? {
                ...tr,
                tags: tr.tags.map((tg) => (tg.id === tagId ? updated : tg)),
              }
            : tr
        )
      );
      if (activeFilter.type === 'tag' && activeFilter.tagId === tagId) {
        updateActiveTab({ filter: { type: 'tag', tagId, label: updated.name } });
      }
      notify(`已更新分类「${updated.name}」`, 'success');
    },
    [activeFilter, updateActiveTab, notify]
  );

  const handleDeleteTag = useCallback(
    async (tagId: number) => {
      await window.soundflow.deleteTag(tagId);
      if (activeFilter.type === 'tag' && activeFilter.tagId === tagId) {
        handleSelectFilter({ type: 'all', label: '全部音频' });
      }
      setTags((prev) => prev.filter((t) => t.id !== tagId));
      setTracks((prev) =>
        prev.map((tr) =>
          tr.tags.some((tg) => tg.id === tagId)
            ? { ...tr, tags: tr.tags.filter((tg) => tg.id !== tagId) }
            : tr
        )
      );
    },
    [activeFilter, handleSelectFilter]
  );

  // Instant single-track tag toggle — NO full-library IPC reload!
  const handleToggleTag = useCallback(async (trackId: number, tagId: number) => {
    const updated = await window.soundflow.toggleTrackTag(trackId, tagId);
    if (!updated) return;
    const nowHas = updated.tags.some((t) => t.id === tagId);
    setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
    setTags((prev) =>
      prev.map((tg) =>
        tg.id === tagId
          ? { ...tg, trackCount: Math.max(0, tg.trackCount + (nowHas ? 1 : -1)) }
          : tg
      )
    );
  }, []);

  const handleQuickCreateAndAssignTag = useCallback(
    async (trackId: number, tagName: string) => {
      const color = getDotColor(tagName);
      const created = await window.soundflow.createTag(tagName, color, 'category');
      const updatedTrack = await window.soundflow.toggleTrackTag(trackId, created.id);
      setTags((prev) => {
        const exists = prev.some((t) => t.id === created.id);
        const withCount = { ...created, trackCount: created.trackCount + 1 };
        const list = exists
          ? prev.map((t) => (t.id === created.id ? withCount : t))
          : [...prev, withCount];
        return list.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
      });
      if (updatedTrack) {
        setTracks((prev) => prev.map((t) => (t.id === trackId ? updatedTrack : t)));
      }
      notify(`已添加标签「${tagName}」`, 'success');
    },
    [notify]
  );

  const handleToggleFavorite = useCallback(async (trackId: number) => {
    const updated = await window.soundflow.toggleFavorite(trackId);
    if (updated) {
      setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
    }
  }, []);

  const handleSetRating = useCallback(async (trackId: number, rating: number) => {
    const updated = await window.soundflow.setTrackRating(trackId, rating);
    if (updated) {
      setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
    }
  }, []);

  const handleUpdateNotes = useCallback(async (trackId: number, notes: string) => {
    const updated = await window.soundflow.updateTrackNotes(trackId, notes);
    if (updated) {
      setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
    }
  }, []);

  const handleRenameTrack = useCallback(
    async (trackId: number, newTitle: string) => {
      const updated = await window.soundflow.renameTrack(trackId, newTitle);
      if (updated) {
        setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
        notify(`已重命名为「${updated.title}」`, 'success');
      }
    },
    [notify]
  );

  const handleCopyFile = useCallback(
    async (track: TrackRecord) => {
      const ok = await window.soundflow.copyFileToClipboard(track.filePath);
      if (ok) {
        notify(`已复制音频文件：${track.fileName}（可在剪辑软件中 Ctrl+V 粘贴）`, 'success');
      }
    },
    [notify]
  );

  const handleDeleteClip = useCallback(
    async (trackId: number) => {
      await window.soundflow.deleteClipTrack(trackId, true);
      if (selectedTrackIdRef.current === trackId) setSelectedTrackId(null);
      setTracks((prev) => prev.filter((t) => t.id !== trackId));
      notify('已删除截取片段', 'info');
    },
    [notify]
  );

  const handleClipSaved = useCallback((clipTrack: TrackRecord) => {
    if (clipTrack.peaks?.length) {
      audioVisualStore.updatePeaksBatch([{ trackId: clipTrack.id, peaks: clipTrack.peaks }]);
    }
    setTracks((prev) => [clipTrack, ...prev.filter((t) => t.id !== clipTrack.id)]);
    setSelectedTrackId(clipTrack.id);
  }, []);

  const itemScaleSaveTimerRef = useRef<number | null>(null);
  const handleChangeItemScale = useCallback((nextRaw: number) => {
    const clamped = Math.max(0.7, Math.min(1.6, Number(nextRaw.toFixed(2))));
    setSettings((prev) => (prev.itemScale === clamped ? prev : { ...prev, itemScale: clamped }));
    if (itemScaleSaveTimerRef.current) {
      window.clearTimeout(itemScaleSaveTimerRef.current);
    }
    itemScaleSaveTimerRef.current = window.setTimeout(() => {
      window.soundflow.updateSettings({ itemScale: clamped });
    }, 260);
  }, []);

  const handleToggleHoverPreview = useCallback(async () => {
    const next = !settings.hoverPreview;
    if (!next) stopHoverAudio();
    const updated = await window.soundflow.updateSettings({ hoverPreview: next });
    setSettings(updated);
  }, [settings.hoverPreview, stopHoverAudio]);

  const handleChangeTheme = useCallback(
    async (next: ThemeMode) => {
      if (next === settings.theme) return;
      document.documentElement.classList.add('theme-anim');
      applyThemeDom(next);
      setSettings((prev) => ({ ...prev, theme: next }));
      await window.soundflow.setWindowTheme(next);
      setTimeout(() => {
        document.documentElement.classList.remove('theme-anim');
      }, 360);
    },
    [settings.theme, applyThemeDom]
  );

  const handleToggleInspector = useCallback(() => setShowInspector((v) => !v), []);
  const handleOpenSettings = useCallback(() => setShowSettings(true), []);

  const handleCheckForUpdates = useCallback(
    async (silent = false) => {
      setCheckingUpdate(true);
      try {
        const info = await window.soundflow.checkForUpdates();
        setUpdateInfo(info);
        if (info.currentVersion) setAppVersion(info.currentVersion);
        if (info.hasUpdate) {
          const seenKey = `sf_seen_update_${info.latestVersion}`;
          const alreadyPrompted = silent && localStorage.getItem(seenKey) === '1';
          if (!alreadyPrompted) {
            setShowUpdateModal(true);
            try {
              localStorage.setItem(seenKey, '1');
            } catch {
              // ignore storage errors
            }
          }
        } else if (!silent) {
          if (info.error) {
            notify(`检查更新失败：${info.error}`, 'error');
          } else {
            notify(`当前 v${info.currentVersion} 已是最新版本`, 'success');
          }
        }
      } finally {
        setCheckingUpdate(false);
      }
    },
    [notify]
  );

  // Silent non-blocking update check 3.5s after launch
  useEffect(() => {
    window.soundflow.getAppVersion().then((v) => {
      if (v) setAppVersion(v);
    });
    const timer = window.setTimeout(() => {
      handleCheckForUpdates(true);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [handleCheckForUpdates]);

  const handleSaveSettings = async (partial: Partial<AppSettings>) => {
    const updated = await window.soundflow.updateSettings(partial);
    const ok = await window.soundflow.checkFfmpeg(updated.ffmpegPath);
    setSettings(updated);
    setFfmpegAvailable(ok);
    applyFontScaleDom(updated.fontScale || 1);
    notify('偏好设置已保存', 'success');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        handleChangeItemScale((settings.itemScale || 1) + 0.1);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        handleChangeItemScale((settings.itemScale || 1) - 0.1);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        handleChangeItemScale(1);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectedTrack) {
        e.preventDefault();
        handleCopyFile(selectedTrack);
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        stopHoverAudio();
        waveformRef.current?.togglePlay();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (filteredTracks.length === 0) return;
        e.preventDefault();
        const idx = filteredTracks.findIndex((t) => t.id === selectedTrackId);
        const nextIdx =
          e.key === 'ArrowDown'
            ? idx < 0
              ? 0
              : Math.min(filteredTracks.length - 1, idx + 1)
            : idx < 0
            ? 0
            : Math.max(0, idx - 1);
        handleSelectTrack(filteredTracks[nextIdx], true);
      } else if (e.key.toLowerCase() === 'f' && selectedTrackId !== null) {
        e.preventDefault();
        handleToggleFavorite(selectedTrackId);
      } else if (e.key.toLowerCase() === 'i') {
        e.preventDefault();
        waveformRef.current?.setInPoint();
      } else if (e.key.toLowerCase() === 'o') {
        e.preventDefault();
        waveformRef.current?.setOutPoint();
      } else if (e.key === 'Escape' || e.key.toLowerCase() === 'x') {
        waveformRef.current?.clearRegion();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    filteredTracks,
    selectedTrack,
    selectedTrackId,
    handleCopyFile,
    handleSelectTrack,
    handleToggleFavorite,
    handleChangeItemScale,
    settings.itemScale,
    stopHoverAudio,
  ]);

  const favoriteCount = useMemo(() => tracks.filter((t) => t.favorite).length, [tracks]);
  const clipCount = useMemo(() => tracks.filter((t) => t.isClip).length, [tracks]);

  const playingTrackId = dockPlaying ? selectedTrackId : hoverPlayingId;
  const auditionTrack = useMemo(
    () => (hoverPlayingId !== null ? tracks.find((t) => t.id === hoverPlayingId) ?? null : null),
    [hoverPlayingId, tracks]
  );
  const isGlassTheme =
    settings.theme === 'glass-light' || settings.theme === 'glass-dark';

  return (
    <div
      className="sf-shell h-screen w-screen flex flex-col p-2.5 gap-2.5 bg-[#f2f4f8] dark:bg-[#0e1015] text-studio-ink dark:text-zinc-100 overflow-hidden relative transition-colors"
      onDragOver={(e) => {
        if (
          draggingTrackIdsRef.current !== null ||
          e.dataTransfer.types.includes('application/x-soundflow-tag')
        ) {
          return;
        }
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsDraggingFolderOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFolderOver(false);
      }}
      onDrop={handleWindowDrop}
    >
      {/* GPU-Composited Flowing Colored Aurora Light Layer (Active in Frosted Glass Themes) */}
      {isGlassTheme && (
        <div className="sf-aurora-stage" aria-hidden="true">
          <div className="sf-aurora-orb sf-aurora-orb-1" />
          <div className="sf-aurora-orb sf-aurora-orb-2" />
          <div className="sf-aurora-orb sf-aurora-orb-3" />
          <div className="sf-aurora-orb sf-aurora-orb-4" />
        </div>
      )}

      <audio
        ref={hoverAudioRef}
        onEnded={() => {
          stopHoverRaf();
          const prevId = hoverTrackIdRef.current;
          hoverTrackIdRef.current = null;
          setHoverPlayingId(null);
          if (prevId !== null) audioVisualStore.emitProgress(prevId, 0, false);
        }}
      />

      <div className="relative z-10 flex-1 flex gap-2.5 min-h-0">
        <Sidebar
          folders={folders}
          tagGroups={tagGroups}
          tags={tags}
          tracks={tracks}
          activeFilter={activeFilter}
          onSelectFilter={handleSelectFilter}
          totalCount={tracks.length}
          favoriteCount={favoriteCount}
          clipCount={clipCount}
          scanningFolderId={scanningFolderId}
          isDraggingTracks={isDraggingTracks}
          onAddFolder={handleAddFolder}
          onRescanFolder={handleRescanFolder}
          onRemoveFolder={handleRemoveFolder}
          onCreateTagGroup={handleCreateTagGroup}
          onRenameTagGroup={handleRenameTagGroup}
          onDeleteTagGroup={handleDeleteTagGroup}
          onCreateTag={handleCreateTag}
          onRenameTag={handleRenameTag}
          onMoveTagToGroup={handleMoveTagToGroup}
          onDeleteTag={handleDeleteTag}
          onDropTracksToTag={handleDropTracksToTag}
          onDropTracksToGroup={handleDropTracksToGroup}
        />

        <main className="sf-main flex-1 flex flex-col gap-2.5 min-w-0 min-h-0 bg-transparent">
          <TopBar
            tabs={topBarTabs}
            activeTabId={activeTab.id}
            onSelectTab={setActiveTabId}
            onAddTab={handleAddTab}
            onCloseTab={handleCloseTab}
            resultCount={filteredTracks.length}
            searchQuery={searchQuery}
            onSearchChange={handleSearchChange}
            formatFilter={formatFilter}
            availableFormats={availableFormats}
            onFormatChange={setFormatFilter}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            itemScale={settings.itemScale || 1}
            onItemScaleChange={handleChangeItemScale}
            hoverPreviewEnabled={settings.hoverPreview}
            onToggleHoverPreview={handleToggleHoverPreview}
            sortBy={sortBy}
            onSortChange={setSortBy}
            theme={settings.theme}
            onChangeTheme={handleChangeTheme}
            showInspector={showInspector}
            onToggleInspector={handleToggleInspector}
            onAddFolder={handleAddFolder}
            onOpenSettings={handleOpenSettings}
            hasUpdate={Boolean(updateInfo?.hasUpdate)}
            latestVersion={updateInfo?.latestVersion}
            onOpenUpdate={() => setShowUpdateModal(true)}
            isScanning={scanningFolderId !== null}
          />

          <div className="flex-1 flex gap-2.5 min-h-0">
            <TrackList
              tracks={filteredTracks}
              allTags={tags}
              activeFilter={activeFilter}
              onSelectFilter={handleSelectFilter}
              searchQuery={searchQuery}
              fontScale={settings.fontScale || 1}
              itemScale={settings.itemScale || 1}
              onItemScaleChange={handleChangeItemScale}
              viewTitle={activeFilter.label}
              folderCount={folders.length}
              viewMode={viewMode}
              selectedTrackId={selectedTrackId}
              selectedTrackIds={selectedTrackIds}
              onClearMultiSelect={handleClearMultiSelect}
              onTrackDragStart={handleTrackDragStart}
              playingTrackId={playingTrackId}
              hoverPreviewEnabled={settings.hoverPreview}
              onSelectTrack={handleSelectTrack}
              onHoverStart={handleHoverStart}
              onHoverEnd={handleHoverEnd}
              onToggleFavorite={handleToggleFavorite}
              onSetRating={handleSetRating}
              onToggleTag={handleToggleTag}
              onQuickCreateAndAssignTag={handleQuickCreateAndAssignTag}
              onDeleteClip={handleDeleteClip}
              onAddFolder={handleAddFolder}
              hasFolders={folders.length > 0}
            />

            {showInspector && (
              <InspectorPanel
                track={selectedTrack}
                allTags={tags}
                onToggleTag={handleToggleTag}
                onToggleFavorite={handleToggleFavorite}
                onSetRating={handleSetRating}
                onUpdateNotes={handleUpdateNotes}
                onRenameTrack={handleRenameTrack}
                onCopyFile={handleCopyFile}
              />
            )}
          </div>
        </main>
      </div>

      <WaveformDock
        ref={waveformRef}
        track={selectedTrack}
        auditionTrack={auditionTrack}
        showInspector={showInspector}
        theme={settings.theme}
        autoPlaySignal={autoPlaySignal}
        initialSeekRatio={initialSeekRatio}
        volume={volume}
        muted={muted}
        onVolumeChange={(v) => {
          setMuted(false);
          setVolume(v);
        }}
        onToggleMute={() => setMuted((m) => !m)}
        defaultExportFormat={settings.defaultExportFormat}
        ffmpegAvailable={ffmpegAvailable}
        onBeforePlay={stopHoverAudio}
        onPlayStateChange={handleDockPlayStateChange}
        onProgressChange={handleDockProgressChange}
        onClipSaved={handleClipSaved}
        onNotify={notify}
      />

      {showSettings && (
        <SettingsModal
          settings={settings}
          ffmpegAvailable={ffmpegAvailable}
          appVersion={appVersion}
          updateInfo={updateInfo}
          checkingUpdate={checkingUpdate}
          onCheckForUpdates={() => handleCheckForUpdates(false)}
          onOpenUpdateModal={() => setShowUpdateModal(true)}
          onChangeTheme={handleChangeTheme}
          onPreviewFontScale={applyFontScaleDom}
          onClose={() => setShowSettings(false)}
          onSave={handleSaveSettings}
        />
      )}

      {showUpdateModal && updateInfo?.hasUpdate && (
        <UpdateModal
          updateInfo={updateInfo}
          onClose={() => setShowUpdateModal(false)}
        />
      )}

      {isDraggingFolderOver && (
        <div
          onDragLeave={() => setIsDraggingFolderOver(false)}
          className="fixed inset-4 z-50 rounded-2xl border-2 border-dashed border-blue-500 bg-white/90 backdrop-blur-sm flex flex-col items-center justify-center pointer-events-none shadow-2xl"
        >
          <FolderPlus className="w-11 h-11 text-blue-600 mb-2.5" />
          <div className="text-base font-bold text-zinc-900">松开鼠标即可导入音频或关联文件夹</div>
          <div className="text-xs text-zinc-500 mt-1">拖入单个/多个音频直接导入 · 拖入文件夹原地索引</div>
        </div>
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
