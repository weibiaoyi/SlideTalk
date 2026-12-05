/**
 * SlideTalk - PPT 视频制作工具 (https://github.com/weibiaoyi/SlideTalk)
 * Copyright (C) 2026 魏彪毅 (weibiaoyi)
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published
 * by the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */

// ============ SQLite 存储（better-sqlite3，替代原 JSON 文件方案） ============
// 单库文件 userData/ppt-video.db，WAL 模式
// 表设计：索引列（列表查询用）+ data 列（完整 JSON，编辑器按需取）
import Database from 'better-sqlite3'
import { app } from 'electron'
import path from 'node:path'
import fs from 'node:fs'

export interface ProjectMeta {
  id: string
  name: string
  cover: string
  slideCount: number
  status: string
  createdAt: number
  updatedAt: number
  lastExportedAt?: number
}

let db: Database.Database | null = null

/** 打开数据库、建表、执行旧 JSON 数据迁移（应用启动时调用一次） */
export function initDb(): void {
  if (db) return
  const dbPath = path.join(app.getPath('userData'), 'ppt-video.db')
  db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('busy_timeout = 5000')
  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      cover TEXT NOT NULL DEFAULT '',
      slide_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'editing',
      created_at INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0,
      last_exported_at INTEGER,
      data TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_projects_updated ON projects(updated_at DESC);

    CREATE TABLE IF NOT EXISTS voices (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS music (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exports (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL DEFAULT '',
      project_name TEXT NOT NULL DEFAULT '',
      file_path TEXT NOT NULL,
      file_name TEXT NOT NULL DEFAULT '',
      file_size INTEGER NOT NULL DEFAULT 0,
      duration REAL NOT NULL DEFAULT 0,
      resolution TEXT NOT NULL DEFAULT '',
      thumb_path TEXT,
      exported_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_exports_exported ON exports(exported_at DESC);
  `)
  migrateLegacyData()
}

function getDb(): Database.Database {
  if (!db) throw new Error('数据库未初始化（initDb 未调用）')
  return db
}

// ============ 项目仓储 ============
function extractMeta(p: Record<string, unknown>): ProjectMeta {
  return {
    id: String(p['id'] ?? ''),
    name: String(p['name'] ?? ''),
    cover: String(p['cover'] ?? ''),
    slideCount: Number(p['slideCount'] ?? 0),
    status: String(p['status'] ?? 'editing'),
    createdAt: Number(p['createdAt'] ?? 0),
    updatedAt: Number(p['updatedAt'] ?? 0),
    lastExportedAt: p['lastExportedAt'] !== undefined ? Number(p['lastExportedAt']) : undefined,
  }
}

export const projectRepo = {
  /** 项目总数 */
  count(): number {
    return (getDb().prepare('SELECT COUNT(*) AS c FROM projects').get() as { c: number }).c
  },

  /** 列表页专用：只取元数据列，不加载 data（slides 等大字段），返回值补一个空 slides 兼容前端 Project 类型 */
  listMeta(): Array<ProjectMeta & { slides: [] }> {
    const rows = getDb().prepare(
      `SELECT id, name, cover, slide_count, status, created_at, updated_at, last_exported_at
       FROM projects ORDER BY updated_at DESC`
    ).all() as Record<string, unknown>[]
    return rows.map((r) => ({
      id: String(r['id']),
      name: String(r['name']),
      cover: String(r['cover']),
      slideCount: Number(r['slide_count']),
      status: String(r['status']),
      createdAt: Number(r['created_at']),
      updatedAt: Number(r['updated_at']),
      lastExportedAt: r['last_exported_at'] !== null ? Number(r['last_exported_at']) : undefined,
      slides: [] as [],
    }))
  },

  /** 按 id 取完整项目 JSON（编辑器打开 / 视频导出用） */
  get(id: string): unknown | null {
    const row = getDb().prepare('SELECT data FROM projects WHERE id = ?').get(id) as { data: string } | undefined
    if (!row) return null
    try {
      return JSON.parse(row.data)
    } catch {
      return null
    }
  },

  /** 保存（upsert）：元数据写入索引列，完整 JSON 写入 data 列 */
  save(p: Record<string, unknown>): void {
    const meta = extractMeta(p)
    if (!meta.id) throw new Error('Project id required')
    getDb().prepare(`
      INSERT INTO projects (id, name, cover, slide_count, status, created_at, updated_at, last_exported_at, data)
      VALUES (@id, @name, @cover, @slideCount, @status, @createdAt, @updatedAt, @lastExportedAt, @data)
      ON CONFLICT(id) DO UPDATE SET
        name = @name, cover = @cover, slide_count = @slideCount, status = @status,
        created_at = @createdAt, updated_at = @updatedAt, last_exported_at = @lastExportedAt, data = @data
    `).run({
      ...meta,
      data: JSON.stringify(p),
    })
  },

  delete(id: string): void {
    getDb().prepare('DELETE FROM projects WHERE id = ?').run(id)
  },
}

// ============ 音色仓储（整表替换语义，与原 voices.json 全量写一致） ============
export const voiceRepo = {
  list(): unknown[] {
    const rows = getDb().prepare('SELECT data FROM voices').all() as { data: string }[]
    const out: unknown[] = []
    for (const r of rows) {
      try {
        out.push(JSON.parse(r.data))
      } catch { /* 跳过损坏行 */ }
    }
    return out
  },

  saveAll(voices: Record<string, unknown>[]): void {
    const d = getDb()
    const tx = d.transaction((items: Record<string, unknown>[]) => {
      d.prepare('DELETE FROM voices').run()
      const insert = d.prepare('INSERT INTO voices (id, data) VALUES (?, ?)')
      items.forEach((v, i) => {
        const id = String(v['id'] ?? `voice_${Date.now()}_${i}`)
        insert.run(id, JSON.stringify(v))
      })
    })
    tx(voices)
  },
}

// ============ 音乐仓储（整表替换语义，与原 music.json 全量写一致） ============
export const musicRepo = {
  list(): unknown[] {
    const rows = getDb().prepare('SELECT data FROM music').all() as { data: string }[]
    const out: unknown[] = []
    for (const r of rows) {
      try {
        out.push(JSON.parse(r.data))
      } catch { /* 跳过损坏行 */ }
    }
    return out
  },

  saveAll(musicList: Record<string, unknown>[]): void {
    const d = getDb()
    const tx = d.transaction((items: Record<string, unknown>[]) => {
      d.prepare('DELETE FROM music').run()
      const insert = d.prepare('INSERT INTO music (id, data) VALUES (?, ?)')
      items.forEach((m, i) => {
        const id = String(m['id'] ?? m['filePath'] ?? `music_${Date.now()}_${i}`)
        insert.run(id, JSON.stringify(m))
      })
    })
    tx(musicList)
  },
}

// ============ 设置仓储（key-value，替代 settings.json） ============
export const settingRepo = {
  get(key: string): unknown | undefined {
    const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined
    if (!row) return undefined
    try {
      return JSON.parse(row.value)
    } catch {
      return undefined
    }
  },

  set(key: string, value: unknown): void {
    getDb().prepare(`
      INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = ?
    `).run(key, JSON.stringify(value), JSON.stringify(value))
  },

  all(): Record<string, unknown> {
    const rows = getDb().prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]
    const out: Record<string, unknown> = {}
    for (const r of rows) {
      try {
        out[r.key] = JSON.parse(r.value)
      } catch { /* 跳过损坏项 */ }
    }
    return out
  },
}

// ============ 导出作品仓储（"我的作品"列表数据源，记录型：文件留在用户自选目录） ============
export interface ExportRecord {
  id: string
  projectId: string
  projectName: string
  filePath: string
  fileName: string
  fileSize: number
  duration: number
  resolution: string
  thumbPath: string | null
  exportedAt: number
}

export const workRepo = {
  insert(r: ExportRecord): void {
    getDb().prepare(`
      INSERT INTO exports (id, project_id, project_name, file_path, file_name, file_size, duration, resolution, thumb_path, exported_at)
      VALUES (@id, @projectId, @projectName, @filePath, @fileName, @fileSize, @duration, @resolution, @thumbPath, @exportedAt)
    `).run({
      id: r.id,
      projectId: r.projectId,
      projectName: r.projectName,
      filePath: r.filePath,
      fileName: r.fileName,
      fileSize: r.fileSize,
      duration: r.duration,
      resolution: r.resolution,
      thumbPath: r.thumbPath,
      exportedAt: r.exportedAt,
    })
  },

  list(): ExportRecord[] {
    const rows = getDb().prepare(
      `SELECT id, project_id, project_name, file_path, file_name, file_size, duration, resolution, thumb_path, exported_at
       FROM exports ORDER BY exported_at DESC`
    ).all() as Record<string, unknown>[]
    return rows.map((r) => ({
      id: String(r['id']),
      projectId: String(r['project_id']),
      projectName: String(r['project_name']),
      filePath: String(r['file_path']),
      fileName: String(r['file_name']),
      fileSize: Number(r['file_size']),
      duration: Number(r['duration']),
      resolution: String(r['resolution']),
      thumbPath: r['thumb_path'] !== null ? String(r['thumb_path']) : null,
      exportedAt: Number(r['exported_at']),
    }))
  },

  get(id: string): ExportRecord | null {
    const rows = getDb().prepare(
      `SELECT id, project_id, project_name, file_path, file_name, file_size, duration, resolution, thumb_path, exported_at
       FROM exports WHERE id = ?`
    ).all(id) as Record<string, unknown>[]
    if (rows.length === 0) return null
    const r = rows[0]
    return {
      id: String(r['id']),
      projectId: String(r['project_id']),
      projectName: String(r['project_name']),
      filePath: String(r['file_path']),
      fileName: String(r['file_name']),
      fileSize: Number(r['file_size']),
      duration: Number(r['duration']),
      resolution: String(r['resolution']),
      thumbPath: r['thumb_path'] !== null ? String(r['thumb_path']) : null,
      exportedAt: Number(r['exported_at']),
    }
  },

  delete(id: string): void {
    getDb().prepare('DELETE FROM exports WHERE id = ?').run(id)
  },
}

// ============ 旧 JSON 数据迁移（首次启动 SQLite 版本时执行，原文件改名 .bak 保留不删） ============
function backupLegacy(file: string): void {
  try {
    fs.renameSync(file, file + '.bak')
  } catch (e) {
    // 改名失败（文件被占用等）不影响使用：迁移是 upsert 幂等的，下次启动会重新导入
    console.warn(`[db] 旧文件改名失败: ${file}: ${(e as Error).message}`)
  }
}

function migrateLegacyData(): void {
  const d = getDb()
  const userData = app.getPath('userData')

  // 1. settings.json → settings 表
  const settingsFile = path.join(userData, 'config', 'settings.json')
  if (fs.existsSync(settingsFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(settingsFile, 'utf8')) as Record<string, unknown>
      const tx = d.transaction(() => {
        for (const [k, v] of Object.entries(parsed)) settingRepo.set(k, v)
      })
      tx()
      console.log(`[db] 已迁移 settings.json（${Object.keys(parsed).length} 项）`)
    } catch (e) {
      console.warn(`[db] settings.json 迁移失败: ${(e as Error).message}`)
    }
    backupLegacy(settingsFile)
  }

  // 2. voices.json → voices 表
  const voicesFile = path.join(userData, 'voices.json')
  if (fs.existsSync(voicesFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(voicesFile, 'utf8')) as Record<string, unknown>[]
      voiceRepo.saveAll(parsed)
      console.log(`[db] 已迁移 voices.json（${parsed.length} 条）`)
    } catch (e) {
      console.warn(`[db] voices.json 迁移失败: ${(e as Error).message}`)
    }
    backupLegacy(voicesFile)
  }

  // 3. music.json → music 表
  const musicFile = path.join(userData, 'music.json')
  if (fs.existsSync(musicFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(musicFile, 'utf8')) as Record<string, unknown>[]
      musicRepo.saveAll(parsed)
      console.log(`[db] 已迁移 music.json（${parsed.length} 条）`)
    } catch (e) {
      console.warn(`[db] music.json 迁移失败: ${(e as Error).message}`)
    }
    backupLegacy(musicFile)
  }

  // 4. projects/*.json → projects 表
  const projectsDir = path.join(userData, 'projects')
  if (fs.existsSync(projectsDir)) {
    let migrated = 0
    for (const f of fs.readdirSync(projectsDir)) {
      if (!f.endsWith('.json')) continue
      try {
        const p = JSON.parse(fs.readFileSync(path.join(projectsDir, f), 'utf8')) as Record<string, unknown>
        if (p && p['id']) {
          projectRepo.save(p)
          migrated++
        }
      } catch (e) {
        console.warn(`[db] 跳过损坏的项目文件 ${f}: ${(e as Error).message}`)
      }
    }
    if (migrated > 0) console.log(`[db] 已迁移 projects 目录（${migrated} 个项目）`)
    // 整个目录改名为 projects.bak 保留
    try {
      fs.renameSync(projectsDir, projectsDir + '.bak')
    } catch (e) {
      console.warn(`[db] projects 目录改名失败（下次启动会重新导入）: ${(e as Error).message}`)
    }
  }
}
