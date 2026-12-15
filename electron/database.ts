import initSqlJs, { Database, SqlJsStatic } from 'sql.js';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  FolderRecord,
  TagGroupRecord,
  TagRecord,
  ThemeMode,
  TrackRecord,
} from '../src/types/soundflow';

export class SoundFlowDB {
  private db!: Database;
  private dbPath: string;
  private defaultExportDir: string;
  private persistTimer: NodeJS.Timeout | null = null;

  constructor(userDataDir: string, documentsDir: string) {
    this.dbPath = path.join(userDataDir, 'soundflow.db');
    this.defaultExportDir = path.join(documentsDir, 'SoundFlow Clips');
  }

  async init(): Promise<void> {
    const unpackedWasm = path.join(
      __dirname.replace('app.asar', 'app.asar.unpacked'),
      'sql-wasm.wasm'
    );
    const localWasm = path.join(__dirname, 'sql-wasm.wasm');
    const wasmPath = fs.existsSync(unpackedWasm)
      ? unpackedWasm
      : fs.existsSync(localWasm)
        ? localWasm
        : path.resolve('node_modules/sql.js/dist/sql-wasm.wasm');
    const SQL: SqlJsStatic = await initSqlJs({
      locateFile: () => wasmPath,
    });

    if (fs.existsSync(this.dbPath)) {
      const fileBuffer = fs.readFileSync(this.dbPath);
      this.db = new SQL.Database(fileBuffer);
    } else {
      this.db = new SQL.Database();
    }

    this.migrate();
    this.seedDefaults();
    this.persist();
  }

  private hasColumn(table: string, col: string): boolean {
    const res = this.db.exec(`PRAGMA table_info(${table})`);
    if (!res[0]) return false;
    return res[0].values.some((row) => String(row[1]) === col);
  }

  private migrate(): void {
    this.db.run(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS folders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        path TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        last_scanned_at INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS tracks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        folder_id INTEGER,
        sub_dir TEXT NOT NULL DEFAULT '',
        file_path TEXT UNIQUE NOT NULL,
        file_name TEXT NOT NULL,
        title TEXT NOT NULL,
        ext TEXT NOT NULL,
        size INTEGER NOT NULL DEFAULT 0,
        duration REAL NOT NULL DEFAULT 0,
        sample_rate INTEGER,
        bit_depth INTEGER,
        bitrate INTEGER,
        channels INTEGER,
        favorite INTEGER NOT NULL DEFAULT 0,
        rating INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        peaks TEXT NOT NULL DEFAULT '[]',
        is_clip INTEGER NOT NULL DEFAULT 0,
        source_track_id INTEGER,
        clip_start REAL,
        clip_end REAL,
        created_at INTEGER NOT NULL,
        modified_at INTEGER NOT NULL,
        FOREIGN KEY (folder_id) REFERENCES folders(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS tags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        color TEXT NOT NULL DEFAULT '#2563eb',
        kind TEXT NOT NULL DEFAULT 'category',
        group_name TEXT NOT NULL DEFAULT '自定义标签'
      );

      CREATE TABLE IF NOT EXISTS tag_groups (
        name TEXT PRIMARY KEY,
        color TEXT NOT NULL DEFAULT '#3b82f6',
        sort_order INTEGER NOT NULL DEFAULT 100
      );

      CREATE TABLE IF NOT EXISTS track_tags (
        track_id INTEGER NOT NULL,
        tag_id INTEGER NOT NULL,
        PRIMARY KEY (track_id, tag_id),
        FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE,
        FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_tracks_folder ON tracks(folder_id);
      CREATE INDEX IF NOT EXISTS idx_tracks_favorite ON tracks(favorite);
      CREATE INDEX IF NOT EXISTS idx_tracks_clip ON tracks(is_clip);
    `);

    if (!this.hasColumn('tracks', 'sub_dir')) {
      this.db.run("ALTER TABLE tracks ADD COLUMN sub_dir TEXT NOT NULL DEFAULT ''");
    }
    if (!this.hasColumn('tracks', 'bit_depth')) {
      this.db.run('ALTER TABLE tracks ADD COLUMN bit_depth INTEGER');
    }
    if (!this.hasColumn('tracks', 'rating')) {
      this.db.run('ALTER TABLE tracks ADD COLUMN rating INTEGER NOT NULL DEFAULT 0');
    }
    if (!this.hasColumn('tracks', 'peaks')) {
      this.db.run("ALTER TABLE tracks ADD COLUMN peaks TEXT NOT NULL DEFAULT '[]'");
    }
    if (!this.hasColumn('tags', 'group_name')) {
      this.db.run("ALTER TABLE tags ADD COLUMN group_name TEXT NOT NULL DEFAULT '自定义标签'");
    }

    // Ensure track titles always match clean file basename (fixes garbled GBK ID3v1 tags like "•Êé" or "-")
    const res = this.db.exec('SELECT id, file_name, title FROM tracks');
    if (res[0]) {
      const stmt = this.db.prepare('UPDATE tracks SET title = ? WHERE id = ?');
      for (const row of res[0].values) {
        const id = Number(row[0]);
        const fileName = String(row[1]);
        const cleanTitle = path.basename(fileName, path.extname(fileName));
        if (String(row[2]) !== cleanTitle) {
          stmt.run([cleanTitle, id]);
        }
      }
      stmt.free();
    }
  }

  private seedDefaults(): void {
    // High-contrast clean White Studio colors
    this.db.run("UPDATE tags SET color = '#0891b2' WHERE color = '#22d3ee' OR color = '#38bdf8'");
    this.db.run("UPDATE tags SET color = '#2563eb' WHERE color = '#6366f1' OR color = '#818cf8'");
    this.db.run("UPDATE tags SET color = '#059669' WHERE color = '#10b981'");
    this.db.run("UPDATE tags SET color = '#e11d48' WHERE color = '#f43f5e'");
    this.db.run("UPDATE tags SET color = '#d97706' WHERE color = '#f59e0b'");
    this.db.run("UPDATE tags SET color = '#7c3aed' WHERE color = '#a855f7' OR color = '#c084fc'");

    const fineGrainedPack: Array<[string, string, string]> = [
      // 1. 转场与节奏
      ['转场 Whoosh', '#0891b2', '转场与节奏'],
      ['重音 Impact', '#e11d48', '转场与节奏'],
      ['重音 / 打击', '#e11d48', '转场与节奏'],
      ['上升 Riser', '#0284c7', '转场与节奏'],
      ['下潜 Drop', '#4f46e5', '转场与节奏'],
      ['嗖声 Swish', '#0d9488', '转场与节奏'],
      ['故障 Glitch', '#9333ea', '转场与节奏'],

      // 2. 短视频与综艺
      ['综艺搞笑 / 花字', '#ea580c', '短视频与综艺'],
      ['卡通 / 弹跳', '#f59e0b', '短视频与综艺'],
      ['叮 / 闪光提示', '#10b981', '短视频与综艺'],
      ['鼓掌 / 欢呼', '#db2777', '短视频与综艺'],
      ['倒计时 / 滴答', '#0284c7', '短视频与综艺'],
      ['惊叹 / 悬念梗', '#9333ea', '短视频与综艺'],

      // 3. 界面与科技
      ['UI 提示音', '#059669', '界面与科技'],
      ['按键 / 打字', '#0891b2', '界面与科技'],
      ['科技 / 数据流', '#2563eb', '界面与科技'],
      ['相机 / 快门', '#475569', '界面与科技'],

      // 4. 动作与拟音
      ['打击 / 格斗', '#dc2626', '动作与拟音'],
      ['刀剑 / 兵器', '#be123c', '动作与拟音'],
      ['脚步 / 衣物摩擦', '#b45309', '动作与拟音'],
      ['破碎 / 爆炸', '#c2410c', '动作与拟音'],
      ['人声 / 拟音', '#7c3aed', '动作与拟音'],

      // 5. 环境与氛围音
      ['自然环境音', '#d97706', '环境与人声'],
      ['风雨 / 水流雷电', '#0284c7', '环境与人声'],
      ['城市 / 交通环境', '#64748b', '环境与人声'],
      ['室内 / 空间底噪', '#6366f1', '环境与人声'],
      ['心跳 / 呼吸悬疑', '#e11d48', '环境与人声'],

      // 6. 配乐 BGM
      ['氛围 BGM', '#2563eb', '配乐 BGM'],
      ['卡点节奏 BGM', '#7c3aed', '配乐 BGM'],
      ['温馨治愈 BGM', '#059669', '配乐 BGM'],
      ['燃向史诗 BGM', '#dc2626', '配乐 BGM'],
      ['悬疑紧张 BGM', '#4f46e5', '配乐 BGM'],
      ['轻松日常 BGM', '#d97706', '配乐 BGM'],
    ];

    if (this.getSetting('seededTagPackVersion') !== 'v2') {
      const insertStmt = this.db.prepare(
        "INSERT OR IGNORE INTO tags (name, color, kind, group_name) VALUES (?, ?, 'category', ?)"
      );
      const updateGroupStmt = this.db.prepare(
        'UPDATE tags SET group_name = ? WHERE name = ?'
      );

      for (const [name, color, groupName] of fineGrainedPack) {
        // Avoid adding duplicate "重音 Impact" if legacy "重音 / 打击" already exists, just assign its group
        if (name === '重音 / 打击') {
          updateGroupStmt.run([groupName, name]);
          continue;
        }
        insertStmt.run([name, color, groupName]);
        updateGroupStmt.run([groupName, name]);
      }

      insertStmt.free();
      updateGroupStmt.free();
      this.setSetting('seededTagPackVersion', 'v2');
    }

    // One-time v3 backfill: ensure「短视频与综艺」always has its preset sub-categories
    // for users upgrading from earlier versions where that group was empty
    if (this.getSetting('seededTagPackVersion') !== 'v3') {
      const varietyPresets: Array<[string, string]> = [
        ['综艺搞笑 / 花字', '#ea580c'],
        ['卡通 / 弹跳', '#f59e0b'],
        ['叮 / 闪光提示', '#10b981'],
        ['鼓掌 / 欢呼', '#db2777'],
        ['倒计时 / 滴答', '#0284c7'],
        ['惊叹 / 悬念梗', '#9333ea'],
      ];
      const existingVarietyCountStmt = this.db.prepare(
        "SELECT COUNT(*) FROM tags WHERE group_name = '短视频与综艺'"
      );
      const existingVarietyCount = existingVarietyCountStmt.step()
        ? Number(existingVarietyCountStmt.get()[0])
        : 0;
      existingVarietyCountStmt.free();

      if (existingVarietyCount === 0) {
        const insertVarietyStmt = this.db.prepare(
          "INSERT OR IGNORE INTO tags (name, color, kind, group_name) VALUES (?, ?, 'category', '短视频与综艺')"
        );
        const fixVarietyGroupStmt = this.db.prepare(
          "UPDATE tags SET group_name = '短视频与综艺' WHERE name = ?"
        );
        for (const [name, color] of varietyPresets) {
          insertVarietyStmt.run([name, color]);
          fixVarietyGroupStmt.run([name]);
        }
        insertVarietyStmt.free();
        fixVarietyGroupStmt.free();
      }
      this.setSetting('seededTagPackVersion', 'v3');
    }

    // Deduplicate legacy "重音 / 打击" vs "重音 Impact" if both exist
    const allCurrentTags = this.getTags();
    const legacyImpact = allCurrentTags.find((t) => t.name === '重音 / 打击');
    const newImpact = allCurrentTags.find((t) => t.name === '重音 Impact');
    if (legacyImpact && newImpact) {
      if (legacyImpact.trackCount === 0) {
        this.deleteTag(legacyImpact.id);
      } else if (newImpact.trackCount === 0) {
        this.deleteTag(newImpact.id);
      }
    }

    if (!this.getSetting('exportDir')) this.setSetting('exportDir', this.defaultExportDir);
    if (!this.getSetting('ffmpegPath')) this.setSetting('ffmpegPath', 'ffmpeg');
    if (!this.getSetting('defaultExportFormat')) this.setSetting('defaultExportFormat', 'wav');
    if (!this.getSetting('hoverPreview')) this.setSetting('hoverPreview', 'true');
    if (!this.getSetting('fontScale')) this.setSetting('fontScale', '1');
    if (!this.getSetting('itemScale')) this.setSetting('itemScale', '1');
    if (!this.getSetting('uiTheme')) this.setSetting('uiTheme', 'glass-light');

    const defaultGroups: Array<[string, string, number]> = [
      ['转场与节奏', '#0891b2', 10],
      ['短视频与综艺', '#f59e0b', 20],
      ['界面与科技', '#059669', 30],
      ['动作与拟音', '#e11d48', 40],
      ['环境与人声', '#7c3aed', 50],
      ['配乐 BGM', '#2563eb', 60],
    ];
    if (this.getSetting('seededTagGroupsVersion') !== 'v1') {
      const grpStmt = this.db.prepare(
        'INSERT OR IGNORE INTO tag_groups (name, color, sort_order) VALUES (?, ?, ?)'
      );
      for (const [gName, gColor, gOrder] of defaultGroups) {
        grpStmt.run([gName, gColor, gOrder]);
      }
      grpStmt.free();
      this.setSetting('seededTagGroupsVersion', 'v1');
    }
    this.db.run(
      "INSERT OR IGNORE INTO tag_groups (name, color, sort_order) SELECT DISTINCT group_name, '#3b82f6', 100 FROM tags WHERE group_name != ''"
    );
  }

  persist(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    const dir = path.dirname(this.dbPath);
    fs.mkdirSync(dir, { recursive: true });
    const data = this.db.export();
    fs.writeFileSync(this.dbPath, Buffer.from(data));
  }

  /** Debounced persist to avoid memory spikes during peak updates */
  schedulePersist(delayMs = 3500): void {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persist();
    }, delayMs);
  }

  private getSetting(key: string): string | null {
    const stmt = this.db.prepare('SELECT value FROM settings WHERE key = ?');
    stmt.bind([key]);
    const val = stmt.step() ? String(stmt.get()[0]) : null;
    stmt.free();
    return val;
  }

  private setSetting(key: string, value: string): void {
    this.db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, value]);
  }

  getSettings(): AppSettings {
    const rawScale = Number(this.getSetting('fontScale') || '1');
    const fontScale = Number.isFinite(rawScale)
      ? Math.max(0.85, Math.min(1.35, rawScale))
      : 1;
    const rawItemScale = Number(this.getSetting('itemScale') || '1');
    const itemScale = Number.isFinite(rawItemScale)
      ? Math.max(0.7, Math.min(1.6, rawItemScale))
      : 1;
    const rawTheme = this.getSetting('uiTheme') || 'glass-light';
    const validThemes: ThemeMode[] = ['light', 'dark', 'glass-light', 'glass-dark'];
    const theme: ThemeMode = validThemes.includes(rawTheme as ThemeMode)
      ? (rawTheme as ThemeMode)
      : 'glass-light';
    return {
      exportDir: this.getSetting('exportDir') || this.defaultExportDir,
      ffmpegPath: this.getSetting('ffmpegPath') || 'ffmpeg',
      defaultExportFormat: (this.getSetting('defaultExportFormat') as 'wav' | 'mp3') || 'wav',
      hoverPreview: this.getSetting('hoverPreview') !== 'false',
      fontScale,
      itemScale,
      theme,
    };
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    if (partial.exportDir !== undefined) this.setSetting('exportDir', partial.exportDir);
    if (partial.ffmpegPath !== undefined) this.setSetting('ffmpegPath', partial.ffmpegPath);
    if (partial.defaultExportFormat !== undefined) {
      this.setSetting('defaultExportFormat', partial.defaultExportFormat);
    }
    if (partial.hoverPreview !== undefined) {
      this.setSetting('hoverPreview', partial.hoverPreview ? 'true' : 'false');
    }
    if (partial.fontScale !== undefined && Number.isFinite(partial.fontScale)) {
      const clamped = Math.max(0.85, Math.min(1.35, Number(partial.fontScale.toFixed(2))));
      this.setSetting('fontScale', String(clamped));
    }
    if (partial.itemScale !== undefined && Number.isFinite(partial.itemScale)) {
      const clamped = Math.max(0.7, Math.min(1.6, Number(partial.itemScale.toFixed(2))));
      this.setSetting('itemScale', String(clamped));
    }
    if (partial.theme !== undefined) {
      this.setSetting('uiTheme', partial.theme);
    }
    this.persist();
    return this.getSettings();
  }

  upsertFolder(folderPath: string): FolderRecord {
    const normalized = path.resolve(folderPath);
    const name = path.basename(normalized) || normalized;
    const now = Date.now();
    this.db.run(
      `INSERT INTO folders (path, name, last_scanned_at)
       VALUES (?, ?, ?)
       ON CONFLICT(path) DO UPDATE SET name = excluded.name, last_scanned_at = excluded.last_scanned_at`,
      [normalized, name, now]
    );
    this.persist();
    return this.getFolderByPath(normalized)!;
  }

  getFolderById(id: number): FolderRecord | null {
    return this.getFolders().find((f) => f.id === id) ?? null;
  }

  getFolderByPath(folderPath: string): FolderRecord | null {
    return this.getFolders().find((f) => f.path === folderPath) ?? null;
  }

  getFolders(): FolderRecord[] {
    const res = this.db.exec(`
      SELECT f.id, f.path, f.name, f.last_scanned_at, COUNT(t.id) as track_count
      FROM folders f
      LEFT JOIN tracks t ON t.folder_id = f.id AND t.is_clip = 0
      GROUP BY f.id
      ORDER BY f.name COLLATE NOCASE ASC
    `);
    if (!res[0]) return [];
    return res[0].values.map((row) => ({
      id: Number(row[0]),
      path: String(row[1]),
      name: String(row[2]),
      lastScannedAt: Number(row[3]),
      trackCount: Number(row[4]),
    }));
  }

  removeFolder(folderId: number): boolean {
    this.db.run('DELETE FROM tracks WHERE folder_id = ? AND is_clip = 0', [folderId]);
    this.db.run('DELETE FROM folders WHERE id = ?', [folderId]);
    this.persist();
    return true;
  }

  getTagGroups(): TagGroupRecord[] {
    const res = this.db.exec(
      'SELECT name, color, sort_order FROM tag_groups ORDER BY sort_order ASC, rowid ASC'
    );
    if (!res[0]) return [];
    return res[0].values.map((row) => ({
      name: String(row[0]),
      color: String(row[1] || '#3b82f6'),
      sortOrder: Number(row[2] ?? 100),
    }));
  }

  createTagGroup(name: string, color = '#3b82f6'): TagGroupRecord {
    const trimmed = name.trim();
    if (!trimmed) {
      return this.getTagGroups()[0] ?? { name: '新建分组', color, sortOrder: 100 };
    }
    const maxRes = this.db.exec('SELECT COALESCE(MAX(sort_order), 60) FROM tag_groups');
    const nextOrder = maxRes[0]?.values[0] ? Number(maxRes[0].values[0][0]) + 10 : 100;
    this.db.run(
      'INSERT OR IGNORE INTO tag_groups (name, color, sort_order) VALUES (?, ?, ?)',
      [trimmed, color, nextOrder]
    );
    this.persist();
    return (
      this.getTagGroups().find((g) => g.name === trimmed) ?? {
        name: trimmed,
        color,
        sortOrder: nextOrder,
      }
    );
  }

  renameTagGroup(
    oldName: string,
    newName: string,
    newColor?: string
  ): { tagGroups: TagGroupRecord[]; tags: TagRecord[] } {
    const trimmedNew = newName.trim();
    const existing = this.getTagGroups().find((g) => g.name === oldName);
    const colorToUse = newColor || existing?.color || '#3b82f6';
    const orderToUse = existing?.sortOrder ?? 100;

    if (!trimmedNew || trimmedNew === oldName) {
      if (newColor && existing) {
        this.db.run('UPDATE tag_groups SET color = ? WHERE name = ?', [newColor, oldName]);
        this.persist();
      }
      return { tagGroups: this.getTagGroups(), tags: this.getTags() };
    }

    const targetExists = this.getTagGroups().some((g) => g.name === trimmedNew);
    if (!targetExists) {
      this.db.run(
        'INSERT INTO tag_groups (name, color, sort_order) VALUES (?, ?, ?)',
        [trimmedNew, colorToUse, orderToUse]
      );
    } else if (newColor) {
      this.db.run('UPDATE tag_groups SET color = ? WHERE name = ?', [newColor, trimmedNew]);
    }
    this.db.run('UPDATE tags SET group_name = ? WHERE group_name = ?', [trimmedNew, oldName]);
    this.db.run('DELETE FROM tag_groups WHERE name = ?', [oldName]);
    this.persist();
    return { tagGroups: this.getTagGroups(), tags: this.getTags() };
  }

  deleteTagGroup(groupName: string): boolean {
    const stmt = this.db.prepare('SELECT id FROM tags WHERE group_name = ?');
    stmt.bind([groupName]);
    const tagIds: number[] = [];
    while (stmt.step()) {
      tagIds.push(Number(stmt.get()[0]));
    }
    stmt.free();

    if (tagIds.length > 0) {
      const ph = tagIds.map(() => '?').join(',');
      this.db.run(`DELETE FROM track_tags WHERE tag_id IN (${ph})`, tagIds);
      this.db.run(`DELETE FROM tags WHERE id IN (${ph})`, tagIds);
    }
    this.db.run('DELETE FROM tag_groups WHERE name = ?', [groupName]);
    this.persist();
    return true;
  }

  getTags(): TagRecord[] {
    const res = this.db.exec(`
      SELECT tg.id, tg.name, tg.color, tg.kind, tg.group_name, COUNT(tt.track_id) as track_count
      FROM tags tg
      LEFT JOIN track_tags tt ON tt.tag_id = tg.id
      GROUP BY tg.id
      ORDER BY tg.id ASC
    `);
    if (!res[0]) return [];
    return res[0].values.map((row) => ({
      id: Number(row[0]),
      name: String(row[1]),
      color: String(row[2]),
      kind: (row[3] === 'tag' ? 'tag' : 'category') as 'category' | 'tag',
      groupName: String(row[4] || '自定义标签'),
      trackCount: Number(row[5]),
    }));
  }

  createTag(
    name: string,
    color: string,
    kind: 'category' | 'tag',
    groupName = '自定义标签'
  ): TagRecord {
    const trimmed = name.trim();
    const grp = groupName.trim() || '自定义标签';
    this.db.run(
      'INSERT OR IGNORE INTO tag_groups (name, color, sort_order) VALUES (?, ?, 100)',
      [grp, color]
    );
    this.db.run(
      'INSERT OR IGNORE INTO tags (name, color, kind, group_name) VALUES (?, ?, ?, ?)',
      [trimmed, color, kind, grp]
    );
    this.persist();
    return this.getTags().find((t) => t.name === trimmed)!;
  }

  moveTagToGroup(tagId: number, groupName: string): TagRecord | null {
    const grp = groupName.trim();
    if (!grp) return this.getTags().find((t) => t.id === tagId) ?? null;
    this.db.run(
      "INSERT OR IGNORE INTO tag_groups (name, color, sort_order) VALUES (?, '#3b82f6', 100)",
      [grp]
    );
    this.db.run('UPDATE tags SET group_name = ? WHERE id = ?', [grp, tagId]);
    this.persist();
    return this.getTags().find((t) => t.id === tagId) ?? null;
  }

  renameTag(tagId: number, newName: string, newColor?: string): TagRecord | null {
    const trimmed = newName.trim();
    if (!trimmed) return this.getTags().find((t) => t.id === tagId) ?? null;
    if (newColor) {
      this.db.run('UPDATE tags SET name = ?, color = ? WHERE id = ?', [trimmed, newColor, tagId]);
    } else {
      this.db.run('UPDATE tags SET name = ? WHERE id = ?', [trimmed, tagId]);
    }
    this.persist();
    return this.getTags().find((t) => t.id === tagId) ?? null;
  }

  deleteTag(tagId: number): boolean {
    this.db.run('DELETE FROM track_tags WHERE tag_id = ?', [tagId]);
    this.db.run('DELETE FROM tags WHERE id = ?', [tagId]);
    this.persist();
    return true;
  }

  getFolderTrackMap(
    folderId: number
  ): Map<string, { id: number; modifiedAt: number; size: number }> {
    const map = new Map<string, { id: number; modifiedAt: number; size: number }>();
    const stmt = this.db.prepare(
      'SELECT id, file_path, modified_at, size FROM tracks WHERE folder_id = ? AND is_clip = 0'
    );
    stmt.bind([folderId]);
    while (stmt.step()) {
      const row = stmt.get();
      map.set(String(row[1]), {
        id: Number(row[0]),
        modifiedAt: Number(row[2]),
        size: Number(row[3]),
      });
    }
    stmt.free();
    return map;
  }

  upsertTrack(input: {
    folderId: number | null;
    subDir?: string;
    filePath: string;
    fileName: string;
    title: string;
    ext: string;
    size: number;
    duration: number;
    sampleRate: number | null;
    bitDepth?: number | null;
    bitrate: number | null;
    channels: number | null;
    peaks?: number[];
    isClip?: boolean;
    sourceTrackId?: number | null;
    clipStart?: number | null;
    clipEnd?: number | null;
    modifiedAt: number;
  }): number {
    const now = Date.now();
    const peaksJson = JSON.stringify(input.peaks ?? []);
    this.db.run(
      `INSERT INTO tracks (
        folder_id, sub_dir, file_path, file_name, title, ext, size, duration,
        sample_rate, bit_depth, bitrate, channels, peaks, is_clip, source_track_id,
        clip_start, clip_end, created_at, modified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(file_path) DO UPDATE SET
        folder_id = COALESCE(excluded.folder_id, tracks.folder_id),
        sub_dir = CASE WHEN excluded.folder_id IS NOT NULL THEN excluded.sub_dir ELSE tracks.sub_dir END,
        file_name = excluded.file_name,
        title = CASE WHEN tracks.title != '' THEN tracks.title ELSE excluded.title END,
        ext = excluded.ext,
        size = excluded.size,
        duration = excluded.duration,
        sample_rate = excluded.sample_rate,
        bit_depth = excluded.bit_depth,
        bitrate = excluded.bitrate,
        channels = excluded.channels,
        peaks = CASE WHEN excluded.peaks != '[]' THEN excluded.peaks ELSE tracks.peaks END,
        modified_at = excluded.modified_at`,
      [
        input.folderId,
        input.subDir ?? '',
        input.filePath,
        input.fileName,
        input.title,
        input.ext,
        input.size,
        input.duration,
        input.sampleRate,
        input.bitDepth ?? null,
        input.bitrate,
        input.channels,
        peaksJson,
        input.isClip ? 1 : 0,
        input.sourceTrackId ?? null,
        input.clipStart ?? null,
        input.clipEnd ?? null,
        now,
        input.modifiedAt,
      ]
    );
    const stmt = this.db.prepare('SELECT id FROM tracks WHERE file_path = ?');
    stmt.bind([input.filePath]);
    stmt.step();
    const id = Number(stmt.get()[0]);
    stmt.free();
    return id;
  }

  getTrackFilePathsWithoutPeaks(ids: number[]): Array<{ id: number; filePath: string }> {
    if (ids.length === 0) return [];
    const safeIds = ids.slice(0, 32).map((n) => Number(n));
    const placeholders = safeIds.map(() => '?').join(',');
    const stmt = this.db.prepare(
      `SELECT id, file_path FROM tracks WHERE id IN (${placeholders}) AND (peaks = '[]' OR peaks IS NULL OR peaks = '')`
    );
    stmt.bind(safeIds);
    const out: Array<{ id: number; filePath: string }> = [];
    while (stmt.step()) {
      const row = stmt.get();
      out.push({ id: Number(row[0]), filePath: String(row[1]) });
    }
    stmt.free();
    return out;
  }

  updateTrackPeaksMemoryOnly(trackId: number, peaks: number[]): void {
    this.db.run('UPDATE tracks SET peaks = ? WHERE id = ?', [JSON.stringify(peaks), trackId]);
    this.schedulePersist(4000);
  }

  deleteTracksByIds(ids: number[]): void {
    if (ids.length === 0) return;
    const placeholders = ids.map(() => '?').join(',');
    this.db.run(`DELETE FROM track_tags WHERE track_id IN (${placeholders})`, ids);
    this.db.run(`DELETE FROM tracks WHERE id IN (${placeholders})`, ids);
  }

  updateFolderLastScanned(folderId: number): void {
    this.db.run('UPDATE folders SET last_scanned_at = ? WHERE id = ?', [Date.now(), folderId]);
  }

  getTracks(): TrackRecord[] {
    const allTags = new Map<number, TagRecord>();
    for (const t of this.getTags()) {
      allTags.set(t.id, t);
    }

    const trackTagsMap = new Map<number, TagRecord[]>();
    const ttRes = this.db.exec('SELECT track_id, tag_id FROM track_tags');
    if (ttRes[0]) {
      for (const row of ttRes[0].values) {
        const trackId = Number(row[0]);
        const tagId = Number(row[1]);
        const tag = allTags.get(tagId);
        if (tag) {
          const list = trackTagsMap.get(trackId) ?? [];
          list.push(tag);
          trackTagsMap.set(trackId, list);
        }
      }
    }

    const res = this.db.exec(`
      SELECT
        id, folder_id, sub_dir, file_path, file_name, title, ext, size, duration,
        sample_rate, bit_depth, bitrate, channels, favorite, rating, notes, peaks,
        is_clip, source_track_id, clip_start, clip_end, created_at, modified_at
      FROM tracks
      ORDER BY created_at DESC, title COLLATE NOCASE ASC
    `);
    if (!res[0]) return [];

    return res[0].values.map((row) => {
      const id = Number(row[0]);
      let parsedPeaks: number[] = [];
      const raw = String(row[16] ?? '[]');
      if (raw.length > 2) {
        try {
          const arr = JSON.parse(raw);
          if (Array.isArray(arr)) parsedPeaks = arr;
        } catch {
          parsedPeaks = [];
        }
      }

      return {
        id,
        folderId: row[1] !== null ? Number(row[1]) : null,
        subDir: String(row[2] ?? ''),
        filePath: String(row[3]),
        fileName: String(row[4]),
        title: String(row[5]),
        ext: String(row[6]),
        size: Number(row[7]),
        duration: Number(row[8]),
        sampleRate: row[9] !== null ? Number(row[9]) : null,
        bitDepth: row[10] !== null ? Number(row[10]) : null,
        bitrate: row[11] !== null ? Number(row[11]) : null,
        channels: row[12] !== null ? Number(row[12]) : null,
        favorite: Number(row[13]) === 1,
        rating: Number(row[14] ?? 0),
        notes: String(row[15] ?? ''),
        peaks: parsedPeaks,
        isClip: Number(row[17]) === 1,
        sourceTrackId: row[18] !== null ? Number(row[18]) : null,
        clipStart: row[19] !== null ? Number(row[19]) : null,
        clipEnd: row[20] !== null ? Number(row[20]) : null,
        createdAt: Number(row[21]),
        modifiedAt: Number(row[22]),
        tags: trackTagsMap.get(id) ?? [],
      };
    });
  }

  getTrackById(trackId: number): TrackRecord | null {
    const stmt = this.db.prepare(`
      SELECT
        id, folder_id, sub_dir, file_path, file_name, title, ext, size, duration,
        sample_rate, bit_depth, bitrate, channels, favorite, rating, notes, peaks,
        is_clip, source_track_id, clip_start, clip_end, created_at, modified_at
      FROM tracks WHERE id = ?
    `);
    stmt.bind([trackId]);
    if (!stmt.step()) {
      stmt.free();
      return null;
    }
    const row = stmt.get();
    stmt.free();

    const allTags = new Map(this.getTags().map((t) => [t.id, t]));
    const ttStmt = this.db.prepare('SELECT tag_id FROM track_tags WHERE track_id = ?');
    ttStmt.bind([trackId]);
    const tags: TagRecord[] = [];
    while (ttStmt.step()) {
      const tg = allTags.get(Number(ttStmt.get()[0]));
      if (tg) tags.push(tg);
    }
    ttStmt.free();

    let parsedPeaks: number[] = [];
    try {
      const arr = JSON.parse(String(row[16] ?? '[]'));
      if (Array.isArray(arr)) parsedPeaks = arr;
    } catch {
      parsedPeaks = [];
    }

    return {
      id: Number(row[0]),
      folderId: row[1] !== null ? Number(row[1]) : null,
      subDir: String(row[2] ?? ''),
      filePath: String(row[3]),
      fileName: String(row[4]),
      title: String(row[5]),
      ext: String(row[6]),
      size: Number(row[7]),
      duration: Number(row[8]),
      sampleRate: row[9] !== null ? Number(row[9]) : null,
      bitDepth: row[10] !== null ? Number(row[10]) : null,
      bitrate: row[11] !== null ? Number(row[11]) : null,
      channels: row[12] !== null ? Number(row[12]) : null,
      favorite: Number(row[13]) === 1,
      rating: Number(row[14] ?? 0),
      notes: String(row[15] ?? ''),
      peaks: parsedPeaks,
      isClip: Number(row[17]) === 1,
      sourceTrackId: row[18] !== null ? Number(row[18]) : null,
      clipStart: row[19] !== null ? Number(row[19]) : null,
      clipEnd: row[20] !== null ? Number(row[20]) : null,
      createdAt: Number(row[21]),
      modifiedAt: Number(row[22]),
      tags,
    };
  }

  toggleTrackTag(trackId: number, tagId: number): TrackRecord | null {
    const stmt = this.db.prepare('SELECT 1 FROM track_tags WHERE track_id = ? AND tag_id = ?');
    stmt.bind([trackId, tagId]);
    const exists = stmt.step();
    stmt.free();

    if (exists) {
      this.db.run('DELETE FROM track_tags WHERE track_id = ? AND tag_id = ?', [trackId, tagId]);
    } else {
      this.db.run('INSERT OR IGNORE INTO track_tags (track_id, tag_id) VALUES (?, ?)', [
        trackId,
        tagId,
      ]);
    }
    this.persist();
    return this.getTrackById(trackId);
  }

  assignTagToTracks(trackIds: number[], tagId: number): TrackRecord[] {
    if (!Array.isArray(trackIds) || trackIds.length === 0) return [];
    const stmt = this.db.prepare(
      'INSERT OR IGNORE INTO track_tags (track_id, tag_id) VALUES (?, ?)'
    );
    for (const tid of trackIds) {
      stmt.run([Number(tid), tagId]);
    }
    stmt.free();
    this.persist();
    const updated: TrackRecord[] = [];
    for (const tid of trackIds) {
      const tr = this.getTrackById(Number(tid));
      if (tr) updated.push(tr);
    }
    return updated;
  }

  toggleFavorite(trackId: number): TrackRecord | null {
    this.db.run(
      'UPDATE tracks SET favorite = CASE WHEN favorite = 1 THEN 0 ELSE 1 END WHERE id = ?',
      [trackId]
    );
    this.persist();
    return this.getTrackById(trackId);
  }

  setTrackRating(trackId: number, rating: number): TrackRecord | null {
    const clamped = Math.max(0, Math.min(5, Math.round(rating)));
    this.db.run('UPDATE tracks SET rating = ? WHERE id = ?', [clamped, trackId]);
    this.persist();
    return this.getTrackById(trackId);
  }

  updateTrackNotes(trackId: number, notes: string): TrackRecord | null {
    this.db.run('UPDATE tracks SET notes = ? WHERE id = ?', [notes, trackId]);
    this.persist();
    return this.getTrackById(trackId);
  }

  renameTrack(trackId: number, newTitle: string): TrackRecord | null {
    const trimmed = newTitle.trim();
    if (!trimmed) return this.getTrackById(trackId);
    this.db.run('UPDATE tracks SET title = ? WHERE id = ?', [trimmed, trackId]);
    this.persist();
    return this.getTrackById(trackId);
  }

  deleteTrack(trackId: number): boolean {
    this.deleteTracksByIds([trackId]);
    this.persist();
    return true;
  }
}
