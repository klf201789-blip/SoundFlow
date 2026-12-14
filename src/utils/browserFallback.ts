import type { AppSettings, SoundFlowAPI, TagRecord } from '../types/soundflow';

const INITIAL_TAG_PACK: Array<[string, string, string]> = [
  ['转场 Whoosh', '#0891b2', '转场与节奏'],
  ['重音 Impact', '#e11d48', '转场与节奏'],
  ['上升 Riser', '#0284c7', '转场与节奏'],
  ['下潜 Drop', '#4f46e5', '转场与节奏'],
  ['嗖声 Swish', '#0d9488', '转场与节奏'],
  ['故障 Glitch', '#9333ea', '转场与节奏'],
  ['综艺搞笑 / 花字', '#ea580c', '短视频与综艺'],
  ['卡通 / 弹跳', '#f59e0b', '短视频与综艺'],
  ['叮 / 闪光提示', '#10b981', '短视频与综艺'],
  ['鼓掌 / 欢呼', '#db2777', '短视频与综艺'],
  ['UI 提示音', '#059669', '界面与科技'],
  ['按键 / 打字', '#0891b2', '界面与科技'],
  ['科技 / 数据流', '#2563eb', '界面与科技'],
  ['相机 / 快门', '#475569', '界面与科技'],
  ['打击 / 格斗', '#dc2626', '动作与拟音'],
  ['刀剑 / 兵器', '#be123c', '动作与拟音'],
  ['脚步 / 衣物摩擦', '#b45309', '动作与拟音'],
  ['破碎 / 爆炸', '#c2410c', '动作与拟音'],
  ['人声 / 拟音', '#7c3aed', '动作与拟音'],
  ['自然环境音', '#d97706', '环境与人声'],
  ['风雨 / 水流雷电', '#0284c7', '环境与人声'],
  ['城市 / 交通环境', '#64748b', '环境与人声'],
  ['室内 / 空间底噪', '#6366f1', '环境与人声'],
  ['心跳 / 呼吸悬疑', '#e11d48', '环境与人声'],
  ['氛围 BGM', '#2563eb', '配乐 BGM'],
  ['卡点节奏 BGM', '#7c3aed', '配乐 BGM'],
  ['温馨治愈 BGM', '#059669', '配乐 BGM'],
  ['燃向史诗 BGM', '#dc2626', '配乐 BGM'],
  ['悬疑紧张 BGM', '#4f46e5', '配乐 BGM'],
  ['轻松日常 BGM', '#d97706', '配乐 BGM'],
];

export function ensureBrowserPreviewFallback(): void {
  if (typeof window === 'undefined' || window.soundflow) return;

  let settings: AppSettings = {
    exportDir: 'C:\\Users\\User\\Documents\\SoundFlow Clips',
    ffmpegPath: 'ffmpeg',
    defaultExportFormat: 'wav',
    hoverPreview: true,
    fontScale: 1,
    theme: 'glass-light',
  };

  let tags: TagRecord[] = INITIAL_TAG_PACK.map(([name, color, groupName], i) => ({
    id: i + 1,
    name,
    color,
    kind: 'category',
    groupName,
    trackCount: 0,
  }));

  const fallback: SoundFlowAPI = {
    getLibrary: async () => ({
      folders: [],
      tags,
      tracks: [],
      settings,
      ffmpegAvailable: true,
    }),
    pickAndAddFolder: async () => null,
    addDroppedFolder: async () => null,
    rescanFolder: async () => null,
    removeFolder: async () => true,
    createTag: async (name, color, kind, groupName = '自定义标签') => {
      const created: TagRecord = {
        id: tags.length + 1,
        name,
        color,
        kind,
        groupName,
        trackCount: 0,
      };
      tags = [...tags, created];
      return created;
    },
    renameTag: async (tagId, newName, newColor) => {
      tags = tags.map((t) =>
        t.id === tagId ? { ...t, name: newName, color: newColor ?? t.color } : t
      );
      return tags.find((t) => t.id === tagId) ?? null;
    },
    deleteTag: async (tagId) => {
      tags = tags.filter((t) => t.id !== tagId);
      return true;
    },
    toggleTrackTag: async () => null,
    toggleFavorite: async () => null,
    setTrackRating: async () => null,
    updateTrackNotes: async () => null,
    deleteClipTrack: async () => true,
    requestPeaks: () => {},
    exportClip: async () => ({ ok: false, error: 'Preview mode' }),
    startFileDrag: () => {},
    startClipDrag: () => ({ ok: false }),
    copyFileToClipboard: async () => true,
    showInExplorer: async () => {},
    pickExportDir: async () => null,
    updateSettings: async (partial) => {
      settings = { ...settings, ...partial };
      return settings;
    },
    setWindowTheme: async (theme) => {
      settings = { ...settings, theme };
    },
    minimizeWindow: () => {},
    toggleMaximizeWindow: async () => false,
    closeWindow: () => {},
    onWindowMaximizedChanged: () => () => {},
    checkFfmpeg: async () => true,
    getMediaUrl: (p) => p,
    getPathForFile: (f) => f.name,
    onPeaksUpdated: () => () => {},
  };

  window.soundflow = fallback;
}
