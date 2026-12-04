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

export const useVoiceStore = defineStore('voice', () => {
  const systemVoices = ref<Voice[]>(JSON.parse(JSON.stringify(SYSTEM_VOICES)))
  const customVoices = ref<Voice[]>([])
  const filter = ref({
    type: 'all' as 'all' | 'system' | 'online' | 'custom',
    gender: 'all' as 'all' | 'male' | 'female',
    language: 'all' as 'all' | 'zh' | 'en' | 'ja' | 'ko',
    scene: 'all' as 'all' | 'news' | 'emotion' | 'service' | 'lecture' | 'general',
    keyword: ''
  })
  const defaultVoiceId = ref('v1')
  const loaded = ref(false)

  const list = computed<Voice[]>(() => [...systemVoices.value, ...customVoices.value])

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
    filtered, favorites,
    toggleFavorite, setFilter, setDefault, load, save, add, remove, update, getById
  }
})
