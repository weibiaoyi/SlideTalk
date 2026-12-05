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
 * 真实后端调用客户端
 *
 * 封装对本地 Python 后端（ppt-video-backend）的 HTTP/WS 调用，
 * 并把后端返回的数据映射成前端期望的数据结构。
 *
 * 后端接口（app.py）：
 *   POST /api/parse-ppt     解析 PPT
 *   POST /api/tts-single    单页 TTS
 *   POST /api/llm-rewrite   LLM 改写
 *   POST /api/export-video  启动视频导出（异步）
 *   WS   /ws/progress/{id}  导出进度推送
 */
import { getBackendUrl, getLogPath } from '../pythonService'
import fs from 'node:fs'
import path from 'node:path'

// 写日志到 python-backend.log（与后端共用同一日志文件，方便排查）
function debugLog(msg: string): void {
  try {
    const line = `[${new Date().toISOString()}] [backendClient] ${msg}\n`
    fs.appendFileSync(getLogPath(), line, 'utf8')
  } catch { /* ignore */ }
}

// ----------------------------------------------------------------------
// 类型
// ----------------------------------------------------------------------
export interface ParsedSlide {
  id: string
  index: number
  thumbColor: string
  thumbText: string
  thumbPath?: string
  originalText: string
  script: string
  status: 'empty' | 'pending' | 'done'
}

export interface ParseResult {
  name: string
  slideCount: number
  slides: ParsedSlide[]
}

export interface TtsResult {
  audioUrl: string
  duration: number
  text: string
}

export interface LlmResult {
  text: string
}

export interface ExportProgress {
  phase: string
  progress: number
  message: string
  currentSlide: number
  totalSlides: number
}

export interface TtsConfig {
  ttsEndpoint: string
  refAudioPath?: string
  refText?: string
  language?: string
  instructions?: string
  /** TTS 引擎：omnivoice（本地）| edge（微软在线免费）| azure（Azure 官方） */
  engine?: 'omnivoice' | 'edge' | 'azure'
  /** 微软在线音色名（edge/azure 引擎使用，如 zh-CN-XiaoxiaoNeural） */
  msVoice?: string
  /** Azure 凭据（仅 azure 引擎） */
  azureKey?: string
  azureRegion?: string
}

export interface LlmConfig {
  apiKey: string
  apiBase: string
  model: string
}

export interface ExportParams {
  pptPath: string
  narrations: string[]
  outputPath: string
  tts: TtsConfig
  resolution?: string
  bgmPath?: string
  bgmVolume?: number
}

// ----------------------------------------------------------------------
// 辅助
// ----------------------------------------------------------------------
const THUMB_COLORS = [
  '#5B8DEF', '#36B37E', '#FF8B3D', '#9B59B6',
  '#E74C3C', '#1ABC9C', '#F39C12', '#34495E',
]

function fileToDataUrl(filePath: string, mime: string = 'image/jpeg'): string {
  // 读取本地文件转 base64 data URL，避免跨协议（http→file）加载被 webSecurity 阻止
  try {
    if (!filePath) {
      debugLog('fileToDataUrl: filePath 为空')
      return ''
    }
    if (!fs.existsSync(filePath)) {
      debugLog(`fileToDataUrl: 文件不存在: ${filePath}`)
      return ''
    }
    const buf = fs.readFileSync(filePath)
    debugLog(`fileToDataUrl: 读取成功 ${filePath} (${buf.length} bytes)`)
    return `data:${mime};base64,${buf.toString('base64')}`
  } catch (e) {
    debugLog(`fileToDataUrl 读取失败: ${filePath} 错误: ${(e as Error).message}`)
    return ''
  }
}

function audioToDataUrl(filePath: string): string {
  // 根据扩展名判断 mime
  const ext = path.extname(filePath).toLowerCase()
  const mimeMap: Record<string, string> = {
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.flac': 'audio/flac',
  }
  return fileToDataUrl(filePath, mimeMap[ext] || 'audio/wav')
}

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

async function waitForBackend(maxRetries = 40): Promise<string> {
  let url = getBackendUrl()
  if (url) return url
  // 后端可能还在启动，轮询
  for (let i = 0; i < maxRetries; i++) {
    url = getBackendUrl()
    if (url) return url
    await delay(500)
  }
  throw new Error('Python 后端未启动，请稍后重试或检查日志')
}

// ----------------------------------------------------------------------
// 1. PPT 解析
// ----------------------------------------------------------------------
export async function parsePpt(filePath: string): Promise<ParseResult> {
  const baseUrl = await waitForBackend()
  const resp = await fetch(`${baseUrl}/api/parse-ppt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file_path: filePath }),
  })
  if (!resp.ok) {
    const detail = await resp.text().catch(() => resp.statusText)
    throw new Error(`PPT 解析失败: ${detail}`)
  }
  const data = (await resp.json()) as {
    name: string
    slide_count: number
    slides: { index: number; original_text: string; notes: string; thumb_path: string }[]
  }

  debugLog(`parsePpt: 收到 ${data.slides.length} 页, 第一页 thumb_path=${data.slides[0]?.thumb_path || '(空)'}`)

  const slides: ParsedSlide[] = data.slides.map((s, i) => {
    const dataUrl = fileToDataUrl(s.thumb_path, 'image/jpeg')
    return {
      id: `slide-${Date.now()}-${i}`,
      index: s.index,
      thumbColor: THUMB_COLORS[i % THUMB_COLORS.length],
      thumbText: `第 ${i + 1} 页`,
      thumbPath: dataUrl || undefined,
      originalText: s.original_text || '',
      script: s.notes || s.original_text || '',  // 优先用备注作为初始讲解词
      status: (s.original_text || s.notes ? 'pending' : 'empty') as 'empty' | 'pending',
    }
  })

  debugLog(`parsePpt: 映射完成, 有 thumbPath 的页数: ${slides.filter(s => s.thumbPath).length}/${slides.length}`)

  return {
    name: data.name,
    slideCount: data.slide_count,
    slides,
  }
}

// ----------------------------------------------------------------------
// 2. 单页 TTS
// ----------------------------------------------------------------------
export async function ttsGenerate(
  text: string,
  tts: TtsConfig,
): Promise<TtsResult> {
  const baseUrl = await waitForBackend()
  // 180 秒超时（参考音频克隆首次较慢）
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 180000)
  try {
    const resp = await fetch(`${baseUrl}/api/tts-single`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        tts_endpoint: tts.ttsEndpoint,
        ref_audio_path: tts.refAudioPath || null,
        ref_text: tts.refText || '',
        language: tts.language || 'zh',
        instructions: tts.instructions || null,
        engine: tts.engine || 'omnivoice',
        ms_voice: tts.msVoice || null,
        azure_api_key: tts.azureKey || '',
        azure_region: tts.azureRegion || '',
      }),
      signal: controller.signal,
    })
    if (!resp.ok) {
      const detail = await resp.text().catch(() => resp.statusText)
      throw new Error(`语音合成失败: ${detail}`)
    }
    const data = (await resp.json()) as { audio_path: string; duration: number; text: string }
    // 用后端 /api/file HTTP 端点作为音频 URL，避免把 MB 级 base64 数据塞进项目 JSON
    // 否则每次 save() 都要序列化/克隆 5-7MB 字符串，导致 IPC 阻塞、spinner 长时间不归零
    const audioUrl = `${baseUrl}/api/file?path=${encodeURIComponent(data.audio_path)}`
    let audioSize = 0
    try {
      const st = fs.statSync(data.audio_path)
      audioSize = st.size
    } catch { /* ignore */ }
    debugLog(`ttsGenerate 完成: audio_path=${data.audio_path} (${audioSize} bytes), duration=${data.duration}s, url=${audioUrl.substring(0, 120)}...`)
    return {
      audioUrl,
      duration: data.duration,
      text: data.text,
    }
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw new Error('语音合成超时（180秒），请检查 TTS 服务状态')
    }
    throw e
  } finally {
    clearTimeout(timeout)
  }
}

// ----------------------------------------------------------------------
// 3. LLM 改写
// ----------------------------------------------------------------------
export async function llmRewrite(
  text: string,
  mode: string,
  llm: LlmConfig,
): Promise<LlmResult> {
  const baseUrl = await waitForBackend()
  const resp = await fetch(`${baseUrl}/api/llm-rewrite`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      mode,
      api_key: llm.apiKey,
      api_base: llm.apiBase,
      model: llm.model,
    }),
  })
  if (!resp.ok) {
    const detail = await resp.text().catch(() => resp.statusText)
    throw new Error(`AI 改写失败: ${detail}`)
  }
  const data = (await resp.json()) as { text: string }
  return { text: data.text }
}

// ----------------------------------------------------------------------
// 4. 视频导出（异步 + WS 进度）
// ----------------------------------------------------------------------
export async function exportVideo(
  params: ExportParams,
  onProgress: (p: ExportProgress) => void,
): Promise<{ outputPath: string }> {
  const baseUrl = await waitForBackend()

  // 启动导出任务
  const resp = await fetch(`${baseUrl}/api/export-video`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ppt_path: params.pptPath,
      narrations: params.narrations,
      output_path: params.outputPath,
      tts_endpoint: params.tts.ttsEndpoint,
      ref_audio_path: params.tts.refAudioPath || null,
      ref_text: params.tts.refText || '',
      language: params.tts.language || 'zh',
      resolution: params.resolution || '1920:1080',
      bgm_path: params.bgmPath || null,
      bgm_volume: params.bgmVolume ?? 0.1,
    }),
  })
  if (!resp.ok) {
    const detail = await resp.text().catch(() => resp.statusText)
    throw new Error(`启动视频导出失败: ${detail}`)
  }
  const { task_id } = (await resp.json()) as { task_id: string }

  // WS 监听进度
  return new Promise((resolve, reject) => {
    const wsUrl = baseUrl.replace(/^http/, 'ws') + `/ws/progress/${task_id}`
    const ws = new WebSocket(wsUrl)
    let finished = false

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string) as {
          phase: string
          progress: number
          message: string
          current_slide: number
          total_slides: number
        }
        onProgress({
          phase: msg.phase,
          progress: msg.progress,
          message: msg.message,
          currentSlide: msg.current_slide,
          totalSlides: msg.total_slides,
        })
        // output 阶段且 progress=1 视为完成
        if (msg.phase === 'output' && msg.progress >= 1.0 && !finished) {
          finished = true
          // 查询最终任务状态获取输出路径
          fetch(`${baseUrl}/api/task/${task_id}`)
            .then((r) => r.json())
            .then((task: { output_path: string; status: string; error?: string }) => {
              if (task.status === 'failed') {
                reject(new Error(task.error || '导出失败'))
              } else {
                resolve({ outputPath: task.output_path })
              }
            })
            .catch(reject)
            .finally(() => ws.close())
        }
      } catch {
        // 忽略解析错误
      }
    }

    ws.onerror = () => {
      if (!finished) reject(new Error('进度连接失败'))
    }

    ws.onclose = () => {
      if (!finished) reject(new Error('进度连接已关闭（任务可能仍在后台运行）'))
    }
  })
}
