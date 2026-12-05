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

import type { Project, Slide, VoiceConfig, DurationConfig, SubtitleConfig } from '../../src/types'

const THUMB_COLORS = [
  '#3B82F6', '#8B5CF6', '#EC4899', '#F59E0B',
  '#10B981', '#06B6D4', '#6366F1', '#EF4444',
  '#84CC16', '#F97316'
]

const SAMPLE_SCRIPTS = [
  '本页介绍市场整体规模与增长趋势，过去三年复合增长率达到 18%，预计未来两年仍将保持双位数增长。',
  '核心产品矩阵覆盖入门级到企业级，满足不同规模客户的差异化需求。',
  '竞品对比显示，我们在功能完整度和性价比两个维度均领先于行业平均水平。',
  '客户案例：某头部教育机构采用本方案后，内容生产效率提升 3 倍，人力成本下降 40%。',
  '下一阶段路线图聚焦于 AI 能力增强与生态合作拓展，预计 Q4 发布 2.0 版本。'
]

const DEFAULT_VOICE_CONFIG: VoiceConfig = {
  voiceId: 'v-female-1',
  speed: 1.0,
  pitch: 0,
  volume: 100
}

const DEFAULT_DURATION_CONFIG: DurationConfig = {
  mode: 'auto',
  leadIn: 0.5,
  leadOut: 0.5,
  transition: 'fade',
  transitionDuration: 0.5
}

const DEFAULT_SUBTITLE_CONFIG: SubtitleConfig = {
  enabled: true,
  content: ''
}

function randomSlideCount(): number {
  return Math.floor(Math.random() * 6) + 5
}

function makeSlide(index: number): Slide {
  const hasScript = Math.random() > 0.25
  const script = hasScript ? SAMPLE_SCRIPTS[index % SAMPLE_SCRIPTS.length] : ''
  return {
    id: `slide-${index}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    index,
    thumbColor: THUMB_COLORS[index % THUMB_COLORS.length],
    thumbText: `第 ${index + 1} 页`,
    originalText: `这是从 PPT 第 ${index + 1} 页提取的原文内容。包含标题、要点和补充说明。`,
    script,
    audioUrl: hasScript ? `mock://audio/${index}` : undefined,
    audioDuration: hasScript ? Math.round(script.length / 4 * 10) / 10 : undefined,
    voiceConfig: { ...DEFAULT_VOICE_CONFIG },
    durationConfig: { ...DEFAULT_DURATION_CONFIG },
    subtitleConfig: { ...DEFAULT_SUBTITLE_CONFIG, content: script },
    status: hasScript ? (Math.random() > 0.4 ? 'done' : 'pending') : 'empty'
  }
}

export function mockParsePpt(filePath: string): Project {
  const fileName = filePath.split(/[\\/]/).pop() || '未命名项目.pptx'
  const name = fileName.replace(/\.(ppt|pptx)$/i, '')
  const slideCount = randomSlideCount()
  const slides: Slide[] = Array.from({ length: slideCount }, (_, i) => makeSlide(i))

  return {
    id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    name,
    sourceFile: filePath,
    cover: THUMB_COLORS[0],
    slideCount,
    status: 'editing',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    slides,
    voiceConfig: { ...DEFAULT_VOICE_CONFIG },
    bgmConfig: {
      enabled: false,
      musicId: '',
      volume: 30,
      fadeIn: 2,
      fadeOut: 2,
      playMode: 'loop',
      ducking: true,
      duckingVolume: 20
    }
  }
}
