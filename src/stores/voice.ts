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

import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Voice } from '@/types'

// 系统内置音色（不可删除）
const SYSTEM_VOICES: Voice[] = [
  {
    id: 'v1', name: '小晓', gender: 'female', language: 'zh', scene: 'emotion', type: 'system',
    description: '温柔女声，适合情感类内容',
    sampleUrl: './voices/xiaoxiao.mp3',
    refAudioPath: 'voices/xiaoxiao.mp3',
    refText: '本节目由成都市广播电视台与喜马拉雅联合出品，每天十分钟畅享天下事。各位早上好，今天是二零二五年六月二十五号，今天新鲜有价值的新闻来啦。',
    favorite: true
  },
  {
    id: 'v2', name: '小宇', gender: 'male', language: 'zh', scene: 'lecture', type: 'system',
    description: '沉稳男声，适合知识讲解',
    sampleUrl: './voices/xiaoyu.mp3',
    refAudioPath: 'voices/xiaoyu.mp3',
    refText: '大家好，今天我们来学习一个重要的知识点。',
    favorite: false
  }
]

// 微软在线音色（edge-tts / Azure 共用同一批音色名，引擎切微软时显示，不可删除）
// 音色名与微软官方 Neural 列表一致，msVoiceName 透传给后端合成
export const MS_VOICES: Voice[] = [
  {
    id: 'ms-xiaoxiao', name: '晓晓', gender: 'female', language: 'zh', scene: 'general', type: 'online',
    description: '微软晓晓，活泼自然女声（免费在线）',
    sampleUrl: '', msVoiceName: 'zh-CN-XiaoxiaoNeural'
  },
  {
    id: 'ms-xiaoyi', name: '晓伊', gender: 'female', language: 'zh', scene: 'emotion', type: 'online',
    description: '微软晓伊，温暖亲和女声（免费在线）',
    sampleUrl: '', msVoiceName: 'zh-CN-XiaoyiNeural'
  },
  {
    id: 'ms-yunxi', name: '云希', gender: 'male', language: 'zh', scene: 'general', type: 'online',
    description: '微软云希，阳光年轻男声（免费在线）',
    sampleUrl: '', msVoiceName: 'zh-CN-YunxiNeural'
  },
  {
    id: 'ms-yunjian', name: '云健', gender: 'male', language: 'zh', scene: 'emotion', type: 'online',
    description: '微软云健，浑厚磁性男声（免费在线）',
    sampleUrl: '', msVoiceName: 'zh-CN-YunjianNeural'
  },
  {
    id: 'ms-yunyang', name: '云扬', gender: 'male', language: 'zh', scene: 'news', type: 'online',
    description: '微软云扬，新闻播音专业男声（免费在线）',
    sampleUrl: '', msVoiceName: 'zh-CN-YunyangNeural'
  },
  {
    id: 'ms-yunxia', name: '云夏', gender: 'male', language: 'zh', scene: 'general', type: 'online',
    description: '微软云夏，清亮少年男声（免费在线）',
    sampleUrl: '', msVoiceName: 'zh-CN-YunxiaNeural'
  },
  {
    id: 'ms-aria', name: 'Aria', gender: 'female', language: 'en', scene: 'general', type: 'online',
    description: 'Microsoft Aria, natural female voice',
    sampleUrl: '', msVoiceName: 'en-US-AriaNeural'
  },
  {
    id: 'ms-guy', name: 'Guy', gender: 'male', language: 'en', scene: 'general', type: 'online',
    description: 'Microsoft Guy, natural male voice',
    sampleUrl: '', msVoiceName: 'en-US-GuyNeural'
  }
]

export const useVoiceStore = defineStore('voice', () => {
  const systemVoices = ref<Voice[]>(JSON.parse(JSON.stringify(SYSTEM_VOICES)))
  const customVoices = ref<Voice[]>([])
  // 当前 TTS 引擎（决定是否显示微软在线音色、是否禁用克隆音色）；默认微软在线（免费即装即用）
  const engine = ref<'omnivoice' | 'edge' | 'azure'>('edge')
  const msEngine = computed(() => engine.value === 'edge' || engine.value === 'azure')
  const filter = ref({
    type: 'all' as 'all' | 'system' | 'online' | 'custom',
    gender: 'all' as 'all' | 'male' | 'female',
    language: 'all' as 'all' | 'zh' | 'en' | 'ja' | 'ko',
    scene: 'all' as 'all' | 'news' | 'emotion' | 'service' | 'lecture' | 'general',
    keyword: ''
  })
  const defaultVoiceId = ref('v1')
  const loaded = ref(false)

  // 引擎为微软在线时注入微软音色；克隆音色（custom）在微软引擎下由 UI 禁选
  const list = computed<Voice[]>(() => [
    ...systemVoices.value,
    ...(msEngine.value ? MS_VOICES : []),
    ...customVoices.value,
  ])

  /** 引擎切换（设置页调用；切回 OmniVoice 后微软音色自动从列表隐藏） */
  function setEngine(e: 'omnivoice' | 'edge' | 'azure') {
    engine.value = e
  }

  const filtered = computed(() => {
    let arr = list.value
    if (filter.value.type !== 'all') arr = arr.filter((v) => v.type === filter.value.type)
    if (filter.value.gender !== 'all') arr = arr.filter((v) => v.gender === filter.value.gender)
    if (filter.value.language !== 'all') arr = arr.filter((v) => v.language === filter.value.language)
    if (filter.value.scene !== 'all') arr = arr.filter((v) => v.scene === filter.value.scene)
    if (filter.value.keyword.trim()) {
      const kw = filter.value.keyword.trim().toLowerCase()
      arr = arr.filter((v) => v.name.toLowerCase().includes(kw) || v.description.toLowerCase().includes(kw))
    }
    return arr
  })

  const favorites = computed(() => list.value.filter((v) => v.favorite))

  function toggleFavorite(id: string) {
    const v = list.value.find((x) => x.id === id)
    if (v) v.favorite = !v.favorite
    void save()
  }

  function setFilter(patch: Partial<typeof filter.value>) {
    filter.value = { ...filter.value, ...patch }
    // 持久化过滤条件（不含 keyword，keyword 是临时搜索词）
    const { keyword, ...persistable } = filter.value
    window.api?.settings?.set?.('voiceFilter', JSON.stringify(persistable)).catch(() => {})
  }

  function setDefault(id: string) {
    defaultVoiceId.value = id
    // 持久化到 settings.json，避免重启后丢失
    window.api?.settings?.set?.('defaultVoiceId', id).catch(() => {})
  }

  async function load() {
    if (loaded.value) return
    try {
      const data = await window.api.voice.load()
      customVoices.value = Array.isArray(data) ? (data as Voice[]) : []
      // 加载当前 TTS 引擎（设置页切换时会显式调 setEngine 同步；未设置时保持默认 edge）
      try {
        const savedEngine = await window.api?.settings?.get?.('ttsEngine') as string | null | undefined
        if (savedEngine === 'omnivoice' || savedEngine === 'edge' || savedEngine === 'azure') {
          engine.value = savedEngine
        }
      } catch { /* ignore */ }
      // 加载持久化的默认音色
      const savedDefault = await window.api?.settings?.get?.('defaultVoiceId') as string | null | undefined
      if (savedDefault) defaultVoiceId.value = savedDefault
      // 加载持久化的过滤条件（不含 keyword）
      const savedFilter = await window.api?.settings?.get?.('voiceFilter') as string | null | undefined
      if (savedFilter) {
        try {
          const parsed = JSON.parse(savedFilter)
          filter.value = { ...filter.value, ...parsed, keyword: filter.value.keyword }
        } catch { /* ignore */ }
      }
      loaded.value = true
    } catch (e) {
      console.error('[voice] load 失败:', e)
    }
  }

  async function save() {
    try {
      // 只持久化自定义音色（系统音色内置）
      const plain = JSON.parse(JSON.stringify(customVoices.value))
      await window.api.voice.save(plain)
    } catch (e) {
      console.error('[voice] save 失败:', e)
    }
  }

  async function add(voice: Voice) {
    customVoices.value.push(voice)
    await save()
  }

  async function remove(id: string) {
    const idx = customVoices.value.findIndex((v) => v.id === id)
    if (idx === -1) return
    const voice = customVoices.value[idx]
    // 删除音频文件
    if (voice.refAudioPath) {
      try {
        await window.api.voice.deleteAudio(voice.refAudioPath)
      } catch { /* ignore */ }
    }
    customVoices.value.splice(idx, 1)
    if (defaultVoiceId.value === id) {
      defaultVoiceId.value = 'v1'
      // 删除默认音色时重置并持久化
      window.api?.settings?.set?.('defaultVoiceId', 'v1').catch(() => {})
    }
    await save()
  }

  async function update(id: string, patch: Partial<Voice>) {
    const v = customVoices.value.find((x) => x.id === id)
    if (!v) return
    Object.assign(v, patch)
    await save()
  }

  function getById(id: string): Voice | undefined {
    return list.value.find((v) => v.id === id)
  }

  return {
    systemVoices, customVoices, list, filter, defaultVoiceId, loaded,
    engine, msEngine,
    filtered, favorites,
    toggleFavorite, setFilter, setDefault, setEngine, load, save, add, remove, update, getById
  }
})
