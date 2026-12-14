import { pinyin } from 'pinyin-pro';
import type { TrackRecord } from '../types/soundflow';

interface CachedPinyin {
  fingerprint: string;
  initials: string;
  full: string;
}

// Lazy cache invalidated automatically whenever title, subDir, notes, or tags change!
const pinyinCache = new Map<number, CachedPinyin>();

function getTrackPinyin(track: TrackRecord): CachedPinyin {
  const tagText = track.tags.map((t) => t.name).join(' ');
  const fingerprint = `${track.title}|${track.subDir}|${track.notes}|${tagText}`;
  const cached = pinyinCache.get(track.id);
  if (cached && cached.fingerprint === fingerprint) return cached;

  try {
    const syllables = pinyin(fingerprint, { toneType: 'none', type: 'array' });
    const initials = syllables.map((s) => s[0] || '').join('').toLowerCase();
    const full = syllables.join('').toLowerCase();
    if (pinyinCache.size > 20000) pinyinCache.clear();
    const entry = { fingerprint, initials, full };
    pinyinCache.set(track.id, entry);
    return entry;
  } catch {
    return { fingerprint, initials: '', full: '' };
  }
}

function textMatchesWithPinyin(text: string, kw: string): boolean {
  const lower = text.toLowerCase();
  if (lower.includes(kw)) return true;
  if (/^[a-z0-9]+$/.test(kw) && text.trim().length > 0) {
    try {
      const syllables = pinyin(text, { toneType: 'none', type: 'array' });
      const init = syllables.map((s) => s[0] || '').join('').toLowerCase();
      if (init.includes(kw)) return true;
      const full = syllables.join('').toLowerCase();
      if (full.includes(kw)) return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Matches track against top search bar query:
 * - Searches title, fileName, subfolder, tags, AND usage scenario notes (使用场景备注)!
 * - Supports Chinese/English keywords, Pinyin initials (e.g. "ptzc" -> "片头转场"), and Full Pinyin!
 * - Supports "#标签名" for tag-only filter, and "备注:关键词" / "note:关键词" for notes-only filter!
 */
export function matchesQuery(track: TrackRecord, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;

  const tokens = q.split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    // 1. Tag-specific filter: #标签
    if (tok.startsWith('#') && tok.length > 1) {
      const tagKw = tok.slice(1);
      const tagMatched = track.tags.some((tg) => textMatchesWithPinyin(tg.name, tagKw));
      if (!tagMatched) return false;
      continue;
    }

    // 2. Notes-specific filter: 备注:片头 or note:片头
    if (
      (tok.startsWith('备注:') || tok.startsWith('备注：') || tok.startsWith('note:')) &&
      tok.length > 3
    ) {
      const noteKw = tok.replace(/^(备注[:：]|note:)/, '');
      if (!noteKw) continue;
      if (!track.notes || !textMatchesWithPinyin(track.notes, noteKw)) return false;
      continue;
    }

    // 3. Unified search across Title + FileName + Subfolder + Usage Scenario Notes + Tags
    const directHay = `${track.title} ${track.fileName} ${track.subDir} ${track.notes} ${track.tags
      .map((t) => t.name)
      .join(' ')}`.toLowerCase();

    if (directHay.includes(tok)) continue;

    // Pinyin initials & full pinyin across title, subfolder, notes, and tags
    if (/^[a-z0-9]+$/.test(tok)) {
      const py = getTrackPinyin(track);
      if (py.initials.includes(tok) || py.full.includes(tok)) continue;
    }

    return false;
  }

  return true;
}

/** Checks whether the current search query specifically matched this track's usage scenario notes */
export function queryMatchesTrackNotes(notes: string, rawQuery: string): boolean {
  if (!notes || !rawQuery.trim()) return false;
  const tokens = rawQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/^(备注[:：]|note:)/, ''))
    .filter((t) => t.length > 0 && !t.startsWith('#'));
  if (tokens.length === 0) return false;
  return tokens.some((kw) => textMatchesWithPinyin(notes, kw));
}

export const naturalCollator = new Intl.Collator('zh-CN', {
  numeric: true,
  sensitivity: 'base',
});
