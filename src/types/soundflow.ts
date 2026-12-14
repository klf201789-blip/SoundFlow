export interface FolderRecord {
  id: number;
  path: string;
  name: string;
  lastScannedAt: number;
  trackCount: number;
}

export interface TagRecord {
  id: number;
  name: string;
  color: string;
  kind: 'category' | 'tag';
  groupName: string;
  trackCount: number;
}

export interface TrackRecord {
  id: number;
  folderId: number | null;
  subDir: string;
  filePath: string;
  fileName: string;
  title: string;
  ext: string;
  size: number;
  duration: number;
  sampleRate: number | null;
  bitDepth: number | null;
  bitrate: number | null;
  channels: number | null;
  favorite: boolean;
  rating: number;
  notes: string;
  peaks: number[];
  isClip: boolean;
  sourceTrackId: number | null;
  clipStart: number | null;
  clipEnd: number | null;
  createdAt: number;
  modifiedAt: number;
  tags: TagRecord[];
}

export type ThemeMode = 'light' | 'dark' | 'glass-light' | 'glass-dark';

export interface AppSettings {
  exportDir: string;
  ffmpegPath: string;
  defaultExportFormat: 'wav' | 'mp3';
  hoverPreview: boolean;
  fontScale: number;
  theme: ThemeMode;
}

export interface TrimRequest {
  trackId: number;
  filePath: string;
  start: number;
  end: number;
  fadeIn: number;
  fadeOut: number;
  format: 'wav' | 'mp3';
  customName?: string;
  saveToLibrary?: boolean;
}

export interface TrimResult {
  ok: boolean;
  filePath?: string;
  track?: TrackRecord;
  error?: string;
}

export interface ScanResult {
  folder: FolderRecord;
  added: number;
  updated: number;
  removed: number;
  total: number;
}

export interface LibrarySnapshot {
  folders: FolderRecord[];
  tags: TagRecord[];
  tracks: TrackRecord[];
  settings: AppSettings;
  ffmpegAvailable: boolean;
}

export interface PeaksUpdatePayload {
  trackId: number;
  peaks: number[];
}

export interface SoundFlowAPI {
  getLibrary: () => Promise<LibrarySnapshot>;
  pickAndAddFolder: () => Promise<ScanResult | null>;
  addDroppedFolder: (folderPath: string) => Promise<ScanResult | null>;
  rescanFolder: (folderId: number) => Promise<ScanResult | null>;
  removeFolder: (folderId: number) => Promise<boolean>;

  createTag: (
    name: string,
    color: string,
    kind: 'category' | 'tag',
    groupName?: string
  ) => Promise<TagRecord>;
  renameTag: (tagId: number, newName: string, newColor?: string) => Promise<TagRecord | null>;
  deleteTag: (tagId: number) => Promise<boolean>;
  toggleTrackTag: (trackId: number, tagId: number) => Promise<TrackRecord | null>;
  toggleFavorite: (trackId: number) => Promise<TrackRecord | null>;
  setTrackRating: (trackId: number, rating: number) => Promise<TrackRecord | null>;
  updateTrackNotes: (trackId: number, notes: string) => Promise<TrackRecord | null>;
  deleteClipTrack: (trackId: number, deleteFile: boolean) => Promise<boolean>;

  requestPeaks: (trackIds: number[]) => void;

  exportClip: (req: TrimRequest) => Promise<TrimResult>;
  startFileDrag: (filePath: string) => void;
  startClipDrag: (req: TrimRequest) => { ok: boolean; filePath?: string; error?: string };
  copyFileToClipboard: (filePath: string) => Promise<boolean>;

  showInExplorer: (filePath: string) => Promise<void>;
  pickExportDir: () => Promise<string | null>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  setWindowTheme: (theme: ThemeMode) => Promise<void>;
  minimizeWindow: () => void;
  toggleMaximizeWindow: () => Promise<boolean>;
  closeWindow: () => void;
  onWindowMaximizedChanged: (cb: (maximized: boolean) => void) => () => void;
  checkFfmpeg: (ffmpegPath?: string) => Promise<boolean>;
  getMediaUrl: (filePath: string) => string;
  getPathForFile: (file: File) => string;
  onPeaksUpdated: (cb: (batch: PeaksUpdatePayload[]) => void) => () => void;
}

declare global {
  interface Window {
    soundflow: SoundFlowAPI;
  }
}
