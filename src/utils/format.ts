import type { TrackRecord } from '../types/soundflow';

export function formatTime(seconds: number, showMs = false): string {
  if (!Number.isFinite(seconds) || seconds < 0) return showMs ? '00:00.00' : '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds - Math.floor(seconds)) * 100);

  if (showMs) {
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatCompactSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0.00s';
  if (seconds < 60) return `${seconds.toFixed(2)}s`;
  return formatTime(seconds, false);
}

export function formatTrackSpecs(track: TrackRecord): string {
  const parts: string[] = [formatCompactSeconds(track.duration)];
  if (track.sampleRate) {
    const khz = track.sampleRate / 1000;
    parts.push(`${Number.isInteger(khz) ? khz : khz.toFixed(1)}k`);
  }
  if (track.bitDepth) {
    parts.push(`${track.bitDepth}bit`);
  } else if (track.bitrate) {
    parts.push(`${Math.round(track.bitrate / 1000)}kbps`);
  }
  if (track.channels) {
    parts.push(`${track.channels}ch`);
  }
  return parts.join(' · ');
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatSampleRate(sr: number | null): string {
  if (!sr) return '--';
  return `${(sr / 1000).toFixed(sr % 1000 === 0 ? 0 : 1)} kHz`;
}

export function formatBitrate(br: number | null): string {
  if (!br) return '--';
  return `${Math.round(br / 1000)} kbps`;
}

export function formatChannels(ch: number | null): string {
  if (!ch) return '--';
  if (ch === 1) return '单声道';
  if (ch === 2) return '立体声';
  return `${ch} 声道`;
}

export const TAG_COLORS = [
  '#2563eb', // Cobalt Blue
  '#e11d48', // Coral Rose
  '#059669', // Emerald
  '#d97706', // Warm Amber
  '#7c3aed', // Royal Violet
  '#0891b2', // Ocean Cyan
  '#db2777', // Berry Pink
  '#ea580c', // Tangerine
];

export function getDotColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) >>> 0;
  }
  return TAG_COLORS[h % TAG_COLORS.length];
}
