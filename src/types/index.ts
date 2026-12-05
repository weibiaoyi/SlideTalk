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

// ============ 项目相关 ============
export type ProjectStatus = 'editing' | 'synthesizing' | 'exported' | 'failed'

export interface Slide {
  id: string
  index: number
  thumbColor: string
  thumbText: string
  thumbPath?: string  // 真实缩略图路径（file:// 可访问）
  originalText: string
  script: string
  audioUrl?: string
  audioDuration?: number
  voiceConfig: VoiceConfig
  durationConfig: DurationConfig
  subtitleConfig: SubtitleConfig
  status: 'empty' | 'pending' | 'done'
}

export interface Project {
  id: string
  name: string
  sourceFile: string
  cover: string
  slideCount: number
  status: ProjectStatus
  createdAt: number
  updatedAt: number
  lastExportedAt?: number
  slides: Slide[]
  voiceConfig: VoiceConfig
  bgmConfig: BgmConfig
}

// ============ 语音 ============
export interface Voice {
  id: string
  name: string
  gender: 'male' | 'female'
  language: 'zh' | 'en' | 'ja' | 'ko'
  scene: 'news' | 'emotion' | 'service' | 'lecture' | 'general'
  type: 'system' | 'online' | 'custom'
  description: string
  sampleUrl: string
  refAudioPath?: string   // TTS 参考音频相对路径（相对于 public/）
  refText?: string        // TTS 参考文本
  msVoiceName?: string    // 微软在线音色名（edge/azure 引擎，如 zh-CN-XiaoxiaoNeural）
  favorite?: boolean
}

export interface VoiceConfig {
  voiceId: string
  speed: number
  pitch: number
  volume: number
}

// ============ 时长 ============
export interface DurationConfig {
  mode: 'auto' | 'manual'
  manualSeconds?: number
  leadIn: number
  leadOut: number
  transition: 'none' | 'fade' | 'slide-x' | 'slide-y'
  transitionDuration: 0.3 | 0.5 | 1
}

// ============ 字幕 ============
export interface SubtitleConfig {
  enabled: boolean
  content: string
}

export interface GlobalSubtitleStyle {
  font: string
  size: number
  color: string
  stroke: string
  position: 'bottom-center' | 'bottom-left'
}

// ============ BGM ============
export interface Music {
  id: string
  name: string
  duration: number
  format: 'mp3' | 'wav' | 'm4a' | 'flac'
  type: 'mine' | 'builtin'
  url: string
  filePath?: string  // 服务端持久化路径（用于 ffmpeg 混音）
  size?: number
}

export interface BgmConfig {
  enabled: boolean
  musicId: string
  volume: number
  fadeIn: number
  fadeOut: number
  playMode: 'loop' | 'once' | 'trim'
  ducking: boolean
  duckingVolume: number
}

// ============ 导出 ============
export interface ExportOptions {
  format: 'mp4' | 'mov' | 'avi'
  resolution: '720p' | '1080p' | '2k' | '4k' | 'custom' | 'vertical-720p' | 'vertical-1080p'
  customWidth?: number
  customHeight?: number
  fps: 24 | 30 | 60
  quality: 'flow' | 'standard' | 'high' | 'lossless'
  outputPath: string
  fileName: string
  burnSubtitle: boolean
  subtitleStyle?: GlobalSubtitleStyle
  coverMode: 'first' | 'custom'
  coverPath?: string
  audioBitrate: number
  audioChannel: 'mono' | 'stereo'
  bgmFilePath?: string
  bgmVolume?: number
  /** 动画保真导出：用 PowerPoint COM 渲染，保留 PPT 原生动画（仅本机装有 PowerPoint 时生效） */
  keepAnimation?: boolean
  /** AI 合成标识：导出画面右下角烧录「AI 合成语音」角标（生成式 AI 内容标识要求） */
  markAiAudio?: boolean
  /** SRT 字幕包：在输出目录额外生成同名 .srt 字幕文件（用于剪映等二次剪辑） */
  exportSrt?: boolean
}

export interface ExportProgress {
  projectId: string
  phase: 'voice' | 'frame' | 'mix' | 'output'
  progress: number
  message: string
  /** 步骤清单定位（UI 分步展示当前在干什么）；index/total 为步骤内进度 x/y */
  step?: 'voice' | 'probe' | 'render' | 'mix' | 'subtitle' | 'bgm' | 'output'
  index?: number
  total?: number
}

export interface ExportResult {
  success: boolean
  filePath?: string
  fileSize?: number
  duration?: number
  error?: string
}

// ============ 我的作品（导出记录） ============
export interface WorkRecord {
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
  /** 文件是否仍存在于磁盘（可能被用户移动/删除） */
  exists: boolean
}

// ============ LLM ============
export type LlmMode = 'rewrite' | 'expand' | 'condense'

// ============ 设置 ============
export type ThemeMode = 'dark' | 'light' | 'system'

export interface AppSettings {
  theme: ThemeMode
  autoSave: boolean
  autoSaveInterval: number
  launchAtLogin: boolean
  rememberWindowState: boolean
  defaultExportPath: string
  cachePath: string
  renderThreads: 'auto' | number
  hardwareAccel: boolean
  keepTempFiles: boolean
  // LLM 配置
  llmApiKey: string
  llmApiBase: string
  llmModel: string
  // TTS 配置（OmniVoice 服务）
  ttsEndpoint: string
  ttsRefAudioPath: string
  ttsRefText: string
  ttsLanguage: string
  // TTS 引擎切换：omnivoice 本地克隆 | edge 微软在线（免费无 Key）| azure Azure 官方（需 Key）
  ttsEngine: 'omnivoice' | 'edge' | 'azure'
  // 微软引擎默认音色（voiceId 未映射时的兜底音色）
  edgeDefaultVoice: string
  // Azure Speech 凭据（仅 azure 引擎）
  azureApiKey: string
  azureRegion: string
  localServicePort: number
}

// ============ 业务返回 ============
export interface TtsResult {
  audioUrl: string
  duration: number
  text: string
}
