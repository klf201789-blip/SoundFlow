import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  protocol,
  shell,
  Tray,
} from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';
import { SoundFlowDB } from './database';
import { checkFfmpegSync, trimAudioAsync, trimAudioSync } from './ffmpeg';
import { extractAudioPeaks } from './peaks';
import { importDroppedPaths, readAudioMetadata, scanFolderIntoDB } from './scanner';
import { checkForUpdates, downloadUpdateAsset, launchUpdateInstaller } from './updater';
import type {
  AppSettings,
  PeaksUpdatePayload,
  ThemeMode,
  TrimRequest,
} from '../src/types/soundflow';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let db: SoundFlowDB;
let dragIcon: Electron.NativeImage;

// Viewport-only on-demand peak queue (keeps memory tiny even with 50,000+ tracks!)
let pendingViewportIds: number[] = [];
let peakWorkerRunning = false;

const MIME_MAP: Record<string, string> = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.aac': 'audio/aac',
  '.m4a': 'audio/mp4',
  '.aiff': 'audio/aiff',
  '.aif': 'audio/aiff',
  '.opus': 'audio/opus',
  '.wma': 'audio/x-ms-wma',
};

function createDragBadgeIcon(): Electron.NativeImage {
  const width = 32;
  const height = 32;
  const raw = Buffer.alloc((width * 4 + 1) * height);

  const barHeights = [6, 12, 20, 24, 16, 22, 10, 6];
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 4;
      const dx = Math.max(0, 6 - x, x - (width - 7));
      const dy = Math.max(0, 6 - y, y - (height - 7));
      const inside = dx * dx + dy * dy <= 36;
      if (!inside) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      let isBar = false;
      if (x >= 4 && x < 28) {
        const slot = Math.floor((x - 4) / 3);
        const offset = (x - 4) % 3;
        if (offset < 2 && slot < barHeights.length) {
          const half = barHeights[slot] / 2;
          if (Math.abs(y - 16) <= half) isBar = true;
        }
      }

      if (isBar) {
        raw[px] = 255;
        raw[px + 1] = 255;
        raw[px + 2] = 255;
        raw[px + 3] = 255;
      } else {
        raw[px] = 37; // #2563eb vivid studio blue
        raw[px + 1] = 99;
        raw[px + 2] = 235;
        raw[px + 3] = 255;
      }
    }
  }

  function crc32(buf: Buffer): number {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc ^= buf[i];
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function chunk(type: string, data: Buffer): Buffer {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crcBuf]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);

  return nativeImage.createFromBuffer(png);
}

function registerMediaProtocol(): void {
  protocol.handle('media', async (request) => {
    try {
      const url = new URL(request.url);
      const filePath = url.searchParams.get('path');
      if (!filePath || !fs.existsSync(filePath)) {
        return new Response('Not Found', { status: 404 });
      }

      const stat = fs.statSync(filePath);
      const fileSize = stat.size;
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_MAP[ext] || 'application/octet-stream';
      const rangeHeader = request.headers.get('range');

      if (rangeHeader) {
        const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
        if (match) {
          const start = Math.min(Number(match[1]), fileSize - 1);
          const end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
          const chunkSize = end - start + 1;
          const stream = fs.createReadStream(filePath, { start, end });
          return new Response(Readable.toWeb(stream) as ReadableStream, {
            status: 206,
            headers: {
              'Content-Range': `bytes ${start}-${end}/${fileSize}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': String(chunkSize),
              'Content-Type': contentType,
            },
          });
        }
      }

      const stream = fs.createReadStream(filePath);
      return new Response(Readable.toWeb(stream) as ReadableStream, {
        status: 200,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Length': String(fileSize),
          'Content-Type': contentType,
        },
      });
    } catch (err) {
      return new Response(String(err), { status: 500 });
    }
  });
}

async function drainViewportPeaks(): Promise<void> {
  if (peakWorkerRunning) return;
  peakWorkerRunning = true;
  try {
    const ffmpegPath = db.getSettings().ffmpegPath;
    while (pendingViewportIds.length > 0) {
      const currentBatchIds = pendingViewportIds.splice(0, 12);
      const targets = db.getTrackFilePathsWithoutPeaks(currentBatchIds);
      if (targets.length === 0) continue;

      const updates: PeaksUpdatePayload[] = [];
      for (const item of targets) {
        if (!fs.existsSync(item.filePath)) continue;
        const peaks = await extractAudioPeaks(item.filePath, ffmpegPath);
        db.updateTrackPeaksMemoryOnly(item.id, peaks);
        updates.push({ trackId: item.id, peaks });
      }

      if (updates.length > 0 && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('peaks:updated', updates);
      }
    }
  } finally {
    peakWorkerRunning = false;
  }
}

function getWindowBgColor(theme: ThemeMode): string {
  switch (theme) {
    case 'glass-dark':
      return '#06080a';
    case 'glass-light':
      return '#e7e8e2';
    case 'dark':
      return '#111217';
    case 'light':
    default:
      return '#f2f4f8';
  }
}

function createWindow(): void {
  const theme = db.getSettings().theme;
  const iconCandidate = path.join(__dirname, '..', 'build', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    show: true,
    frame: false,
    icon: fs.existsSync(iconCandidate) ? iconCandidate : undefined,
    backgroundColor: getWindowBgColor(theme),
    title: 'SoundFlow — 本地音效与音乐素材库',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: true,
    },
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('maximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:maximized', true);
    }
  });
  mainWindow.on('unmaximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:maximized', false);
    }
  });

  mainWindow.webContents.once('did-finish-load', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    const distHtml = path.join(__dirname, '..', 'dist', 'index.html');
    if (fs.existsSync(distHtml)) {
      mainWindow.loadFile(distHtml);
    } else {
      mainWindow.loadURL('http://127.0.0.1:5173');
    }
  }
}

function registerIpcHandlers(): void {
  const tempDragDir = path.join(app.getPath('userData'), 'drag-clips');

  ipcMain.handle('library:get', () => {
    const settings = db.getSettings();
    return {
      folders: db.getFolders(),
      tagGroups: db.getTagGroups(),
      tags: db.getTags(),
      tracks: db.getTracks(),
      settings,
      ffmpegAvailable: checkFfmpegSync(settings.ffmpegPath),
    };
  });

  // Replace stale scroll queue with ONLY the currently visible track IDs!
  ipcMain.on('peaks:request', (_event, trackIds: number[]) => {
    if (!Array.isArray(trackIds) || trackIds.length === 0) return;
    pendingViewportIds = trackIds.slice(0, 28);
    setImmediate(() => drainViewportPeaks());
  });

  ipcMain.handle('folder:pickAndAdd', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择本地音乐 / 音效文件夹',
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return scanFolderIntoDB(db, res.filePaths[0]);
  });

  ipcMain.handle('folder:addDropped', async (_event, folderPath: string) => {
    if (!folderPath || !fs.existsSync(folderPath)) return null;
    const stat = fs.statSync(folderPath);
    if (!stat.isDirectory()) return null;
    return scanFolderIntoDB(db, folderPath);
  });

  ipcMain.handle(
    'library:importDroppedPaths',
    async (_event, paths: string[], autoTagId?: number | null) => {
      return importDroppedPaths(db, paths, autoTagId);
    }
  );

  ipcMain.handle('folder:rescan', async (_event, folderId: number) => {
    const folder = db.getFolderById(folderId);
    if (!folder) return null;
    return scanFolderIntoDB(db, folder.path);
  });

  ipcMain.handle('folder:remove', (_event, folderId: number) => {
    return db.removeFolder(folderId);
  });

  ipcMain.handle(
    'tag:create',
    (_event, name: string, color: string, kind: 'category' | 'tag', groupName?: string) => {
      return db.createTag(name, color, kind, groupName || '自定义标签');
    }
  );

  ipcMain.handle(
    'tag:rename',
    (_event, tagId: number, newName: string, newColor?: string) => {
      return db.renameTag(tagId, newName, newColor);
    }
  );

  ipcMain.handle('tag:moveToGroup', (_event, tagId: number, groupName: string) => {
    return db.moveTagToGroup(tagId, groupName);
  });

  ipcMain.handle('tag:delete', (_event, tagId: number) => {
    return db.deleteTag(tagId);
  });

  ipcMain.handle('tagGroup:create', (_event, name: string, color?: string) => {
    return db.createTagGroup(name, color);
  });

  ipcMain.handle(
    'tagGroup:rename',
    (_event, oldName: string, newName: string, newColor?: string) => {
      return db.renameTagGroup(oldName, newName, newColor);
    }
  );

  ipcMain.handle('tagGroup:delete', (_event, groupName: string) => {
    return db.deleteTagGroup(groupName);
  });

  ipcMain.handle('track:toggleTag', (_event, trackId: number, tagId: number) => {
    return db.toggleTrackTag(trackId, tagId);
  });

  ipcMain.handle('track:assignTagBatch', (_event, trackIds: number[], tagId: number) => {
    return db.assignTagToTracks(trackIds, tagId);
  });

  ipcMain.handle('track:toggleFavorite', (_event, trackId: number) => {
    return db.toggleFavorite(trackId);
  });

  ipcMain.handle('track:setRating', (_event, trackId: number, rating: number) => {
    return db.setTrackRating(trackId, rating);
  });

  ipcMain.handle('track:updateNotes', (_event, trackId: number, notes: string) => {
    return db.updateTrackNotes(trackId, notes);
  });

  ipcMain.handle('track:rename', (_event, trackId: number, newTitle: string) => {
    return db.renameTrack(trackId, newTitle);
  });

  ipcMain.handle('track:deleteClip', (_event, trackId: number, deleteFile: boolean) => {
    const track = db.getTrackById(trackId);
    if (track && deleteFile && fs.existsSync(track.filePath)) {
      try {
        fs.unlinkSync(track.filePath);
      } catch {
        // ignore
      }
    }
    return db.deleteTrack(trackId);
  });

  ipcMain.handle('clip:export', async (_event, req: TrimRequest) => {
    try {
      const settings = db.getSettings();
      const targetDir = req.saveToLibrary ? settings.exportDir : tempDragDir;
      const outPath = await trimAudioAsync(settings.ffmpegPath, req, targetDir);

      if (req.saveToLibrary) {
        const meta = await readAudioMetadata(outPath);
        const peaks = await extractAudioPeaks(outPath, settings.ffmpegPath);
        const trackId = db.upsertTrack({
          folderId: null,
          subDir: '',
          ...meta,
          peaks,
          isClip: true,
          sourceTrackId: req.trackId,
          clipStart: req.start,
          clipEnd: req.end,
        });
        db.persist();
        return {
          ok: true,
          filePath: outPath,
          track: db.getTrackById(trackId) ?? undefined,
        };
      }

      return { ok: true, filePath: outPath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.on('drag:file', (event, filePath: string) => {
    if (!filePath || !fs.existsSync(filePath)) return;
    event.sender.startDrag({
      file: filePath,
      icon: dragIcon,
    });
  });

  ipcMain.on('drag:clip', (event, req: TrimRequest) => {
    try {
      const settings = db.getSettings();
      const outPath = trimAudioSync(settings.ffmpegPath, req, tempDragDir);
      event.sender.startDrag({
        file: outPath,
        icon: dragIcon,
      });
      event.returnValue = { ok: true, filePath: outPath };
    } catch (err) {
      event.returnValue = {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });

  ipcMain.handle('clipboard:copyFile', async (_event, filePath: string) => {
    if (!filePath || !fs.existsSync(filePath)) return false;

    if (process.platform === 'darwin') {
      try {
        const escapedXml = filePath
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><array><string>${escapedXml}</string></array></plist>`;
        clipboard.writeBuffer('NSFilenamesPboardType', Buffer.from(plist, 'utf8'));
        return true;
      } catch {
        return new Promise<boolean>((resolve) => {
          const escapedApple = filePath.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
          execFile(
            'osascript',
            ['-e', `set the clipboard to (POSIX file "${escapedApple}")`],
            { timeout: 4000 },
            (err) => resolve(!err)
          );
        });
      }
    }

    try {
      clipboard.writeBuffer('FileNameW', Buffer.from(filePath + '\0', 'ucs2'));
    } catch {
      // ignore
    }
    return new Promise<boolean>((resolve) => {
      const escaped = filePath.replace(/'/g, "''");
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', `Set-Clipboard -LiteralPath '${escaped}'`],
        { windowsHide: true, timeout: 4000 },
        (err) => resolve(!err)
      );
    });
  });

  ipcMain.handle('shell:showInExplorer', (_event, filePath: string) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    }
  });

  ipcMain.handle('settings:pickExportDir', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择片段导出目录',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('settings:update', (_event, partial: Partial<AppSettings>) => {
    const updated = db.updateSettings(partial);
    if (partial.theme && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(getWindowBgColor(updated.theme));
    }
    return updated;
  });

  ipcMain.handle('window:setTheme', (_event, theme: ThemeMode) => {
    db.updateSettings({ theme });
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(getWindowBgColor(theme));
    }
  });

  ipcMain.on('window:minimize', () => {
    mainWindow?.minimize();
  });

  ipcMain.handle('window:toggleMaximize', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });

  ipcMain.on('window:close', () => {
    mainWindow?.close();
  });

  ipcMain.handle('settings:checkFfmpeg', (_event, ffmpegPath?: string) => {
    const target = ffmpegPath || db.getSettings().ffmpegPath;
    return checkFfmpegSync(target);
  });

  ipcMain.handle('app:getVersion', () => app.getVersion());

  ipcMain.handle('update:check', async () => {
    return checkForUpdates();
  });

  ipcMain.handle(
    'update:download',
    async (_event, downloadUrl: string, assetName: string) => {
      return downloadUpdateAsset(mainWindow, downloadUrl, assetName);
    }
  );

  ipcMain.handle('update:install', async (_event, filePath: string) => {
    isQuitting = true;
    return launchUpdateInstaller(filePath);
  });

  ipcMain.handle('shell:openExternal', async (_event, url: string) => {
    if (!url || !/^https?:\/\//i.test(url)) return false;
    await shell.openExternal(url);
    return true;
  });
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  if (!mainWindow.isVisible()) {
    mainWindow.show();
  }
  mainWindow.focus();
}

function createTray(): void {
  if (tray) return;
  const iconCandidate = path.join(__dirname, '..', 'build', 'icon.png');
  let trayIcon = fs.existsSync(iconCandidate)
    ? nativeImage.createFromPath(iconCandidate)
    : dragIcon;
  if (!trayIcon.isEmpty()) {
    const size = process.platform === 'darwin' ? 18 : 16;
    trayIcon = trayIcon.resize({ width: size, height: size, quality: 'best' });
  }

  tray = new Tray(trayIcon);
  tray.setToolTip('SoundFlow — 本地音效与配乐工作台');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '打开 SoundFlow',
      click: () => showMainWindow(),
    },
    { type: 'separator' },
    {
      label: '退出 SoundFlow',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', () => showMainWindow());
  tray.on('double-click', () => showMainWindow());
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(async () => {
    dragIcon = createDragBadgeIcon();
    db = new SoundFlowDB(app.getPath('userData'), app.getPath('documents'));
    await db.init();

    registerMediaProtocol();
    registerIpcHandlers();
    createWindow();
    createTray();

    app.on('activate', () => {
      showMainWindow();
    });
  });
}

app.on('before-quit', () => {
  isQuitting = true;
  if (tray) {
    tray.destroy();
    tray = null;
  }
  db?.persist();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) {
    app.quit();
  }
});
