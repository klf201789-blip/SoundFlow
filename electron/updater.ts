import { app, BrowserWindow, net, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import fs from 'node:fs';
import path from 'node:path';
import type { UpdateDownloadProgress, UpdateInfo } from '../src/types/soundflow';

const GITHUB_OWNER = 'klf201789-blip';
const GITHUB_REPO = 'SoundFlow';
const GITHUB_API_LATEST = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
const GITHUB_RELEASES_PAGE = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
export const AUTO_UPDATER_SENTINEL = '__AUTO_UPDATER__';

// Domestic acceleration prefixes tried automatically if direct GitHub is slow/unreachable
const MIRROR_PREFIXES = ['https://ghfast.top/', 'https://gh-proxy.com/'];

interface GitHubAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  published_at?: string;
  html_url?: string;
  assets?: GitHubAsset[];
}

let autoUpdaterConfigured = false;
let winIncrementalReady = false;
let currentProgressWindow: BrowserWindow | null = null;

function ensureAutoUpdaterConfigured(): void {
  if (autoUpdaterConfigured) return;
  autoUpdaterConfigured = true;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.disableWebInstaller = true;

  try {
    autoUpdater.setFeedURL({
      provider: 'github',
      owner: GITHUB_OWNER,
      repo: GITHUB_REPO,
    });
  } catch {
    // Ignore in dev mode if app-update.yml is missing
  }

  autoUpdater.on('download-progress', (prog) => {
    if (currentProgressWindow && !currentProgressWindow.isDestroyed()) {
      const payload: UpdateDownloadProgress = {
        status: 'downloading',
        percent: Math.min(99, Math.max(0, Math.round(prog.percent || 0))),
        transferred: prog.transferred || 0,
        total: prog.total || 0,
        isIncremental: true,
      };
      currentProgressWindow.webContents.send('update:downloadProgress', payload);
    }
  });

  autoUpdater.on('update-downloaded', () => {
    if (currentProgressWindow && !currentProgressWindow.isDestroyed()) {
      const payload: UpdateDownloadProgress = {
        status: 'downloaded',
        percent: 100,
        transferred: 0,
        total: 0,
        filePath: AUTO_UPDATER_SENTINEL,
        isIncremental: true,
      };
      currentProgressWindow.webContents.send('update:downloadProgress', payload);
    }
  });
}

function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

export function compareSemver(a: string, b: string): number {
  const pa = normalizeVersion(a)
    .split('.')
    .map((n) => parseInt(n.replace(/\D.*$/, ''), 10) || 0);
  const pb = normalizeVersion(b)
    .split('.')
    .map((n) => parseInt(n.replace(/\D.*$/, ''), 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

function selectPlatformAsset(assets: GitHubAsset[]): GitHubAsset | null {
  if (!assets || assets.length === 0) return null;

  if (process.platform === 'win32') {
    const setupExe = assets.find((a) => /setup/i.test(a.name) && /\.exe$/i.test(a.name));
    if (setupExe) return setupExe;
    const anyExe = assets.find((a) => /\.exe$/i.test(a.name));
    return anyExe ?? null;
  }

  if (process.platform === 'darwin') {
    const archTag = process.arch === 'arm64' ? 'arm64' : 'x64';
    const exactDmg = assets.find(
      (a) => a.name.toLowerCase().includes(archTag) && /\.dmg$/i.test(a.name)
    );
    if (exactDmg) return exactDmg;
    const anyDmg = assets.find((a) => /\.dmg$/i.test(a.name));
    return anyDmg ?? null;
  }

  return assets[0] ?? null;
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = 8000
): Promise<GitHubReleaseResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await net.fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `SoundFlow/${app.getVersion()}`,
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as GitHubReleaseResponse;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkForUpdates(): Promise<UpdateInfo> {
  const currentVersion = normalizeVersion(app.getVersion());
  winIncrementalReady = false;

  // On packaged Windows installs, prime electron-updater (reads latest.yml + .blockmap)
  if (app.isPackaged && process.platform === 'win32') {
    ensureAutoUpdaterConfigured();
    try {
      const checkRes = await autoUpdater.checkForUpdates();
      if (
        checkRes?.updateInfo?.version &&
        compareSemver(checkRes.updateInfo.version, currentVersion) > 0
      ) {
        winIncrementalReady = true;
      }
    } catch {
      // Fallback gracefully to mirror-capable GitHub API below
      winIncrementalReady = false;
    }
  }

  const candidateUrls = [
    GITHUB_API_LATEST,
    ...MIRROR_PREFIXES.map((prefix) => `${prefix}${GITHUB_API_LATEST}`),
  ];

  let release: GitHubReleaseResponse | null = null;
  let lastError = '';

  for (const url of candidateUrls) {
    try {
      const data = await fetchJsonWithTimeout(url, 7500);
      if (data && data.tag_name) {
        release = data;
        break;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  if (!release || !release.tag_name) {
    return {
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      releaseName: '',
      releaseNotes: '',
      publishedAt: '',
      releaseUrl: GITHUB_RELEASES_PAGE,
      downloadUrl: null,
      assetName: null,
      assetSize: null,
      incrementalSupported: false,
      error: lastError || '无法连接到更新服务器，请检查网络连接',
    };
  }

  const latestVersion = normalizeVersion(release.tag_name);
  const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
  const asset = selectPlatformAsset(release.assets ?? []);
  const hasBlockmap = Boolean(
    release.assets?.some((a) => /\.blockmap$/i.test(a.name)) &&
      release.assets?.some((a) => /^latest\.yml$/i.test(a.name))
  );

  return {
    currentVersion,
    latestVersion,
    hasUpdate,
    releaseName: release.name || `SoundFlow v${latestVersion}`,
    releaseNotes: (release.body || '').trim(),
    publishedAt: release.published_at || '',
    releaseUrl: release.html_url || GITHUB_RELEASES_PAGE,
    downloadUrl: asset?.browser_download_url ?? null,
    assetName: asset?.name ?? null,
    assetSize: asset?.size ?? null,
    incrementalSupported: process.platform === 'win32' && (winIncrementalReady || hasBlockmap),
  };
}

let activeDownloadController: AbortController | null = null;

export async function downloadUpdateAsset(
  win: BrowserWindow | null,
  downloadUrl: string,
  assetName: string
): Promise<{ ok: boolean; filePath?: string; error?: string }> {
  currentProgressWindow = win;

  // Prefer Windows .blockmap incremental delta update via electron-updater!
  if (app.isPackaged && process.platform === 'win32' && winIncrementalReady) {
    try {
      ensureAutoUpdaterConfigured();
      await autoUpdater.downloadUpdate();
      return { ok: true, filePath: AUTO_UPDATER_SENTINEL };
    } catch {
      // Seamless fallback to China-accelerated mirror download below
      winIncrementalReady = false;
    }
  }

  if (activeDownloadController) {
    activeDownloadController.abort();
    activeDownloadController = null;
  }

  const safeName =
    path.basename(assetName) ||
    `SoundFlow-Update${process.platform === 'darwin' ? '.dmg' : '.exe'}`;
  const downloadsDir = app.getPath('downloads');
  fs.mkdirSync(downloadsDir, { recursive: true });
  const targetPath = path.join(downloadsDir, safeName);
  const tempPath = `${targetPath}.downloading`;

  const emitProgress = (payload: UpdateDownloadProgress) => {
    if (win && !win.isDestroyed()) {
      win.webContents.send('update:downloadProgress', payload);
    }
  };

  // Try fast domestic GitHub mirrors first if direct GitHub URL, then fallback to direct URL
  const candidateUrls = downloadUrl.startsWith('https://github.com/')
    ? [...MIRROR_PREFIXES.map((p) => `${p}${downloadUrl}`), downloadUrl]
    : [downloadUrl];

  let lastError = '下载失败';

  for (const candidate of candidateUrls) {
    const controller = new AbortController();
    activeDownloadController = controller;
    const connectTimer = setTimeout(() => controller.abort(), 12000);

    try {
      const res = await net.fetch(candidate, {
        method: 'GET',
        headers: { 'User-Agent': `SoundFlow/${app.getVersion()}` },
        signal: controller.signal,
      });
      clearTimeout(connectTimer);

      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status}`);
      }

      const total = Number(res.headers.get('content-length') || 0);
      const writer = fs.createWriteStream(tempPath);
      const reader = res.body.getReader();

      let transferred = 0;
      let lastEmitAt = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            writer.write(Buffer.from(value));
            transferred += value.byteLength;
            const now = Date.now();
            if (now - lastEmitAt >= 65) {
              lastEmitAt = now;
              const percent =
                total > 0 ? Math.min(99, Math.round((transferred / total) * 100)) : 0;
              emitProgress({
                status: 'downloading',
                percent,
                transferred,
                total,
                isIncremental: false,
              });
            }
          }
        }
      } catch (streamErr) {
        writer.destroy();
        try {
          fs.unlinkSync(tempPath);
        } catch {
          // ignore
        }
        throw streamErr;
      }

      await new Promise<void>((resolve, reject) => {
        writer.on('finish', resolve);
        writer.on('error', reject);
        writer.end();
      });

      if (fs.existsSync(targetPath)) {
        try {
          fs.unlinkSync(targetPath);
        } catch {
          // ignore
        }
      }
      fs.renameSync(tempPath, targetPath);

      activeDownloadController = null;
      emitProgress({
        status: 'downloaded',
        percent: 100,
        transferred: transferred || total,
        total: total || transferred,
        filePath: targetPath,
        isIncremental: false,
      });
      return { ok: true, filePath: targetPath };
    } catch (err) {
      clearTimeout(connectTimer);
      lastError = err instanceof Error ? err.message : String(err);
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      } catch {
        // ignore
      }
    }
  }

  activeDownloadController = null;
  emitProgress({
    status: 'error',
    percent: 0,
    transferred: 0,
    total: 0,
    error: lastError,
  });
  return { ok: false, error: lastError };
}

export async function launchUpdateInstaller(filePath: string): Promise<boolean> {
  if (filePath === AUTO_UPDATER_SENTINEL) {
    // Silent in-place overwrite & automatic relaunch via electron-updater!
    autoUpdater.quitAndInstall(true, true);
    return true;
  }

  if (!filePath || !fs.existsSync(filePath)) return false;
  const errMsg = await shell.openPath(filePath);
  if (errMsg) return false;
  if (process.platform === 'win32') {
    setTimeout(() => {
      app.quit();
    }, 650);
  }
  return true;
}
