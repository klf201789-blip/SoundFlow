import fs from 'node:fs';
import path from 'node:path';
import { parseFile } from 'music-metadata';
import type { SoundFlowDB } from './database';
import type { ScanResult } from '../src/types/soundflow';

const AUDIO_EXTENSIONS = new Set([
  '.wav',
  '.mp3',
  '.flac',
  '.ogg',
  '.aac',
  '.m4a',
  '.aiff',
  '.aif',
  '.opus',
  '.wma',
]);

function walkAudioFiles(dir: string, acc: string[] = []): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkAudioFiles(fullPath, acc);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (AUDIO_EXTENSIONS.has(ext)) {
        acc.push(fullPath);
      }
    }
  }
  return acc;
}

export async function readAudioMetadata(filePath: string) {
  const stat = fs.statSync(filePath);
  const fileName = path.basename(filePath);
  const ext = path.extname(fileName).replace('.', '').toUpperCase();
  // Always use clean file basename as title to avoid garbled legacy GBK ID3v1 tags
  const title = path.basename(fileName, path.extname(fileName));

  let duration = 0;
  let sampleRate: number | null = null;
  let bitDepth: number | null = null;
  let bitrate: number | null = null;
  let channels: number | null = null;

  try {
    const metadata = await parseFile(filePath, {
      duration: true,
      skipCovers: true,
      skipPostHeaders: true,
    });
    duration = metadata.format.duration ?? 0;
    sampleRate = metadata.format.sampleRate ?? null;
    bitDepth = metadata.format.bitsPerSample ?? null;
    bitrate = metadata.format.bitrate ?? null;
    channels = metadata.format.numberOfChannels ?? null;
  } catch {
    // Keep filesystem fallback info if metadata parsing fails
  }

  return {
    filePath: path.resolve(filePath),
    fileName,
    title,
    ext,
    size: stat.size,
    duration,
    sampleRate,
    bitDepth,
    bitrate,
    channels,
    modifiedAt: Math.floor(stat.mtimeMs),
  };
}

export async function scanFolderIntoDB(
  db: SoundFlowDB,
  folderPath: string
): Promise<ScanResult> {
  const folder = db.upsertFolder(folderPath);
  const existingMap = db.getFolderTrackMap(folder.id);
  const foundFiles = walkAudioFiles(folder.path);
  const seenPaths = new Set<string>();

  let added = 0;
  let updated = 0;

  for (const rawFile of foundFiles) {
    const absPath = path.resolve(rawFile);
    seenPaths.add(absPath);

    let stat: fs.Stats;
    try {
      stat = fs.statSync(absPath);
    } catch {
      continue;
    }

    const mtime = Math.floor(stat.mtimeMs);
    const existing = existingMap.get(absPath);
    if (existing && existing.modifiedAt === mtime && existing.size === stat.size) {
      continue;
    }

    const relDir = path.relative(folder.path, path.dirname(absPath));
    const subDir =
      relDir && !relDir.startsWith('..') && relDir !== '.'
        ? relDir.split(path.sep).join('/')
        : '';

    const meta = await readAudioMetadata(absPath);
    db.upsertTrack({
      folderId: folder.id,
      subDir,
      ...meta,
    });

    if (existing) {
      updated++;
    } else {
      added++;
    }
  }

  const removedIds: number[] = [];
  for (const [existingPath, info] of existingMap.entries()) {
    if (!seenPaths.has(existingPath)) {
      removedIds.push(info.id);
    }
  }
  if (removedIds.length > 0) {
    db.deleteTracksByIds(removedIds);
  }

  db.updateFolderLastScanned(folder.id);
  db.persist();

  const refreshed = db.getFolderById(folder.id)!;
  return {
    folder: refreshed,
    added,
    updated,
    removed: removedIds.length,
    total: refreshed.trackCount,
  };
}
