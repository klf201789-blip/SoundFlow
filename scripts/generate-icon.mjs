import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}

// Distance from point (px, py) to vertical segment (x, y1..y2)
function distVSeg(px, py, x, yMin, yMax) {
  const cy = Math.max(yMin, Math.min(yMax, py));
  return Math.hypot(px - x, py - cy);
}

// Exact distance in 24x24 viewBox space to Lucide AudioWaveform path:
// M2 13a2 2 0 0 0 2-2V7a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0V4a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0v-4a2 2 0 0 1 2-2
function distAudioWaveform(vx, vy) {
  let d = Infinity;

  // 1. Quarter arc: center (2, 11), r=2, quadrant (vx >= 2 && vy >= 11), endpoints (2,13) & (4,11)
  if (vx >= 2 && vy >= 11) {
    d = Math.min(d, Math.abs(Math.hypot(vx - 2, vy - 11) - 2));
  } else {
    d = Math.min(d, Math.hypot(vx - 2, vy - 13), Math.hypot(vx - 4, vy - 11));
  }

  // 2. V7: (4, 7..11)
  d = Math.min(d, distVSeg(vx, vy, 4, 7, 11));

  // 3. Top semicircle: center (6, 7), r=2, vy <= 7, endpoints (4,7) & (8,7)
  if (vy <= 7) {
    d = Math.min(d, Math.abs(Math.hypot(vx - 6, vy - 7) - 2));
  } else {
    d = Math.min(d, Math.hypot(vx - 4, vy - 7), Math.hypot(vx - 8, vy - 7));
  }

  // 4. v13: (8, 7..20)
  d = Math.min(d, distVSeg(vx, vy, 8, 7, 20));

  // 5. Bottom semicircle: center (10, 20), r=2, vy >= 20, endpoints (8,20) & (12,20)
  if (vy >= 20) {
    d = Math.min(d, Math.abs(Math.hypot(vx - 10, vy - 20) - 2));
  } else {
    d = Math.min(d, Math.hypot(vx - 8, vy - 20), Math.hypot(vx - 12, vy - 20));
  }

  // 6. V4: (12, 4..20)
  d = Math.min(d, distVSeg(vx, vy, 12, 4, 20));

  // 7. Top semicircle: center (14, 4), r=2, vy <= 4, endpoints (12,4) & (16,4)
  if (vy <= 4) {
    d = Math.min(d, Math.abs(Math.hypot(vx - 14, vy - 4) - 2));
  } else {
    d = Math.min(d, Math.hypot(vx - 12, vy - 4), Math.hypot(vx - 16, vy - 4));
  }

  // 8. v13: (16, 4..17)
  d = Math.min(d, distVSeg(vx, vy, 16, 4, 17));

  // 9. Bottom semicircle: center (18, 17), r=2, vy >= 17, endpoints (16,17) & (20,17)
  if (vy >= 17) {
    d = Math.min(d, Math.abs(Math.hypot(vx - 18, vy - 17) - 2));
  } else {
    d = Math.min(d, Math.hypot(vx - 16, vy - 17), Math.hypot(vx - 20, vy - 17));
  }

  // 10. v-4: (20, 13..17)
  d = Math.min(d, distVSeg(vx, vy, 20, 13, 17));

  // 11. Quarter arc: center (22, 13), r=2, quadrant (vx <= 22 && vy <= 13), endpoints (20,13) & (22,11)
  if (vx <= 22 && vy <= 13) {
    d = Math.min(d, Math.abs(Math.hypot(vx - 22, vy - 13) - 2));
  } else {
    d = Math.min(d, Math.hypot(vx - 20, vy - 13), Math.hypot(vx - 22, vy - 11));
  }

  return d;
}

// Render exact Sidebar circular SoundFlow badge (from-blue-500 to-blue-600 + white AudioWaveform)
// using 4x4 supersampling for crisp subpixel edges at every icon resolution
function renderSoundFlowPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const circleRadius = 0.92; // slight padding so circular edge never clips on Windows desktop
  // In Sidebar: container is 24px circle, icon is 14px (14/24 = 0.58333 of circle diameter)
  const iconRadiusNorm = circleRadius * (14.5 / 24);
  const halfStroke = 1.05; // stroke-width ~2.1 in 24x24 viewBox space

  function samplePoint(nx, ny) {
    const distCenter = Math.hypot(nx, ny);
    if (distCenter > circleRadius) {
      return [0, 0, 0, 0];
    }

    // Exact Tailwind `bg-gradient-to-b from-blue-500 (#3b82f6) to-blue-600 (#2563eb)`
    const t = Math.max(0, Math.min(1, (ny / circleRadius + 1) / 2));
    const r = Math.round(59 * (1 - t) + 37 * t);
    const g = Math.round(130 * (1 - t) + 99 * t);
    const b = Math.round(246 * (1 - t) + 235 * t);

    // Map normalized circle coords into [0..24, 0..24] SVG viewBox centered at (12, 12)
    // Note: AudioWaveform visual vertical bounds are y=[2..22] (center 12), x=[2..22] (center 12)
    const vx = 12 + (nx / iconRadiusNorm) * 12;
    const vy = 12 + (ny / iconRadiusNorm) * 12;
    if (vx >= 0 && vx <= 24 && vy >= 0 && vy <= 24) {
      const dWave = distAudioWaveform(vx, vy);
      if (dWave <= halfStroke) {
        return [255, 255, 255, 255];
      }
    }

    return [r, g, b, 255];
  }

  const subOffsets = [-0.375, -0.125, 0.125, 0.375];
  const samplesCount = subOffsets.length * subOffsets.length;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      for (const oy of subOffsets) {
        for (const ox of subOffsets) {
          const nx = ((x + 0.5 + ox) / size) * 2 - 1;
          const ny = ((y + 0.5 + oy) / size) * 2 - 1;
          const [pr, pg, pb, pa] = samplePoint(nx, ny);
          const alpha = pa / 255;
          sr += pr * alpha;
          sg += pg * alpha;
          sb += pb * alpha;
          sa += pa;
        }
      }
      const avgA = Math.round(sa / samplesCount);
      const px = rowStart + 1 + x * 4;
      if (avgA === 0) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
      } else {
        const w = sa / 255;
        raw[px] = Math.min(255, Math.round(sr / w));
        raw[px + 1] = Math.min(255, Math.round(sg / w));
        raw[px + 2] = Math.min(255, Math.round(sb / w));
        raw[px + 3] = avgA;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function buildIco(sizes) {
  const frames = sizes.map((sz) => ({ size: sz, png: renderSoundFlowPng(sz) }));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);

  const dirEntries = [];
  let offset = 6 + frames.length * 16;
  for (const frame of frames) {
    const entry = Buffer.alloc(16);
    entry[0] = frame.size >= 256 ? 0 : frame.size;
    entry[1] = frame.size >= 256 ? 0 : frame.size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(frame.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += frame.png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...frames.map((f) => f.png)]);
}

const buildDir = path.resolve('build');
fs.mkdirSync(buildDir, { recursive: true });

// 512x512 PNG required by electron-builder on macOS to generate Retina .icns automatically
const png512 = renderSoundFlowPng(512);
fs.writeFileSync(path.join(buildDir, 'icon.png'), png512);

const ico = buildIco([256, 128, 64, 48, 32, 16]);
fs.writeFileSync(path.join(buildDir, 'icon.ico'), ico);

console.log(`Generated circular AudioWaveform build/icon.png (${png512.length}B, 512x512) & build/icon.ico (${ico.length}B).`);
