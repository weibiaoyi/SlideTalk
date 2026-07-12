import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Music, BgmConfig } from '@/types'

const DEFAULT_BGM: BgmConfig = {
  enabled: false,
  musicId: '',
  volume: 50,
  fadeIn: 1,
  fadeOut: 1,
  playMode: 'loop',
  ducking: true,
  duckingVolume: 20
}

export const useMusicStore = defineStore('music', () => {
  const list = ref<Music[]>([])
  const activeTab = ref<'mine' | 'builtin'>('mine')
  const bgmConfig = ref<BgmConfig>({ ...DEFAULT_BGM })
  const loaded = ref(false)

  const filteredList = computed(() => list.value.filter((m) => m.type === activeTab.value))

  async function load() {
    if (loaded.value) return
    try {
      const data = await window.api.music.load()
      list.value = Array.isArray(data) ? (data as Music[]) : []
      loaded.value = true
    } catch (e) {
      console.error('[music] load 失败:', e)
    }
  }

  async function save() {
    try {
      const plain = JSON.parse(JSON.stringify(list.value))
      await window.api.music.save(plain)
    } catch (e) {
      console.error('[music] save 失败:', e)
    }
  }

  async function add(music: Music) {
    list.value.unshift(music)
    await save()
  }

  async function remove(id: string) {
    const idx = list.value.findIndex((m) => m.id === id)
    if (idx === -1) return
    const music = list.value[idx]
    // 删除音频文件
    if (music.filePath) {
      try {
        await window.api.music.deleteAudio(music.filePath)
      } catch { /* ignore */ }
    }
    list.value.splice(idx, 1)
    if (bgmConfig.value.musicId === id) {
      bgmConfig.value.musicId = ''
    }
    await save()
  }

  async function rename(id: string, name: string) {
    const m = list.value.find((x) => x.id === id)
    if (m) {
      m.name = name
      await save()
    }
  }

  function updateBgmConfig(patch: Partial<BgmConfig>) {
    bgmConfig.value = { ...bgmConfig.value, ...patch }
  }

  function getById(id: string): Music | undefined {
    return list.value.find((m) => m.id === id)
  }

  return { list, activeTab, bgmConfig, loaded, filteredList, load, save, add, remove, rename, updateBgmConfig, getById }
})
