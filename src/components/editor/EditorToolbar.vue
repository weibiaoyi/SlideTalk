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
import { ref, computed, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, Undo2, Redo2, Eye, Download, Wand2, X, FileText } from 'lucide-vue-next'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseModal from '@/components/common/BaseModal.vue'
import { useEditorStore } from '@/stores/editor'
import { useToast } from '@/composables/useToast'

const emit = defineEmits<{ export: []; preview: [] }>()

const router = useRouter()
const editorStore = useEditorStore()
const toast = useToast()

const editingName = ref(false)
const nameInput = ref<HTMLInputElement | null>(null)
const draftName = ref('')

const projectName = computed(() => editorStore.project?.name ?? '')

const statusInfo = computed(() => {
  switch (editorStore.saveStatus) {
    case 'saved': return { color: 'var(--success)', text: '已保存' }
    case 'saving': return { color: 'var(--warning)', text: '保存中...' }
    case 'unsaved': return { color: 'var(--text-3)', text: '未保存' }
  }
})

function goBack() {
  router.push('/')
}

function startEditName() {
  draftName.value = projectName.value
  editingName.value = true
  nextTick(() => nameInput.value?.focus())
}

function commitName() {
  if (!editingName.value) return
  const name = draftName.value.trim()
  if (name && name !== projectName.value) {
    editorStore.renameProject(name)
    toast.success('项目已重命名')
  }
  editingName.value = false
}

function onNameEnter(e: KeyboardEvent) {
  if (e.key === 'Enter') commitName()
  else if (e.key === 'Escape') editingName.value = false
}

function onPreview() {
  emit('preview')
}

function onExport() {
  if (editorStore.saveStatus === 'unsaved') {
    toast.warning('请先保存项目')
    return
  }
  if (editorStore.generating || editorStore.bulkGenerating) {
    toast.warning('语音生成中，请等待完成后再导出')
    return
  }
  emit('export')
}

function onGenerateAll() {
  if (editorStore.bulkGenerating) {
    editorStore.cancelBulkGenerate()
    toast.info('已取消批量生成')
    return
  }
  editorStore.generateAllVoices()
}

// 导入文案
const showImportModal = ref(false)
const importText = ref('')

function onImportScripts() {
  importText.value = ''
  showImportModal.value = true
}

function doImport() {
  if (!importText.value.trim()) {
    toast.warning('请粘贴文案内容')
    return
  }
  const result = editorStore.importScripts(importText.value)
  if (result.matched === 0) {
    toast.warning('未识别到有效文案，请检查格式（用 --- 分隔各页）')
    return
  }
  toast.success(`已导入 ${result.matched} 页文案（共 ${result.total} 段）`)
  showImportModal.value = false
}
</script>

<template>
  <div class="editor-toolbar">
    <div class="toolbar-left">
      <BaseButton variant="ghost" size="sm" @click="goBack">
        <ArrowLeft :size="16" />
        返回
      </BaseButton>
      <span class="toolbar-divider" />
      <div class="proj-title-wrap">
        <input
          v-if="editingName"
          ref="nameInput"
          v-model="draftName"
          class="proj-title-input"
          @blur="commitName"
          @keydown="onNameEnter"
        />
        <span v-else class="proj-title" @dblclick="startEditName" @click="startEditName">
          {{ projectName || '未命名项目' }}
        </span>
      </div>
    </div>

    <div class="toolbar-center">
      <BaseButton variant="ghost" size="sm" icon disabled title="撤销（开发中）">
        <Undo2 :size="16" />
      </BaseButton>
      <BaseButton variant="ghost" size="sm" icon disabled title="重做（开发中）">
        <Redo2 :size="16" />
      </BaseButton>
      <span class="toolbar-divider" />
      <span class="save-status">
        <span class="dot" :style="{ background: statusInfo.color }" />
        {{ statusInfo.text }}
      </span>
    </div>

    <div class="toolbar-right">
      <BaseButton variant="ghost" size="sm" @click="onImportScripts">
        <FileText :size="16" />
        导入文案
      </BaseButton>
      <span v-if="editorStore.bulkGenerating" class="bulk-progress">
        生成中 {{ editorStore.bulkProgress.current }}/{{ editorStore.bulkProgress.total }}
      </span>
      <BaseButton
        :variant="editorStore.bulkGenerating ? 'danger' : 'default'"
        size="sm"
        :disabled="editorStore.generating"
        @click="onGenerateAll"
      >
        <X v-if="editorStore.bulkGenerating" :size="16" />
        <Wand2 v-else :size="16" />
        {{ editorStore.bulkGenerating ? '取消' : '一键生成语音' }}
      </BaseButton>
      <BaseButton variant="ghost" size="sm" @click="onPreview">
        <Eye :size="16" />
        预览
      </BaseButton>
      <BaseButton variant="primary" size="sm" :loading="editorStore.generating || editorStore.bulkGenerating" @click="onExport">
        <Download :size="16" />
        导出
      </BaseButton>
    </div>
  </div>

  <BaseModal v-model="showImportModal" title="导入讲解文案" :width="640">
    <div class="import-tips">
      用 <code>---</code> 分隔每页 PPT 的文案，将按顺序填入各页。支持自动去除 <code>&gt;</code> 引用符。
    </div>
    <textarea
      v-model="importText"
      class="import-textarea"
      placeholder="在这里粘贴文案，用 --- 分隔每页&#10;例如：&#10;第一页的讲解内容&#10;---&#10;第二页的讲解内容&#10;---&#10;第三页的讲解内容"
      rows="14"
    />
    <template #footer>
      <BaseButton variant="ghost" size="sm" @click="showImportModal = false">取消</BaseButton>
      <BaseButton variant="primary" size="sm" @click="doImport">导入</BaseButton>
    </template>
  </BaseModal>
</template>

<style scoped>
.editor-toolbar {
  height: 52px;
  background: var(--bg-2);
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  padding: 0 16px;
  gap: 12px;
  flex-shrink: 0;
}
.toolbar-left, .toolbar-center, .toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.toolbar-center { flex: 1; }
.toolbar-divider {
  width: 1px;
  height: 20px;
  background: var(--border);
}
.proj-title-wrap {
  min-width: 100px;
}
.proj-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-1);
  padding: 6px 10px;
  border-radius: var(--radius-sm);
  cursor: text;
  transition: var(--transition);
  display: inline-block;
  max-width: 280px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.proj-title:hover { background: var(--bg-4); }
.proj-title-input {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-1);
  background: var(--bg-1);
  border: 1px solid var(--primary);
  border-radius: var(--radius-sm);
  padding: 5px 9px;
  outline: none;
  max-width: 280px;
  font-family: inherit;
}
.save-status {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-3);
}
.save-status .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
.bulk-progress {
  font-size: 12px;
  color: var(--primary);
  font-weight: 500;
  white-space: nowrap;
}
.import-tips {
  font-size: 13px;
  color: var(--text-3);
  margin-bottom: 12px;
  line-height: 1.6;
}
.import-tips code {
  background: var(--bg-4);
  padding: 1px 5px;
  border-radius: 3px;
  font-size: 12px;
  color: var(--primary);
}
.import-textarea {
  width: 100%;
  resize: vertical;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 12px;
  font-size: 13px;
  line-height: 1.6;
  font-family: inherit;
  background: var(--bg-1);
  color: var(--text-1);
  outline: none;
  transition: var(--transition);
}
.import-textarea:focus {
  border-color: var(--primary);
}
</style>
