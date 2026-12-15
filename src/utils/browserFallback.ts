import type {
  AppSettings,
  FolderRecord,
  SoundFlowAPI,
  TagGroupRecord,
  TagRecord,
  ThemeMode,
  TrackRecord,
} from '../types/soundflow';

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
  ['倒计时 / 滴答', '#0284c7', '短视频与综艺'],
  ['惊叹 / 悬念梗', '#9333ea', '短视频与综艺'],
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

  const params = new URLSearchParams(window.location.search);
  const urlTheme = params.get('theme') as ThemeMode | null;
  const isDemo = params.get('demo') === '1';
  const validThemes: ThemeMode[] = ['light', 'dark', 'glass-light', 'glass-dark'];

  let settings: AppSettings = {
    exportDir: 'C:\\Users\\User\\Documents\\SoundFlow Clips',
    ffmpegPath: 'ffmpeg',
    defaultExportFormat: 'wav',
    hoverPreview: true,
    fontScale: 1,
    itemScale: 1,
    theme: urlTheme && validThemes.includes(urlTheme) ? urlTheme : 'glass-light',
  };

  let tags: TagRecord[] = INITIAL_TAG_PACK.map(([name, color, groupName], i) => ({
    id: i + 1,
    name,
    color,
    kind: 'category',
    groupName,
    trackCount: isDemo && i < 6 ? 2 : 0,
  }));

  const demoFolders: FolderRecord[] = isDemo
    ? [
        {
          id: 1,
          path: 'D:\\AudioLibrary\\影视转场与拟音库',
          name: '影视转场与拟音库',
          lastScannedAt: Date.now(),
          trackCount: 6,
        },
      ]
    : [];

  const makePeaks = (seed: number) =>
    Array.from({ length: 48 }, (_, idx) => {
      const env = Math.sin((Math.PI * (idx + 1)) / 49);
      const wave = Math.abs(Math.sin(idx * 0.65 + seed * 1.7));
      return Math.max(8, Math.min(96, Math.round((22 + wave * 74) * (0.35 + 0.65 * env))));
    });

  const demoTracks: TrackRecord[] = isDemo
    ? [
        {
          id: 101,
          folderId: 1,
          subDir: '大气转场',
          filePath: 'D:\\AudioLibrary\\01_Cinematic_Whoosh_Transition.wav',
          fileName: '01_Cinematic_Whoosh_Transition.wav',
          title: '电影级低频呼啸转场 Whoosh',
          ext: 'WAV',
          size: 1843200,
          duration: 3.42,
          sampleRate: 48000,
          bitDepth: 24,
          bitrate: 2304000,
          channels: 2,
          favorite: true,
          rating: 5,
          notes: '片头Logo切入 / 航拍镜头快速拉镜',
          peaks: makePeaks(1),
          isClip: false,
          sourceTrackId: null,
          clipStart: null,
          clipEnd: null,
          createdAt: Date.now() - 10000,
          modifiedAt: Date.now() - 10000,
          tags: [tags[0], tags[2]],
        },
        {
          id: 102,
          folderId: 1,
          subDir: '重音打击',
          filePath: 'D:\\AudioLibrary\\02_Deep_Sub_Impact_Hit.wav',
          fileName: '02_Deep_Sub_Impact_Hit.wav',
          title: '深邃史诗重音撞击 Sub Impact',
          ext: 'WAV',
          size: 2621440,
          duration: 4.85,
          sampleRate: 48000,
          bitDepth: 24,
          bitrate: 2304000,
          channels: 2,
          favorite: true,
          rating: 5,
          notes: '悬念揭晓定格 / 大字标题砸屏',
          peaks: makePeaks(2),
          isClip: false,
          sourceTrackId: null,
          clipStart: null,
          clipEnd: null,
          createdAt: Date.now() - 20000,
          modifiedAt: Date.now() - 20000,
          tags: [tags[1]],
        },
        {
          id: 103,
          folderId: 1,
          subDir: '科技界面',
          filePath: 'D:\\AudioLibrary\\03_Cyber_HUD_Data_Stream.wav',
          fileName: '03_Cyber_HUD_Data_Stream.wav',
          title: '全息科技数据流扫描 HUD UI',
          ext: 'WAV',
          size: 982400,
          duration: 2.15,
          sampleRate: 48000,
          bitDepth: 24,
          bitrate: 2304000,
          channels: 2,
          favorite: false,
          rating: 4,
          notes: '数码评测参数弹窗 / 信息流跳动',
          peaks: makePeaks(3),
          isClip: true,
          sourceTrackId: 90,
          clipStart: 1.2,
          clipEnd: 3.35,
          createdAt: Date.now() - 30000,
          modifiedAt: Date.now() - 30000,
          tags: [tags[12], tags[10]],
        },
        {
          id: 104,
          folderId: 1,
          subDir: '综艺花字',
          filePath: 'D:\\AudioLibrary\\04_Pop_Bubble_Caption.mp3',
          fileName: '04_Pop_Bubble_Caption.mp3',
          title: '清脆气泡弹跳字幕提示音',
          ext: 'MP3',
          size: 148000,
          duration: 0.92,
          sampleRate: 44100,
          bitDepth: null,
          bitrate: 320000,
          channels: 2,
          favorite: false,
          rating: 4,
          notes: 'Vlog 轻松花字弹出',
          peaks: makePeaks(4),
          isClip: false,
          sourceTrackId: null,
          clipStart: null,
          clipEnd: null,
          createdAt: Date.now() - 40000,
          modifiedAt: Date.now() - 40000,
          tags: [tags[6], tags[8]],
        },
        {
          id: 105,
          folderId: 1,
          subDir: '情绪铺底',
          filePath: 'D:\\AudioLibrary\\05_Warm_LoFi_Ambient_BGM.flac',
          fileName: '05_Warm_LoFi_Ambient_BGM.flac',
          title: '午后暖阳胶片质感氛围 BGM',
          ext: 'FLAC',
          size: 16840000,
          duration: 86.4,
          sampleRate: 48000,
          bitDepth: 24,
          bitrate: 1411000,
          channels: 2,
          favorite: true,
          rating: 5,
          notes: '生活记录口播铺底 / 情绪叙事',
          peaks: makePeaks(5),
          isClip: false,
          sourceTrackId: null,
          clipStart: null,
          clipEnd: null,
          createdAt: Date.now() - 50000,
          modifiedAt: Date.now() - 50000,
          tags: [tags[24], tags[26]],
        },
        {
          id: 106,
          folderId: 1,
          subDir: '大气转场',
          filePath: 'D:\\AudioLibrary\\06_Riser_Tension_Build.wav',
          fileName: '06_Riser_Tension_Build.wav',
          title: '丝滑情绪蓄力上升 Riser',
          ext: 'WAV',
          size: 3120000,
          duration: 5.6,
          sampleRate: 48000,
          bitDepth: 24,
          bitrate: 2304000,
          channels: 2,
          favorite: false,
          rating: 4,
          notes: '高潮卡点前铺垫拉升',
          peaks: makePeaks(6),
          isClip: false,
          sourceTrackId: null,
          clipStart: null,
          clipEnd: null,
          createdAt: Date.now() - 60000,
          modifiedAt: Date.now() - 60000,
          tags: [tags[2], tags[5]],
        },
      ]
    : [];

  let tagGroups: TagGroupRecord[] = [
    { name: '转场与节奏', color: '#0891b2', sortOrder: 10 },
    { name: '短视频与综艺', color: '#f59e0b', sortOrder: 20 },
    { name: '界面与科技', color: '#059669', sortOrder: 30 },
    { name: '动作与拟音', color: '#e11d48', sortOrder: 40 },
    { name: '环境与人声', color: '#7c3aed', sortOrder: 50 },
    { name: '配乐 BGM', color: '#2563eb', sortOrder: 60 },
  ];

  const fallback: SoundFlowAPI = {
    getLibrary: async () => ({
      folders: demoFolders,
      tagGroups,
      tags,
      tracks: demoTracks,
      settings,
      ffmpegAvailable: true,
    }),
    pickAndAddFolder: async () => null,
    addDroppedFolder: async () => null,
    importDroppedPaths: async () => ({ folders: [], importedTracks: [], skippedCount: 0 }),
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
    moveTagToGroup: async (tagId, groupName) => {
      tags = tags.map((t) => (t.id === tagId ? { ...t, groupName } : t));
      return tags.find((t) => t.id === tagId) ?? null;
    },
    deleteTag: async (tagId) => {
      tags = tags.filter((t) => t.id !== tagId);
      return true;
    },
    createTagGroup: async (name, color = '#3b82f6') => {
      const g: TagGroupRecord = { name, color, sortOrder: tagGroups.length * 10 + 10 };
      tagGroups = [...tagGroups, g];
      return g;
    },
    renameTagGroup: async (oldName, newName, newColor) => {
      tagGroups = tagGroups.map((g) =>
        g.name === oldName
          ? { ...g, name: newName || g.name, color: newColor || g.color }
          : g
      );
      if (newName && newName !== oldName) {
        tags = tags.map((t) => (t.groupName === oldName ? { ...t, groupName: newName } : t));
      }
      return { tagGroups, tags };
    },
    deleteTagGroup: async (groupName) => {
      tagGroups = tagGroups.filter((g) => g.name !== groupName);
      tags = tags.filter((t) => t.groupName !== groupName);
      return true;
    },
    toggleTrackTag: async () => null,
    assignTagToTracks: async () => [],
    toggleFavorite: async () => null,
    setTrackRating: async () => null,
    updateTrackNotes: async () => null,
    renameTrack: async (trackId, newTitle) => {
      const tr = demoTracks.find((t) => t.id === trackId);
      if (!tr) return null;
      tr.title = newTitle.trim() || tr.title;
      return { ...tr };
    },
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
    getAppVersion: async () => '1.2.4',
    checkForUpdates: async () => ({
      currentVersion: '1.2.4',
      latestVersion: '1.2.4',
      hasUpdate: false,
      releaseName: 'SoundFlow v1.2.4',
      releaseNotes: '',
      publishedAt: '',
      releaseUrl: 'https://github.com/klf201789-blip/SoundFlow/releases',
      downloadUrl: null,
      assetName: null,
      assetSize: null,
    }),
    downloadUpdate: async () => ({ ok: false, error: '仅桌面客户端支持下载更新' }),
    installUpdate: async () => false,
    openExternalUrl: async (url) => {
      window.open(url, '_blank');
      return true;
    },
    onUpdateDownloadProgress: () => () => {},
  };

  window.soundflow = fallback;
}
