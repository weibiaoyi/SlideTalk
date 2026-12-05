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
    // 列表项只有元数据（slides 为空），必须先取全文再改名保存，否则会清空项目内容
    const full = await projectService.get(id)
    if (full) {
      full.name = name
      full.updatedAt = Date.now()
      await projectService.save(full)
      // 同步更新列表元数据
      const p = list.value.find((x) => x.id === id)
      if (p) {
        p.name = name
        p.updatedAt = full.updatedAt
      }
    }
  }

  function getById(id: string): Project | undefined {
    return list.value.find((x) => x.id === id)
  }

  async function setCurrentById(id: string): Promise<Project | null> {
    window.api.debug.log(`[project] setCurrentById: 开始, id=${id}`)
    // 按需加载：列表里只有元数据，进入编辑器时从 SQLite 取完整项目（含 slides）
    let p: Project | null = null
    try {
      p = await projectService.get(id)
    } catch (e) {
      window.api.debug.log(`[project] setCurrentById: projectService.get 失败: ${(e as Error).message}`)
    }
    if (!p) {
      // 兜底：新建项目刚保存、或库里暂未命中时，从内存列表找（新建流程刚 unshift 的完整对象）
      p = getById(id) || null
      window.api.debug.log(`[project] setCurrentById: get 未命中, 列表兜底: found=${!!p}`)
    }
    current.value = p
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
