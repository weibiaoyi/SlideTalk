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
import { ref, computed, watch } from 'vue'
import { X, ChevronLeft, ChevronRight, Play, Pause } from 'lucide-vue-next'
import BaseButton from '@/components/common/BaseButton.vue'
import { useEditorStore } from '@/stores/editor'
import { useToast } from '@/composables/useToast'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [v: boolean] }>()

const editorStore = useEditorStore()
const toast = useToast()

const slide = computed(() => editorStore.currentSlide)
const audioRef = ref<HTMLAudioElement | null>(null)
const playing = ref(false)
const currentTime = ref(0)
const duration = ref(0)

watch(() => props.modelValue, (v) => {
  if (!v) {
    playing.value = false
    if (audioRef.value) audioRef.value.pause()
  }
})

function close() {
  emit('update:modelValue', false)
}

function formatTime(s: number): string {
  if (!s || isNaN(s)) return '0:00'
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}

function togglePlay() {
  if (!slide.value?.audioUrl) {
    toast.warning('当前页未生成语音，请先点击中间的播放按钮生成')
    return
  }
  if (!audioRef.value) return
  if (playing.value) {
    audioRef.value.pause()
  } else {
    audioRef.value.play().catch(() => {})
  }
}

function onPlay() { playing.value = true }
function onPause() { playing.value = false }
function onTimeUpdate() {
  if (audioRef.value) currentTime.value = audioRef.value.currentTime
}
function onLoadedMetadata() {
  if (audioRef.value) duration.value = audioRef.value.duration
}

function prevSlide() {
  editorStore.prevSlide()
  resetAudio()
}
function nextSlide() {
  editorStore.nextSlide()
  resetAudio()
}
function resetAudio() {
  playing.value = false
  currentTime.value = 0
  duration.value = 0
}
</script>

<template>
  <Teleport to="body">
    <div v-if="modelValue" class="preview-modal" @click.self="close">
      <div class="modal-content">
        <button class="close-btn" @click="close">
          <X :size="20" />
        </button>

        <div class="slide-display">
          <img v-if="slide?.thumbPath" :src="slide.thumbPath" class="slide-img" alt="slide" />
          <div v-else class="slide-placeholder">{{ slide?.thumbText ?? '无内容' }}</div>
        </div>

        <div class="controls-bar">
          <BaseButton variant="ghost" size="sm" icon :disabled="editorStore.currentIndex === 0" @click="prevSlide">
            <ChevronLeft :size="18" />
          </BaseButton>

          <div class="play-area">
            <BaseButton variant="primary" size="sm" icon @click="togglePlay">
              <Pause v-if="playing" :size="18" />
              <Play v-else :size="18" />
            </BaseButton>
            <div class="time-info">
              <span>{{ formatTime(currentTime) }}</span>
              <span class="sep">/</span>
              <span>{{ formatTime(duration) || (slide?.audioDuration ? formatTime(slide.audioDuration) : '0:00') }}</span>
            </div>
            <div class="progress-track">
              <div class="progress-bar-inner" :style="{ width: duration ? (currentTime / duration * 100) + '%' : '0%' }" />
            </div>
          </div>

          <BaseButton variant="ghost" size="sm" icon :disabled="editorStore.currentIndex >= editorStore.totalSlides - 1" @click="nextSlide">
            <ChevronRight :size="18" />
          </BaseButton>

          <span class="page-info">{{ editorStore.currentIndex + 1 }} / {{ editorStore.totalSlides }}</span>
        </div>

        <audio
          v-if="slide?.audioUrl"
          ref="audioRef"
          :src="slide.audioUrl"
          @play="onPlay"
          @pause="onPause"
          @timeupdate="onTimeUpdate"
          @loadedmetadata="onLoadedMetadata"
        />
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.preview-modal {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.9);
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
}
.modal-content {
  position: relative;
  max-width: 90vw;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
}
.close-btn {
  position: absolute;
  top: -40px;
  right: 0;
  background: none;
  border: none;
  color: #fff;
  cursor: pointer;
  padding: 8px;
  border-radius: 50%;
  transition: background 0.2s;
}
.close-btn:hover { background: rgba(255, 255, 255, 0.1); }
.slide-display {
  max-width: 1200px;
  max-height: 70vh;
  display: flex;
  align-items: center;
  justify-content: center;
}
.slide-img {
  max-width: 100%;
  max-height: 70vh;
  object-fit: contain;
  border-radius: 8px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
}
.slide-placeholder {
  width: 800px;
  height: 450px;
  background: var(--bg-3);
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
  font-size: 16px;
}
.controls-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  background: rgba(255, 255, 255, 0.1);
  backdrop-filter: blur(12px);
  padding: 12px 20px;
  border-radius: 32px;
}
.controls-bar :deep(.base-btn) {
  color: #fff;
  background: rgba(255, 255, 255, 0.1);
  border-color: transparent;
}
.controls-bar :deep(.base-btn:hover:not(.is-disabled)) {
  background: rgba(255, 255, 255, 0.2);
}
.controls-bar :deep(.base-btn--primary) {
  background: var(--primary);
}
.play-area {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 320px;
}
.time-info {
  color: #fff;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  display: flex;
  gap: 4px;
}
.time-info .sep { opacity: 0.5; }
.progress-track {
  flex: 1;
  height: 4px;
  background: rgba(255, 255, 255, 0.2);
  border-radius: 2px;
  overflow: hidden;
}
.progress-bar-inner {
  height: 100%;
  background: var(--primary);
  transition: width 0.1s linear;
}
.page-info {
  color: #fff;
  font-size: 12px;
  min-width: 50px;
  text-align: center;
}
</style>
