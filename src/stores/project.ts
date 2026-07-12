import { defineStore } from 'pinia'
import { ref, computed, watch } from 'vue'
import type { Project } from '@/types'
import { projectService, pptService } from '@/services'

export const useProjectStore = defineStore('project', () => {
  const list = ref<Project[]>([])
  const current = ref<Project | null>(null)
  const loading = ref(false)
  const searchKeyword = ref('')
  const sortBy = ref<'updatedAt' | 'createdAt' | 'name'>('updatedAt')
  const viewMode = ref<'grid' | 'list'>('grid')

  // 持久化视图偏好到 settings（keyword 是临时搜索词，不持久化）
  watch(sortBy, (v) => {
    window.api?.settings?.set?.('projectSortBy', v).catch(() => {})
  })
  watch(viewMode, (v) => {
    window.api?.settings?.set?.('projectViewMode', v).catch(() => {})
  })

  const filteredList = computed(() => {
    let arr = list.value
    if (searchKeyword.value.trim()) {
      const kw = searchKeyword.value.trim().toLowerCase()
      arr = arr.filter((p) => p.name.toLowerCase().includes(kw))
    }
    const sorted = [...arr]
    switch (sortBy.value) {
      case 'updatedAt':
        sorted.sort((a, b) => b.updatedAt - a.updatedAt)
        break
      case 'createdAt':
        sorted.sort((a, b) => b.createdAt - a.createdAt)
        break
      case 'name':
        sorted.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
        break
    }
    return sorted
  })

  const recentList = computed(() =>
    [...list.value]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 3)
  )

  async function load() {
    loading.value = true
    try {
      list.value = await projectService.list()
      // 加载持久化的视图偏好
      const savedSort = await window.api?.settings?.get?.('projectSortBy') as string | null | undefined
      if (savedSort === 'updatedAt' || savedSort === 'createdAt' || savedSort === 'name') {
        sortBy.value = savedSort
      }
      const savedView = await window.api?.settings?.get?.('projectViewMode') as string | null | undefined
      if (savedView === 'grid' || savedView === 'list') {
        viewMode.value = savedView
      }
    } finally {
      loading.value = false
    }
  }

  async function createFromPpt(filePath: string): Promise<Project> {
    window.api.debug.log(`[project] createFromPpt: 开始, filePath=${filePath}`)
    let project: Project
    try {
      project = await pptService.parse(filePath)
    } catch (e) {
      window.api.debug.log(`[project] createFromPpt: pptService.parse 抛错: ${(e as Error).message}`)
      throw e
    }
    const thumb = project.slides[0]?.thumbPath
    window.api.debug.log(`[project] createFromPpt: received slides.length=${project.slides.length}, slides[0].thumbPath 前缀=${thumb?.substring(0, 40) || '(空)'}, len=${thumb?.length || 0}`)
    list.value.unshift(project)
    await projectService.save(project)
    window.api.debug.log(`[project] createFromPpt: 已保存, id=${project.id}`)
    return project
  }

  async function save(p: Project) {
    p.updatedAt = Date.now()
    const idx = list.value.findIndex((x) => x.id === p.id)
    if (idx >= 0) list.value[idx] = p
    else list.value.unshift(p)
    await projectService.save(p)
  }

  async function remove(id: string) {
    const idx = list.value.findIndex((x) => x.id === id)
    if (idx >= 0) list.value.splice(idx, 1)
    await projectService.delete(id)
  }

  async function rename(id: string, name: string) {
    const p = list.value.find((x) => x.id === id)
    if (p) {
      p.name = name
      p.updatedAt = Date.now()
      await projectService.save(p)
    }
  }

  function getById(id: string): Project | undefined {
    return list.value.find((x) => x.id === id)
  }

  async function setCurrentById(id: string): Promise<Project | null> {
    window.api.debug.log(`[project] setCurrentById: 开始, id=${id}`)
    let p = getById(id)
    window.api.debug.log(`[project] setCurrentById: getById 结果: found=${!!p}`)
    if (!p) {
      await load()
      p = getById(id)
      window.api.debug.log(`[project] setCurrentById: load 后再查: found=${!!p}`)
    }
    current.value = p || null
    const thumb = current.value?.slides[0]?.thumbPath
    window.api.debug.log(`[project] setCurrentById: 完成, slides[0].thumbPath 前缀=${thumb?.substring(0, 40) || '(空)'}, len=${thumb?.length || 0}`)
    return current.value
  }

  return {
    list, current, loading, searchKeyword, sortBy, viewMode,
    filteredList, recentList,
    load, createFromPpt, save, remove, rename, getById, setCurrentById
  }
})
