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
 * Python 后端服务生命周期管理
 *
 * 职责：
 *   1. 定位后端可执行文件（开发环境用 .venv python，生产环境用打包的 exe）
 *   2. spawn 子进程启动后端
 *   3. 健康检查轮询 /health
 *   4. 优雅关闭（before-quit 时 kill）
 *   5. 日志收集到文件
 *
 * 开发环境：spawn <project>/ppt-video-backend/.venv/Scripts/python.exe app.py <port>
 * 生产环境：spawn <resourcesPath>/ppt-video-backend.exe <port>
 */
import { app, BrowserWindow } from 'electron'
import { spawn, spawnSync, ChildProcess } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import net from 'node:net'

const DEFAULT_PORT = 17878
const HEALTH_CHECK_TIMEOUT_MS = 30_000  // 健康检查总超时
const HEALTH_CHECK_INTERVAL_MS = 500    // 轮询间隔

let backendProcess: ChildProcess | null = null
let backendPort: number = DEFAULT_PORT
let backendBaseUrl: string = ''
let backendStarting: Promise<string> | null = null
let lastError: string = ''

// ----------------------------------------------------------------------
// 日志
// ----------------------------------------------------------------------
export function getLogPath(): string {
  // dev 模式写到项目根目录 logs/，方便开发者查看；生产模式写到 userData/logs/
  const dir = app.isPackaged
    ? path.join(app.getPath('userData'), 'logs')
    : path.join(app.getAppPath(), 'logs')
  if (!fs.existsSync(dir)) {
    try { fs.mkdirSync(dir, { recursive: true }) } catch { /* ignore */ }
  }
  return path.join(dir, 'python-backend.log')
}

function logToFile(msg: string): void {
  try {
    const line = `[${new Date().toISOString()}] ${msg}\n`
    fs.appendFileSync(getLogPath(), line, 'utf8')
  } catch (e) {
    // 日志失败不阻塞主流程，但打印到主进程 console
    console.error('[pythonService] 写日志失败:', e)
  }
}

// ----------------------------------------------------------------------
// 定位后端可执行文件
// ----------------------------------------------------------------------
function resolveBackendCommand(): { exe: string; args: string[] } | null {
  // 生产环境：打包后的 exe 在 resourcesPath/ppt-video-backend/ppt-video-backend.exe
  if (app.isPackaged) {
    const exePath = path.join(process.resourcesPath, 'ppt-video-backend', 'ppt-video-backend.exe')
    if (fs.existsSync(exePath)) {
      return { exe: exePath, args: [] }
    }
    console.error('[pythonService] 打包环境未找到后端 exe:', exePath)
    return null
  }

  // 开发环境：用 .venv 的 python 跑 app.py
  const devBackendDir = path.join(app.getAppPath(), 'ppt-video-backend')
  const venvPython = path.join(devBackendDir, '.venv', 'Scripts', 'python.exe')
  const appPy = path.join(devBackendDir, 'app.py')
  if (fs.existsSync(venvPython) && fs.existsSync(appPy)) {
    return { exe: venvPython, args: [appPy] }
  }
  console.error('[pythonService] 开发环境未找到后端:', venvPython)
  return null
}

// ----------------------------------------------------------------------
// 端口选择
// ----------------------------------------------------------------------
function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const tester = net.createServer()
    tester.once('error', () => resolve(false))
    tester.once('listening', () => {
      tester.close(() => resolve(true))
    })
    tester.listen(port, '127.0.0.1')
  })
}

async function pickPort(): Promise<number> {
  for (let p = DEFAULT_PORT; p < DEFAULT_PORT + 20; p++) {
    if (await isPortFree(p)) return p
  }
  return DEFAULT_PORT  // 兜底
}

// ----------------------------------------------------------------------
// 健康检查
// ----------------------------------------------------------------------
async function waitForHealthy(baseUrl: string, timeoutMs: number): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const resp = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(2000) })
      if (resp.ok) {
        const data = await resp.json()
        logToFile(`[health] ok: ${JSON.stringify(data)}`)
        return
      }
    } catch {
      // 还没启动，继续等
    }
    await new Promise((r) => setTimeout(r, HEALTH_CHECK_INTERVAL_MS))
  }
  throw new Error(`后端健康检查超时（${timeoutMs}ms）`)
}

// ----------------------------------------------------------------------
// 启动后端
// ----------------------------------------------------------------------
export async function startBackend(): Promise<string> {
  if (backendBaseUrl) return backendBaseUrl
  if (backendStarting) return backendStarting

  backendStarting = (async () => {
    const cmd = resolveBackendCommand()
    if (!cmd) {
      lastError = '未找到 PPT 视频后端可执行文件，请检查安装'
      throw new Error(lastError)
    }

    backendPort = await pickPort()
    const args = [...cmd.args, String(backendPort)]
    logToFile(`[start] exe=${cmd.exe} args=${args.join(' ')} port=${backendPort}`)
    lastError = ''

    backendProcess = spawn(cmd.exe, args, {
      cwd: path.dirname(cmd.exe),
      windowsHide: true,
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
    })

    // 收集 stdout/stderr 到日志文件
    backendProcess.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8').trim()
      if (text) logToFile(`[stdout] ${text}`)
    })
    backendProcess.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8').trim()
      if (text) logToFile(`[stderr] ${text}`)
    })
    backendProcess.on('exit', (code, signal) => {
      logToFile(`[exit] code=${code} signal=${signal}`)
      backendProcess = null
      if (backendBaseUrl) {
        lastError = `后端进程意外退出 (code=${code})`
      }
      backendBaseUrl = ''
    })

    backendBaseUrl = `http://127.0.0.1:${backendPort}`

    // 健康检查等待服务就绪
    await waitForHealthy(backendBaseUrl, HEALTH_CHECK_TIMEOUT_MS)

    logToFile(`[start] 后端就绪: ${backendBaseUrl}`)
    lastError = ''
    return backendBaseUrl
  })()

  try {
    return await backendStarting
  } catch (e) {
    backendStarting = null
    backendBaseUrl = ''
    lastError = (e as Error).message
    throw e
  }
}

// ----------------------------------------------------------------------
// 获取后端 URL（前端 IPC 调用用）
// ----------------------------------------------------------------------
export function getBackendUrl(): string {
  return backendBaseUrl
}

// ----------------------------------------------------------------------
// 关闭后端
// ----------------------------------------------------------------------
export function stopBackend(): void {
  const pid = backendProcess?.pid
  // 即使 backendProcess 已被 exit 事件置 null，也尝试记录日志清理状态
  if (!pid) {
    logToFile('[stop] 后端进程已不存在或已退出，跳过 kill')
    backendProcess = null
    backendBaseUrl = ''
    backendStarting = null
    return
  }
  logToFile(`[stop] 关闭后端进程 pid=${pid}`)
  try {
    if (process.platform === 'win32') {
      // 关键：必须用 spawnSync 同步执行 taskkill！
      // before-quit 事件不会等待异步 spawn 完成，Electron 退出会连带杀掉
      // taskkill 子进程，导致 ppt-video-backend.exe 没被清理 → 孤儿进程
      // /f = force, /t = kill 整个进程树（避免 Python 子进程残留）
      const result = spawnSync('taskkill', ['/pid', String(pid), '/f', '/t'], {
        windowsHide: true,
        timeout: 5000,  // 最多等 5 秒，避免卡死退出
      })
      if (result.status === 0) {
        logToFile(`[stop] taskkill 成功 pid=${pid}`)
      } else {
        // status=null 表示超时或被信号终止；非 0 也可能是进程已退出（无妨）
        logToFile(`[stop] taskkill status=${result.status} stderr=${result.stderr?.toString().trim() || '(空)'}`)
      }
    } else {
      backendProcess?.kill('SIGTERM')
    }
  } catch (e) {
    logToFile(`[stop] 关闭失败: ${e}`)
  }
  backendProcess = null
  backendBaseUrl = ''
  backendStarting = null
}

// ----------------------------------------------------------------------
// 状态查询
// ----------------------------------------------------------------------
export function isBackendRunning(): boolean {
  return backendProcess !== null && !backendProcess.killed
}

export function getLastError(): string {
  return lastError
}
