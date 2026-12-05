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
import type { Project, Slide, VoiceConfig, DurationConfig, SubtitleConfig } from '@/types'
import { useProjectStore } from './project'
import { useVoiceStore } from './voice'
import { ttsService, llmService, projectService } from '@/services'
import { useToast } from '@/composables/useToast'

export const useEditorStore = defineStore('editor', () => {
  const projectStore = useProjectStore()
  const toast = useToast()

  const project = ref<Project | null>(null)
  const currentIndex = ref(0)
  const saveStatus = ref<'saved' | 'saving' | 'unsaved'>('saved')
  const generating = ref(false)
  const aiProcessing = ref(false)
  const bulkGenerating = ref(false)
  const bulkProgress = ref({ current: 0, total: 0 })

  const currentSlide = computed<Slide | null>(() => {
    if (!project.value) return null
    return project.value.slides[currentIndex.value] || null
  })

  const totalSlides = computed(() => project.value?.slides.length || 0)

  function setProject(p: Project) {
    project.value = JSON.parse(JSON.stringify(p))
    const thumb = project.value.slides[0]?.thumbPath
    window.api.debug.log(`[editor] setProject: id=${p.id}, slides.length=${project.value.slides.length}, slides[0].thumbPath 前缀=${thumb?.substring(0, 40) || '(空)'}, len=${thumb?.length || 0}`)
    currentIndex.value = 0
    saveStatus.value = 'saved'
  }

  function selectSlide(index: number) {
    if (index < 0 || index >= totalSlides.value) return
    currentIndex.value = index
  }

  function nextSlide() { selectSlide(currentIndex.value + 1) }
  function prevSlide() { selectSlide(currentIndex.value - 1) }

  function moveSlide(from: number, to: number) {
    if (!project.value) return
    const slides = project.value.slides
    const [moved] = slides.splice(from, 1)
    slides.splice(to, 0, moved)
    slides.forEach((s, i) => { s.index = i })
    if (currentIndex.value === from) currentIndex.value = to
    else if (from < currentIndex.value && to >= currentIndex.value) currentIndex.value--
    else if (from > currentIndex.value && to <= currentIndex.value) currentIndex.value++
    markUnsaved()
  }

  function deleteSlide(index: number) {
    if (!project.value || project.value.slides.length <= 1) {
      toast.warning('至少保留一页')
      return
    }
    project.value.slides.splice(index, 1)
    project.value.slides.forEach((s, i) => { s.index = i })
    project.value.slideCount = project.value.slides.length
    if (currentIndex.value >= project.value.slides.length) {
      currentIndex.value = project.value.slides.length - 1
    }
    markUnsaved()
  }

  function duplicateSlide(index: number) {
    if (!project.value) return
    const src = project.value.slides[index]
    const copy: Slide = JSON.parse(JSON.stringify(src))
    copy.id = `slide-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    project.value.slides.splice(index + 1, 0, copy)
    project.value.slides.forEach((s, i) => { s.index = i })
    project.value.slideCount = project.value.slides.length
    currentIndex.value = index + 1
    markUnsaved()
  }

  function updateScript(text: string) {
    if (!currentSlide.value) return
    currentSlide.value.script = text
    currentSlide.value.status = text ? (currentSlide.value.audioUrl ? 'done' : 'pending') : 'empty'
    currentSlide.value.subtitleConfig.content = text
    markUnsaved()
  }

  function extractOriginalText() {
    if (!currentSlide.value) return
    updateScript(currentSlide.value.originalText)
    toast.success('已提取 PPT 原文')
  }

  function clearScript() {
    updateScript('')
    toast.info('已清空文案')
  }

  // 导入文案：用 --- 分割，映射到各页 script
  function importScripts(text: string): { matched: number; total: number } {
    if (!project.value) return { matched: 0, total: 0 }
    const slides = project.value.slides
    // 用 --- 分割（兼容 --- 前后空白、> 引用符）
    const parts = text
      .split(/^---\s*$/m)
      .map((s) => s.replace(/^>\s?/gm, '').trim())
      .filter((s) => s.length > 0)
    if (parts.length === 0) return { matched: 0, total: 0 }
    let matched = 0
    for (let i = 0; i < slides.length && i < parts.length; i++) {
      slides[i].script = parts[i]
      slides[i].status = parts[i] ? (slides[i].audioUrl ? 'done' : 'pending') : 'empty'
      slides[i].subtitleConfig.content = parts[i]
      if (parts[i]) matched++
    }
    markUnsaved()
    return { matched, total: parts.length }
  }

  function updateVoiceConfig(patch: Partial<VoiceConfig>) {
    if (!currentSlide.value) return
    currentSlide.value.voiceConfig = { ...currentSlide.value.voiceConfig, ...patch }
    markUnsaved()
  }

  function applyVoiceToAll(patch: Partial<VoiceConfig>) {
    if (!project.value) return
    project.value.slides.forEach((s) => {
      s.voiceConfig = { ...s.voiceConfig, ...patch }
    })
    project.value.voiceConfig = { ...project.value.voiceConfig, ...patch }
    markUnsaved()
    toast.success('已应用到全部页面')
  }

  function updateDurationConfig(patch: Partial<DurationConfig>) {
    if (!currentSlide.value) return
    currentSlide.value.durationConfig = { ...currentSlide.value.durationConfig, ...patch }
    markUnsaved()
  }

  function updateSubtitleConfig(patch: Partial<SubtitleConfig>) {
    if (!currentSlide.value) return
    currentSlide.value.subtitleConfig = { ...currentSlide.value.subtitleConfig, ...patch }
    markUnsaved()
  }

  // 内部函数：为指定 slide 生成语音（不含 UI 逻辑，供单页和批量复用）
  async function _generateVoiceForSlide(slide: Slide): Promise<void> {
    if (!slide.script.trim()) return
    const voiceConfig = JSON.parse(JSON.stringify(slide.voiceConfig)) as VoiceConfig
    const voiceStore = useVoiceStore()
    const voice = voiceStore.list.find((v) => v.id === voiceConfig.voiceId)
    // 传 refText：便携版 TTS 服务克隆必填逐字稿（服务端无 ASR 自动转写）
    const result = await ttsService.generate(slide.script, voiceConfig, voice?.refAudioPath, voice?.refText)
    slide.audioUrl = result.audioUrl
    slide.audioDuration = result.duration
    slide.status = 'done'
  }

  async function generateVoice() {
    if (!currentSlide.value || !currentSlide.value.script.trim()) {
      toast.warning('请先输入讲解文案')
      return
    }
    generating.value = true
    const startTime = Date.now()
    window.api.debug.log(`[editor] generateVoice: 开始, slideIndex=${currentIndex.value}, 字数=${currentSlide.value.script.length}`)
    // 进度提示：首次合成较慢
    const slowHint = setTimeout(() => {
      toast.info('语音合成中，首次使用该音色可能需要 30-60 秒，请耐心等待...')
    }, 5000)
    try {
      const tTtsStart = Date.now()
      await _generateVoiceForSlide(currentSlide.value)
      window.api.debug.log(`[editor] generateVoice: TTS 完成, 耗时=${((Date.now() - tTtsStart) / 1000).toFixed(1)}s, duration=${currentSlide.value.audioDuration}s`)
      markUnsaved()
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1)
      toast.success(`语音生成成功（耗时 ${elapsed}s）`)
      const tSaveStart = Date.now()
      await save()
      window.api.debug.log(`[editor] generateVoice: save 完成, 耗时=${((Date.now() - tSaveStart) / 1000).toFixed(1)}s, 总耗时=${((Date.now() - startTime) / 1000).toFixed(1)}s`)
    } catch (e) {
      window.api.debug.log(`[editor] generateVoice: 失败, 错误=${(e instanceof Error ? e.message : String(e))}, 耗时=${((Date.now() - startTime) / 1000).toFixed(1)}s`)
      toast.error('语音生成失败：' + (e instanceof Error ? e.message : '未知错误'))
    } finally {
      clearTimeout(slowHint)
      generating.value = false
      window.api.debug.log(`[editor] generateVoice: 结束, generating=false, 总耗时=${((Date.now() - startTime) / 1000).toFixed(1)}s`)
    }
  }

  // 校验是否有未选择音色的页面（voiceId 为 'default' 或空）
  // 用于一键生成、导出前的必填校验
  function checkVoiceSelected(): { ok: boolean; unselectedCount: number; totalPages: number } {
    if (!project.value) return { ok: true, unselectedCount: 0, totalPages: 0 }
    const validSlides = project.value.slides.filter((s) => s.script.trim())
    const unselected = validSlides.filter((s) => !s.voiceConfig?.voiceId || s.voiceConfig.voiceId === 'default')
    return {
      ok: unselected.length === 0,
      unselectedCount: unselected.length,
      totalPages: validSlides.length,
    }
  }

  // 批量生成所有 slide 的语音
  async function generateAllVoices() {
    if (!project.value) return
    if (bulkGenerating.value) return
    const validSlides = project.value.slides.filter((s) => s.script.trim())
    if (validSlides.length === 0) {
      toast.warning('没有可生成的文案，请先填写讲解文案')
      return
    }
    // 校验音色是否已选择
    const voiceCheck = checkVoiceSelected()
    if (!voiceCheck.ok) {
      toast.warning(`有 ${voiceCheck.unselectedCount} 页未选择音色，请先在右侧属性面板为每页选择音色后再生成`)
      return
    }
    // 检查是否有已生成语音的页面，提示是否覆盖
    const hasExisting = validSlides.some((s) => s.audioUrl)
    if (hasExisting) {
      const confirmed = window.confirm('部分页面已有生成的语音，是否重新生成所有页面的语音？')
      if (!confirmed) return
    }
    bulkGenerating.value = true
    bulkProgress.value = { current: 0, total: validSlides.length }
    let success = 0
    let failed = 0
    window.api.debug.log(`[editor] generateAllVoices: 开始, 共 ${validSlides.length} 页`)
    try {
      for (let i = 0; i < validSlides.length; i++) {
        if (!bulkGenerating.value) {
          window.api.debug.log(`[editor] generateAllVoices: 用户取消, 已完成 ${i}/${validSlides.length}`)
          break
        }
        const slide = validSlides[i]
        bulkProgress.value = { current: i + 1, total: validSlides.length }
        currentIndex.value = slide.index // 切换到当前生成的 slide，让用户看到进度
        window.api.debug.log(`[editor] generateAllVoices: 生成第 ${slide.index + 1} 页 (${i + 1}/${validSlides.length})`)
        try {
          await _generateVoiceForSlide(slide)
          markUnsaved()
          success++
        } catch (e) {
          failed++
          const msg = e instanceof Error ? e.message : '未知错误'
          window.api.debug.log(`[editor] generateAllVoices: 第 ${slide.index + 1} 页失败: ${msg}`)
          toast.error(`第 ${slide.index + 1} 页生成失败：${msg}`)
        }
      }
      await save()
      if (success > 0) {
        toast.success(`批量生成完成：成功 ${success} 页${failed > 0 ? `，失败 ${failed} 页` : ''}`)
      }
    } finally {
      bulkGenerating.value = false
      window.api.debug.log(`[editor] generateAllVoices: 结束, 成功=${success}, 失败=${failed}`)
    }
  }

  function cancelBulkGenerate() {
    bulkGenerating.value = false
  }

  async function aiRewrite(mode: 'rewrite' | 'expand' | 'condense') {
    if (!currentSlide.value || !currentSlide.value.script.trim()) {
      toast.warning('请先输入文案')
      return
    }
    aiProcessing.value = true
    try {
      const result = await llmService.rewrite(currentSlide.value.script, mode)
      currentSlide.value.script = result
      currentSlide.value.subtitleConfig.content = result
      markUnsaved()
      const labels = { rewrite: '改写', expand: '扩写', condense: '精简' }
      toast.success(`AI ${labels[mode]}完成`)
    } catch (e) {
      toast.error('AI 处理失败：' + (e instanceof Error ? e.message : '未知错误'))
    } finally {
      aiProcessing.value = false
    }
  }

  // 自动保存防抖
  let saveTimer: number | null = null
  function markUnsaved() {
    saveStatus.value = 'unsaved'
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = window.setTimeout(() => save(), 500)
  }

  async function save() {
    if (!project.value) return
    saveStatus.value = 'saving'
    try {
      project.value.updatedAt = Date.now()
      const plainProject = JSON.parse(JSON.stringify(project.value))
      await projectService.save(plainProject)
      if (projectStore.current?.id === plainProject.id) {
        projectStore.current = plainProject
      }
      saveStatus.value = 'saved'
    } catch (e) {
      saveStatus.value = 'unsaved'
      toast.error('保存失败：' + (e instanceof Error ? e.message : '未知错误'))
    }
  }

  async function renameProject(name: string) {
    if (!project.value) return
    project.value.name = name
    markUnsaved()
  }

  return {
    project, currentIndex, currentSlide, totalSlides,
    saveStatus, generating, aiProcessing,
    bulkGenerating, bulkProgress,
    setProject, selectSlide, nextSlide, prevSlide,
    moveSlide, deleteSlide, duplicateSlide,
    updateScript, extractOriginalText, clearScript, importScripts,
    updateVoiceConfig, applyVoiceToAll,
    updateDurationConfig, updateSubtitleConfig,
    generateVoice, generateAllVoices, cancelBulkGenerate,
    aiRewrite,
    save, renameProject,
    checkVoiceSelected,
  }
})
