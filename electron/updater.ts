import { app, BrowserWindow, net, shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { UpdateDownloadProgress, UpdateInfo } from '../src/types/soundflow';

const GITHUB_OWNER = 'klf201789-blip';
const GITHUB_REPO = 'SoundFlow';
const GITHUB_API_LATEST = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
const GITHUB_RELEASES_PAGE = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;

// Fast domestic GitHub mirror prefixes (with automatic direct fallback)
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

/** Check whether the installed Windows app can safely hot-swap resources/app.asar without UAC */
function canHotSwapAsar(): boolean {
  if (!app.isPackaged || process.platform !== 'win32') return false;
  const resDir = process.resourcesPath;
  if (!resDir) return false;
  // IMPORTANT: Do NOT call fs.accessSync on `.../app.asar` directly!
  // Electron patches node:fs to treat `.asar` paths as read-only virtual archives.
  // Probe the real `resources` directory by creating & deleting a tiny temp file instead.
  const probePath = path.join(resDir, `.sf-write-probe-${process.pid}`);
  try {
    fs.writeFileSync(probePath, '1');
    fs.unlinkSync(probePath);
    return true;
  } catch {
    return false;
  }
}

/** Validate ASAR binary header (Chromium Pickle uint32 header size = 4 => bytes 04 00 00 00) */
function isValidAsarFile(filePath: string): boolean {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size < 100 * 1024) return false;
    const fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(8);
    fs.readSync(fd, header, 0, 8, 0);
    fs.closeSync(fd);
    return header.readUInt32LE(0) === 4 && header.readUInt32LE(4) > 0;
  } catch {
    return false;
  }
}

function selectPlatformAsset(
  assets: GitHubAsset[]
): { asset: GitHubAsset | null; isAsar: boolean } {
  if (!assets || assets.length === 0) return { asset: null, isAsar: false };

  if (process.platform === 'win32') {
    // Prefer lightweight ~2 MB app.asar hot-update when user install dir is writable!
    if (canHotSwapAsar()) {
      const asarAsset = assets.find((a) => /\.asar$/i.test(a.name));
      if (asarAsset) {
        return { asset: asarAsset, isAsar: true };
      }
    }
    const setupExe = assets.find((a) => /setup/i.test(a.name) && /\.exe$/i.test(a.name));
    if (setupExe) return { asset: setupExe, isAsar: false };
    const anyExe = assets.find((a) => /\.exe$/i.test(a.name));
    return { asset: anyExe ?? null, isAsar: false };
  }

  if (process.platform === 'darwin') {
    const archTag = process.arch === 'arm64' ? 'arm64' : 'x64';
    const exactDmg = assets.find(
      (a) => a.name.toLowerCase().includes(archTag) && /\.dmg$/i.test(a.name)
    );
    if (exactDmg) return { asset: exactDmg, isAsar: false };
    const anyDmg = assets.find((a) => /\.dmg$/i.test(a.name));
    return { asset: anyDmg ?? null, isAsar: false };
  }

  return { asset: assets[0] ?? null, isAsar: false };
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = 7500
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
  const candidateUrls = [
    GITHUB_API_LATEST,
    ...MIRROR_PREFIXES.map((prefix) => `${prefix}${GITHUB_API_LATEST}`),
  ];

  let release: GitHubReleaseResponse | null = null;
  let lastError = '';

  for (const url of candidateUrls) {
    try {
      const data = await fetchJsonWithTimeout(url, 7000);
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
  const { asset, isAsar } = selectPlatformAsset(release.assets ?? []);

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
    incrementalSupported: isAsar,
  };
}

let activeDownloadController: AbortController | null = null;

export async function downloadUpdateAsset(
  win: BrowserWindow | null,
  downloadUrl: string,
  assetName: string
): Promise<{ ok: boolean; filePath?: string; error?: string }> {
  if (activeDownloadController) {
    activeDownloadController.abort();
    activeDownloadController = null;
  }

  const isAsar = /\.asar$/i.test(assetName);
  const rawSafeName =
    path.basename(assetName) ||
    `SoundFlow-Update${process.platform === 'darwin' ? '.dmg' : '.exe'}`;
  // Store .asar payload locally as .sfupdate so Electron's virtual ASAR fs patch never intercepts it
  const safeName = isAsar ? rawSafeName.replace(/\.asar$/i, '.sfupdate') : rawSafeName;
  const saveDir = isAsar ? path.join(os.tmpdir(), 'soundflow-updates') : app.getPath('downloads');
  fs.mkdirSync(saveDir, { recursive: true });
  const targetPath = path.join(saveDir, safeName);
  const tempPath = `${targetPath}.downloading`;

  const emitProgress = (payload: UpdateDownloadProgress) => {
    if (win && !win.isDestroyed()) {
      win.webContents.send('update:downloadProgress', payload);
    }
  };

  // Try fast domestic GitHub mirrors first, then direct GitHub URL fallback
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
            if (now - lastEmitAt >= 60) {
              lastEmitAt = now;
              const percent =
                total > 0 ? Math.min(99, Math.round((transferred / total) * 100)) : 0;
              emitProgress({
                status: 'downloading',
                percent,
                transferred,
                total,
                isIncremental: isAsar,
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

      // Verify integrity before accepting downloaded file
      if (isAsar && !isValidAsarFile(tempPath)) {
        try {
          fs.unlinkSync(tempPath);
        } catch {
          // ignore
        }
        throw new Error('校验轻量更新包失败，自动切换线路重试');
      }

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
        isIncremental: isAsar,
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
  if (!filePath || !fs.existsSync(filePath)) return false;

  // Case 1: Lightweight ~2 MB app.asar hot-swap on Windows (0 wizard, <2s restart!)
  if (
    process.platform === 'win32' &&
    /\.(asar|sfupdate)$/i.test(filePath) &&
    canHotSwapAsar()
  ) {
    const destAsar = path.join(process.resourcesPath, 'app.asar');
    const exePath = app.getPath('exe');
    const scriptPath = path.join(os.tmpdir(), 'soundflow-apply-update.cmd');

    const cmdScript = [
      '@echo off',
      'chcp 65001 >nul',
      'setlocal',
      'set /a retries=0',
      ':waitloop',
      'timeout /t 1 /nobreak >nul',
      `copy /Y "${filePath}" "${destAsar}" >nul 2>&1`,
      'if %errorlevel%==0 goto launch',
      'set /a retries+=1',
      'if %retries% lss 20 goto waitloop',
      ':launch',
      `start "" "${exePath}"`,
      `del /f /q "${filePath}" >nul 2>&1`,
      'del /f /q "%~f0" >nul 2>&1',
    ].join('\r\n');

    fs.writeFileSync(scriptPath, cmdScript, 'utf8');
    const child = spawn('cmd.exe', ['/c', scriptPath], {
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    });
    child.unref();

    setTimeout(() => {
      app.quit();
    }, 200);
    return true;
  }

  // Case 2: Windows full NSIS installer — pass /S for silent in-place overwrite + auto relaunch!
  if (process.platform === 'win32' && /\.exe$/i.test(filePath)) {
    const exePath = app.getPath('exe');
    const scriptPath = path.join(os.tmpdir(), 'soundflow-silent-setup.cmd');
    const cmdScript = [
      '@echo off',
      'chcp 65001 >nul',
      'timeout /t 1 /nobreak >nul',
      `"${filePath}" /S`,
      'timeout /t 1 /nobreak >nul',
      `start "" "${exePath}"`,
      'del /f /q "%~f0" >nul 2>&1',
    ].join('\r\n');

    fs.writeFileSync(scriptPath, cmdScript, 'utf8');
    const child = spawn('cmd.exe', ['/c', scriptPath], {
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    });
    child.unref();

    setTimeout(() => {
      app.quit();
    }, 250);
    return true;
  }

  // Case 3: macOS .dmg or fallback
  const errMsg = await shell.openPath(filePath);
  return !errMsg;
}
