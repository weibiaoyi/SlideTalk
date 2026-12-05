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

/**
 * 自动更新（主进程）
 *
 * 三种运行形态：
 *   - installed（NSIS 安装版）：electron-updater 完整自动更新（检查/后台下载/退出时静默安装）
 *   - portable（便携版）：electron-updater 不支持 portable target，改为拉取 latest.yml
 *     比对版本号，提示用户手动下载新包覆盖
 *   - dev（开发模式）：不启用
 *
 * 更新源与激活服务器同机（license-server 的 /updates 静态目录），跟随 licenseServerUrl
 * 设置切换，默认地址由 licenseService 提供。
 */
import { app, dialog, shell } from 'electron'
import { autoUpdater } from 'electron-updater'
import { getServerUrl } from './licenseService'

/** 启动后延迟静默检查：避开 Python 后端 / TTS / 激活心跳的启动高峰 */
const STARTUP_CHECK_DELAY_MS = 10_000

export type UpdateMode = 'dev' | 'portable' | 'installed'

export interface UpdateEvent {
  type: 'checking' | 'available' | 'not-available' | 'progress' | 'downloaded' | 'error' | 'portable-available'
  /** 新版本号 */
  version?: string
  /** 下载进度（percent 0-100） */
  percent?: number
  transferred?: number
  total?: number
  bytesPerSecond?: number
  /** error 时错误信息 */
  message?: string
  /** portable-available 时更新包所在页面 */
  downloadUrl?: string
}

export interface UpdateCheckResult {
  available: boolean
  version?: string
  error?: string
}

let notifyFn: ((e: UpdateEvent) => void) | null = null
/** 已下载待安装的版本号（installUpdate 的闸门） */
let downloadedVersion: string | null = null
let autoUpdaterConfigured = false

export function getUpdateMode(): UpdateMode {
  if (!app.isPackaged) return 'dev'
  // electron-builder portable target 运行时会注入该环境变量
  return process.env.PORTABLE_EXECUTABLE_DIR ? 'portable' : 'installed'
}

/** 激活服务器根地址（跟随 licenseServerUrl 设置） */
function getServerBase(): string {
  return getServerUrl().replace(/\/+$/, '')
}

/** 更新源地址 = 激活服务器根 + /updates */
function getFeedUrl(): string {
  return `${getServerBase()}/updates`
}

/** 便携版手动下载页（license-server /download 路由，列出全部更新产物） */
function getDownloadPageUrl(): string {
  return `${getServerBase()}/download`
}

function notify(e: UpdateEvent): void {
  notifyFn?.(e)
}

/** 简易语义化版本比较（x.y.z），返回 >0 / 0 / <0 */
function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.').map(Number)
  const pb = b.replace(/^v/, '').split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d !== 0) return d
  }
  return 0
}

// ============ 便携版：拉 latest.yml 比对版本 ============

async function checkPortable(): Promise<UpdateCheckResult> {
  try {
    const resp = await fetch(`${getFeedUrl()}/latest.yml`, { signal: AbortSignal.timeout(10_000) })
    if (!resp.ok) return { available: false, error: `更新源不可达（${resp.status}）` }
    const yml = await resp.text()
    const m = yml.match(/^version:\s*(\S+)/m)
    if (!m) return { available: false, error: 'latest.yml 格式异常（缺少 version）' }
    const remote = m[1]
    const available = compareVersions(remote, app.getVersion()) > 0
    return { available, version: available ? remote : undefined }
  } catch (e) {
    return { available: false, error: (e as Error).message }
  }
}

// ============ 安装版：electron-updater ============

function configureAutoUpdater(): void {
  if (autoUpdaterConfigured) return
  autoUpdaterConfigured = true
  // feed URL 动态取自设置（跟随 licenseServerUrl），覆盖打包时烘焙的 app-update.yml，
  // 本地自测（127.0.0.1）与生产（正式域名）都无需重新打包
  autoUpdater.setFeedURL({ provider: 'generic', url: getFeedUrl() })
  autoUpdater.autoDownload = true
  // 下载完成后用户正常退出应用即静默安装；配合弹窗可立即重启安装
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('checking-for-update', () => notify({ type: 'checking' }))
  autoUpdater.on('update-available', (info) => notify({ type: 'available', version: info.version }))
  autoUpdater.on('update-not-available', () => notify({ type: 'not-available' }))
  autoUpdater.on('download-progress', (p) => notify({
    type: 'progress',
    percent: p.percent,
    transferred: p.transferred,
    total: p.total,
    bytesPerSecond: p.bytesPerSecond,
  }))
  autoUpdater.on('update-downloaded', (info) => {
    downloadedVersion = info.version
    notify({ type: 'downloaded', version: info.version })
    dialog.showMessageBox({
      type: 'info',
      title: '更新已就绪',
      message: `新版本 v${info.version} 已下载完成，重启后自动安装。`,
      buttons: ['立即重启', '稍后（退出时自动安装）'],
      defaultId: 0,
    }).then((r) => {
      if (r.response === 0) autoUpdater.quitAndInstall()
    }).catch(() => { /* ignore */ })
  })
  autoUpdater.on('error', (err) => notify({ type: 'error', message: err.message }))
}

// ============ 对外接口 ============

/** 当前更新形态与版本信息（设置页展示用） */
export function getUpdateInfo(): {
  mode: UpdateMode
  currentVersion: string
  downloadedVersion: string | null
  feedUrl: string
  downloadPageUrl: string
} {
  return {
    mode: getUpdateMode(),
    currentVersion: app.getVersion(),
    downloadedVersion,
    feedUrl: getFeedUrl(),
    downloadPageUrl: getDownloadPageUrl(),
  }
}

/** 手动检查更新（设置页按钮） */
export async function checkForUpdates(): Promise<UpdateCheckResult> {
  const mode = getUpdateMode()
  if (mode === 'dev') return { available: false, error: '开发模式不支持更新检查' }
  if (mode === 'portable') return checkPortable()
  configureAutoUpdater()
  // 每次检查都刷新 feed URL（用户可能改过 licenseServerUrl）
  autoUpdater.setFeedURL({ provider: 'generic', url: getFeedUrl() })
  try {
    const result = await autoUpdater.checkForUpdates()
    const version = result?.updateInfo?.version
    return { available: !!version && compareVersions(version, app.getVersion()) > 0, version }
  } catch (e) {
    return { available: false, error: (e as Error).message }
  }
}

/** 立即重启并安装（仅已下载时有效） */
export function installUpdate(): boolean {
  if (!downloadedVersion) return false
  autoUpdater.quitAndInstall()
  return true
}

/** 启动静默检查（main.ts whenReady 时调用一次） */
export function startUpdateService(notifyCb: (e: UpdateEvent) => void): void {
  notifyFn = notifyCb
  setTimeout(() => { silentCheck() }, STARTUP_CHECK_DELAY_MS)
}

async function silentCheck(): Promise<void> {
  const mode = getUpdateMode()
  if (mode === 'dev') return
  if (mode === 'portable') {
    const r = await checkPortable()
    if (r.available) {
      notify({ type: 'portable-available', version: r.version, downloadUrl: getDownloadPageUrl() })
      const res = await dialog.showMessageBox({
        type: 'info',
        title: '发现新版本',
        message: `便携版 v${r.version} 已发布。\n便携版不支持自动更新，请前往下载页获取新版本覆盖使用。`,
        buttons: ['前往下载页', '忽略'],
        defaultId: 0,
      }).catch(() => null)
      if (res && res.response === 0) shell.openExternal(getDownloadPageUrl())
    }
    return
  }
  configureAutoUpdater()
  autoUpdater.checkForUpdates().catch((e) => {
    console.error('[update] 启动静默检查失败:', (e as Error).message)
  })
}
