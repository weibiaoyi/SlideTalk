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
import { ref } from 'vue'
import { Plus, Copy, Trash2 } from 'lucide-vue-next'
import { useEditorStore } from '@/stores/editor'
import { useToast } from '@/composables/useToast'

const editorStore = useEditorStore()
const toast = useToast()

const dragFrom = ref<number | null>(null)
const contextMenu = ref<{ visible: boolean; x: number; y: number; index: number }>({
  visible: false, x: 0, y: 0, index: -1
})

function onAddSlide() {
  if (editorStore.totalSlides === 0) return
  editorStore.duplicateSlide(editorStore.currentIndex)
  toast.success('已添加新页')
}

function onDragStart(index: number, e: DragEvent) {
  dragFrom.value = index
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(index))
  }
}

function onDragOver(e: DragEvent) {
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
}

function onDrop(to: number, e: DragEvent) {
  e.preventDefault()
  const from = dragFrom.value
  if (from === null || from === to) return
  editorStore.moveSlide(from, to)
  dragFrom.value = null
}

function onContextMenu(index: number, e: MouseEvent) {
  e.preventDefault()
  editorStore.selectSlide(index)
  contextMenu.value = { visible: true, x: e.clientX, y: e.clientY, index }
}

function closeContextMenu() {
  contextMenu.value.visible = false
}

function onCopySlide() {
  editorStore.duplicateSlide(contextMenu.value.index)
  toast.success('已复制当前页')
  closeContextMenu()
}

function onDeleteSlide() {
  editorStore.deleteSlide(contextMenu.value.index)
  toast.success('已删除')
  closeContextMenu()
}
</script>

<template>
  <div class="slide-panel" @click="closeContextMenu">
    <div class="slide-panel-head">
      <span class="head-title">幻灯片</span>
      <span class="head-count">共 {{ editorStore.totalSlides }} 页</span>
      <button class="add-btn" title="添加页（复制当前）" @click.stop="onAddSlide">
        <Plus :size="14" />
      </button>
    </div>

    <div class="slide-list">
      <div
        v-for="(slide, idx) in editorStore.project?.slides ?? []"
        :key="slide.id"
        :class="['slide-item', { active: idx === editorStore.currentIndex }]"
        draggable="true"
        @click="editorStore.selectSlide(idx)"
        @dragstart="onDragStart(idx, $event)"
        @dragover="onDragOver"
        @drop="onDrop(idx, $event)"
        @contextmenu="onContextMenu(idx, $event)"
      >
        <span class="slide-num">{{ idx + 1 }}</span>
        <div class="slide-thumb" :style="{ background: slide.thumbColor }">
          <img v-if="slide.thumbPath" :src="slide.thumbPath" class="thumb-img" />
          <span v-else class="thumb-text">{{ slide.thumbText }}</span>
          <span
            v-if="slide.status === 'done'"
            class="slide-status done"
            title="已完成"
          />
          <span
            v-else-if="slide.status === 'pending'"
            class="slide-status pending"
            title="待生成"
          />
          <span v-else class="slide-status empty" title="未填写文案" />
        </div>
      </div>
    </div>

    <Teleport to="body">
      <div
        v-if="contextMenu.visible"
        class="context-menu"
        :style="{ left: contextMenu.x + 'px', top: contextMenu.y + 'px' }"
        @click.stop
      >
        <button class="ctx-item" @click="onCopySlide">
          <Copy :size="14" />
          复制页
        </button>
        <button class="ctx-item danger" @click="onDeleteSlide">
          <Trash2 :size="14" />
          删除页
        </button>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.slide-panel {
  width: 200px;
  background: var(--bg-2);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  position: relative;
}
.slide-panel-head {
  padding: 10px 12px;
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-3);
}
.head-title { font-weight: 500; color: var(--text-2); }
.head-count { flex: 1; }
.add-btn {
  width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  color: var(--text-3);
  transition: var(--transition);
}
.add-btn:hover {
  background: var(--bg-4);
  color: var(--primary-2);
}
.slide-list {
  flex: 1;
  overflow-y: auto;
  padding: 10px;
}
.slide-item {
  display: flex;
  gap: 10px;
  padding: 8px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: var(--transition);
  margin-bottom: 6px;
  border: 2px solid transparent;
  align-items: flex-start;
}
.slide-item:hover { background: var(--bg-4); }
.slide-item.active {
  border-color: var(--primary);
  background: var(--primary-bg);
}
.slide-num {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--bg-4);
  color: var(--text-3);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  flex-shrink: 0;
}
.slide-item.active .slide-num {
  background: var(--primary);
  color: #fff;
}
.slide-thumb {
  flex: 1;
  aspect-ratio: 16 / 9;
  border-radius: 4px;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.thumb-text {
  font-size: 9px;
  color: rgba(255, 255, 255, 0.8);
  text-align: center;
  padding: 2px;
  line-height: 1.2;
  word-break: break-all;
}
.thumb-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  border-radius: 2px;
}
.slide-status {
  position: absolute;
  top: 3px;
  right: 3px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.slide-status.done { background: var(--success); }
.slide-status.pending { background: var(--text-3); }
.slide-status.empty {
  background: transparent;
  border: 1.5px solid var(--text-3);
}
.context-menu {
  position: fixed;
  background: var(--bg-3);
  border: 1px solid var(--border-2);
  border-radius: var(--radius-sm);
  padding: 4px;
  box-shadow: var(--shadow-lg);
  z-index: 2000;
  min-width: 120px;
}
.ctx-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border-radius: 4px;
  font-size: 12px;
  color: var(--text-1);
  transition: var(--transition);
}
.ctx-item:hover { background: var(--bg-4); }
.ctx-item.danger { color: var(--danger); }
.ctx-item.danger:hover { background: rgba(239, 68, 68, 0.1); }
</style>
