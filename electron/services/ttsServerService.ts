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
 * OmniVoice-Portable 语音服务（tts-server.exe）生命周期管理
 *
 * 职责：
 *   1. 定位便携包目录（开发环境：项目同级 ../../omnivoice；生产环境：resources/omnivoice）
 *   2. spawn tts-server.exe —— 关键：必须 cwd=便携包目录 + 相对模型路径
 *      （绝对路径含中文时 C++ 侧参数编码损坏，模型加载直接 FATAL）
 *   3. TCP 健康检查等待端口就绪
 *   4. 优雅关闭（before-quit 时 taskkill，与 pythonService 相同模式）
 *   5. 日志收集到 logs/tts-server.log
 *
 * 端口固定使用配置的 ttsEndpoint 端口（默认 8002）。
 * 若端口已被占用（如用户自起的 OmniVoice 服务），则跳过 spawn，沿用现有服务。
 */
import { app } from 'electron'
import { spawn, spawnSync, ChildProcess } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import net from 'node:net'

const HEALTH_CHECK_TIMEOUT_MS = 60_000  // 模型首次加载 10~30 秒，留足余量
const HEALTH_CHECK_INTERVAL_MS = 500

let ttsProcess: ChildProcess | null = null
let ttsStarting: Promise<string | null> | null = null

// ----------------------------------------------------------------------
// 日志（与 pythonService 共用 logs/ 目录，独立文件）
// ----------------------------------------------------------------------
function getTtsLogPath(): string {
  const dir = app.isPackaged
    ? path.join(app.getPath('userData'), 'logs')
    : path.join(app.getAppPath(), 'logs')
  if (!fs.existsSync(dir)) {
    try { fs.mkdirSync(dir, { recursive: true }) } catch { /* ignore */ }
  }
  return path.join(dir, 'tts-server.log')
}

function logToFile(msg: string): void {
  try {
    fs.appendFileSync(getTtsLogPath(), `[${new Date().toISOString()}] ${msg}\n`, 'utf8')
  } catch (e) {
    console.error('[ttsServerService] 写日志失败:', e)
  }
}

// ----------------------------------------------------------------------
// 定位便携包目录（tts-server.exe 所在目录）
// ----------------------------------------------------------------------
function resolveTtsServerDir(): string | null {
  // 生产环境：resources/omnivoice/OmniVoice-Portable-v1.1-win64
  if (app.isPackaged) {
    const packaged = path.join(process.resourcesPath, 'omnivoice', 'OmniVoice-Portable-v1.1-win64')
    if (fs.existsSync(path.join(packaged, 'tts-server.exe'))) return packaged
    console.error('[ttsServerService] 打包环境未找到 tts-server.exe:', packaged)
    return null
  }

  // 开发环境：<project>/../../omnivoice/OmniVoice-Portable-v1.1-win64
  const dev = path.join(app.getAppPath(), '..', '..', 'omnivoice', 'OmniVoice-Portable-v1.1-win64')
  if (fs.existsSync(path.join(dev, 'tts-server.exe'))) return dev
  console.error('[ttsServerService] 开发环境未找到 OmniVoice 便携包:', dev)
  return null
}

// ----------------------------------------------------------------------
// 端口探测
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

async function waitForPortListening(port: number, timeoutMs: number): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const ok = await new Promise<boolean>((resolve) => {
      const sock = net.connect(port, '127.0.0.1')
      sock.once('connect', () => { sock.destroy(); resolve(true) })
      sock.once('error', () => resolve(false))
    })
    if (ok) return
    await new Promise((r) => setTimeout(r, HEALTH_CHECK_INTERVAL_MS))
  }
  throw new Error(`TTS 服务端口监听超时（${timeoutMs}ms）`)
}

// ----------------------------------------------------------------------
// 启动 TTS 服务
// ----------------------------------------------------------------------
export async function startTtsServer(port: number): Promise<string | null> {
  if (ttsProcess) return `http://127.0.0.1:${port}`
  if (ttsStarting) return ttsStarting

  ttsStarting = (async () => {
    // 端口已被占用：沿用现有服务（可能是用户自起的 OmniVoice），不重复拉起
    if (!(await isPortFree(port))) {
      logToFile(`[start] 端口 ${port} 已被占用，跳过内置 TTS 服务启动（沿用现有服务）`)
      return `http://127.0.0.1:${port}`
    }

    const dir = resolveTtsServerDir()
    if (!dir) {
      logToFile('[start] 未找到 OmniVoice 便携包目录，跳过 TTS 服务启动')
      return null
    }

    // 关键：cwd=便携包目录 + 相对路径，规避中文绝对路径编码损坏问题
    // 权重精度：base 用 BF16（LM 接近无损），codec 用 F32（音频编解码器对量化极敏感，
    // 官方 README 示例均用 tokenizer-F32；Q8_0 codec 是音质劣化的主要来源）
    const args = [
      '--model', 'models/omnivoice-base-BF16.gguf',
      '--codec', 'models/omnivoice-tokenizer-F32.gguf',
      '--lang', 'chinese',
      '--host', '127.0.0.1',
      '--port', String(port),
    ]
    logToFile(`[start] exe=${path.join(dir, 'tts-server.exe')} args=${args.join(' ')} port=${port}`)

    ttsProcess = spawn(path.join(dir, 'tts-server.exe'), args, {
      cwd: dir,
      windowsHide: true,
      env: { ...process.env },
    })

    ttsProcess.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8').trim()
      if (text) logToFile(`[stdout] ${text}`)
    })
    ttsProcess.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8').trim()
      if (text) logToFile(`[stderr] ${text}`)
    })
    ttsProcess.on('exit', (code, signal) => {
      logToFile(`[exit] code=${code} signal=${signal}`)
      ttsProcess = null
    })

    await waitForPortListening(port, HEALTH_CHECK_TIMEOUT_MS)
    logToFile(`[start] TTS 服务就绪: http://127.0.0.1:${port}`)
    return `http://127.0.0.1:${port}`
  })()

  try {
    return await ttsStarting
  } catch (e) {
    logToFile(`[start] 启动失败: ${(e as Error).message}`)
    ttsStarting = null
    ttsProcess = null
    return null
  } finally {
    ttsStarting = null
  }
}

// ----------------------------------------------------------------------
// 关闭 TTS 服务
// ----------------------------------------------------------------------
export function stopTtsServer(): void {
  const pid = ttsProcess?.pid
  if (!pid) {
    ttsProcess = null
    return
  }
  logToFile(`[stop] 关闭 TTS 进程 pid=${pid}`)
  try {
    if (process.platform === 'win32') {
      // 同 pythonService：before-quit 必须同步 taskkill，否则孤儿进程
      const result = spawnSync('taskkill', ['/pid', String(pid), '/f', '/t'], {
        windowsHide: true,
        timeout: 5000,
      })
      if (result.status === 0) {
        logToFile(`[stop] taskkill 成功 pid=${pid}`)
      } else {
        logToFile(`[stop] taskkill status=${result.status}`)
      }
    } else {
      ttsProcess?.kill('SIGTERM')
    }
  } catch (e) {
    logToFile(`[stop] 关闭失败: ${e}`)
  }
  ttsProcess = null
}

export function isTtsServerRunning(): boolean {
  return ttsProcess !== null && !ttsProcess.killed
}
