<!--
  SlideTalk - PPT 视频制作工具 (https://github.com/weibiaoyi/SlideTalk)
  Copyright (C) 2026 魏彪毅 (weibiaoyi)

  This program is free software: you can redistribute it and/or modify
  it under the terms of the GNU Affero General Public License as published
  by the Free Software Foundation, either version 3 of the License, or
  (at your option) any later version.

  This program is distributed in the hope that it will be useful,
  but WITHOUT ANY WARRANTY; without even the implied warranty of
  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
  GNU Affero General Public License for more details.

  You should have received a copy of the GNU Affero General Public License
  along with this program. If not, see <https://www.gnu.org/licenses/>.
-->

<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router'
import { Loader2 } from 'lucide-vue-next'
import EditorToolbar from '@/components/editor/EditorToolbar.vue'
import SlidePanel from '@/components/editor/SlidePanel.vue'
import PptPreview from '@/components/editor/PptPreview.vue'
import PropsPanel from '@/components/editor/PropsPanel.vue'
import PreviewModal from '@/components/editor/PreviewModal.vue'
import ExportModal from '@/components/export/ExportModal.vue'
import ExportProgress from '@/components/export/ExportProgress.vue'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import { useSettingsStore } from '@/stores/settings'
import { useToast } from '@/composables/useToast'
import type { ExportOptions } from '@/types'

const route = useRoute()
const router = useRouter()
const editorStore = useEditorStore()
const projectStore = useProjectStore()
const settings = useSettingsStore()
const toast = useToast()

const loading = ref(true)
const loadError = ref('')
const showExport = ref(false)
const showExportProgress = ref(false)
const showPreview = ref(false)
const exportOptions = ref<ExportOptions | null>(null)

async function loadProject() {
  loading.value = true
  loadError.value = ''
  const id = route.params.id as string
  window.api.debug.log(`[editor-view] loadProject: 入口, id=${id}`)
  if (!id) {
    loadError.value = '无效的项目 ID'
    loading.value = false
    return
  }
  const p = await projectStore.setCurrentById(id)
  window.api.debug.log(`[editor-view] loadProject: setCurrentById 返回, p=${!!p}`)
  if (!p) {
    loadError.value = '项目不存在'
    loading.value = false
    return
  }
  editorStore.setProject(p)
  window.api.debug.log(`[editor-view] loadProject: setProject 完成`)
  loading.value = false
}

function onOpenExport() {
  if (!editorStore.project) return
  // 校验音色是否已选择（导出前必须选择音色）
  const voiceCheck = editorStore.checkVoiceSelected()
  if (!voiceCheck.ok) {
    toast.warning(`有 ${voiceCheck.unselectedCount} 页未选择音色，请先在右侧属性面板为每页选择音色后再导出`)
    return
  }
  // 提示有多少页未生成语音（导出时会自动合成，不拦截）
  const slides = editorStore.project.slides
  const noAudio = slides.filter((s) => s.script.trim() && !s.audioUrl)
  if (noAudio.length > 0) {
    toast.info(`有 ${noAudio.length} 页未生成语音，导出时将自动合成`)
  }
  showExport.value = true
}

function onExportConfirm(opts: ExportOptions) {
  exportOptions.value = opts
  showExport.value = false
  showExportProgress.value = true
}

function onExportClose() {
  showExportProgress.value = false
  exportOptions.value = null
}

onMounted(loadProject)

// ============ 自动保存（按设置开关/间隔定时保存草稿） ============
let autoSaveTimer: ReturnType<typeof setInterval> | null = null
function resetAutoSaveTimer() {
  if (autoSaveTimer) { clearInterval(autoSaveTimer); autoSaveTimer = null }
  const interval = Number(settings.autoSaveInterval)
  if (!settings.autoSave || !(interval > 0)) return
  autoSaveTimer = setInterval(() => {
    // 仅在确实有未保存修改时触发（保存进行中/已保存状态不重复保存）
    if (editorStore.project && editorStore.saveStatus === 'unsaved') {
      editorStore.save()
    }
  }, interval * 1000)
}
watch(() => [settings.autoSave, settings.autoSaveInterval], resetAutoSaveTimer, { immediate: true })
onUnmounted(() => {
  if (autoSaveTimer) clearInterval(autoSaveTimer)
})

onBeforeRouteLeave((_to, _from, next) => {
  if (editorStore.saveStatus === 'unsaved') {
    const confirmed = window.confirm('当前项目有未保存的更改，确定要离开吗？')
    if (!confirmed) {
      next(false)
      return
    }
    editorStore.save()
  }
  next()
})
</script>

<template>
  <div class="editor-wrap">
    <template v-if="loading">
      <div class="editor-loading">
        <Loader2 :size="32" class="spin" />
        <span>正在加载项目...</span>
      </div>
    </template>

    <template v-else-if="loadError">
      <div class="editor-error">
        <h3>{{ loadError }}</h3>
        <button class="back-btn" @click="router.push('/')">返回首页</button>
      </div>
    </template>

    <template v-else-if="editorStore.project">
      <EditorToolbar @export="onOpenExport" @preview="showPreview = true" />
      <div class="editor-body">
        <SlidePanel />
        <PptPreview />
        <PropsPanel />
      </div>

      <PreviewModal v-model="showPreview" />
      <ExportModal
        v-model="showExport"
        :project-id="editorStore.project.id"
        :project-name="editorStore.project.name"
        @confirm="onExportConfirm"
      />
      <ExportProgress
        v-model="showExportProgress"
        :project-id="editorStore.project.id"
        :options="exportOptions"
        @close="onExportClose"
      />
    </template>

    <template v-else>
      <div class="editor-error">
        <h3>项目数据为空</h3>
        <button class="back-btn" @click="router.push('/')">返回首页</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.editor-wrap {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  background: var(--bg-1);
}
.editor-body {
  flex: 1;
  display: flex;
  overflow: hidden;
}
.editor-loading, .editor-error {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--text-3);
}
.editor-loading .spin {
  animation: spin 1s linear infinite;
  color: var(--primary);
}
@keyframes spin { to { transform: rotate(360deg); } }
.editor-error h3 {
  font-size: 16px;
  color: var(--text-2);
}
.back-btn {
  padding: 8px 16px;
  background: var(--bg-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  color: var(--text-1);
  font-size: 13px;
  transition: var(--transition);
}
.back-btn:hover {
  background: var(--bg-4);
  border-color: var(--primary);
}
</style>
