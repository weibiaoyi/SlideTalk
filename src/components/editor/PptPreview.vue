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
import { computed } from 'vue'
import { ChevronLeft, ChevronRight, Play, Sparkles, FileText, Eraser, Wand2, Minimize2, Maximize2 } from 'lucide-vue-next'
import BaseButton from '@/components/common/BaseButton.vue'
import AudioPlayer from './AudioPlayer.vue'
import { useEditorStore } from '@/stores/editor'

const editorStore = useEditorStore()

const slide = computed(() => editorStore.currentSlide)
const script = computed(() => slide.value?.script ?? '')
const wordCount = computed(() => script.value.length)
const estimatedDuration = computed(() => Math.ceil(wordCount.value / 4))

const progressPercent = computed(() => {
  if (editorStore.totalSlides <= 1) return 100
  return ((editorStore.currentIndex + 1) / editorStore.totalSlides) * 100
})

function onScriptInput(e: Event) {
  const v = (e.target as HTMLTextAreaElement).value
  editorStore.updateScript(v)
}

function onPlay() {
  editorStore.generateVoice()
}

function aiRewrite(mode: 'rewrite' | 'expand' | 'condense') {
  editorStore.aiRewrite(mode)
}
</script>

<template>
  <div class="ppt-preview-wrap">
    <!-- 上半部：PPT 预览 -->
    <div class="ppt-preview">
      <div class="ppt-canvas" :style="{ background: slide?.thumbColor ?? '#fff' }">
        <img v-if="slide?.thumbPath" :src="slide.thumbPath" class="canvas-img" alt="slide" />
        <span v-else class="canvas-text">{{ slide?.thumbText ?? '无内容' }}</span>
      </div>

      <div class="preview-controls">
        <BaseButton variant="ghost" size="sm" icon :disabled="editorStore.currentIndex === 0" @click="editorStore.prevSlide()">
          <ChevronLeft :size="16" />
        </BaseButton>
        <BaseButton
          variant="primary"
          size="sm"
          icon
          :loading="editorStore.generating"
          :title="slide?.audioUrl ? '重新生成语音' : '生成语音'"
          @click="onPlay"
        >
          <Play v-if="!editorStore.generating" :size="14" />
        </BaseButton>
        <BaseButton variant="ghost" size="sm" icon :disabled="editorStore.currentIndex >= editorStore.totalSlides - 1" @click="editorStore.nextSlide()">
          <ChevronRight :size="16" />
        </BaseButton>
        <div class="progress-bar">
          <div class="progress-fill" :style="{ width: progressPercent + '%' }" />
        </div>
        <span class="page-info">{{ editorStore.currentIndex + 1 }} / {{ editorStore.totalSlides }}</span>
      </div>
    </div>

    <!-- 下半部：文案编辑区 -->
    <div class="script-area">
      <div class="script-toolbar">
        <span class="toolbar-title">讲解文案</span>
        <span class="toolbar-stats">
          <span class="stat">字数 <b>{{ wordCount }}</b></span>
          <span class="stat-divider">·</span>
          <span class="stat">预估时长 <b>~{{ estimatedDuration }}s</b></span>
          <template v-if="slide?.audioDuration">
            <span class="stat-divider">·</span>
            <span class="stat">实际时长 <b>{{ slide.audioDuration.toFixed(1) }}s</b></span>
          </template>
        </span>
      </div>

      <textarea
        class="script-textarea"
        :value="script"
        placeholder="请输入讲解文案，或点击「提取原文」自动填充 PPT 原文..."
        @input="onScriptInput"
      />

      <div class="script-actions">
        <div class="action-group">
          <span class="group-label">
            <Sparkles :size="13" />
            AI 助手
          </span>
          <BaseButton variant="default" size="sm" :loading="editorStore.aiProcessing" @click="aiRewrite('rewrite')">
            <Wand2 :size="13" />
            改写
          </BaseButton>
          <BaseButton variant="default" size="sm" :loading="editorStore.aiProcessing" @click="aiRewrite('expand')">
            <Maximize2 :size="13" />
            扩写
          </BaseButton>
          <BaseButton variant="default" size="sm" :loading="editorStore.aiProcessing" @click="aiRewrite('condense')">
            <Minimize2 :size="13" />
            精简
          </BaseButton>
        </div>
        <div class="action-group">
          <BaseButton variant="ghost" size="sm" @click="editorStore.extractOriginalText()">
            <FileText :size="13" />
            提取原文
          </BaseButton>
          <BaseButton variant="ghost" size="sm" @click="editorStore.clearScript()">
            <Eraser :size="13" />
            清空
          </BaseButton>
        </div>
      </div>

      <div v-if="slide?.audioUrl" class="audio-row">
        <span class="audio-label">已生成语音：</span>
        <AudioPlayer :src="slide.audioUrl" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.ppt-preview-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--bg-1);
}
.ppt-preview {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  overflow: hidden;
  position: relative;
  background:
    repeating-conic-gradient(var(--bg-2) 0% 25%, var(--bg-1) 0% 50%) 50% / 20px 20px;
}
.ppt-canvas {
  width: min(100%, 720px);
  aspect-ratio: 16 / 9;
  border-radius: 8px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 18px;
  position: relative;
  padding: 20px;
}
.canvas-text {
  font-size: 14px;
  text-align: center;
  line-height: 1.6;
  word-break: break-all;
  opacity: 0.9;
}
.canvas-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  border-radius: 4px;
}
.preview-controls {
  position: absolute;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 8px;
  align-items: center;
  background: rgba(0, 0, 0, 0.7);
  backdrop-filter: blur(8px);
  padding: 8px 14px;
  border-radius: 24px;
}
.preview-controls :deep(.base-btn) {
  color: #fff;
  background: transparent;
  border-color: transparent;
}
.preview-controls :deep(.base-btn:hover:not(.is-disabled)) {
  background: rgba(255, 255, 255, 0.15);
}
.preview-controls :deep(.base-btn--primary) {
  background: var(--primary);
}
.progress-bar {
  width: 100px;
  height: 4px;
  background: rgba(255, 255, 255, 0.2);
  border-radius: 2px;
  overflow: hidden;
}
.progress-fill {
  height: 100%;
  background: var(--primary-2);
  transition: width 0.3s;
}
.page-info {
  font-size: 11px;
  color: #fff;
  font-variant-numeric: tabular-nums;
  min-width: 36px;
  text-align: center;
}

.script-area {
  background: var(--bg-2);
  border-top: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  height: 280px;
}
.script-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 16px;
  border-bottom: 1px solid var(--border);
}
.toolbar-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
}
.toolbar-stats {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--text-3);
}
.toolbar-stats b {
  color: var(--text-1);
  font-weight: 600;
  margin-left: 2px;
}
.stat-divider {
  opacity: 0.5;
}
.script-textarea {
  flex: 1;
  background: transparent;
  border: none;
  outline: none;
  padding: 12px 16px;
  color: var(--text-1);
  font-size: 13px;
  font-family: inherit;
  line-height: 1.6;
  resize: none;
}
.script-textarea::placeholder { color: var(--text-3); }
.script-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 16px;
  border-top: 1px solid var(--border);
  gap: 12px;
}
.action-group {
  display: flex;
  align-items: center;
  gap: 6px;
}
.group-label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--text-3);
  margin-right: 4px;
}
.audio-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 16px;
  border-top: 1px solid var(--border);
  background: var(--bg-1);
}
.audio-label {
  font-size: 11px;
  color: var(--text-3);
  flex-shrink: 0;
}
.audio-row :deep(.audio-player) {
  flex: 1;
}
</style>
