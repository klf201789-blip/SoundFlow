import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  AppSettings,
  PeaksUpdatePayload,
  SoundFlowAPI,
  ThemeMode,
  TrimRequest,
  UpdateDownloadProgress,
} from '../src/types/soundflow';

const api: SoundFlowAPI = {
  getLibrary: () => ipcRenderer.invoke('library:get'),
  pickAndAddFolder: () => ipcRenderer.invoke('folder:pickAndAdd'),
  addDroppedFolder: (folderPath: string) => ipcRenderer.invoke('folder:addDropped', folderPath),
  importDroppedPaths: (paths: string[], autoTagId?: number | null) =>
    ipcRenderer.invoke('library:importDroppedPaths', paths, autoTagId ?? null),
  rescanFolder: (folderId: number) => ipcRenderer.invoke('folder:rescan', folderId),
  removeFolder: (folderId: number) => ipcRenderer.invoke('folder:remove', folderId),

  createTag: (
    name: string,
    color: string,
    kind: 'category' | 'tag',
    groupName?: string
  ) => ipcRenderer.invoke('tag:create', name, color, kind, groupName),
  renameTag: (tagId: number, newName: string, newColor?: string) =>
    ipcRenderer.invoke('tag:rename', tagId, newName, newColor),
  moveTagToGroup: (tagId: number, groupName: string) =>
    ipcRenderer.invoke('tag:moveToGroup', tagId, groupName),
  deleteTag: (tagId: number) => ipcRenderer.invoke('tag:delete', tagId),
  createTagGroup: (name: string, color?: string) =>
    ipcRenderer.invoke('tagGroup:create', name, color),
  renameTagGroup: (oldName: string, newName: string, newColor?: string) =>
    ipcRenderer.invoke('tagGroup:rename', oldName, newName, newColor),
  deleteTagGroup: (groupName: string) => ipcRenderer.invoke('tagGroup:delete', groupName),
  toggleTrackTag: (trackId: number, tagId: number) =>
    ipcRenderer.invoke('track:toggleTag', trackId, tagId),
  assignTagToTracks: (trackIds: number[], tagId: number) =>
    ipcRenderer.invoke('track:assignTagBatch', trackIds, tagId),
  toggleFavorite: (trackId: number) => ipcRenderer.invoke('track:toggleFavorite', trackId),
  setTrackRating: (trackId: number, rating: number) =>
    ipcRenderer.invoke('track:setRating', trackId, rating),
  updateTrackNotes: (trackId: number, notes: string) =>
    ipcRenderer.invoke('track:updateNotes', trackId, notes),
  renameTrack: (trackId: number, newTitle: string) =>
    ipcRenderer.invoke('track:rename', trackId, newTitle),
  deleteClipTrack: (trackId: number, deleteFile: boolean) =>
    ipcRenderer.invoke('track:deleteClip', trackId, deleteFile),

  requestPeaks: (trackIds: number[]) => ipcRenderer.send('peaks:request', trackIds),

  exportClip: (req: TrimRequest) => ipcRenderer.invoke('clip:export', req),
  startFileDrag: (filePath: string) => ipcRenderer.send('drag:file', filePath),
  startClipDrag: (req: TrimRequest) => ipcRenderer.sendSync('drag:clip', req),
  copyFileToClipboard: (filePath: string) => ipcRenderer.invoke('clipboard:copyFile', filePath),

  showInExplorer: (filePath: string) => ipcRenderer.invoke('shell:showInExplorer', filePath),
  pickExportDir: () => ipcRenderer.invoke('settings:pickExportDir'),
  updateSettings: (partial: Partial<AppSettings>) =>
    ipcRenderer.invoke('settings:update', partial),
  setWindowTheme: (theme: ThemeMode) => ipcRenderer.invoke('window:setTheme', theme),
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:toggleMaximize'),
  closeWindow: () => ipcRenderer.send('window:close'),
  onWindowMaximizedChanged: (cb: (maximized: boolean) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, maximized: boolean) => cb(maximized);
    ipcRenderer.on('window:maximized', listener);
    return () => ipcRenderer.removeListener('window:maximized', listener);
  },
  checkFfmpeg: (ffmpegPath?: string) => ipcRenderer.invoke('settings:checkFfmpeg', ffmpegPath),
  getMediaUrl: (filePath: string) => `media://local?path=${encodeURIComponent(filePath)}`,
  getPathForFile: (file: File) => webUtils.getPathForFile(file),

  onPeaksUpdated: (cb: (batch: PeaksUpdatePayload[]) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, batch: PeaksUpdatePayload[]) => cb(batch);
    ipcRenderer.on('peaks:updated', listener);
    return () => ipcRenderer.removeListener('peaks:updated', listener);
  },

  getAppVersion: () => ipcRenderer.invoke('app:getVersion'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: (downloadUrl: string, assetName: string) =>
    ipcRenderer.invoke('update:download', downloadUrl, assetName),
  installUpdate: (filePath: string) => ipcRenderer.invoke('update:install', filePath),
  openExternalUrl: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  onUpdateDownloadProgress: (cb: (payload: UpdateDownloadProgress) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: UpdateDownloadProgress) =>
      cb(payload);
    ipcRenderer.on('update:downloadProgress', listener);
    return () => ipcRenderer.removeListener('update:downloadProgress', listener);
  },
};

contextBridge.exposeInMainWorld('soundflow', api);
