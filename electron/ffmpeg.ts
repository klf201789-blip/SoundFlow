import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { TrimRequest } from '../src/types/soundflow';

function sanitizeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'clip';
}

export function resolveFfmpegExecutable(configuredPath = 'ffmpeg'): string {
  const trimmed = (configuredPath || '').trim();
  if (trimmed && trimmed.toLowerCase() !== 'ffmpeg' && trimmed.toLowerCase() !== 'ffmpeg.exe') {
    return trimmed;
  }

  const binName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const candidates: string[] = [];
  const resPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (resPath) {
    candidates.push(path.join(resPath, 'bin', binName));
  }
  candidates.push(path.resolve(__dirname, '..', 'build', 'bin', binName));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return trimmed || 'ffmpeg';
}

export function checkFfmpegSync(ffmpegPath = 'ffmpeg'): boolean {
  try {
    const exe = resolveFfmpegExecutable(ffmpegPath);
    execFileSync(exe, ['-version'], { stdio: 'ignore', windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

function buildFfmpegArgs(req: TrimRequest, outputPath: string): string[] {
  const duration = Math.max(0.05, req.end - req.start);
  const args: string[] = [
    '-y',
    '-ss',
    req.start.toFixed(3),
    '-i',
    req.filePath,
    '-t',
    duration.toFixed(3),
  ];

  const filters: string[] = [];
  if (req.fadeIn > 0) {
    const d = Math.min(req.fadeIn, duration / 2);
    filters.push(`afade=t=in:st=0:d=${d.toFixed(3)}`);
  }
  if (req.fadeOut > 0) {
    const d = Math.min(req.fadeOut, duration / 2);
    const st = Math.max(0, duration - d);
    filters.push(`afade=t=out:st=${st.toFixed(3)}:d=${d.toFixed(3)}`);
  }

  if (filters.length > 0) {
    args.push('-af', filters.join(','));
  }

  if (req.format === 'mp3') {
    args.push('-codec:a', 'libmp3lame', '-b:a', '320k');
  } else {
    args.push('-codec:a', 'pcm_s24le');
  }

  args.push(outputPath);
  return args;
}

export function buildClipOutputPath(req: TrimRequest, targetDir: string): string {
  fs.mkdirSync(targetDir, { recursive: true });
  const baseName = req.customName
    ? sanitizeFileName(req.customName)
    : sanitizeFileName(path.basename(req.filePath, path.extname(req.filePath)));

  const startTag = Math.round(req.start * 100);
  const endTag = Math.round(req.end * 100);
  const ext = req.format === 'mp3' ? '.mp3' : '.wav';

  let candidate = path.join(targetDir, `${baseName}_clip_${startTag}-${endTag}${ext}`);
  if (req.saveToLibrary) {
    let idx = 1;
    while (fs.existsSync(candidate)) {
      candidate = path.join(targetDir, `${baseName}_clip_${startTag}-${endTag}_${idx}${ext}`);
      idx++;
    }
  }
  return candidate;
}

export function trimAudioSync(
  ffmpegPath: string,
  req: TrimRequest,
  targetDir: string
): string {
  const outputPath = buildClipOutputPath(req, targetDir);
  const args = buildFfmpegArgs(req, outputPath);
  const exe = resolveFfmpegExecutable(ffmpegPath);
  execFileSync(exe, args, {
    stdio: 'pipe',
    windowsHide: true,
    timeout: 20000,
  });
  return outputPath;
}

export function trimAudioAsync(
  ffmpegPath: string,
  req: TrimRequest,
  targetDir: string
): Promise<string> {
  const outputPath = buildClipOutputPath(req, targetDir);
  const args = buildFfmpegArgs(req, outputPath);
  const exe = resolveFfmpegExecutable(ffmpegPath);
  return new Promise((resolve, reject) => {
    execFile(
      exe,
      args,
      { windowsHide: true, timeout: 60000 },
      (error, _stdout, stderr) => {
        if (error) {
          reject(new Error(stderr || error.message));
          return;
        }
        resolve(outputPath);
      }
    );
  });
}
